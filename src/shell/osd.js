// Jellyfin-style on-screen display over the site's JW Player (its own control bar is turned off).
import { h, icon, iconButton, clock, fmtTime, endsAt, epLabel, toast, card } from './ui.js';
import { parseDetails, nextEpisodes, watchEntries, progressIndex, progressOf } from './data.js';
import { isDesktop } from './desktop.js';
import { fullscreenButton, toggleFullscreen } from './fullscreen.js';
import { castToTv } from './casting.js';
import { thumbsOf, thumbAt } from './thumbs.js';
import { nowPlaying } from '../../../ext/now-playing.js';

const HIDE_AFTER = 4000;
const jw = () => { try { return window.jwplayer('player'); } catch (e) { return null; } };

export function currentTitle() {
  const show = (document.querySelector('.section-watch-overview .watch-header')?.childNodes[0]?.textContent || document.title).trim();
  const key = String(window.key || '');
  const [, s, e] = key.split(':');
  if (!s) { const y = (/\((\d{4})\)/.exec(document.title) || [])[1]; return y ? `${show} (${y})` : show; }
  const row = document.querySelector(`tr.eplist[data-pes="${s}"][data-pep="${e}"]`);
  return `${show} — ${epLabel(s, e, row?.querySelector('.epTitle')?.textContent.trim())}`;
}

// What to offer while paused: the next episodes; for a movie or a show's last episode, similar titles.
function pausedCards(onPick) {
  const [, type, pid, slug] = /^\/watch\/(tv|movie)\/(\d+)(?:\/([^/]+))?/.exec(location.pathname) || [];
  const [, s, e] = String(window.key || '').split(':').map(Number);
  const d = parseDetails(document, '');
  const idx = progressIndex(watchEntries());
  const next = type === 'tv' ? nextEpisodes(d.seasons.flatMap((x) => x.episodes), s, e) : [];
  const play = (ep) => {
    onPick();
    toast(`Loading ${epLabel(ep.season, ep.episode, ep.title)}`);
    // Same call the site's own playNext() makes: switches in place, so the browser stays full screen. The TV loads the
    // episode's URL instead, like the details screen: starting one in place didn't work there.
    if (isDesktop() && typeof window.playVid === 'function') window.playVid('e', pid, ep.season, ep.episode, true);
    else location.assign(`/watch/tv/${pid}/${slug || 'x'}/season/${ep.season}/episode/${ep.episode}`);
  };
  if (next.length) {
    return ['Next episodes', next.map((ep) => card({
      onclick: () => play(ep), shape: 'landscape', image: ep.thumb, imageSize: 'w300',
      title: epLabel(ep.season, ep.episode, ep.title), progress: progressOf(idx, { ...ep, pid }),
    }))];
  }
  return ['More Like This', d.similar.filter((c) => c.pid !== pid).slice(0, 10).map((c) => card({
    onclick: () => { onPick(); location.assign(c.type === 'movie' ? `${c.href}#play` : c.href); }, // a show opens its page
    image: c.poster, title: c.title, sub: c.year, quality: c.quality, progress: progressOf(idx, c),
  }))];
}
// The countdown card / "Are you still watching?" (content/player.js) is up: it already offers what's next.
const overlayOpen = () => [...document.querySelectorAll('#player > div')].some((el) => el.shadowRoot);

export function createOsd() {
  let root = null;
  let timer = null;
  let loop = null;
  let els = {};

  function build() {
    const title = h('div', { class: 'jf-osd__title' });
    const cur = h('span', { class: 'jf-osd__time' });
    const left = h('span', { class: 'jf-osd__time' });
    const fill = h('div', { class: 'jf-slider__fill' });
    const thumb = h('div', { class: 'jf-slider__thumb' });
    const picture = h('div', { class: 'vb-preview__pic' });
    const at = h('span', {});
    const preview = h('div', { class: 'vb-preview', 'aria-hidden': 'true', hidden: true }, picture, at);
    const slider = h('button', { class: 'jf-slider', role: 'slider', 'aria-label': 'Position', 'aria-valuemin': '0' }, h('div', { class: 'jf-slider__track' }, fill, thumb, preview));
    const playBtn = iconButton('pause', 'Pause', () => { const p = jw(); if (!p) return; p.getState() === 'playing' ? p.pause() : p.play(); refresh(); });
    const muteBtn = iconButton('volume', 'Mute', () => { const p = jw(); if (p) { p.setMute(!p.getMute()); refresh(); } });
    const ends = h('span', { class: 'jf-osd__ends' });
    const isTv = /^\/watch\/tv\//.test(location.pathname);
    const cards = h('section', { class: 'vb-paused', hidden: true });
    root = h('div', { id: 'fc-osd' },
      h('div', { class: 'jf-osd__top' },
        iconButton('back', 'Back', () => document.dispatchEvent(new Event('fc-close-player'))), // leaves playback, like Jellyfin
        title, h('span', { class: 'jf-osd__spacer' }), clock()),
      h('div', { class: 'jf-osd__bottom' },
        cards,
        h('div', { class: 'jf-osd__timeline' }, cur, slider, left),
        h('div', { class: 'jf-osd__buttons' },
          iconButton('rewind', 'Rewind', () => seekBy(-10)),
          playBtn,
          iconButton('forward', 'Fast-forward', () => seekBy(30)),
          isTv && iconButton('next', 'Next episode', () => { if (typeof window.playNext === 'function') window.playNext(); }),
          ends,
          h('span', { class: 'jf-osd__spacer' }),
          isDesktop() && iconButton('cast', 'Play on TV', async () => { if (await castToTv(nowPlaying())) { const p = jw(); if (p) p.pause(); } }),
          iconButton('cc', 'Subtitles', cycleCaptions),
          iconButton('hd', 'Quality', cycleQuality),
          muteBtn,
          fullscreenButton())));
    els = { title, cur, left, fill, thumb, preview, picture, at, slider, playBtn, muteBtn, ends, cards };
    document.body.appendChild(root);
    cardsKey = null; picked = false;
    document.addEventListener('pause', onPause, true); // media events don't bubble
    document.addEventListener('play', onPlay, true);
    if (isDesktop()) {
      // Mouse: moving shows the controls, a click on the picture plays/pauses, a double click toggles fullscreen,
      // and a click on the timeline seeks there.
      // Hovering or dragging along it shows the picture there.
      const timeAt = (e) => { const r = fill.parentNode.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (jw()?.getDuration() || 0); };
      slider.addEventListener('click', (e) => { const p = jw(); if (p && p.getDuration() > 0) { p.seek(timeAt(e)); refresh(); } });
      slider.addEventListener('pointerdown', (e) => slider.setPointerCapture(e.pointerId)); // the drag may leave the thin line
      slider.addEventListener('pointermove', (e) => showPreview(timeAt(e)));
      slider.addEventListener('pointerleave', hidePreview);
      const outside = (e) => root && !e.target.closest('.jf-osd__top, .jf-osd__bottom, .fc-toast') && !e.target.shadowRoot; // (our countdown card's host)
      mouse = {
        move: () => show(false),
        click: (e) => { if (outside(e)) { const p = jw(); if (p) { p.getState() === 'playing' ? p.pause() : p.play(); show(false); } } },
        dbl: (e) => { if (outside(e)) toggleFullscreen(); },
      };
      document.addEventListener('mousemove', mouse.move);
      document.addEventListener('click', mouse.click, true);
      document.addEventListener('dblclick', mouse.dbl, true);
    }
  }
  let mouse = null;

  // Cards above the controls while paused.
  let cardsKey = null; // the episode they were built for
  let picked = false; // one was chosen: the player still says "paused" until it loads
  const isPaused = () => { const p = jw(); const v = document.querySelector('video'); return p ? p.getState() === 'paused' : !!v && v.paused && !v.ended; };
  // Waits a moment: switching episodes or seeking pauses for an instant too.
  const onPause = (e) => { if (e.target instanceof HTMLVideoElement) setTimeout(() => { if (root && isPaused()) show(false); }, 250); };
  const onPlay = (e) => { if (e.target instanceof HTMLVideoElement) { picked = false; if (visible()) show(false); } };
  function syncCards() {
    let on = isPaused() && !picked && !overlayOpen();
    if (on && cardsKey !== String(window.key)) {
      cardsKey = String(window.key);
      const [title, list] = pausedCards(() => { picked = true; refresh(); });
      els.cards.replaceChildren(...(list.length ? [h('h2', { class: 'vb-paused__title' }, title), h('div', { class: 'vb-paused__row' }, list)] : []));
    }
    on = on && els.cards.childElementCount > 0;
    if (!on && els.cards.contains(document.activeElement)) els.playBtn.focus({ preventScroll: true });
    els.cards.hidden = !on;
    root.classList.toggle('jf-osd--cards', on);
  }

  // The picture and time above the timeline: where the mouse is, or for a moment where a button or the remote went to.
  let previewed = 0;
  let previewTimer = null;
  function hidePreview() { clearTimeout(previewTimer); if (root) els.preview.hidden = true; }
  function showPreview(t, forMs) {
    const p = jw(); const dur = p ? p.getDuration() : 0;
    if (!(dur > 0)) return;
    clearTimeout(previewTimer);
    if (forMs) previewTimer = setTimeout(hidePreview, forMs);
    previewed = t;
    els.preview.hidden = false;
    els.preview.style.setProperty('--at', `${(t / dur) * 100}%`);
    els.at.textContent = fmtTime(t);
    drawPicture();
  }
  function drawPicture() {
    const c = root && thumbAt(thumbsOf(jw(), drawPicture), previewed);
    if (!root) return;
    els.picture.hidden = !c;
    if (!c) return;
    Object.assign(els.picture.style, c.w
      ? { width: `${c.w}px`, height: `${c.h}px`, zoom: 320 / c.w, background: `#000 url("${c.src}") -${c.x}px -${c.y}px no-repeat` }
      : { width: '320px', height: '180px', zoom: 1, background: `#000 url("${c.src}") center / contain no-repeat` });
  }

  function seekBy(s) {
    const p = jw(); if (!p) return;
    const to = Math.max(0, Math.min(p.getDuration() - 1, p.getPosition() + s));
    p.seek(to);
    refresh();
    showPreview(to, 1500);
  }
  function cycleCaptions() {
    const p = jw(); if (!p) return;
    const list = p.getCaptionsList() || [];
    if (list.length < 2) return toast('No subtitles');
    const next = (p.getCurrentCaptions() + 1) % list.length;
    p.setCurrentCaptions(next);
    toast(`Subtitles: ${list[next].label || 'Off'}`);
  }
  function cycleQuality() {
    const p = jw(); if (!p) return;
    const list = p.getQualityLevels() || [];
    if (list.length < 2) return toast('Only one quality');
    const next = (p.getCurrentQuality() + 1) % list.length;
    p.setCurrentQuality(next);
    toast(`Quality: ${list[next].label}`);
  }

  function refresh() {
    const p = jw();
    const v = document.querySelector('video');
    const pos = p ? p.getPosition() : v?.currentTime || 0;
    const dur = p ? p.getDuration() : v?.duration || 0;
    const pct = dur > 0 ? Math.min(1, pos / dur) : 0;
    els.title.textContent = currentTitle();
    els.cur.textContent = fmtTime(pos);
    els.left.textContent = `-${fmtTime(dur - pos)}`;
    els.fill.style.width = `${pct * 100}%`;
    els.thumb.style.left = `${pct * 100}%`;
    els.slider.setAttribute('aria-valuenow', String(Math.round(pos)));
    els.slider.setAttribute('aria-valuemax', String(Math.round(dur)));
    els.ends.textContent = dur > 0 ? endsAt(dur - pos) : '';
    const playing = p ? p.getState() === 'playing' : v && !v.paused;
    els.playBtn.replaceChildren(icon(playing ? 'pause' : 'play'));
    els.playBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
    const muted = p ? p.getMute() : v?.muted;
    els.muteBtn.replaceChildren(icon(muted ? 'mute' : 'volume'));
    syncCards();
    try { if (p && p.getControls()) p.setControls(false); } catch (e) {} // the site re-runs setup() per episode
  }

  const visible = () => !!root && root.classList.contains('jf-osd--on');
  function show(focusPlay) {
    if (!root) return;
    root.classList.add('jf-osd--on');
    refresh();
    thumbsOf(jw(), drawPicture);
    if (focusPlay || !root.contains(document.activeElement)) els.playBtn.focus({ preventScroll: true });
    clearTimeout(timer);
    timer = setTimeout(() => { const p = jw(); if (!p || p.getState() === 'playing') hide(); }, HIDE_AFTER);
  }
  function hide() { if (root) { hidePreview(); root.classList.remove('jf-osd--on'); if (root.contains(document.activeElement)) document.activeElement.blur(); } }

  // Remote keys while the player is open. Returns true when the key was used here.
  function handleKey(e) {
    if (!root) return false;
    const k = e.keyCode;
    if (!visible()) {
      if ([13, 37, 38, 39, 40].includes(k)) { show(true); return true; }
      return false;
    }
    show(false); // any key keeps it up
    if ((k === 37 || k === 39) && document.activeElement === els.slider) { seekBy(k === 39 ? 10 : -10); return true; } // timeline: ←/→ seek
    return false; // otherwise normal D-pad navigation among the OSD controls
  }

  return {
    attach() { if (!root) build(); loop = loop || setInterval(() => visible() && refresh(), 500); show(true); },
    detach() {
      hide(); clearInterval(loop); loop = null; root?.remove(); root = null;
      document.removeEventListener('pause', onPause, true); document.removeEventListener('play', onPlay, true);
      if (mouse) { document.removeEventListener('mousemove', mouse.move); document.removeEventListener('click', mouse.click, true); document.removeEventListener('dblclick', mouse.dbl, true); mouse = null; }
    },
    visible, hide, show, handleKey,
  };
}

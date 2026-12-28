// A series' or movie's screen: its picture fills the screen, with the title artwork, buttons and facts at the bottom left;
// below it episodes by season and similar titles (layout after Nuvio, design reference only). Built from the page
// we're on, plus TMDB's extras (art.js); playback uses the site's own player.
import { h, icon, iconButton, card, section, header, epLabel, toast } from './ui.js';
import { cachedArt, loadArt, loadSeason, tmdbPic } from './art.js';
import { titleServices } from './services.js';
import { logo } from './logos.js';
import { openTrailer } from './trailer.js';
import { addCardAction, openCardMenu } from './cardmenu.js';
import { setCompleted } from './watched.js';
import { showUndo } from './remove.js';
import { castToTv } from './casting.js';
import { isDesktop } from './desktop.js';
import { findOnSite, parseSimilar, watchEntries, img, metaCache, progressIndex, progressOf } from './data.js';

// d: parseDetails() of the site's page — fresh, or the cached copy while the page is still loading (shell.js).
export function detailsView(app, type, pid, d) {
  metaCache.put(pid, {
    type, title: d.title, year: d.year, slug: d.slug, poster: d.poster, backdrop: d.backdrop, trailer: d.trailer,
    eps: d.seasons.flatMap((s) => s.episodes.map((e) => [e.season, e.episode, e.title, e.thumb])),
  });
  const hist = () => watchEntries().filter((e) => e.pid === pid);
  let pcts; // 'season:episode' → how much of it was watched
  const readHistory = () => { pcts = new Map(hist().map((x) => [`${x.season}:${x.episode}`, x.pct])); };
  readHistory();
  const pctOf = (s, e) => pcts.get(`${s}:${e}`) || 0;
  const allEps = d.seasons.filter((s) => s.season > 0).flatMap((s) => s.episodes);

  // Resume the latest in-progress episode, else the one after the latest finished, else the first.
  function playTarget() {
    const h2 = hist().filter((x) => x.type === 'tv').sort((a, b) => b.ts - a.ts);
    const last = h2[0];
    if (last && last.pct < 0.9) return last;
    if (last) { const i = allEps.findIndex((x) => x.season === last.season && x.episode === last.episode); if (allEps[i + 1]) return allEps[i + 1]; }
    return allEps[0];
  }
  // Start playback by loading the episode's own URL: the site autoplays it on load. Starting it in-page (clicking the
  // hidden episode row) works on desktop Chrome but not on the TV (reported on the UA55TU8000), while URL loads did.
  function playEpisode(s, e) {
    if (document.readyState !== 'loading' && !document.querySelector(`tr.eplist[data-pes="${s}"][data-pep="${e}"]`)) return toast('Episode not available');
    location.assign(`/watch/tv/${pid}/${d.slug || 'x'}/season/${s}/episode/${e}`);
  }
  // Movies: reload with #play, which lets the site's autoplay through (autostart.js holds it otherwise).
  function playMovie() {
    location.hash = 'play';
    location.reload();
  }
  // Extension: the same title or episode, on the TV, from where it was left.
  function playOnTv(t) {
    const at = hist().find((x) => (t ? x.season === t.season && x.episode === t.episode : x.type === 'movie'));
    castToTv({ path: `/watch/${type}/${pid}/${d.slug || 'x'}${t ? `/season/${t.season}/episode/${t.episode}` : ''}`, ...(at && at.pct < 0.9 ? { pos: at.pos, dur: at.dur } : {}) });
  }
  const favEl = () => document.querySelector(`.favorite[data-pid="${pid}"]`);
  const isFav = () => !!favEl() && !favEl().classList.contains('fa-heart-o');

  const top = header({ title: d.title });
  top.classList.add('vb-d__header');
  const bg = h('div', { class: 'vb-d__bg', style: d.backdrop || d.poster ? { backgroundImage: `url("${img(d.backdrop || d.poster, 'w1280')}")` } : null });
  const main = h('main', { class: 'jf-main vb-d' });
  app.append(bg, top, main);
  // Reading further down: the picture steps back and the bar at the top turns solid, with the title in it.
  app.onscroll = () => {
    if (!bg.isConnected) { app.onscroll = null; return; }
    bg.classList.toggle('vb-d__bg--dim', app.scrollTop > 200);
    top.classList.toggle('vb-d__header--solid', app.scrollTop > 200);
  };

  // ---- the title and its facts
  let target = null;
  const play = h('button', { class: 'vb-d__btn vb-d__btn--play', onclick: () => (type === 'tv' ? target && playEpisode(target.season, target.episode) : playMovie()) });
  function drawPlay() {
    target = type === 'tv' ? playTarget() : null;
    const pct = target && pctOf(target.season, target.episode);
    const started = target ? pct > 0.05 && pct < 0.9 : hist().some((x) => x.type === 'movie' && x.pct > 0.05 && x.pct < 0.9);
    play.replaceChildren(icon('play'), [started ? 'Resume' : 'Play', target && epLabel(target.season, target.episode)].filter(Boolean).join(' '));
  }
  drawPlay();
  const favBtn = iconButton('heart', 'Favourite', () => { favEl()?.click(); setTimeout(syncFav, 600); }, { class: 'vb-d__btn vb-d__btn--round' });
  const syncFav = () => {
    favBtn.classList.toggle('jf-iconbtn--on', isFav());
    favBtn.title = isFav() ? 'Remove from favourites' : 'Add to favourites';
    favBtn.setAttribute('aria-label', favBtn.title);
  };
  syncFav();
  const name = h('h1', { class: 'vb-d__title' }, d.title);
  const by = h('p', { class: 'vb-d__by', hidden: true });
  const runtime = h('span', { hidden: true });
  const facts = h('div', { class: 'vb-d__facts' },
    d.genres.length > 0 && h('span', {}, d.genres.slice(0, 3).join(', ')),
    d.year && h('span', {}, d.year),
    runtime,
    d.contentRating && d.contentRating !== 'NR' && h('span', { class: 'jf-rating' }, d.contentRating),
    d.rating && h('span', { class: 'jf-star' }, icon('star'), d.rating),
    d.network && !titleServices(d.network).length && h('span', {}, d.network));
  const where = h('div', { class: 'vb-d__where' }); // keeps its height while TMDB is asked, so the buttons don't move
  function showWhere(on, done) {
    const list = titleServices(d.network, on || []);
    where.hidden = done && !list.length;
    where.replaceChildren(...(list.length ? [h('span', {}, 'Available on'),
      ...list.map((s) => (s.id ? h('span', { class: 'vb-d__service', role: 'img', 'aria-label': s.name, title: s.name, style: { background: s.color } }, logo(s.id)) : h('span', { class: 'vb-d__service' }, s.name))),
      on && on.length ? h('span', { class: 'vb-credit' }, 'Source: JustWatch') : ''] : []));
  }
  const hero = h('section', { class: 'vb-d__hero' },
    name,
    h('div', { class: 'vb-d__buttons' }, play,
      d.trailer && h('button', { class: 'vb-d__btn', onclick: () => openTrailer({ type, pid, title: d.title }) }, icon('trailer'), 'Play Trailer'),
      favBtn,
      isDesktop() && (target || type === 'movie') && iconButton('cast', 'Play on TV', () => playOnTv(target), { class: 'vb-d__btn vb-d__btn--round' })),
    by,
    d.overview && h('p', { class: 'vb-d__overview' }, d.overview),
    facts, where);

  function showArt(a, done) {
    showWhere(a && a.on, done);
    if (!a) return;
    if (a.logo && !name.querySelector('img')) {
      const pic = tmdbPic(a.logo, 'w500', { class: 'vb-d__logo', alt: d.title });
      pic.onload = () => name.replaceChildren(pic); // until then, and if it can't load, the title stays as text
    }
    by.hidden = !a.by.length;
    by.textContent = `${type === 'movie' ? 'Director' : 'Created by'}: ${a.by.join(', ')}`;
    runtime.hidden = !a.runtime;
    runtime.textContent = `${a.runtime >= 60 ? `${Math.floor(a.runtime / 60)}h ` : ''}${a.runtime % 60}m`;
  }

  const art = loadArt(pid, { type, title: d.title, year: d.year, poster: d.poster });

  // ---- seasons: a tab each, the chosen one's episodes in a row
  const unwatched = (s) => s.episodes.filter((e) => pctOf(e.season, e.episode) < 0.9).length;
  const tabs = h('div', { class: 'vb-d__seasons', role: 'tablist', 'aria-label': 'Seasons' });
  const episodes = h('div', { class: 'jf-row vb-eps' });
  // Completed or not (after Nuvio): the tick on a card (mouse) or W; more in its menu (right-click; TV: hold OK).
  const minutes = {}; // from TMDB, 'season:episode' → length
  function complete(eps, done, label) {
    const undo = setCompleted(pid, eps.map((e) => ({ ...e, seconds: (minutes[`${e.season}:${e.episode}`] || 0) * 60 })), done, hist().sort((a, b) => b.ts - a.ts)[0]);
    if (!undo) { toast('Still loading. Try again in a moment.'); return; }
    redraw();
    if (undo.lost || eps.length > 1) showUndo(`${label} marked as ${done ? 'completed' : 'not completed'}`, () => { undo(); redraw(); }, () => episodes.children[focused]?.focus({ preventScroll: true }));
  }
  let focused = 0;
  function redraw() {
    const at = [...episodes.children].indexOf(document.activeElement);
    const left = episodes.scrollLeft;
    readHistory();
    drawPlay();
    drawTabs();
    showSeason(shown);
    episodes.scrollLeft = left;
    if (at >= 0) { focused = at; episodes.children[at].focus({ preventScroll: true }); }
  }
  function completable(el, e, done) {
    const label = epLabel(e.season, e.episode);
    const toggle = () => complete([e], !done, label);
    addCardAction(el, done ? 'Mark as not completed' : 'Mark as completed', toggle);
    const before = allEps.filter((x) => (x.season - e.season || x.episode - e.episode) < 0 && pctOf(x.season, x.episode) < 0.9);
    if (e.season > 0 && before.length) addCardAction(el, 'Mark all before it as completed', () => complete(before, true, `${before.length} episode${before.length > 1 ? 's' : ''}`));
    const all = d.seasons.find((s) => s.season === e.season).episodes;
    const left = all.filter((x) => pctOf(x.season, x.episode) < 0.9);
    addCardAction(el, `Mark ${seasonName(e.season)} as ${left.length ? '' : 'not '}completed`, () => complete(left.length ? left : all, !!left.length, seasonName(e.season)));
    if (!isDesktop()) return;
    // Not a <button>: it sits inside one. W on the focused card is the keyboard way.
    el.querySelector('.vb-ep__check').addEventListener('click', (ev) => { ev.stopPropagation(); toggle(); });
    el.setAttribute('aria-keyshortcuts', 'W');
    el.addEventListener('keydown', (ev) => { if (ev.key.toLowerCase() === 'w' && !ev.ctrlKey && !ev.metaKey && !ev.altKey) toggle(); });
    el.addEventListener('contextmenu', (ev) => { ev.preventDefault(); openCardMenu(el); });
  }
  // An episode's card (after Nuvio's): everything on its picture. TMDB's length and rating come in later.
  function episodeCard(e) {
    const pct = pctOf(e.season, e.episode);
    const pics = e.thumb ? [img(e.thumb, 'w780'), img(e.thumb, 'w300')] : [img(d.backdrop, 'w780')]; // (small one: until the big one is in, or if there's none)
    const facts = h('div', { class: 'vb-ep__facts' }, h('time', {}, e.airDate));
    const el = h('button', { class: 'vb-ep', onclick: () => playEpisode(e.season, e.episode) },
      h('div', { class: 'vb-ep__img', style: { backgroundImage: pics.filter(Boolean).map((u) => `url("${u}")`).join(', ') } }),
      h('div', { class: 'vb-ep__text' },
        h('span', { class: 'vb-ep__code' }, epLabel(e.season, e.episode)),
        h('h3', { class: 'vb-ep__title' }, e.title || `Episode ${e.episode}`), facts),
      (pct >= 0.9 || isDesktop()) && h('span', { class: `vb-ep__check${pct >= 0.9 ? ' vb-ep__check--on' : ''}`, role: 'img', 'aria-label': pct >= 0.9 ? 'Completed' : null, 'aria-hidden': pct >= 0.9 ? null : 'true', title: isDesktop() ? `Mark as ${pct >= 0.9 ? 'not ' : ''}completed (W)` : null }, icon('check')),
      pct > 0.05 && pct < 0.9 && h('div', { class: 'vb-ep__bar' }, h('div', { style: { width: `${Math.round(pct * 100)}%` } })));
    completable(el, e, pct >= 0.9);
    el.fill = (x) => {
      minutes[`${e.season}:${e.episode}`] = x.mins;
      const date = x.date ? new Date(x.date).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : e.airDate;
      facts.replaceChildren(...[x.rating && h('span', { class: 'jf-star' }, icon('star'), x.rating), x.mins > 0 && h('span', {}, `${x.mins}m`), h('time', {}, date)].filter(Boolean));
    };
    return el;
  }
  const extras = async (s, cards) => {
    const a = await art;
    const eps = a && a.id && await loadSeason(pid, a.id, s.season);
    if (eps) s.episodes.forEach((e, i) => eps[e.episode] && cards[i].fill(eps[e.episode]));
  };
  const seasonName = (n) => (n === 0 ? 'Specials' : `Season ${n}`);
  let shown;
  function showSeason(n) {
    const s = d.seasons.find((x) => x.season === n) || d.seasons[0];
    shown = s.season;
    [...tabs.children].forEach((t) => t.setAttribute('aria-selected', String(+t.dataset.season === s.season)));
    const cards = s.episodes.map(episodeCard);
    episodes.replaceChildren(...cards);
    extras(s, cards);
    episodes.scrollLeft = 0;
    const at = target && target.season === s.season ? s.episodes.findIndex((e) => e.episode === target.episode) : 0;
    if (at > 0) requestAnimationFrame(() => { episodes.scrollLeft = cards[at].offsetLeft - cards[0].offsetLeft; }); // where you are
  }
  function drawTabs() {
    const at = tabs.scrollLeft;
    tabs.replaceChildren(...d.seasons.map((s) => h('button', { class: 'vb-d__season', role: 'tab', 'data-season': s.season, onclick: () => { history.replaceState(null, '', `#season-${s.season}`); showSeason(s.season); } },
      seasonName(s.season), unwatched(s) > 0 && h('span', { class: 'vb-d__count', title: 'Not completed yet' }, unwatched(s)))));
    tabs.scrollLeft = at;
  }
  if (type === 'tv' && d.seasons.length) {
    const fromHash = () => (/^#season-(\d+)$/.exec(location.hash) || [])[1];
    drawTabs();
    showSeason(+(fromHash() ?? (target ? target.season : d.seasons[0].season)));
  }

  const idx = progressIndex(watchEntries());
  const moreLikeThis = (cards) => section('More Like This', cards.map((c) => card({ href: c.href, image: c.poster, title: c.title, sub: c.year, quality: c.quality, progress: progressOf(idx, c) })));
  // The site's page came without any (or adds them late): look again, then TMDB's recommendations that the site has.
  async function findSimilar(a) {
    if (document.readyState === 'loading') await new Promise((ok) => document.addEventListener('DOMContentLoaded', () => setTimeout(ok, 0), { once: true })); // drawn early, from saved data
    if (!main.isConnected) return; // redrawn with the page's own
    let cards = parseSimilar(document);
    if (!cards.length && a && a.like) cards = await findOnSite(a.like, type).catch(() => []);
    if (cards.length && main.isConnected) main.append(moreLikeThis(cards));
  }
  main.append(hero,
    tabs.childElementCount ? h('section', { class: 'jf-section' }, tabs, episodes) : '',
    d.similar.length ? moreLikeThis(d.similar) : '');
  showArt(cachedArt(pid)); // at once if seen before
  art.then((a) => { if (!main.isConnected) return; showArt(a, true); if (!d.similar.length) findSimilar(a); });
  setTimeout(() => play.focus({ preventScroll: true }), 0);
}

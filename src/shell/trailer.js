// Full-screen trailer: opened from a card (Trailer button or T; on the TV, hold OK) and from the details screen.
// A native <dialog>: Esc closes it, focus stays inside and goes back to where it was. It's put on <html>, because the
// shell hides <body>'s children and scales #fc-app down. On the TV, main.js passes the remote's keys on.
import { h, icon } from './ui.js';
import { fetchMeta } from './meta.js';
import { metaCache } from './data.js';
import { isDesktop } from './desktop.js';

export const trailerOpen = () => !!document.querySelector('dialog.vb-trailer[open]');

export async function openTrailer({ type, pid, title }) {
  if (trailerOpen()) return;
  const stage = h('div', { class: 'vb-trailer__stage', role: 'status' }, 'Loading trailer…');
  const box = h('dialog', { class: 'vb-trailer', 'aria-label': `${title} trailer` },
    h('div', { class: 'vb-trailer__bar' }, h('span', {}, title), h('button', { type: 'button', 'aria-label': 'Close trailer', title: 'Close (Esc)', onclick: () => box.close() }, icon('close'))), stage);
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // the dark area around the video
  box.addEventListener('close', () => box.remove()); // also stops the video
  // The site's own shortcuts (Enter/Space play, F full screen, …) listen on document; a held Enter mustn't press Close.
  box.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.repeat && e.key === 'Enter') e.preventDefault(); });
  document.documentElement.append(box);
  box.showModal();

  const known = metaCache.all()[pid];
  let id;
  try { id = known && 'trailer' in known ? known.trailer : (await fetchMeta({ type, pid })).trailer; } catch (e) { stage.textContent = 'Couldn\'t load the trailer. Try again later.'; return; }
  if (!box.open) return; // closed while loading
  if (!id) { stage.textContent = `No trailer available for ${title}.`; return; }
  // TV: the video never gets the remote's keys, so no YouTube controls; Play/Pause goes through its API.
  const tv = isDesktop() ? '' : '&controls=0&disablekb=1&fs=0&enablejsapi=1';
  const frame = h('iframe', {
    tabindex: tv && '-1',
    src: `https://www.youtube.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1&iv_load_policy=3&origin=${encodeURIComponent(location.origin)}${tv}`,
    allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', frameborder: '0', title: `${title} trailer`,
  });
  stage.replaceChildren(frame);
  let paused = false;
  box.addEventListener('vb-playpause', () => {
    paused = !paused;
    frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: paused ? 'pauseVideo' : 'playVideo', args: [], id: 1, channel: 'widget' }), 'https://www.youtube.com');
  });
}

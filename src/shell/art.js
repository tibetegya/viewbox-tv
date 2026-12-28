// TMDB extras for a title's screen (ext/art.js), asked through the extension's worker or, on the TV, the app's service.
// Without a TMDB key there are none and the screen shows the title as text.
import { h } from './ui.js';
import { img } from './data.js';
import { isDesktop } from './desktop.js';
import { request, hostAvailable } from './updates.js';

const KEY = 'fc-tv-art'; // { pid: { t, a: art or null }, 'pid:season': … }
const KEEP_MS = 24 * 3600e3; // artwork gets added and titles change services
const MAX = 150;
const all = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } };

export const cachedArt = (pid) => (all()[pid] || {}).a || null;

const askExtension = (req) => new Promise((resolve, reject) => {
  const id = `${Date.now()}-${Math.random()}`;
  const done = (fn, v) => { clearTimeout(timer); document.removeEventListener('vb-art-result', on); fn(v); };
  const on = (e) => {
    const { id: got, res } = JSON.parse(e.detail);
    if (got === id) { if (!res || res.error) done(reject, new Error((res && res.error) || 'No answer')); else done(resolve, res); }
  };
  const timer = setTimeout(() => done(reject, new Error('No answer from the extension')), 20000);
  document.addEventListener('vb-art-result', on);
  document.dispatchEvent(new CustomEvent('vb-art', { detail: JSON.stringify({ id, ...req }) }));
});

// → art, or null. Never throws.
export const loadArt = (pid, { type, title, year, poster }) => load(pid, { kind: type, title, year, poster }, (a) => a.id && a.like); // (older versions kept neither)
// One season's episodes: { number: { mins, rating, date } }, or null. show: the art's id.
export const loadSeason = (pid, show, season) => load(`${pid}:${season}`, { kind: 'season', show, season });

async function load(pid, req, valid = () => true) {
  const had = all()[pid];
  if (had && Date.now() - had.t < KEEP_MS && (!had.a || valid(had.a))) return had.a;
  if (!isDesktop() && !hostAvailable()) return null;
  try {
    const { art } = isDesktop() ? await askExtension(req) : await request('art', 30000, req);
    const kept = Object.entries({ ...all(), [pid]: { t: Date.now(), a: art } }).sort((a, b) => b[1].t - a[1].t).slice(0, MAX);
    try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(kept))); } catch (e) {}
    return art;
  } catch (e) {
    if (!/No TMDB API key|unknown command/.test(e.message)) console.warn(`[viewbox-tv] art: ${e.message}`);
    return had ? had.a : null;
  }
}

// A picture from TMDB; if the site's rules block TMDB's image host, from the site's own (it serves TMDB's files too).
export function tmdbPic(file, size, attrs) {
  const pic = h('img', attrs);
  pic.onerror = () => { pic.onerror = null; pic.src = img(file, size); };
  pic.src = `https://image.tmdb.org/t/p/${size}/${file}`;
  return pic;
}

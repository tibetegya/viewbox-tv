// Data for the Jellyfin-style shell, all from the site itself (PRD Appendix A.2). Same-origin only: the site's CSP
// blocks everything else from injected code.
import { swr } from './cache.js';
import { mergePages, pickTitle } from './services.js';

export const IMG = 'https://img.xcdn.to/t/p';
export const unescape = (s) => String(s || '').replace(/\\(['"])/g, '$1'); // the site escapes quotes in alt text
export const img = (file, size = 'w342') => (file ? `${IMG}/${size}/${String(file).replace(/^\//, '')}` : '');

// ---- pure helpers (unit-tested) -------------------------------------------------------------------------------

// localStorage["pos:{pid}:{s}:{e}"] (episode) or ["pos:{pid}"] (movie) = "{pos}:{dur}:{unixTs}"
export function parsePos(key, value) {
  const k = key.split(':');
  const v = String(value || '').split(':').map(Number);
  if (k[0] !== 'pos' || !k[1] || v.length < 3 || !(v[1] > 0)) return null;
  const e = { pid: k[1], pos: v[0], dur: v[1], ts: v[2] * 1000, pct: v[0] / v[1] };
  if (k.length >= 4) Object.assign(e, { type: 'tv', season: +k[2], episode: +k[3] });
  else e.type = 'movie';
  return e;
}

const STARTED = 0.05; // Jellyfin's default min resume percentage
const FINISHED = 0.9; // Jellyfin's default max resume percentage: beyond this counts as played

// In progress, newest first; one entry per show (its latest episode).
export function continueWatching(entries) {
  const seen = new Set();
  return entries
    .filter((e) => e.pct > STARTED && e.pct < FINISHED)
    .sort((a, b) => b.ts - a.ts)
    .filter((e) => (seen.has(e.pid) ? false : seen.add(e.pid)));
}

// For each show whose most recent episode was finished, the episode after it (eps: [{season, episode, ...}]).
export function nextUp(entries, epsByPid) {
  const latest = new Map();
  for (const e of entries.filter((x) => x.type === 'tv').sort((a, b) => b.ts - a.ts)) if (!latest.has(e.pid)) latest.set(e.pid, e);
  const out = [];
  for (const e of latest.values()) {
    if (e.pct < FINISHED) continue;
    const eps = (epsByPid[e.pid] || []).filter((x) => x.season > 0).sort((a, b) => a.season - b.season || a.episode - b.episode);
    const i = eps.findIndex((x) => x.season === e.season && x.episode === e.episode);
    if (i >= 0 && eps[i + 1]) out.push({ ...eps[i + 1], pid: e.pid, ts: e.ts });
  }
  return out;
}

// In-progress lookups for card progress bars (Jellyfin shows one on anything 5–90 % watched):
// movie → its own position; show → the latest-watched episode if that one is in progress; episode → its own.
export function progressIndex(entries) {
  const idx = { movie: {}, show: {}, episode: {} };
  const inProgress = (pct) => pct > STARTED && pct < FINISHED;
  const latest = {};
  for (const e of entries) {
    if (e.type === 'movie') { if (inProgress(e.pct)) idx.movie[e.pid] = e.pct; continue; }
    if (inProgress(e.pct)) idx.episode[`${e.pid}:${e.season}:${e.episode}`] = e.pct;
    if (!latest[e.pid] || e.ts > latest[e.pid].ts) latest[e.pid] = e;
  }
  for (const [pid, e] of Object.entries(latest)) if (inProgress(e.pct)) idx.show[pid] = e.pct;
  return idx;
}
export const progressOf = (idx, c) => (c.type === 'movie' ? idx.movie[c.pid] : c.season ? idx.episode[`${c.pid}:${c.season}:${c.episode}`] : idx.show[c.pid]) || 0;

// The episodes after this one, in the site's own order: data-epid counts down to 1 = the latest, across seasons.
export function nextEpisodes(episodes, season, episode, max = 6) {
  const cur = episodes.find((x) => x.season === season && x.episode === episode);
  return cur ? episodes.filter((x) => x.epid < cur.epid).sort((a, b) => b.epid - a.epid).slice(0, max) : [];
}

export const backdropFromHtml = (html) => (/url\("?https:\/\/img\.xcdn\.to\/t\/p\/w1280\/([A-Za-z0-9_-]+\.jpg)/.exec(html) || [])[1] || null;

// ---- DOM parsers --------------------------------------------------------------------------------------------

export function parseCards(root) {
  return [...root.querySelectorAll('.cflip[data-href]')].map((c) => {
    const href = c.dataset.href;
    const [, , type, pid, slug, , season, , episode] = href.split('/');
    const poster = (c.querySelector('img.card-img-top')?.getAttribute('src') || c.querySelector('img[data-src]')?.dataset.src || '').split('/').pop();
    const badge = c.querySelector('.card-badge.top .badge')?.textContent.trim() || '';
    return {
      href, pid, slug, type: type === 'movie' ? 'movie' : 'tv',
      title: unescape(c.querySelector('img')?.alt?.trim() || c.querySelector('.card-footer')?.textContent.trim() || ''),
      year: /^\d{4}$/.test(badge) ? badge : c.querySelector('.card-text.t12')?.textContent.trim() || '',
      poster, season: season ? +season : null, episode: episode ? +episode : null,
      // The site puts a camera icon on cam recordings (new theatrical releases).
      quality: c.querySelector('.card-badge.top [class*="fa-video"]') ? 'CAM' : 'HD',
      rating: c.querySelector('.card-badge.bottom .badge')?.textContent.trim() || '',
    };
  });
}

// "You may also like" on a title's page. Its section by name, else every title card there: the page has no other list.
export function parseSimilar(doc) {
  const own = (/\/watch\/(?:tv|movie)\/(\d+)/.exec(doc.querySelector('meta[property="og:url"]')?.content || '') || [])[1];
  const named = parseCards(doc.querySelector('.section-watch-recomm') || doc.createElement('div'));
  return (named.length ? named : parseCards(doc)).filter((c, i, all) => c.pid !== own && !c.season && all.findIndex((x) => x.pid === c.pid) === i);
}

export function parseHero(root) {
  return [...root.querySelectorAll('.carousel-item')].map((s) => {
    const cap = s.querySelector('.carousel-caption-container[data-href]');
    const bg = /\/t\/p\/original\/([A-Za-z0-9_-]+\.jpg)/.exec(s.getAttribute('style') || '');
    if (!cap) return null;
    const href = cap.dataset.href;
    const [, type, pid] = /^\/watch\/(tv|movie)\/(\d+)/.exec(href) || [];
    const facts = cap.querySelector('.t14 div')?.textContent.replace(/\s+/g, ' ').trim() || ''; // "2026 TV-MA"
    return {
      href, pid, type: type === 'movie' ? 'movie' : 'tv',
      title: cap.querySelector('.font-weight-normal')?.textContent.trim() || '',
      overview: cap.querySelector('.t16')?.textContent.trim() || '',
      backdrop: bg ? bg[1] : null,
      year: (/\b(\d{4})\b/.exec(facts) || [])[1] || '',
      contentRating: facts.replace(/\b\d{4}\b/, '').trim(),
      rating: (/Rated:\s*([\d.]+)/.exec(cap.querySelector('.t14')?.textContent || '') || [])[1] || '',
    };
  }).filter(Boolean);
}

export function parseHome(root) {
  const row = (k) => parseCards(root.querySelector(`.contentList${k}`) || root.createElement('div'));
  return { hero: parseHero(root), popular: row('R'), latest: row('E'), tv: row('T'), movies: row('M') };
}

// Nothing at all on Home: the site answered with something else (a notice, a check, signed-out visitors turned away).
// Sent to signed-out visitors instead of any page when the site is busy ("...all our servers are full right now").
export const isFull = (text) => /all our servers are full/i.test(text || '');

export const emptyHome = (d) => !d || !['hero', 'popular', 'latest', 'tv', 'movies'].some((k) => d[k] && d[k].length);

const lastPage = (root) => Math.max(1, ...[...root.querySelectorAll('.searchnav[data-p]')].map((a) => +a.dataset.p || 1));

export function parseDetails(doc, html) {
  const ov = doc.querySelector('.section-watch-overview');
  const badge = (title) => [...(ov?.querySelectorAll('.badge[title]') || [])].find((b) => b.title === title)?.textContent.trim() || '';
  const header = ov?.querySelector('.watch-header');
  const links = (type) => [...(ov?.querySelectorAll(`.show.link[data-type="${type}"]`) || [])].map((a) => a.textContent.trim());
  const seasons = [...doc.querySelectorAll('.section-watch-season')].map((sec) => {
    const rows = [...sec.querySelectorAll('tr.eplist')].map((r) => ({
      season: +r.dataset.pes, episode: +r.dataset.pep, epid: +r.dataset.epid,
      title: r.querySelector('.epTitle')?.textContent.trim() || '',
      thumb: (r.querySelector('img.watch-episode-thumb')?.dataset.img || '').replace(/^\//, ''),
      airDate: r.querySelector('.hidden-md-up')?.textContent.trim() || '',
    })).sort((a, b) => a.episode - b.episode);
    const poster = (sec.querySelector('img.watch-season-thumb')?.dataset.img || '').replace(/^\//, '');
    return { season: rows[0]?.season ?? null, poster, episodes: rows };
  }).filter((s) => s.season !== null).sort((a, b) => a.season - b.season);
  return {
    slug: (doc.querySelector('meta[property="og:url"]')?.content || '').split('/').pop(),
    title: header?.childNodes[0]?.textContent.trim() || '',
    year: (/\((\d{4})\)/.exec(header?.textContent || '') || [])[1] || '',
    poster: (ov?.querySelector('img[data-img]')?.dataset.img || '').replace(/^\//, ''),
    backdrop: backdropFromHtml(html),
    overview: ov?.querySelector('.moreless-content')?.textContent.trim() || '',
    rating: ov?.querySelector('.badge[title^="Rated"]')?.textContent.trim() || '',
    contentRating: badge('US Content Rating'),
    genres: links('genre'),
    network: links('network')[0] || '',
    seasons,
    similar: parseSimilar(doc),
    trailer: (ov?.querySelector('[data-ytlink]') || doc.querySelector('[data-ytlink]'))?.dataset.ytlink || null,
  };
}

// ---- fetchers ------------------------------------------------------------------------------------------------

const toDoc = (html) => new DOMParser().parseFromString(html, 'text/html');
async function get(url) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const html = await r.text();
  if (isFull(html)) throw new Error(`site full ${url}`); // it would parse as a page without titles, and be cached
  return html;
}

// Library pages and searches are served from the cache at once and revalidated (onFresh gets changed results).
export function library(kind, page = 1, sort = 'latest', onFresh) {
  return swr(`lib:${kind}:${sort}:${page}`, async () => {
    const doc = toDoc(await get(`/show/${kind === 'movies' ? 'movies' : 'tvshows'}?page=${page}&sort=${sort}&ajax=1`));
    return { cards: parseCards(doc), lastPage: lastPage(doc) };
  }, onFresh);
}

export function search(query, page = 1, onFresh) {
  return swr(`search:${query.toLowerCase()}:${page}`, async () => {
    const doc = toDoc(await get(`/search/${encodeURIComponent(query)}?ajax=1&tab=movies,tvshows${page > 1 ? `&page=${page}` : ''}`));
    return { cards: parseCards(doc), lastPage: lastPage(doc) };
  }, onFresh);
}

// Shows of a streaming service (services.js), via the site's "@network:" search. Fails only if every name's request fails.
export async function serviceShows(service, page = 1, sort = 'latest') {
  const results = await Promise.all(service.networks.map(async (n) => {
    try {
      const doc = toDoc(await get(`/search/${encodeURIComponent(`@network: ${n}`)}?ajax=1&tab=tvshows&sort=${sort}${page > 1 ? `&page=${page}` : ''}`));
      return { cards: parseCards(doc), lastPage: lastPage(doc) };
    } catch (e) { return e; }
  }));
  const ok = results.filter((r) => !(r instanceof Error));
  if (!ok.length) throw results[0];
  return mergePages(ok);
}

// Movies of a streaming service: TMDB's list (asked through the extension, content/tv-bridge.js), then each one looked up
// on the site, so only movies it has are shown. Lookups are remembered for a day, misses included.
let reqs = 0;
const askMovies = (service, sort, page) => new Promise((resolve, reject) => {
  const id = `${Date.now()}-${reqs += 1}`;
  const done = (fn, v) => { clearTimeout(timer); document.removeEventListener('vb-movies-result', on); fn(v); };
  const on = (e) => {
    const { id: got, res } = JSON.parse(e.detail);
    if (got !== id) return;
    if (!res || res.error) done(reject, new Error((res && res.error) || 'No answer')); else done(resolve, res);
  };
  const timer = setTimeout(() => done(reject, new Error('No answer from the extension')), 20000);
  document.addEventListener('vb-movies-result', on);
  document.dispatchEvent(new CustomEvent('vb-movies', { detail: JSON.stringify({ id, service: service.id, sort, page }) }));
});

const FOUND_KEY = 'fc-tv-movies'; // { tmdbId (shows: 'tv' + tmdbId): { t, c: card or null } }
const DAY = 24 * 3600e3;
// The site's cards for TMDB titles ({ id, title, year, poster }), in their order; without the ones it doesn't have.
export async function findOnSite(titles, type = 'movie') {
  const key = (m) => (type === 'movie' ? m.id : `tv${m.id}`);
  let found = {};
  try { found = JSON.parse(localStorage.getItem(FOUND_KEY)) || {}; } catch {}
  for (const [k, v] of Object.entries(found)) if (Date.now() - v.t > DAY) delete found[k];
  const queue = titles.filter((m) => !found[key(m)]);
  let failed = null;
  let answered = titles.length - queue.length;
  // ponytail: one site search per title, 4 at a time; use a bulk lookup if the site ever offers one.
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let m = queue.shift(); m; m = queue.shift()) {
      try {
        const doc = toDoc(await get(`/search/${encodeURIComponent(m.title)}?ajax=1&tab=${type === 'movie' ? 'movies' : 'tvshows'}`));
        found[key(m)] = { t: Date.now(), c: pickTitle(parseCards(doc), m, type) };
        answered += 1;
      } catch (e) { failed = e; } // not remembered: tried again next time
    }
  }));
  if (failed && !answered) throw failed;
  const recent = Object.entries(found).sort((a, b) => b[1].t - a[1].t).slice(0, 800);
  try { localStorage.setItem(FOUND_KEY, JSON.stringify(Object.fromEntries(recent))); } catch {}
  return titles.map((m) => found[key(m)] && found[key(m)].c).filter(Boolean);
}
export async function serviceMovies(service, page = 1, sort = 'latest') {
  const { movies, lastPage: last } = await askMovies(service, sort, page);
  return { cards: await findOnSite(movies), lastPage: last };
}

// First page of a library as the site rendered it (the page we're on).
export const parseLibraryPage = (root, kind) => ({
  cards: parseCards(root.querySelector('#content') || root).filter((c) => c.type === (kind === 'movies' ? 'movie' : 'tv')),
  lastPage: lastPage(root),
});

export async function details(type, pid) {
  const html = await get(`/watch/${type === 'movie' ? 'movie' : 'tv'}/${pid}`);
  return parseDetails(toDoc(html), html);
}

// ---- watch history from the site's own localStorage -------------------------------------------------------------

export function watchEntries(storage = localStorage) {
  const out = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k && k.startsWith('pos:')) { const e = parsePos(k, storage.getItem(k)); if (e) out.push(e); }
  }
  return out;
}

// Cached show/movie metadata (title, poster, backdrop, slug) so rows built from pos:* keys can show artwork.
const META_KEY = 'fc-tv-meta';
export const metaCache = {
  all() { try { return JSON.parse(localStorage.getItem(META_KEY)) || {}; } catch { return {}; } },
  put(pid, m) { const all = this.all(); all[pid] = { ...all[pid], ...m, ts: Date.now() }; try { localStorage.setItem(META_KEY, JSON.stringify(all)); } catch {} },
};

// Home, Favourites, Library and Search screens (Jellyfin TV layout, tv/JELLYFIN_STYLE.md).
import { h, icon, card, section, epLabel, isSignedIn, toast } from './ui.js';
import { railLayout } from './sidebar.js';
import { heroView } from './hero.js';
import { isDesktop } from './desktop.js';
import { SERVICES } from './services.js';
import { logo } from './logos.js';
import { gateView } from './gate.js';
import { removable, hideWatching, removeFavourite, loadHidden, notHidden } from './remove.js';
import { library, serviceShows, serviceMovies, search, watchEntries, continueWatching, nextUp, metaCache, progressIndex, progressOf, emptyHome, isFull } from './data.js';
import { ensureMeta, epsOf, findEp, hrefOf } from './meta.js';
import { counts as newCounts, load as loadScan } from '../episodes.js';

const favoritePids = (t) => Object.keys(localStorage).filter((k) => k.startsWith(`bm:${t}:`)).map((k) => k.split(':')[2]);
// Watch progress (site's pos:* history), indexed once per page: poster cards show a bar like Jellyfin's when 5–90 % watched.
let progress = null;
const prog = () => progress || (progress = progressIndex(watchEntries()));
const posterCard = (c) => card({ href: c.href, image: c.poster, title: c.title, sub: c.season ? epLabel(c.season, c.episode) : c.year, progress: progressOf(prog(), c), quality: c.quality });
const serviceTile = (s) => h('a', { class: 'jf-card vb-service', href: `/home#service-${s.id}`, 'aria-label': s.name }, h('div', { class: 'jf-card__box vb-service__box', style: { background: s.color } }, logo(s.id)));
const focusFirst = (root) => setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) (root.querySelector('.ah-media[tabindex="0"], .vb-notitles .jf-button') || root.querySelector('.jf-card, button, a'))?.focus({ preventScroll: true }); }, 0);

// Signed in, but the site's home page came without titles: say so, with ways on. (Signed out: gate.js.)
const noTitles = () => h('section', { class: 'jf-section vb-notitles' }, h('h2', { class: 'jf-section__title' }, 'The site didn’t send any titles'),
  h('p', { class: 'jf-settings__status' }, 'It may be down or showing a message.'),
  h('div', { class: 'vb-notitles__buttons' },
    h('button', { class: 'jf-button', onclick: () => location.reload() }, 'Try again'),
    h('button', { class: 'jf-button', onclick: () => document.dispatchEvent(new Event('vb-show-site')) }, 'Show the site’s own page')));

// ---- Home ------------------------------------------------------------------------------------------------------
// site: parseHome() of the site's page — fresh, or the cached copy while the page is still loading (shell.js).
export function homeView(app, site) {
  if (emptyHome(site) && !isSignedIn()) return gateView(app, isFull(document.getElementById('content')?.textContent));
  const main = h('main', { class: 'jf-main' });
  railLayout(app, 'home', main);
  const personal = h('div', { class: 'jf-personal' });
  main.append(site.hero.some((x) => x.pid) ? heroView(site.hero) : '',
    emptyHome(site) ? noTitles() : '',
    section('Streaming Services', SERVICES.map(serviceTile)), personal,
    site.latest.length ? section('Latest Episodes & Movies', site.latest.map(posterCard)) : '',
    site.popular.length ? section('Popular', site.popular.map(posterCard)) : '',
    site.tv.length ? section('Shows', site.tv.map(posterCard)) : '',
    site.movies.length ? section('Movies', site.movies.map(posterCard)) : '');
  focusFirst(main);

  const history = watchEntries();
  const cw = notHidden(continueWatching(history), loadHidden()).slice(0, 12);
  const scanned = loadScan();
  const epsByPid = Object.fromEntries(Object.entries(metaCache.all()).map(([pid, m]) => [pid, epsOf(m)]));
  for (const [pid, s] of Object.entries(scanned)) if (!epsByPid[pid] && s.eps) epsByPid[pid] = s.eps;
  const drawPersonal = () => {
    const meta = metaCache.all();
    const cwCards = notHidden(cw, loadHidden()).filter((e) => meta[e.pid]).map((e) => {
      const m = meta[e.pid];
      const ep = e.type === 'tv' && findEp(m, e.season, e.episode);
      return removable(card({
        href: hrefOf(e.type, e.pid, m, e.season, e.episode), shape: 'landscape',
        image: (ep && ep.thumb) || m.backdrop, imageSize: ep && ep.thumb ? 'w300' : 'w780',
        title: m.title, sub: e.type === 'tv' ? epLabel(e.season, e.episode, ep && ep.title) : m.year, progress: e.pct,
      }), m.title, 'Continue Watching', () => hideWatching(e), drawPersonal);
    });
    const eps = { ...epsByPid };
    for (const [pid, m] of Object.entries(meta)) if (m.eps) eps[pid] = epsOf(m);
    const up = nextUp(history, eps).slice(0, 12);
    const upCards = up.filter((x) => meta[x.pid]).map((x) => {
      const m = meta[x.pid];
      const ep = findEp(m, x.season, x.episode);
      return card({ href: hrefOf('tv', x.pid, m, x.season, x.episode), shape: 'landscape', image: (ep && ep.thumb) || m.backdrop, imageSize: ep && ep.thumb ? 'w300' : 'w780', title: m.title, sub: epLabel(x.season, x.episode, ep && ep.title) });
    });
    const nc = newCounts(scanned);
    const newCards = Object.entries(nc).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([pid, n]) => {
      const s = scanned[pid];
      return card({ href: `/watch/tv/${pid}/${s.slug}`, image: s.poster, title: s.title, sub: `${n} new episode${n > 1 ? 's' : ''}`, badge: n });
    });
    const hadFocus = personal.contains(document.activeElement);
    personal.replaceChildren(
      cwCards.length ? section('Continue Watching', cwCards) : '',
      upCards.length ? section('Next Up', upCards) : '',
      newCards.length ? section('New Episodes', newCards) : '');
    if (hadFocus) personal.querySelector('.jf-card')?.focus({ preventScroll: true });
  };
  drawPersonal();
  document.addEventListener('fc-scanned', drawPersonal); // favourites scan finished (episodes.js)
  const need = [...cw.map((e) => ({ pid: e.pid, type: e.type })), ...history.filter((e) => e.type === 'tv' && e.pct >= 0.9).sort((a, b) => b.ts - a.ts).map((e) => ({ pid: e.pid, type: 'tv' }))];
  const uniq = [...new Map(need.map((x) => [x.pid, x])).values()].slice(0, 16);
  ensureMeta(uniq).then(drawPersonal);
}

// ---- Favourites --------------------------------------------------------------------------------------------------
// The site keeps favourites per browser in localStorage (bm:t:*/bm:m:*), filled by its sync once a Sync Code is active.
export function favouritesView(app) {
  const main = h('main', { class: 'jf-main' });
  railLayout(app, 'favourites', main, 'Favourites');
  const settingsLink = (text) => h('p', { class: 'jf-empty' }, text, ' ', h('a', { class: 'jf-button jf-button--inline', href: '/home#settings' }, 'Open Settings'));
  let loading = true;
  const itemsNow = () => [...favoritePids('t').map((pid) => ({ pid, type: 'tv' })), ...favoritePids('m').map((pid) => ({ pid, type: 'movie' }))];
  const draw = () => {
    const items = itemsNow();
    const meta = metaCache.all();
    const scanned = loadScan();
    const cardFor = (it) => {
      const m = meta[it.pid] || scanned[it.pid];
      if (!m || !m.title) return null;
      const c = card({ href: hrefOf(it.type, it.pid, m), image: m.poster, title: m.title, sub: m.year, progress: progressOf(prog(), it) });
      return removable(c, m.title, 'Favourites', () => removeFavourite(it.type, it.pid), draw);
    };
    const shows = items.filter((i) => i.type === 'tv').map(cardFor).filter(Boolean);
    const movies = items.filter((i) => i.type === 'movie').map(cardFor).filter(Boolean);
    let empty = '';
    if (!shows.length && !movies.length) {
      if (!isSignedIn()) empty = settingsLink('Sign in to your VIP account to see your favourites.');
      else if (!items.length && !localStorage.getItem('hqs.code')) empty = h('p', { class: 'jf-empty' }, 'No profile yet — your favourites come with a profile (tied to a sync code).', ' ', h('a', { class: 'jf-button jf-button--inline', href: '/home#profiles-manage' }, 'Add a profile'));
      else if (!items.length) empty = h('p', { class: 'jf-empty' }, 'No favourites in this list yet.');
      else empty = h('p', { class: 'jf-empty' }, loading ? 'Loading favourites…' : 'Couldn\'t load your favourites. Try again later.');
    }
    const had = main.contains(document.activeElement);
    main.replaceChildren(shows.length ? section('Shows', shows, 'jf-grid') : '', movies.length ? section('Movies', movies, 'jf-grid') : '', empty);
    if (!had) focusFirst(main);
  };
  const load = () => {
    loading = true;
    const scanned = loadScan();
    ensureMeta(itemsNow().filter((i) => !scanned[i.pid]?.title), 60, draw).then(() => { loading = false; draw(); }); // redraw as each one arrives
  };
  draw();
  load();
}

// ---- Library (Shows / Movies) ------------------------------------------------------------------------------------
const SORTS = [['latest', 'Latest'], ['best', 'Best Rated'], ['name', 'Name']];
// first: the page the site rendered ({cards, lastPage}, or its cached copy), for the default sort only.
// service: show that streaming service's shows or movies (services.js) instead of a whole library.
export function libraryView(app, kind, first, service) {
  const params = new URLSearchParams(location.search);
  let sort = params.get('sort') || 'latest';
  let page = 1;
  let lastPage = first ? first.lastPage : 1;
  let loading = false;
  let run = 0;
  const grid = h('div', { class: 'jf-grid' });
  const fetchPage = (p) => (service ? (kind === 'movies' ? serviceMovies : serviceShows)(service, p, sort) : library(kind, p, sort));
  const shown = new Set(); // pids on screen (service pages: a name's last page can come back again)
  const count = h('span', { class: 'jf-toolbar__count' });
  const sortBtn = h('button', { class: 'jf-iconbtn jf-toolbar__sort', 'aria-label': 'Sort', onclick: () => { const i = SORTS.findIndex(([k]) => k === sort); sort = SORTS[(i + 1) % SORTS.length][0]; history.replaceState(null, '', `?sort=${sort}${location.hash}`); reload(); } }, icon('sort'), h('span', {}, ''));
  const main = h('main', { class: 'jf-main' }, h('div', { class: 'jf-toolbar' },
    service && !service.noMovies && isDesktop() && h('nav', { class: 'vb-kinds', 'aria-label': service.name }, [['tv', 'Shows', ''], ['movies', 'Movies', '-movies']].map(([k, text, end]) => h('a', {
      class: `vb-kind${k === kind ? ' vb-kind--on' : ''}`, href: `${location.pathname}${location.search}#service-${service.id}${end}`, 'aria-current': k === kind && 'page' }, text))),
    count, sortBtn), grid, service && kind === 'movies' && h('p', { class: 'jf-empty vb-credit' }, 'Streaming availability by JustWatch, via TMDB.'));
  railLayout(app, kind, main, service ? service.name : kind === 'movies' ? 'Movies' : 'Shows');

  const add = (cards) => {
    const list = service ? cards.filter((c) => !shown.has(c.pid)) : cards;
    list.forEach((c) => shown.add(c.pid));
    grid.append(...list.map(posterCard));
  };
  const note = (text) => { grid.replaceChildren(h('p', { class: 'jf-empty' }, text)); count.textContent = ''; };
  const noun = kind === 'movies' ? 'movies' : 'shows';
  const label = () => { count.textContent = `1-${grid.children.length} of ${lastPage > page ? `${lastPage * 24}+` : grid.children.length}`; sortBtn.lastChild.textContent = SORTS.find(([k]) => k === sort)[1]; if (service && kind === 'movies') count.textContent = `${grid.children.length} ${noun}`; };
  sortBtn.lastChild.textContent = (SORTS.find(([k]) => k === sort) || SORTS[0])[1];
  async function more() {
    if (loading || page >= lastPage) return;
    loading = true;
    const my = run;
    try { await nextPage(my); await fill(6, my); } finally { if (my === run) loading = false; }
  }
  // run: a new sort starts a new run: answers still on their way for the old one are dropped
  async function nextPage(my) { const r = await fetchPage(page + 1); if (my !== run) return; page += 1; lastPage = r.lastPage; add(r.cards); label(); }
  // A page of a service's movies can be mostly titles the site doesn't have: go on until enough were added (at most 4 more).
  async function fill(want, my) {
    if (!service || kind !== 'movies') return;
    const from = shown.size;
    for (let i = 0; i < 4 && shown.size - from < want && page < lastPage && grid.isConnected && my === run; i++) await nextPage(my);
  }
  async function reload() {
    const my = run += 1;
    loading = true;
    if (service) note('Loading…');
    try {
      const r = await fetchPage(1);
      if (my !== run) return;
      page = 1; lastPage = r.lastPage; shown.clear(); grid.replaceChildren(); add(r.cards); label();
      if (!service || r.cards.length) grid.querySelector('.jf-card')?.focus();
      if (kind === 'movies') await fill(18 - shown.size, my);
      if (my !== run) return;
      if (service && !shown.size) note(`No ${service.name} ${noun} found.`);
    } catch (e) {
      if (!service) throw e;
      if (my !== run) return;
      if (shown.size) return; // a later page failed: keep what's there
      note(/API key|TMDB 401/.test(e.message) ? 'Movies by service need a TMDB API key: add one in the extension\'s settings (right-click its icon → Options).'
        : /context invalidated/.test(e.message) ? 'The extension was updated. Refresh this page.' : `Couldn't load ${service.name} ${noun}. Try again later.`);
    } finally { if (my === run) loading = false; }
  }
  if (first) { add(first.cards); label(); focusFirst(grid); } else reload();
  // Infinite scroll: fetch the next page when focus reaches the last two rows.
  grid.addEventListener('focusin', (e) => { const i = [...grid.children].indexOf(e.target.closest('.jf-card')); if (i >= grid.children.length - 14) more(); });
}

// ---- Search ------------------------------------------------------------------------------------------------------
const LETTERS = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
export function searchView(app) {
  const initial = decodeURIComponent(location.pathname.replace(/^\/search\/?/, '')).replace(/^\*$/, '');
  const input = h('input', { class: 'jf-search__input', type: 'text', placeholder: 'Search', value: initial, 'aria-label': 'Search', autocomplete: 'off', spellcheck: 'false' });
  const results = h('div', { class: 'jf-search__results' });
  const keys = h('div', { class: 'jf-keys' },
    h('div', { class: 'jf-keys__row' }, LETTERS.map((l) => h('button', { class: 'jf-key', 'aria-label': l === ' ' ? 'Space' : l, onclick: () => type(l) }, l === ' ' ? '␣' : l)),
      h('button', { class: 'jf-key', 'aria-label': 'Delete', onclick: () => { input.value = input.value.slice(0, -1); changed(); } }, icon('backspace'))),
    h('div', { class: 'jf-keys__row' }, '0123456789'.split('').map((d) => h('button', { class: 'jf-key', onclick: () => type(d) }, d))));
  const main = h('main', { class: 'jf-main jf-search' }, h('div', { class: 'jf-search__bar' }, icon('search', 'jf-search__icon'), input), keys, results);
  railLayout(app, 'search', main);

  function type(ch) { input.value += ch.toLowerCase(); changed(); }
  let timer;
  let token = 0;
  function changed() { clearTimeout(timer); timer = setTimeout(run, 450); }
  async function run() {
    const q = input.value.trim();
    history.replaceState(null, '', `/search/${encodeURIComponent(q)}`);
    const my = ++token;
    if (!q) return suggestions();
    results.replaceChildren(h('p', { class: 'jf-empty' }, 'Searching…'));
    const show = (r) => {
      if (my !== token) return;
      const shows = r.cards.filter((c) => c.type === 'tv').map(posterCard);
      const movies = r.cards.filter((c) => c.type === 'movie').map(posterCard);
      const had = results.contains(document.activeElement);
      results.replaceChildren(
        shows.length ? section('Shows', shows) : '',
        movies.length ? section('Movies', movies) : '',
        !shows.length && !movies.length ? h('p', { class: 'jf-empty' }, 'No results.') : '');
      if (had) results.querySelector('.jf-card')?.focus({ preventScroll: true });
    };
    try {
      show(await search(q, 1, show)); // cached results at once, redrawn if the site's answer changed
    } catch (e) {
      if (my === token) results.replaceChildren(h('p', { class: 'jf-empty' }, 'Search failed. Try again.'));
    }
  }
  // Like Jellyfin's search page: a list of titles you know (here: recently cached shows/movies and favourites).
  function suggestions() {
    const meta = metaCache.all();
    const picks = Object.entries(meta).filter(([, m]) => m.title).sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0)).slice(0, 14);
    results.replaceChildren(h('h2', { class: 'jf-section__title jf-center' }, 'Suggestions'),
      h('div', { class: 'jf-suggestions' }, picks.map(([pid, m]) => h('a', { class: 'jf-suggestion', href: hrefOf(m.type, pid, m) }, m.title))));
  }
  input.addEventListener('input', changed);
  if (initial) run(); else suggestions();
  setTimeout(() => input.focus(), 0);
}

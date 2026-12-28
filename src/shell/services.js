// Streaming services: tiles on Home and a page each (/home#service-{id}, …-movies).
// `networks` are the names tried in the site's "@network: x" search; results are merged, so a name it doesn't know is harmless.
// Movies: extension only. They come from TMDB through it (ext/movies.js, same ids), which the site's CSP blocks on the TV; TMDB has no movie service for FOX.
export const SERVICES = [
  { id: 'netflix', name: 'Netflix', color: '#000', networks: ['Netflix'] },
  { id: 'apple', name: 'Apple TV', color: '#1c1c1e', networks: ['Apple TV+', 'Apple TV'] },
  { id: 'disney', name: 'Disney+', color: '#113ccf', networks: ['Disney+'] },
  { id: 'hbo', name: 'HBO Max', color: '#5822b4', networks: ['HBO', 'HBO Max'] },
  { id: 'prime', name: 'Prime Video', color: '#00648c', networks: ['Prime Video', 'Amazon'] },
  { id: 'hulu', name: 'Hulu', color: '#0b1f17', networks: ['Hulu'] },
  { id: 'fox', name: 'FOX', color: '#1f4e9c', networks: ['FOX'], noMovies: true },
  { id: 'paramount', name: 'Paramount+', color: '#0050d8', networks: ['Paramount+'] },
  { id: 'peacock', name: 'Peacock', color: '#000', networks: ['Peacock'] },
  { id: 'starz', name: 'STARZ', color: '#000', networks: ['Starz', 'STARZ'] },
];

// Where a title is, for its screen: the service whose own show it is (the site's network name), then TMDB's (art.js `on`).
export function titleServices(network, on = []) {
  const own = network && SERVICES.find((s) => s.networks.some((n) => network === n || network.startsWith(`${n} with `)));
  const rest = on.map((o) => (o.id ? SERVICES.find((s) => s.id === o.id) : o)).filter((s) => s && s !== own);
  return [own, ...rest].filter(Boolean).slice(0, 4);
}

// '#service-netflix' → { service, kind: 'tv' }, '#service-netflix-movies' → { service, kind: 'movies' }, else null.
export function serviceFromHash(hash) {
  const [, id, movies] = /^#service-([a-z]+)(-movies)?$/.exec(hash) || [];
  const service = SERVICES.find((s) => s.id === id);
  return service && !(movies && service.noMovies) ? { service, kind: movies ? 'movies' : 'tv' } : null;
}

// The site's card for a TMDB title: same poster file (the site uses TMDB's), else same title within a year.
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
export function pickTitle(cards, m, type = 'movie') {
  const titles = cards.filter((c) => c.type === type);
  const same = titles.filter((c) => norm(m.title) && norm(c.title) === norm(m.title));
  return titles.find((c) => m.poster && c.poster === m.poster) || same.find((c) => c.year === m.year)
    || same.find((c) => c.year && m.year && Math.abs(c.year - m.year) === 1) || null;
}

// One page of results per network name → one page: shows only, each once, names' results interleaved so none is buried.
export function mergePages(pages) {
  const seen = new Set();
  const cards = [];
  for (let i = 0; i < Math.max(0, ...pages.map((p) => p.cards.length)); i++) {
    for (const { cards: list } of pages) {
      const c = list[i];
      if (c && c.type === 'tv' && !seen.has(c.pid)) { seen.add(c.pid); cards.push(c); }
    }
  }
  return { cards, lastPage: Math.max(1, ...pages.map((p) => p.lastPage)) };
}

// Streaming service logos (official wordmarks from TMDB's network images, reduced to plain shapes), inlined in the bundle:
// the site's CSP may block images from elsewhere. They're the services' trademarks, used here only to identify them.
import netflix from './logos/netflix.svg';
import apple from './logos/apple.svg';
import disney from './logos/disney.svg';
import hbo from './logos/hbo.svg';
import prime from './logos/prime.svg';
import hulu from './logos/hulu.svg';
import fox from './logos/fox.svg';
import paramount from './logos/paramount.svg';
import peacock from './logos/peacock.svg';
import starz from './logos/starz.svg';

const LOGOS = { netflix, apple, disney, hbo, prime, hulu, fox, paramount, peacock, starz };

export function logo(id) {
  const svg = document.importNode(new DOMParser().parseFromString(LOGOS[id], 'image/svg+xml').documentElement, true);
  svg.setAttribute('aria-hidden', 'true'); // the tile has the name
  return svg;
}

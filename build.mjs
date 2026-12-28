// Bundles the TizenBrew module into dist/main.js for Tizen 5.5's web engine (~Chrome 69).
import { build, transform } from 'esbuild';
import { readFile, copyFile, mkdir } from 'node:fs/promises';

const TARGET = 'chrome69';

// content/player.js is injected as an inline <script> once the site's playNext() exists, so it's embedded as text.
const player = await transform(await readFile(new URL('../ext/content/player.js', import.meta.url), 'utf8'), { target: TARGET, minify: true });

await build({
  entryPoints: [new URL('src/main.js', import.meta.url).pathname],
  outfile: new URL('dist/main.js', import.meta.url).pathname,
  bundle: true,
  format: 'iife',
  target: TARGET,
  loader: { '.css': 'text', '.svg': 'text', '.png': 'dataurl', '.woff2': 'binary' },
  define: { PLAYER_SRC: JSON.stringify(player.code), VERSION: JSON.stringify(JSON.parse(await readFile(new URL('package.json', import.meta.url), 'utf8')).version) },
  legalComments: 'none',
  banner: { js: '/* Includes Google Sans, Copyright 2025 The Google Sans Project Authors (https://github.com/googlefonts/googlesans), SIL Open Font License 1.1: https://openfontlicense.org */' },
});
// The browser extension (ext/) ships its own copy so ext/ is self-contained for loading unpacked and packaging.
await mkdir(new URL('../ext/tv/', import.meta.url), { recursive: true });
await copyFile(new URL('dist/main.js', import.meta.url), new URL('../ext/tv/main.js', import.meta.url));
console.log('built dist/main.js (+ ext/tv/main.js)');

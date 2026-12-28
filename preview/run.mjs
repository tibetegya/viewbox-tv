// npm run preview: the TV app in a Chrome window, from its start screen: type the site's address, sign in, watch.
// npm run preview:sample: straight to a made-up site (site.mjs) that needs no account.
// Both are driven by the app's real background service (wgt/service.js), so code sign-in and casting work as on the TV.
// Keys: arrows, Enter = OK (hold it for the card menu), Esc = Back, R = the red button, P = Play/Pause.
import { build } from 'esbuild';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import CDP from 'chrome-remote-interface';
import { picture, startSite } from './site.mjs';

const here = (p) => new URL(p, import.meta.url).pathname;
const SITE = Number(process.env.SITE_PORT || 4173);
const DEBUG = Number(process.env.DEBUG_PORT || 9333);
const SAMPLE = process.argv.includes('--sample');
const HEADLESS = !!process.env.HEADLESS;
const CHROME = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && existsSync(p));
if (!CHROME) { console.error('Google Chrome wasn\'t found. Set CHROME=/path/to/chrome.'); process.exit(1); }

const dir = process.env.PREVIEW_DIR || join(tmpdir(), SAMPLE ? 'viewbox-preview' : 'viewbox-preview-site'); // the pretend TV's storage, kept between runs (--fresh wipes it)
if (process.argv.includes('--fresh')) await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
process.env.VIEWBOX_DATA = join(dir, 'data');

const { version, viewboxService } = JSON.parse(await readFile(here('../package.json'), 'utf8'));
const service = join(dir, 'service.cjs');
await build({
  entryPoints: [here('../wgt/service.js')], outfile: service, bundle: true, platform: 'node', format: 'cjs', logLevel: 'error',
  external: ['bufferutil', 'utf-8-validate'],
  define: { MODULE_SRC: JSON.stringify(await readFile(here('../dist/main.js'), 'utf8')), BUNDLE_VERSION: JSON.stringify(version), SERVICE_VERSION: String(viewboxService), DIAG: String(!!process.env.DIAG) },
});
// The app's own first page, at the same path as in the .wgt: the interface turns it into the start screen (src/launcher.js).
const startLauncher = () => new Promise((resolve, reject) => {
  createServer(async (req, res) => {
    const icon = req.url === '/icon.png';
    if (!icon && req.url !== '/index.html') { res.writeHead(404); return res.end(); }
    const body = await readFile(here(icon ? '../viewbox-logo.png' : '../wgt/index.html'));
    res.writeHead(200, { 'Content-Type': icon ? 'image/png' : 'text/html; charset=utf-8' });
    return res.end(body);
  }).once('error', reject).listen(SITE, '127.0.0.1', resolve);
});
try { await (SAMPLE ? startSite(SITE) : startLauncher()); } catch (e) { console.error(`Port ${SITE} is in use: is another preview running?`); process.exit(1); }

const chrome = spawn(CHROME, [
  `--app=http://localhost:${SITE}/${SAMPLE ? 'home' : 'index.html'}`, `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${join(dir, 'chrome')}`, '--window-size=1280,752',
  '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--disable-features=Translate', ...(HEADLESS ? ['--headless=new'] : []),
], { stdio: 'ignore' });
const quit = () => { chrome.kill(); process.exit(0); };
chrome.on('exit', () => process.exit(0));
process.on('SIGINT', quit);
process.on('SIGTERM', quit);

let page;
for (let i = 0; !page; i++) {
  try { page = await CDP({ host: '127.0.0.1', port: DEBUG, local: true }); } catch (e) { if (i > 40) { console.error('Chrome didn\'t start.'); quit(); } await new Promise((r) => setTimeout(r, 250)); }
}
// The TV's 1920×1080 screen, scaled to the window; it follows when the window is resized.
const fit = async () => {
  const { windowId } = await page.Browser.getWindowForTarget();
  const { bounds } = await page.Browser.getWindowBounds({ windowId });
  const scale = HEADLESS ? 1 : Math.min(bounds.width / 1920, (bounds.height - 32) / 1080);
  if (scale === fit.last) return;
  fit.last = scale;
  await page.Emulation.setDeviceMetricsOverride({ width: 1920, height: 1080, deviceScaleFactor: 0, mobile: false, scale });
};
await fit().catch((e) => console.warn('Couldn\'t scale the window:', e.message));
setInterval(() => fit().catch(() => {}), 1000);
// Pictures: drawn here instead of loaded from the real image server.
page.on('event', ({ method, params }) => {
  if (method !== 'Fetch.requestPaused') return;
  page.send('Fetch.fulfillRequest', { requestId: params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'image/svg+xml' }], body: Buffer.from(picture(params.request.url)).toString('base64') }, () => {});
});
if (SAMPLE) page.send('Fetch.enable', { patterns: [{ urlPattern: 'https://img.xcdn.to/*' }] }, () => {});
// Letters for the remote's extra buttons (not while typing).
await page.Page.addScriptToEvaluateOnNewDocument({ source: `addEventListener('keydown', (e) => {
  const code = { r: 403, p: 10252 }[e.key];
  if (!code || e.metaKey || e.ctrlKey || e.target.matches?.('input, textarea')) return;
  e.stopImmediatePropagation();
  window.dispatchEvent(Object.defineProperty(new KeyboardEvent('keydown', { bubbles: true, cancelable: true }), 'keyCode', { value: code }));
}, true);` });

// Everything the app logs is also kept in a file, for looking into problems afterwards.
const logFile = join(dir, 'log.txt');
await writeFile(logFile, '');
const print = console.log;
console.log = (...a) => { print(...a); appendFile(logFile, `${a.join(' ')}\n`).catch(() => {}); };
globalThis.tizen = {}; // only used to relaunch the app on a real TV
createRequire(import.meta.url)(service).attach(DEBUG, '127.0.0.1', 1);
console.log(`Viewbox TV ${version} preview. Arrows, Enter = OK (hold for the menu), Esc = Back, P = Play/Pause, R = red button. Close the window to stop.
${SAMPLE ? '' : 'Type the site\'s address on the start screen. It\'s remembered, like your sign-in; add -- --fresh to start over. If the site shows a check, complete it with the mouse.\n'}Sign in: Settings → Sign in with your laptop or phone, then open the address it shows in another browser window.
Cast: Settings → Casting → Connect a laptop. In viewbox-ext's settings use the address 127.0.0.1 and the code.`);

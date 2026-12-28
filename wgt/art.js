// SPDX-License-Identifier: GPL-3.0-only
// Title artwork from TMDB, fetched here because the site's CSP blocks the page from doing it. The viewer's own
// TMDB key (Settings) stays in this service's folder; the page can set it but never read it.
import { titleArt } from '../../ext/art.js';
import { tmdb } from '../../ext/tmdb.js';
import { DIR } from './updater.js';

const fs = require('fs');
const https = require('https');
const file = `${DIR}/tmdb.json`;

// The TV's Node has no fetch: just what ext/tmdb.js uses of it.
if (typeof fetch !== 'function') {
  global.fetch = (url, { headers = {} } = {}) => new Promise((resolve, reject) => {
    https.get(String(url), { headers, timeout: 15000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (d) => { body += d; });
      res.on('end', () => resolve({ ok: res.statusCode === 200, status: res.statusCode, json: () => Promise.resolve().then(() => JSON.parse(body)) }));
    }).on('error', reject).on('timeout', function onTimeout() { this.destroy(new Error('timeout')); });
  });
}

const key = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')).key; } catch (e) { return ''; } };
export const hasKey = () => !!key();
export async function setKey(raw) {
  const k = String(raw || '').trim();
  if (k) await tmdb('/configuration', {}, k).catch((e) => { throw new Error(/ 401 /.test(e.message) ? 'TMDB doesn\'t know this key.' : `Couldn't check the key (${e.message}).`); });
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ key: k }), { mode: 0o600 });
}
export async function art(req) {
  if (!hasKey()) throw new Error('No TMDB API key set');
  return titleArt(req, key());
}

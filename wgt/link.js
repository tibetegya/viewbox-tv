// SPDX-License-Identifier: GPL-3.0-only
// Casting: takes commands from a laptop running viewbox-ext, on the home network (protocol: ext/link-crypto.js).
// The port is open only while a laptop is connected or the TV is showing a code.
import { LINK_PORT, linkKey, open, randomCode, seal } from '../../ext/link-crypto.js';

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const crypto = require('crypto').webcrypto; // Node 15+ (2020 TVs have 16)

const CODE_MS = 5 * 60000;
const MAX_LAPTOPS = 5;

// run(message): do it on the TV's page → { ok, … }. onLinked(): a laptop just connected.
export function createLink({ file, run, onLinked, log, codeMs = CODE_MS }) {
  let laptops = []; // [{ key, n: highest message number seen }]
  try { laptops = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) {}
  const save = () => {
    try { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(laptops), { mode: 0o600 }); } catch (e) { log(`link: can't save (${e.message})`); }
  };
  let pending = null; // { key, n, timer } while a code is on screen
  let server = null;

  async function answer(body) {
    if (pending) log('link: message'); // (before decoding it: that step once ended the service)
    let from = null;
    let msg = null;
    for (const l of [pending, ...laptops].filter(Boolean)) {
      try { msg = await open(crypto, l.key, 'req', JSON.parse(body)); from = l; break; } catch (e) {}
    }
    if (pending) log(`link: ${msg ? msg.cmd : 'refused'}`);
    if (!msg || !(msg.n > from.n)) return null;
    from.n = msg.n;
    if (from === pending) {
      clearTimeout(pending.timer);
      pending = null;
      laptops = [...laptops, { key: from.key, n: from.n }].slice(-MAX_LAPTOPS);
      log('link: laptop connected');
      onLinked();
    }
    if (msg.cmd !== 'status') save(); // (the popup asks for the status every few seconds; repeating one does nothing)
    let res;
    try { res = msg.cmd === 'ping' ? { ok: true } : await run(msg); } catch (e) { res = { ok: false, error: e.message }; }
    return seal(crypto, from.key, 'res', { ...res, n: msg.n });
  }

  function onRequest(req, res) {
    const end = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(body || ''); };
    if (req.method !== 'POST' || req.url !== '/link') return end(404);
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { body += d; if (body.length > 10000) req.destroy(); });
    req.on('end', () => answer(body).then((r) => (r ? end(200, JSON.stringify(r)) : end(403)), () => end(500)));
  }

  // Open the port when it's needed, close it when it isn't.
  const update = () => new Promise((resolve, reject) => {
    const need = !!pending || laptops.length > 0;
    if (need && !server) {
      server = http.createServer(onRequest);
      server.once('error', (e) => { server = null; log(`link: ${e.message}`); reject(e); });
      server.listen(LINK_PORT, '0.0.0.0', () => { log(`link: listening on ${LINK_PORT}`); resolve(); });
      return;
    }
    if (!need && server) { server.close(); server = null; log('link: closed'); }
    resolve();
  });

  const stop = () => { if (pending) { clearTimeout(pending.timer); pending = null; } return update(); };
  if (crypto && laptops.length) update().catch(() => {});

  return {
    async start() {
      if (!crypto) throw new Error('This TV is too old for casting.');
      await stop();
      const code = randomCode(crypto);
      pending = { key: await linkKey(crypto, code), n: 0, timer: setTimeout(stop, codeMs) };
      try { await update(); } catch (e) { await stop().catch(() => {}); throw new Error('Couldn\'t open the casting port on this TV.'); }
      return { code, address: address() };
    },
    stop,
    forget() { laptops = []; save(); return update(); },
    count: () => laptops.length,
  };
}

function address() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) => list.filter((a) => !a.internal && (a.family === 'IPv4' || a.family === 4)).map((a) => ({ name, ip: a.address })));
  return (all.find((a) => /^(eth|wlan|en)/.test(a.name)) || all[0] || { ip: '' }).ip;
}

// A made-up streaming site with just the markup and requests the TV interface uses (PRD Appendix A), for previewing it
// without the real one. Nothing here talks to the internet.
import http from 'node:http';

const T = (pid, type, title, year, extra = {}) => ({ pid: String(pid), type, title, year: String(year), slug: title.toLowerCase().replace(/[^a-z0-9]+/g, '-'), poster: `p${pid}.jpg`, backdrop: `b${pid}.jpg`, ...extra });
const SHOWS = ['Harbour Lights', 'The Long Orbit', 'Night Desk', 'Salt & Cedar', 'Paper Kingdom', 'Second Sunrise', 'The Cartographer', 'Low Tide', 'Glasshouse', 'North of Nowhere', 'The Understudy', 'Copper Creek'].map((t, i) => T(101 + i, 'tv', t, 2015 + i));
const MOVIES = ['The Last Ferry', 'Ember Season', 'Quiet Machines', 'A Map of Rain', 'The Orchard Job', 'Velvet Static', 'Half a Moon', 'Borrowed Time', 'Midnight Allotment', 'The Glass Diver', 'Two Weeks in June', 'Signal Fires'].map((t, i) => T(201 + i, 'movie', t, 2014 + i, { cam: i % 4 === 1 }));
const ALL = [...SHOWS, ...MOVIES];
const TRAILER = 'aqz-KE-bpKQ'; // Big Buck Bunny (Creative Commons)
const SEASONS = 2;
const EPISODES = 8;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const href = (t) => `/watch/${t.type}/${t.pid}/${t.slug}`;

const card = (t) => `<div class="cflip" data-href="${href(t)}"><img class="card-img-top" alt="${esc(t.title)}" src="https://img.xcdn.to/t/p/w342/${t.poster}">
  <div class="card-badge top">${t.cam ? '<i class="fa fa-video-camera"></i>' : ''}<span class="badge">${t.year}</span></div><div class="card-badge bottom"><span class="badge">7.${t.pid % 10}</span></div></div>`;
const slide = (t) => `<div class="carousel-item" style="background:url(https://img.xcdn.to/t/p/original/${t.backdrop})"><div class="carousel-caption-container" data-href="${href(t)}">
  <div class="font-weight-normal">${esc(t.title)}</div><div class="t14"><div>${t.year} TV-14</div> Rated: 7.${t.pid % 10}</div><div class="t16">A sample title for trying out Viewbox TV. ${esc(t.title)} isn't a real production.</div></div></div>`;

// The parts of the site's main.min.js the interface calls: sync, playVid/playNext, and JW Player's API over a <video>.
function siteScript() {
  window.hqsSync = { api: location.origin };
  window.hqsSyncJoin = (code) => setTimeout(() => localStorage.setItem('hqs.code', code), 300);
  window.hqsSyncNow = (done) => { localStorage.setItem('bm:t:103', `${Math.floor(Date.now() / 1000)}|`); localStorage.setItem('bm:m:203', `${Math.floor(Date.now() / 1000)}|`); setTimeout(done, 200); };
  window.$ = { ajax: (o) => fetch(o.url, { method: o.type }).then(async (r) => (r.ok ? o.success(await r.json()) : o.error({ status: r.status })), () => o.error({ status: 0 })) };
  const box = document.querySelector('.player');
  if (!box) return;
  const video = document.querySelector('video');
  let controls = true;
  let captions = 0;
  let quality = 0;
  const api = {
    getState: () => (video.ended ? 'complete' : video.paused ? (video.currentTime ? 'paused' : 'idle') : 'playing'),
    play: () => video.play(), pause: () => video.pause(),
    getPosition: () => video.currentTime, getDuration: () => video.duration || 0, seek: (t) => { video.currentTime = t; },
    getMute: () => video.muted, setMute: (m) => { video.muted = m === undefined ? !video.muted : m; },
    getCaptionsList: () => [{ label: 'Off' }, { label: 'English' }], getCurrentCaptions: () => captions, setCurrentCaptions: (i) => { captions = i; },
    getQualityLevels: () => [{ label: 'Auto' }, { label: '1080p' }], getCurrentQuality: () => quality, setCurrentQuality: (i) => { quality = i; },
    getControls: () => controls, setControls: (c) => { controls = c; }, on: () => api, setup: () => api,
    getPlaylistItem: () => ({ tracks: [{ kind: 'captions', file: '/none.vtt' }, { kind: 'thumbnails', file: '/thumbs/sheet.vtt' }] }),
  };
  window.jwplayer = () => api;
  const [, , type, pid, slug, , s, , e] = location.pathname.split('/');
  const start = () => {
    box.classList.remove('hide');
    video.src = `/media/${window.key}.wav`;
    video.onloadedmetadata = () => { const at = Number((localStorage.getItem(`pos:${window.key}`) || '').split(':')[0]) - 5; if (at >= 60) video.currentTime = at; };
    video.play().catch(() => {});
  };
  let saved = -1;
  video.ontimeupdate = () => { const t = Math.floor(video.currentTime); if (t !== saved && video.duration) { saved = t; localStorage.setItem(`pos:${window.key}`, `${t}:${Math.floor(video.duration)}:${Math.round(Date.now() / 1000)}`); } };
  window.playVid = (_, id, season, episode) => { window.key = `${id}:${season}:${episode}`; history.pushState(null, '', `/watch/tv/${id}/${slug}/season/${season}/episode/${episode}`); start(); };
  window.playNext = () => { const [id, a, b] = window.key.split(':').map(Number); const next = document.querySelector(`tr.eplist[data-pes="${a}"][data-pep="${b + 1}"]`) ? [a, b + 1] : [a + 1, 1]; window.playVid('e', id, ...next); };
  if (type === 'movie') { window.key = pid; if (window.__fcAllowAutostart || location.hash === '#play') start(); } else if (s) { window.key = `${pid}:${s}:${e}`; start(); }
}

const page = (body, { signedIn, head = '', title = 'Sample site' }) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><meta name="csrf-token" content="preview">${head}</head>
<body style="background:#111;color:#eee;font-family:sans-serif"><nav><a href="/home">Home</a> <a href="/mylists/favorites">My lists</a> ${signedIn ? '<a href="/account">My Account</a>' : '<a href="/vipsignin">VIP Sign In</a>'}</nav>${body}<script>(${siteScript})()</script></body></html>`;

function titlePage(t, o) {
  let epid = SEASONS * EPISODES;
  const seasons = t.type === 'movie' ? '' : Array.from({ length: SEASONS }, (_, s) => `<section class="section-watch-season"><img class="watch-season-thumb" data-img="/s${t.pid}${s + 1}.jpg"><table>${Array.from({ length: EPISODES }, (__, e) => `<tr class="eplist" data-pes="${s + 1}" data-pep="${e + 1}" data-epid="${epid--}"><td><img class="watch-episode-thumb" data-img="/e${t.pid}${s + 1}${e + 1}.jpg"><span class="epTitle">Chapter ${s * EPISODES + e + 1}</span><span class="hidden-md-up">0${s + 1}/${10 + e}/25</span></td></tr>`).join('')}</table></section>`).join('');
  const head = `<meta property="og:title" content="Watch all Episodes of ${esc(t.title)} (${t.year})"><meta property="og:url" content="${href(t)}"><meta property="og:image" content="https://img.xcdn.to/t/p/w342/${t.poster}"><style>.bg{background:url("https://img.xcdn.to/t/p/w1280/${t.backdrop}")}</style>`;
  return page(`<div class="player hide" style="position:fixed;inset:0;background:#000 center/cover url(https://img.xcdn.to/t/p/w1280/${t.backdrop})"><div id="player" class="jwplayer" style="width:100%;height:100%"><video style="width:100%;height:100%"></video></div></div>
  <section class="section-watch-overview"><h1 class="watch-header">${esc(t.title)}<small> (${t.year})</small></h1><img data-img="/${t.poster}"><div class="moreless-content">A sample title for trying out Viewbox TV: details, seasons, playback and casting all work, with a silent ten-minute clip as the video.</div>
  <span class="badge" title="Rated">7.${t.pid % 10}</span><span class="badge" title="US Content Rating">TV-14</span><a class="show link" data-type="genre">Drama</a><a class="show link" data-type="network">Netflix</a><i class="favorite fa fa-heart-o" data-pid="${t.pid}" onclick="this.classList.toggle('fa-heart-o')"></i><a data-ytlink="${TRAILER}"></a></section>
  ${seasons}${process.env.SIMILAR === 'none' ? '' : `<section class="${process.env.SIMILAR === 'renamed' ? 'x' : 'section-watch-recomm'}">${ALL.filter((x) => x.type === t.type && x !== t).slice(0, 8).map(card).join('')}</section>`}`, { ...o, head, title: `${t.title} (${t.year})` });
}

// Pictures (img.xcdn.to in the interface; run.mjs answers those requests with this instead).
export function picture(url) {
  const [, size, kind, id] = /\/t\/p\/([^/]+)\/([a-z])(\d+)/.exec(url) || [];
  const t = ALL.find((x) => String(id || '').startsWith(x.pid));
  const wide = kind === 'b' || kind === 'e';
  const [w, h] = wide ? [1280, 720] : [342, 513];
  const hue = (Number(id || 0) * 47) % 360;
  const words = size === 'original' || kind === 'b' ? [] : (t ? t.title : 'Sample').split(' ');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="hsl(${hue} 45% 42%)"/><stop offset="1" stop-color="hsl(${(hue + 50) % 360} 55% 14%)"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/><circle cx="${w * 0.72}" cy="${h * 0.3}" r="${h * 0.16}" fill="#fff" opacity=".13"/>${words.map((x, i) => `<text x="28" y="${h - 40 - (words.length - 1 - i) * 50}" fill="#fff" font-family="Helvetica,Arial" font-weight="700" font-size="42">${esc(x)}</text>`).join('')}</svg>`;
}

// Ten silent minutes as the "video": 8-bit mono WAV, 1 kHz... browsers want at least 3 kHz.
const RATE = 3000;
const SECONDS = 600;
const wav = (() => {
  const n = RATE * SECONDS;
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
})();

// HOME_PAGE=full: what the real site sends signed-out visitors, whatever they ask for, when it's busy. It also resets the address.
const FULL = `<div id="content"><span>We're Sorry...</span><div>...all our servers are full right now.</div><div>Except for VIPs, we cannot accept additional users at the moment.</div></div><script>history.replaceState(null, null, '/')</script>`;
// HOME_PAGE=empty|alert|dialog|frame: a home page without titles; the others also try to take the remote's keys away.
const BROKEN_HOME = {
  empty: '<p>Nothing here.</p>',
  alert: '<script>setTimeout(() => alert("Notice"), 2500)</script>',
  dialog: '<dialog id="d"><p>Notice</p></dialog><script>setTimeout(() => d.showModal(), 2500)</script>',
  frame: '<iframe id="f" src="/pair/123456" style="position:fixed;top:0;width:300px;height:200px"></iframe><script>setInterval(() => f.focus(), 2500)</script>',
};

export function startSite(port) {
  let staleSeen = 0;
  let staleRefused = 0;
  const pairs = new Map(); // code → approved?
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const path = decodeURIComponent(url.pathname);
    const o = { signedIn: /(^|; )vip=1/.test(req.headers.cookie || '') };
    const send = (code, type, body, extra = {}) => { res.writeHead(code, { 'Content-Type': type, ...extra }); res.end(body); };
    const html = (body) => send(200, 'text/html; charset=utf-8', body);
    const json = (v, extra) => send(200, 'application/json', JSON.stringify(v), extra);
    const list = (cards) => html(`<div id="content">${cards.map(card).join('')}</div>`);
    const signIn = { 'Set-Cookie': 'vip=1; Path=/; HttpOnly' };
    let body = '';
    for await (const d of req) body += d;
    const data = () => { try { return JSON.parse(body); } catch { return {}; } };

    if (process.env.HOME_PAGE === 'full') { if (!o.signedIn && req.method === 'GET') return html(page(FULL, o)); } else if (process.env.HOME_PAGE && (path === '/' || path === '/home')) return html(page(BROKEN_HOME[process.env.HOME_PAGE], o)); // trying out a site that misbehaves
    if (path === '/' || path === '/home') return html(page(`<div class="carousel">${[SHOWS[1], MOVIES[2], SHOWS[4], MOVIES[5]].map(slide).join('')}</div>${[['E', [...SHOWS.slice(3, 8), ...MOVIES.slice(0, 5)]], ['R', [...MOVIES.slice(5), ...SHOWS.slice(0, 3)]], ['T', SHOWS], ['M', MOVIES]].map(([k, c]) => `<div class="contentList${k}">${c.map(card).join('')}</div>`).join('')}`, o));
    const watch = /^\/watch\/(tv|movie)\/(\d+)/.exec(path);
    const title = watch && ALL.find((t) => t.pid === watch[2] && t.type === watch[1]);
    if (title) return html(titlePage(title, o));
    if (path.startsWith('/show/')) { const c = path.includes('movies') ? MOVIES : SHOWS; return url.searchParams.has('ajax') ? list(c) : html(page(`<div id="content">${c.map(card).join('')}</div>`, o)); }
    if (path.startsWith('/search')) {
      const q = path.replace(/^\/search\/?/, '').toLowerCase();
      if (!url.searchParams.has('ajax')) return html(page('', o));
      return list(q.startsWith('@network') ? SHOWS.filter((t, i) => (i + q.length) % 3 === 0) : ALL.filter((t) => t.title.toLowerCase().includes(q)));
    }
    if (path.startsWith('/mylists/')) return html(page('', o));
    // Timeline pictures: one every 10 s on a 10 × 6 sheet, each with its time on it.
    if (path === '/thumbs/sheet.vtt') { const t = (s) => `00:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}.000`; return send(200, 'text/vtt', `WEBVTT\n\n${Array.from({ length: 60 }, (_, i) => `${t(i * 10)} --> ${t(i * 10 + 10)}\nsheet.svg#xywh=${(i % 10) * 160},${Math.floor(i / 10) * 90},160,90\n`).join('\n')}`); }
    if (path === '/thumbs/sheet.svg') return send(200, 'image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="540" font-family="sans-serif" font-size="30" fill="#fff" text-anchor="middle">${Array.from({ length: 60 }, (_, i) => `<rect x="${(i % 10) * 160}" y="${Math.floor(i / 10) * 90}" width="160" height="90" fill="hsl(${i * 25} 45% 35%)"/><text x="${(i % 10) * 160 + 80}" y="${Math.floor(i / 10) * 90 + 55}">${Math.floor(i / 6)}:${i % 6}0</text>`).join('')}</svg>`);
    if (path.startsWith('/media/')) {
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || '');
      const from = m ? Number(m[1]) : 0;
      const to = m && m[2] ? Math.min(Number(m[2]), wav.length - 1) : wav.length - 1;
      return send(m ? 206 : 200, 'audio/wav', wav.subarray(from, to + 1), { 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(m ? { 'Content-Range': `bytes ${from}-${to}/${wav.length}` } : {}) });
    }
    // SIGNIN=stale|check|forget: a token that's out of date, a Cloudflare check, a sign-in that isn't kept.
    const token = (staleSeen += path === '/home' ? 1 : 0);
    if (req.method === 'POST' && process.env.SIGNIN === 'check') return send(403, 'text/html', 'check', { 'cf-mitigated': 'challenge' });
    if (req.method === 'POST' && process.env.SIGNIN === 'stale' && !path.endsWith('approve') && staleRefused !== token) { staleRefused = token + 1; return send(403, 'text/plain', 'token'); }
    if (process.env.SIGNIN === 'forget') delete signIn['Set-Cookie'];
    // Signing in: any email and password works; or approve a code at /pair/CODE in another browser.
    if (path === '/ajax/viplogin') return data().uname ? json({}, signIn) : json({}, { 'Set-Cookie': 'vip=; Path=/; Max-Age=0' });
    if (path === '/ajax/pair/new') { const code = String(Math.floor(100000 + Math.random() * 900000)); pairs.set(code, false); setTimeout(() => pairs.delete(code), 180000); return json({ code, url: `${url.origin}/pair/${code}` }); }
    if (path === '/ajax/pair/poll') { const { code } = data(); return pairs.has(code) ? (pairs.get(code) ? json({ state: 'done' }, signIn) : json({ state: 'pending' })) : json({ state: 'expired' }); }
    if (path === '/ajax/pair/approve') { const { code } = data(); if (!pairs.has(code)) return send(400, 'application/json', '{"error":"Unknown code"}'); pairs.set(code, true); return json({}); }
    if (path.startsWith('/pair/')) return html(`<!doctype html><title>Approve sign-in</title><body style="font:20px sans-serif;text-align:center;padding:80px"><h1>Sign in this TV?</h1><p>Code <b>${esc(path.slice(6))}</b></p><button id="ok" style="font-size:20px;padding:12px 24px">Approve</button><script>ok.onclick=async()=>{const r=await fetch('/ajax/pair/approve',{method:'POST',body:JSON.stringify({code:${JSON.stringify(path.slice(6).replace(/\W/g, ''))}})});document.body.textContent=r.ok?'Approved. Look at the TV.':'That code has expired.'}</script>`);
    if (path.startsWith('/api/code/exists/')) return json({ ok: true });
    if (path === '/api/code/create') return json({ code: `PREV-${Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X')}-X` });
    return send(404, 'text/plain', 'Not found');
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => resolve(server)); });
}

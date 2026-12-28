// Signing in: with email + password, or by approving a code on another device ("pairing", the site's own feature: the
// same requests as its pair box in main.min.js). With a code, no password is typed on or sent to the TV.
/* global qrcode */
import { h, toast } from './ui.js';
import { codeDialog } from './codedialog.js';

const POLL_MS = 2000; // as the site does
const MAX_CODES = 5; // a code lasts 3 minutes; stop asking for new ones after about 15

// Like the site's $.ajax calls, including the CSRF header its $.ajaxSetup adds to every POST.
const send = (path, body, token) => fetch(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRF-Token': token },
  body: JSON.stringify(body),
});
const tokenIn = (doc) => doc.querySelector('meta[name="csrf-token"]')?.content || '';
const isCheck = (r) => r.headers.get('cf-mitigated') === 'challenge'; // Cloudflare wants to see the visitor
async function post(path, body) {
  let r = await send(path, body, tokenIn(document));
  if (r.status === 403 && !isCheck(r)) { // the page's token may be out of date: once more with a new one
    const token = tokenIn(new DOMParser().parseFromString(await (await fetch(location.pathname)).text(), 'text/html'));
    if (token) { document.querySelector('meta[name="csrf-token"]')?.setAttribute('content', token); r = await send(path, body, token); }
  }
  if (!r.ok) console.warn(`[viewbox-tv] ${path}: HTTP ${r.status}${isCheck(r) ? ' (Cloudflare check)' : ''}`); // (ends up in the app's log)
  return r;
}
const refused = (r) => (isCheck(r) ? 'The site wants a security check first. Close this, reload, and complete it.' : `The site refused (error ${r.status}).`);

// Set just before the reload that follows a sign-in; then the page must come back signed in.
const SIGNING_KEY = 'fc-tv-signing-in';
export function reloadSignedIn() { try { sessionStorage.setItem(SIGNING_KEY, '1'); } catch (e) {} location.reload(); }
export function checkSignedIn(signedIn) {
  try { if (!sessionStorage.getItem(SIGNING_KEY)) return; sessionStorage.removeItem(SIGNING_KEY); } catch (e) { return; }
  console.warn(`[viewbox-tv] after sign-in: ${signedIn ? 'signed in' : 'NOT signed in'}`);
  if (!signedIn) toast('The site accepted the sign-in but didn’t keep it. Try once more.', 8000);
}

export async function signIn(email, password) {
  const r = await post('/ajax/viplogin', { uname: email, passw: password });
  const body = await r.text();
  if (r.status === 401) throw new Error(body.slice(0, 120) || 'Wrong email or password.');
  if (!r.ok) throw new Error(refused(r));
  if (/"status"\s*:\s*"expired"/.test(body)) throw new Error('Your VIP membership has expired.');
}

// What to do with an answer to "is it approved yet?" (HTTP status 0: no connection).
export function pairStep(status, state, expired) {
  if (status >= 400 && status < 500) return 'failed';
  if (status !== 200) return 'wait'; // a hiccup: ask again
  if (state === 'pending') return 'wait';
  if (state === 'done') return expired ? 'membership' : 'done';
  if (state === 'expired') return 'renew';
  return state === 'blocked' ? 'blocked' : 'failed';
}

// The site's own QR library, for scanning with a phone. The code and address work without it.
const loadQr = () => new Promise((resolve) => {
  if (window.qrcode) return resolve();
  document.head.appendChild(h('script', { src: '/assets/js/vendor/qrcode/qrcode.min.js', onload: resolve, onerror: resolve }));
});
function drawQr(box, url) {
  if (!window.qrcode) return;
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  box.innerHTML = qr.createImgTag(8, 16); // the library's own <img src="data:…">
}

export async function openPairing() {
  const url = h('b', {});
  const qr = h('div', { class: 'vb-code__qr' });
  const d = codeDialog('Sign in with your laptop or phone', [
    h('ol', { class: 'vb-code__steps' },
      h('li', {}, 'On a device that’s signed in to the site, open ', url),
      h('li', {}, 'Check that it shows this code, then approve it'),
      h('li', {}, 'If it says the servers are full, sign in there first (VIP Menu → VIP Sign In), then open the address again')),
  ], qr);
  const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
  for (let i = 0; i < MAX_CODES && d.isOpen(); i++) {
    d.say(i ? 'That code expired. Making a new one…' : 'Making a code…');
    let made;
    try {
      const r = await post('/ajax/pair/new', {});
      if (!r.ok) return d.say(`Couldn’t make a code. ${refused(r)}`);
      made = await r.json();
    } catch (e) { console.warn(`[viewbox-tv] pair/new: ${e.message}`); }
    if (!made || !made.code) return d.say('Couldn’t make a code: the site’s answer wasn’t understood. Close this and try again.');
    d.code(made.code);
    console.warn('[viewbox-tv] pairing: showing a code');
    url.textContent = String(made.url || '').replace(/^https?:\/\//, '');
    loadQr().then(() => { try { drawQr(qr, made.url); } catch (e) {} });
    d.say('Waiting for you to approve it. The code lasts 3 minutes.');
    let step = 'wait';
    let last = 0;
    while (step === 'wait') {
      await wait(POLL_MS);
      if (!d.isOpen()) return;
      let status = 0;
      let res = {};
      try { const r = await post('/ajax/pair/poll', { code: made.code }); status = r.status; res = await r.json(); } catch (e) { if (status === 200) status = 0; }
      step = pairStep(status, res.state, res.expired);
      last = status;
    }
    console.warn(`[viewbox-tv] pairing: ${step} (HTTP ${last})`);
    if (step === 'done') { d.say('Signed in. Loading…'); return reloadSignedIn(); }
    if (step === 'membership') return d.say('Signed in, but your VIP membership has expired.');
    if (step === 'blocked') return d.say('This account is blocked. Please contact the site’s support.');
    if (step === 'failed') return d.say(`This code can’t be used any more (error ${last}). Close this and try again.`);
  }
  d.say('No one approved the code. Close this and try again.');
}

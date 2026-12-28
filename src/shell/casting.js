// "Play on TV". On the TV (standalone app only): connect a laptop, and do what it asks; its commands arrive through the
// app's service (wgt/link.js), which calls window.__vbRemote. In the extension: hand a title over to the TV.
/* global jwplayer */
import { h, isSignedIn, toast } from './ui.js';
import { codeDialog } from './codedialog.js';
import { request, hostAvailable } from './updates.js';
import { currentTitle } from './osd.js';
import { loadProfiles, saveProfiles, addProfile, codeExists, formatCode, validCode, sameCode, switchTo } from './profiles.js';

// ---- extension side -----------------------------------------------------------------------------------------------

// title: { path, pos, dur } (ext/now-playing.js). Resolves true once the TV has it.
export function castToTv(title) {
  const id = `${Date.now()}-${Math.random()}`;
  toast('Sending to the TV…');
  return new Promise((resolve) => {
    const done = (text, ok) => { clearTimeout(timer); document.removeEventListener('vb-cast-result', on); toast(text, 4000); resolve(ok); };
    const on = (e) => {
      const { id: got, res } = JSON.parse(e.detail);
      if (got !== id) return;
      const error = res ? res.error : 'No answer from the extension.';
      done(!error ? 'Playing on the TV' : /context invalidated/.test(error) ? 'The extension was updated. Refresh this page.' : error, !error);
    };
    const timer = setTimeout(() => done('No answer from the extension. Refresh this page.', false), 25000);
    document.addEventListener('vb-cast-result', on);
    document.dispatchEvent(new CustomEvent('vb-cast', { detail: JSON.stringify({ id, ...title }) }));
  });
}

// ---- TV side ------------------------------------------------------------------------------------------------------

// A command to play → where to go and the watch position to store first; null if it isn't a title on the site.
export function playTarget({ path, pos, dur }) {
  const m = /^\/watch\/(?:movie\/(\d+)(?:\/[\w.~%-]+)?|tv\/(\d+)\/[\w.~%-]+(?:\/season\/(\d+)\/episode\/(\d+))?)$/.exec(String(path));
  if (!m) return null;
  const [, movie, show, s, e] = m;
  const key = movie || (s && `${show}:${s}:${e}`);
  const at = key && Number.isFinite(pos) && Number.isFinite(dur) && pos >= 0 && dur > pos;
  // The site's own format: it resumes from this when the video starts.
  return { path, movie: !!movie, pos: at ? [`pos:${key}`, `${Math.floor(pos)}:${Math.floor(dur)}:${Math.round(Date.now() / 1000)}`] : null };
}

const player = () => { try { const p = jwplayer('player'); return p && p.getState ? p : null; } catch (e) { return null; } };
const playing = () => document.documentElement.classList.contains('fc-playing');
const isShow = () => /^\/watch\/tv\//.test(location.pathname);

const COMMANDS = {
  play(msg) {
    const t = playTarget(msg);
    if (!t) throw new Error('That title can’t be played on the TV.');
    if (t.pos) localStorage.setItem(t.pos[0], t.pos[1]);
    setTimeout(() => { // after the answer has gone out
      if (t.movie && location.pathname === t.path) { location.hash = 'play'; location.reload(); } else location.assign(t.movie ? `${t.path}#play` : t.path);
    }, 200);
  },
  control({ action }) {
    const p = player();
    if (!p || !playing()) throw new Error('Nothing is playing on the TV.');
    const seek = (by) => p.seek(Math.max(0, Math.min(p.getDuration() - 1, p.getPosition() + by)));
    if (action === 'playpause') { if (p.getState() === 'playing') p.pause(); else p.play(); }
    else if (action === 'back') seek(-10);
    else if (action === 'forward') seek(30);
    else if (action === 'next' && isShow() && typeof window.playNext === 'function') window.playNext();
    else if (action === 'stop') document.dispatchEvent(new Event('fc-close-player'));
    else throw new Error('The TV doesn’t know that button.');
  },
  status() {
    const p = player();
    if (!p || !playing()) return { playing: false };
    return { playing: true, title: currentTitle(), paused: p.getState() === 'paused', pos: p.getPosition() || 0, dur: Number.isFinite(p.getDuration()) ? p.getDuration() : 0, next: isShow() };
  },
  // The laptop's sync code → a profile here: its favourites and watch history.
  async profile({ code }) {
    if (!validCode(formatCode(code))) throw new Error('That isn’t a sync code.');
    if (!isSignedIn()) throw new Error('Sign in on the TV first (Settings).');
    const list = loadProfiles();
    if (list.some((p) => sameCode(p.code, code))) return { message: 'The TV already has a profile with your sync code.' };
    if (!(await codeExists(code))) throw new Error('The site doesn’t know this sync code.');
    const all = addProfile(list, { name: list.length ? `Profile ${list.length + 1}` : 'Profile 1', code });
    saveProfiles(all);
    if (list.length) { toast('Profile added from your laptop', 5000); return { message: 'Added as a new profile on the TV.' }; }
    toast('Loading your lists…', 5000);
    switchTo(all[0]).then(() => location.assign('/home'), (e) => toast(e.message, 6000));
    return { message: 'Sent. The TV is loading your lists.' };
  },
};

export function startRemote() {
  if (!hostAvailable()) return;
  window.__vbRemote = async (msg) => {
    try {
      if (!Object.keys(COMMANDS).includes(msg.cmd)) throw new Error('Update Viewbox TV to use this.');
      return { ok: true, ...(await COMMANDS[msg.cmd](msg)) };
    } catch (e) { return { ok: false, error: e.message }; }
  };
}

async function connectLaptop(onDone) {
  const address = h('b', {}, '…');
  const d = codeDialog('Connect a laptop', [h('ol', { class: 'vb-code__steps' },
    h('li', {}, 'On your laptop, open the viewbox-ext settings and find “Play on TV”'),
    h('li', {}, 'Enter the TV address ', address, ' and this code'))]);
  const linked = () => { d.box.close(); toast('Laptop connected', 4000); onDone(); };
  window.addEventListener('vb-linked', linked);
  d.box.addEventListener('close', () => { window.removeEventListener('vb-linked', linked); request('link-stop').catch(() => {}); });
  try {
    const r = await request('link-start');
    if (!d.isOpen()) { request('link-stop').catch(() => {}); return; }
    d.code(r.code);
    address.textContent = r.address || 'shown in the TV’s network settings';
    d.say('Waiting for the laptop. The code lasts 5 minutes.');
    setTimeout(() => { if (d.isOpen()) d.say('This code has expired. Close this and try again.'); }, 5 * 60000);
  } catch (e) { d.say(needsReinstall(e) || e.message); }
}
const needsReinstall = (e) => (/unknown command/.test(e.message) ? 'Casting needs the newer Viewbox TV app: install the latest ViewboxTV.wgt.' : '');

export function castingSection() {
  const status = h('p', { class: 'jf-settings__status', role: 'status' });
  const connect = h('button', { class: 'jf-button', onclick: () => connectLaptop(draw) }, 'Connect a laptop');
  const forget = h('button', { class: 'jf-button', hidden: true, onclick: async () => {
    try { await request('link-forget'); toast('Laptops disconnected'); connect.focus(); draw(); } catch (e) { status.textContent = e.message; }
  } }, 'Disconnect all laptops');
  async function draw() {
    try {
      const { count } = await request('link-info');
      status.textContent = count ? `${count} laptop${count > 1 ? 's' : ''} can play titles here.` : 'Send what you’re watching from the browser to this TV.';
      forget.hidden = !count;
    } catch (e) { status.textContent = needsReinstall(e) || e.message; }
  }
  if (hostAvailable()) draw(); else status.textContent = 'Casting works in the standalone Viewbox TV app, not under TizenBrew.';
  return h('section', { class: 'jf-settings__section' }, h('h2', { class: 'jf-section__title' }, 'Casting'),
    hostAvailable() ? h('div', { class: 'jf-settings__form' }, status, connect, forget) : status);
}

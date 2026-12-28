// Settings (/home#settings): VIP sign-in, the list Sync Code, autoplay, and "About" details for troubleshooting.
// The site's own sign-in form and sync-code box live on pages the shell covers, so they're offered here instead.
/* global VERSION */
import { h, isSignedIn, toast } from './ui.js';
import { railLayout } from './sidebar.js';
import { isDesktop } from './desktop.js';
import { signIn, openPairing, reloadSignedIn } from './signin.js';
import { castingSection } from './casting.js';
import { installSection } from './install.js';
import { hostAvailable, request, checkNow, updateNow } from './updates.js';
import { loadProfiles, currentProfile, initialOf } from './profiles.js';

const SETTINGS_KEY = 'fc-tv-settings';

const field = (label, input) => h('label', { class: 'jf-field' }, h('span', { class: 'jf-field__label' }, label), input);

export function settingsView(app) {
  const main = h('main', { class: 'jf-main jf-settings' });
  railLayout(app, 'settings', main, 'Settings');

  // ---- Account
  const signedIn = isSignedIn();
  const email = h('input', { class: 'jf-input', type: 'email', autocomplete: 'username', placeholder: 'VIP email' });
  const password = h('input', { class: 'jf-input', type: 'password', autocomplete: 'current-password', placeholder: 'Password' });
  const accountMsg = h('p', { class: 'jf-settings__msg', role: 'status' });
  const signInBtn = h('button', { class: 'jf-button', onclick: async () => {
    if (!email.value.trim() || !password.value) { accountMsg.textContent = 'Enter your VIP email and password.'; return; }
    accountMsg.textContent = 'Signing in…';
    try { await signIn(email.value.trim(), password.value); accountMsg.textContent = 'Signed in.'; setTimeout(reloadSignedIn, 600); } catch (e) { accountMsg.textContent = e.message; }
  } }, 'Sign in');
  const pairBtn = !isDesktop() && h('button', { class: 'jf-button', onclick: () => openPairing() }, 'Sign in with your laptop or phone');
  const account = h('section', { class: 'jf-settings__section' },
    h('h2', { class: 'jf-section__title' }, 'Account'),
    signedIn
      ? h('p', { class: 'jf-settings__status' }, '✓ Signed in to your VIP account.')
      : h('div', { class: 'jf-settings__form' }, h('p', { class: 'jf-settings__status' }, 'Not signed in. Your lists need a VIP sign-in.'), pairBtn, pairBtn && h('p', { class: 'jf-settings__status' }, 'Or type it here:'), field('Email', email), field('Password', password), signInBtn, accountMsg));

  // ---- Profiles (each tied to a sync code: its favourites and watch history)
  const profiles = loadProfiles();
  const cur = currentProfile();
  const sync = h('section', { class: 'jf-settings__section' },
    h('h2', { class: 'jf-section__title' }, 'Profiles'),
    h('p', { class: 'jf-settings__status' }, profiles.length
      ? `${profiles.map((p) => p.name).join(', ')}${cur ? ` — watching as ${cur.name}` : ''}`
      : 'No profiles yet. Add one to keep your favourites and watch history (it\'s tied to a sync code).'),
    h('div', { class: 'jf-settings__form' },
      h('a', { class: 'jf-button', href: '/home#profiles-manage' }, profiles.length ? 'Manage profiles' : 'Add a profile'),
      cur && h('span', { class: 'jf-settings__avatar', style: { background: cur.color } }, initialOf(cur.name))));

  // ---- Playback
  const prefs = (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch (e) { return {}; } })();
  const autoplayOn = prefs.autoplayEnabled !== false;
  const autoplayBtn = h('button', { class: `jf-toggle${autoplayOn ? ' jf-toggle--on' : ''}`, role: 'switch', 'aria-checked': String(autoplayOn), onclick: () => {
    const p = (() => { try { return JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}; } catch (e) { return {}; } })();
    p.autoplayEnabled = p.autoplayEnabled === false;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(p)); } catch (e) {}
    autoplayBtn.classList.toggle('jf-toggle--on', p.autoplayEnabled);
    autoplayBtn.setAttribute('aria-checked', String(p.autoplayEnabled));
    toast(`Autoplay ${p.autoplayEnabled ? 'on' : 'off'}`);
  } }, 'Play the next episode automatically');
  const playback = h('section', { class: 'jf-settings__section' }, h('h2', { class: 'jf-section__title' }, 'Playback'), autoplayBtn);

  // ---- Title artwork (TV: the service asks TMDB with the viewer's key; in the extension the key is in its own settings)
  const artMsg = h('p', { class: 'jf-settings__status', role: 'status' });
  const artKey = h('input', { class: 'jf-input', type: 'text', autocomplete: 'off', spellcheck: 'false', placeholder: '32 letters and digits' });
  const showKey = ({ set }) => { artMsg.textContent = set ? '✓ Titles show their own artwork, director and streaming services.' : 'Shows titles with their own artwork, plus the director and streaming services. Needs a free API key (v3) from themoviedb.org.'; };
  const artBtn = h('button', { class: 'jf-button', onclick: async () => {
    artMsg.textContent = 'Checking…';
    try { showKey(await request('tmdb-key', 30000, { key: artKey.value })); artKey.value = ''; } catch (e) { artMsg.textContent = e.message; }
  } }, 'Save');
  const artwork = !isDesktop() && hostAvailable() && h('section', { class: 'jf-settings__section' }, h('h2', { class: 'jf-section__title' }, 'Title artwork'),
    h('div', { class: 'jf-settings__form' }, artMsg, field('TMDB API key', artKey), artBtn, h('p', { class: 'jf-settings__about' }, 'This product uses the TMDB API but is not endorsed or certified by TMDB.')));
  if (artwork) request('tmdb-key').then(showKey, (e) => { artMsg.textContent = /unknown command/.test(e.message) ? 'Needs the newer Viewbox TV app: install the latest ViewboxTV.wgt.' : e.message; });

  // ---- About (for troubleshooting)
  const about = h('section', { class: 'jf-settings__section' },
    h('h2', { class: 'jf-section__title' }, 'About'),
    h('p', { class: 'jf-settings__about' }, `Viewbox TV ${typeof VERSION === 'string' ? VERSION : ''} · screen ${innerWidth}×${innerHeight} @${devicePixelRatio}x · ${location.host}`),
    h('p', { class: 'jf-settings__about' }, navigator.userAgent));

  // ---- Updates (standalone app: download the latest release's interface; TizenBrew: its module version)
  const upMsg = h('p', { class: 'jf-settings__status', role: 'status' });
  const upBtn = h('button', { class: 'jf-button' }, 'Check for updates');
  let latest = null;
  upBtn.addEventListener('click', async () => {
    upBtn.disabled = true;
    try {
      if (latest && latest.available && !latest.needsReinstall) { await updateNow((t) => { upMsg.textContent = t; }); return; }
      upMsg.textContent = 'Checking…';
      latest = await checkNow();
      if (latest.failed) upMsg.textContent = `v${latest.latest} didn't start on this TV, so you're staying on v${latest.current}.`;
      else if (!latest.available) upMsg.textContent = `You're up to date (v${latest.current}).`;
      else if (latest.needsReinstall) upMsg.textContent = `v${latest.latest} is out, but it needs a reinstall — download ViewboxTV.wgt from the GitHub release.`;
      else { upMsg.textContent = `v${latest.latest} is available (you have v${latest.current}).`; upBtn.textContent = `Update to v${latest.latest}`; }
    } catch (e) { upMsg.textContent = e.message; }
    upBtn.disabled = false;
  });
  const updates = h('section', { class: 'jf-settings__section' },
    h('h2', { class: 'jf-section__title' }, 'Updates'),
    hostAvailable() ? h('div', { class: 'jf-settings__form' }, upBtn, upMsg)
      : h('p', { class: 'jf-settings__status' }, window.__vbExtension ? 'This install updates with the browser extension.' : 'This install updates through TizenBrew (the module version you added there).'));

  main.append(...[account, sync, playback, artwork, isDesktop() ? installSection() : castingSection(), updates, about].filter(Boolean));
  setTimeout(() => (signedIn ? sync.querySelector('.jf-button') : pairBtn || email).focus({ preventScroll: true }), 0);
}

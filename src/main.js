// Viewbox TV — TizenBrew site-modification module: a Jellyfin-style TV shell over the site (src/shell/), D-pad
// navigation, and the extension's next-episode card + "Are you still watching?" (content/player.js, reused as-is).
// TizenBrew injects this into every page of its window: the launcher page (pick the site) and the site itself.
import css from './tv.css';
import { loadFonts } from './fonts.js';
import { move, activeEl, inSidebar, leaveSidebar } from './nav.js';
import { keyHook } from './shell/ui.js';
import { scan, markSeen } from './episodes.js';
import { isLauncher, runLauncher } from './launcher.js';
import { startShell, isShellPath, bootShell, unmountShell, isLoadingPlayback } from './shell/shell.js';
import { isFull } from './shell/data.js';
import { holdMovieAutostart } from './shell/autostart.js';
import { startUpdates } from './shell/updates.js';
import { startRemote } from './shell/casting.js';
import { cardActions, openCardMenu } from './shell/cardmenu.js';
import { toggleFullscreen } from './shell/fullscreen.js';
import { isDesktop, startDesktop } from './shell/desktop.js';
import { startInstall } from './shell/install.js';

/* global PLAYER_SRC, tizen, jwplayer */
(() => {
  window.__fcTvInjected = Date.now(); // read by the launcher page's diagnostics (docs/index.html)
  if (window.__fcTv) return; // TizenBrew evaluates the module in every new execution context
  window.__fcTv = true;
  const asked = location.pathname === '/home' && location.hash; // before the site's scripts run
  if (window.top === window) { try { loadFonts(); } catch (e) { console.warn('[viewbox-tv] font', e); } }
  holdMovieAutostart(); // must run before the site's scripts: movie pages autoplay otherwise

  // No flash of the site's own UI: from injection (document start on TizenBrew) until the shell is up, show only the
  // shell's dark background. Lifted when the shell mounts, at once if the page isn't the site (e.g. a Cloudflare
  // challenge must stay visible), and after 8 s whatever happens.
  const booting = window.top === window && isShellPath(location.pathname);
  const unboot = () => document.documentElement && document.documentElement.classList.remove('fc-boot');
  const boot = () => {
    document.documentElement.classList.add('fc-boot');
    const s = document.createElement('style');
    s.textContent = 'html.fc-boot,html.fc-boot body{background:#101010!important}html.fc-boot body{visibility:hidden!important}';
    (document.head || document.documentElement).appendChild(s);
    setTimeout(unboot, 8000);
    // Draw the screen right away: from the last data seen, or a skeleton (shell.js); refreshed once the page is ready.
    try { bootShell(); } catch (e) { console.warn('[viewbox-tv] early draw failed', e); }
  };
  // At document start <html> may not exist yet: apply the moment it's inserted, before anything paints.
  if (booting) {
    if (document.documentElement) boot();
    else new MutationObserver((_, mo) => { if (document.documentElement) { mo.disconnect(); boot(); } }).observe(document, { childList: true });
  }

  const DEFAULTS = { autoplayEnabled: true, creditsOffset: 20, countdownSecs: 10, autoplayOff: [], stillWatching: true, swEpisodes: 3, swMinutes: 90 };
  const SETTINGS_KEY = 'fc-tv-settings';
  const settings = () => { try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY)) }; } catch { return { ...DEFAULTS }; } };

  // Same channel content/player-bridge.js uses in the extension.
  function pushSettings() {
    document.documentElement.dataset.fcSettings = JSON.stringify(settings());
    document.dispatchEvent(new Event('fc-settings'));
  }

  const KEYS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  const BACK = [10009, 27, 8]; // TV Return; Escape/Backspace when testing on a desktop
  const PLAY_PAUSE = [10252, 415, 19];
  const RED = 403;

  try { ['MediaPlayPause', 'MediaPlay', 'MediaPause', 'MediaFastForward', 'MediaRewind', 'ColorF0Red'].forEach((k) => tizen.tvinputdevice.registerKey(k)); } catch {}

  const onReady = (fn) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fn, { once: true }) : fn());

  // Only pages with the markup this module was built for get the TV features; anything else is left alone.
  const looksLikeSite = () => !!document.querySelector('a[href="/mylists/favorites"]') && !!document.querySelector('meta[name="csrf-token"]');
  let siteActive = false;
  let shell = null;

  onReady(() => {
    if (isLauncher()) {
      // Errors from TizenBrew's Runtime.evaluate never reach window.onerror, so keep them for the page's diagnostics.
      try {
        document.head.appendChild(document.createElement('style')).textContent = css;
        return runLauncher();
      } catch (e) {
        window.__fcTvError = String((e && e.stack) || e);
        throw e;
      }
    }
    if (!looksLikeSite()) { unmountShell(); return unboot(); }
    // The "servers are full" page resets the address to "/", losing which screen was asked for (Settings, to sign in).
    if (isFull(document.getElementById('content')?.textContent)) {
      console.warn('[viewbox-tv] the site is full: only signed-in VIPs get in');
      if (asked) history.replaceState(null, '', `/home${asked}`);
    }
    siteActive = true;
    document.documentElement.classList.add('fc-tv');
    document.head.appendChild(document.createElement('style')).textContent = css;
    pushSettings();
    const pid = location.pathname.match(/^\/watch\/tv\/(\d+)/)?.[1];
    if (pid) markSeen(pid);
    if (/^\/watch\/tv\//.test(location.pathname)) loadPlayer();
    shell = startShell();
    if (isDesktop()) startDesktop(); // extension in a desktop browser: mouse + smaller UI
    if (isDesktop() && window.top === window) startInstall();
    if (window.top === window) startRemote(); // casting (standalone app only)
    if (window.top === window) startUpdates(); // standalone app only (no-op under TizenBrew)
    unboot();
    scan(false).then(() => document.dispatchEvent(new Event('fc-scanned')));
    setTimeout(() => activeEl() || move('down'), 800);
  });

  // content/player.js needs the site's playNext(), defined by main.min.js; an inline <script> is allowed by the site's CSP.
  function loadPlayer() {
    let tries = 0;
    const t = setInterval(() => {
      if (typeof window.playNext !== 'function' && ++tries < 40) return;
      clearInterval(t);
      const s = document.createElement('script');
      s.textContent = PLAYER_SRC;
      document.documentElement.appendChild(s);
    }, 250);
  }

  const playerOpen = () => (shell ? shell.playing() : !!document.querySelector('.player:not(.hide) video'));
  const overlayRoot = () => { const r = activeEl()?.getRootNode?.(); return r && r.host ? r : null; };
  const inOverlay = () => !!overlayRoot();

  // TV: a frame inside the page (an ad, a check) that takes the focus gets all the remote's keys: take it back.
  let lastFocus = null;
  document.addEventListener('focusin', (e) => { if (e.target.closest?.('#fc-app, #fc-osd, dialog')) lastFocus = e.target; });
  if (!isDesktop() && window.top === window) {
    window.addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement?.tagName !== 'IFRAME' || !document.getElementById('fc-app')) return;
      document.activeElement.blur();
      window.focus();
      if (lastFocus?.isConnected) lastFocus.focus({ preventScroll: true });
    }, 0));
  }

  // The site acts on keyup too (←/→ seek ±5 s on the watch page), so a key we handle must not reach it on keyup either.
  const handled = new Set();
  const HOLD_MS = 600;
  let hold = null; // TV: OK is down on a card that has a menu. Released: open the card; held: its menu
  const endHold = () => { const was = hold; hold = null; if (was) clearTimeout(was.timer); return was; };
  window.addEventListener('keyup', (e) => {
    const was = e.keyCode === 13 && endHold();
    if (was) (was.card.isConnected ? was.card : activeEl())?.click(); // (Home may have been redrawn meanwhile)
    if (siteActive && handled.delete(e.keyCode)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  window.addEventListener('keydown', (e) => {
    if (!siteActive && !document.getElementById('fc-app')) return; // our screen may be up before the page is ready
    const code = e.keyCode;
    let dialog = document.querySelector('dialog[open]');
    // A pop-up of the site's own is hidden behind our screens but still takes every key: close it.
    if (dialog && !isDesktop() && document.getElementById('fc-app') && !dialog.matches('[class^="vb-"]')) { dialog.close(); dialog = document.querySelector('dialog[open]'); }
    if (dialog && isDesktop()) return; // the trailer has its own keys (Esc, Tab, Enter)
    if (!isDesktop() && code !== 13) endHold();
    if (dialog || (!isDesktop() && code === 13 && e.repeat)) { // (a held OK must not press what a menu or Undo just focused)
      e.preventDefault(); e.stopPropagation(); handled.add(code);
      if (e.repeat && !KEYS[code]) return;
      if (KEYS[code]) move(KEYS[code]);
      else if (code === 13) activeEl()?.click();
      else if (BACK.includes(code)) dialog.close();
      else if (PLAY_PAUSE.includes(code)) dialog.dispatchEvent(new Event('vb-playpause'));
      return;
    }
    // F, as on the site's own player (whose shortcut would show the site's controls instead of ours).
    if (isDesktop() && e.key.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.matches?.('input, select, textarea')) {
      e.preventDefault(); e.stopPropagation(); handled.add(code);
      if (!e.repeat) toggleFullscreen();
      return;
    }
    // A screen with its own keys (profile picker: hold OK, PIN digits, Back in overlays) goes first.
    if (keyHook.fn && keyHook.fn(e)) { e.preventDefault(); e.stopPropagation(); handled.add(code); return; }
    // Loading screen before playback: only Back (leave) does anything.
    if (isLoadingPlayback() && (KEYS[code] || code === 13)) { e.preventDefault(); e.stopPropagation(); handled.add(code); return; }
    // While playing: the Jellyfin-style OSD owns the keys (first press shows it); without the shell, the site's keys.
    if (playerOpen() && !inOverlay() && (KEYS[code] || code === 13)) {
      if (!shell) return; // site: ←/→ seek, ↑/↓ volume
      if (shell.osd.handleKey(e)) { e.preventDefault(); e.stopPropagation(); handled.add(code); return; }
    }
    if (KEYS[code]) {
      if (move(KEYS[code])) e.preventDefault();
      e.stopPropagation();
      handled.add(code);
    } else if (code === 13) {
      const el = activeEl();
      if (!el || el.matches('input, select, textarea')) return;
      if (!isDesktop() && cardActions(el)) {
        e.preventDefault(); e.stopPropagation(); handled.add(code);
        endHold();
        hold = { card: el, timer: setTimeout(() => { hold = null; if (el.isConnected) openCardMenu(el); }, HOLD_MS) };
        return;
      }
      // Our own controls are activated here: the site's document handler treats Enter as play/pause and cancels it.
      // (Up Next / still-watching overlays live in shadow roots and handle Enter themselves.)
      if (el.closest('#fc-app, #fc-osd, .vb-undo') || !el.matches('a[href], button')) { e.preventDefault(); e.stopPropagation(); el.click(); }
    } else if (BACK.includes(code)) {
      if (e.target.matches?.('input, textarea') && code === 8) return;
      e.preventDefault();
      e.stopPropagation();
      if (inOverlay()) { overlayRoot().querySelector('.cancel')?.click(); return; } // Up Next card: "Not now" / "Close"
      const undo = activeEl()?.closest('.vb-undo');
      if (undo) undo.dismiss();
      else if (inSidebar()) leaveSidebar();
      else if (shell && shell.osd.visible()) shell.osd.hide();
      else if (playerOpen()) closePlayer();
      else history.back();
    } else if (PLAY_PAUSE.includes(code)) {
      e.preventDefault();
      try { const p = jwplayer('player'); p.getState() === 'playing' ? p.pause() : p.play(); } catch {}
    } else if (code === 417 || code === 412) {
      e.preventDefault();
      try { const p = jwplayer('player'); p.seek(Math.max(0, p.getPosition() + (code === 417 ? 10 : -10))); } catch {}
    } else if (code === RED) {
      const s = settings();
      s.autoplayEnabled = !s.autoplayEnabled;
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
      pushSettings();
      toast(`Autoplay ${s.autoplayEnabled ? 'on' : 'off'}`);
    }
  }, true);

  // Mirrors what the site does when the last episode ends: pause, hide the player, back to the show URL.
  function closePlayer() {
    try { jwplayer('player').pause(); } catch {}
    document.querySelector('.player')?.classList.add('hide');
    history.replaceState(null, '', location.pathname.split('/').slice(0, 5).join('/') + (location.hash.startsWith('#season-') ? location.hash : ''));
    window.__fcAllowAutostart = false;
    shell?.stop();
    setTimeout(() => ['.vb-d__btn--play', '.jf-main .jf-card', '.jf-main button'].map((s) => document.querySelector(`#fc-app ${s}`)).find(Boolean)?.focus({ preventScroll: true }), 0);
  }
  document.addEventListener('fc-close-player', closePlayer);
  document.addEventListener('vb-show-site', () => { unmountShell(); move('down'); });

  function toast(text) {
    const t = document.body.appendChild(document.createElement('div'));
    t.className = 'fc-toast';
    t.setAttribute('role', 'status');
    t.textContent = text;
    setTimeout(() => t.remove(), 2000);
  }

})();

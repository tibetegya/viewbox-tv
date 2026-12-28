// The site as an installed app (extension only): its own window, icon and name. The manifest is written here, as a
// data: address, because the site's own one isn't ours to change. Chrome needs no service worker to install an app.
import icon from './logos/app.png';
import { h, toast } from './ui.js';

const DARK = '#101010';
let offer = null; // Chrome's install prompt: works once, then Chrome sends another if it's still installable
let redraw = () => {};

export const manifest = (origin, src) => ({
  id: `${origin}/`, name: 'Viewbox', short_name: 'Viewbox', start_url: `${origin}/home`, scope: `${origin}/`,
  display: 'standalone', background_color: DARK, theme_color: DARK,
  icons: [{ src, sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
});

const headTag = (selector, tag, attrs) => {
  const el = document.querySelector(selector) || document.head.appendChild(document.createElement(tag));
  Object.assign(el, attrs);
  return el;
};

export function startInstall() {
  window.addEventListener('beforeinstallprompt', (e) => { offer = e; redraw(); });
  window.addEventListener('appinstalled', () => { offer = null; redraw(); toast('Viewbox is installed'); });
  headTag('meta[name="theme-color"]', 'meta', { name: 'theme-color', content: DARK }); // the app window's title bar
  const link = headTag('link[rel="manifest"]', 'link', { rel: 'manifest' });
  const own = link.href;
  // If the site's rules refuse ours, its own is better than none.
  document.addEventListener('securitypolicyviolation', (e) => { if (e.effectiveDirective === 'manifest-src' && own) link.href = own; });
  link.href = `data:application/manifest+json,${encodeURIComponent(JSON.stringify(manifest(location.origin, icon)))}`;
}

export function installSection() {
  const msg = h('p', { class: 'jf-settings__status', role: 'status' });
  const btn = h('button', { class: 'jf-button', onclick: async () => {
    const e = offer;
    offer = null;
    if (e) await e.prompt().catch(() => {});
    redraw();
  } }, 'Install Viewbox');
  redraw = () => {
    const inApp = matchMedia('(display-mode: standalone)').matches;
    btn.hidden = inApp || !offer;
    msg.textContent = inApp ? '✓ You’re using the installed app.'
      : offer ? 'Opens Viewbox in its own window, with its own icon. Same sign-in and history.'
        : 'Already installed? Open it from the right end of the address bar. If not, use Chrome’s menu ⋮ → Cast, save and share → Install page as app.';
  };
  redraw();
  return h('section', { class: 'jf-settings__section' }, h('h2', { class: 'jf-section__title' }, 'App'), h('div', { class: 'jf-settings__form' }, msg, btn));
}

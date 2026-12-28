// Full screen in the browser (extension only; on the TV the app always fills the screen). A page's own full screen ends
// whenever another page loads, which is every screen here, so the extension makes the browser window full screen instead.
// In the player it's the page's: nothing but the picture. That one lasts until playback leaves the page.
import { h, icon, toast } from './ui.js';
import { isDesktop } from './desktop.js';

const playing = () => document.documentElement.classList.contains('fc-playing');
// (Chrome says display-mode: fullscreen for both kinds.)
const isOn = () => (playing() ? !!document.fullscreenElement : matchMedia('(display-mode: fullscreen)').matches);

const setWindow = (on) => {
  const id = `${Date.now()}`;
  const done = (e) => {
    const { id: got, res } = JSON.parse(e.detail);
    if (got !== id) return;
    document.removeEventListener('vb-fullscreen-result', done);
    if (res && res.error) toast(/context invalidated/.test(res.error) ? 'The extension was updated. Refresh this page.' : 'Couldn’t change to full screen', 4000);
  };
  document.addEventListener('vb-fullscreen-result', done);
  document.dispatchEvent(new CustomEvent('vb-fullscreen', { detail: JSON.stringify({ id, on }) }));
};

export async function toggleFullscreen() {
  const on = !isOn();
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
  if (!playing()) setWindow(on);
  else if (on) document.documentElement.requestFullscreen().catch(() => toast('Couldn’t change to full screen'));
}

const draw = (b) => {
  const on = isOn();
  const label = on ? 'Exit full screen' : 'Full screen';
  b.replaceChildren(icon(on ? 'exitFullscreen' : 'fullscreen'));
  b.setAttribute('aria-label', label);
  b.title = `${label} (F)`;
};
export function fullscreenButton() {
  if (!isDesktop()) return null;
  const b = h('button', { class: 'jf-iconbtn vb-full', 'aria-keyshortcuts': 'F', onclick: toggleFullscreen });
  draw(b);
  return b;
}
export function startFullscreen() {
  const redraw = () => document.querySelectorAll('.vb-full').forEach(draw);
  document.addEventListener('fullscreenchange', redraw);
  matchMedia('(display-mode: fullscreen)').addEventListener('change', redraw); // also when it's changed from Chrome's menu
}

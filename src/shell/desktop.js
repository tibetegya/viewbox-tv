// Desktop mode: the extension's "TV interface" option (window.__vbExtension, set by content/tv-flag.js) runs this same
// UI in a desktop browser. There it's used with a mouse (and keyboard), so: everything is scaled down (CSS zoom, see
// jellyfin.css `html.fc-desktop`), hover highlights like D-pad focus, rows get ‹ › scroll arrows, and the player's
// OSD follows the mouse (see osd.js).
import { startFullscreen } from './fullscreen.js';

export const isDesktop = () => !!window.__vbExtension;

const FOCUSABLE = '#fc-app a[href], #fc-app button, #fc-app [role="button"][tabindex]';

export function startDesktop() {
  startFullscreen();
  // Hover = focus: the TV styles (ring, zoom, sidebar pill, hero buttons) all key off :focus.
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest(FOCUSABLE);
    if (el && el !== document.activeElement && !el.disabled) el.focus({ preventScroll: true });
  });
  // Leaving the sidebar with the mouse collapses it (it's expanded while focus is inside).
  document.addEventListener('mouseout', (e) => {
    const side = e.target.closest && e.target.closest('.nv-sidebar');
    if (side && !side.contains(e.relatedTarget) && side.contains(document.activeElement)) document.activeElement.blur();
  });

  // One pair of ‹ › buttons, moved over whichever row the mouse is on.
  const arrow = (dir, label) => {
    const b = document.createElement('button');
    b.className = `vb-rowarrow vb-rowarrow--${dir}`;
    b.setAttribute('aria-label', label);
    b.tabIndex = -1;
    b.textContent = dir === 'prev' ? '‹' : '›';
    b.addEventListener('click', () => { if (row) row.scrollBy({ left: (dir === 'prev' ? -0.8 : 0.8) * row.clientWidth, behavior: 'smooth' }); });
    return b;
  };
  const prev = arrow('prev', 'Scroll left');
  const next = arrow('next', 'Scroll right');
  let row = null;
  const place = () => {
    if (!row || !row.isConnected) { prev.hidden = next.hidden = true; return; }
    const r = row.getBoundingClientRect();
    for (const b of [prev, next]) { b.style.top = `${r.top}px`; b.style.height = `${r.height}px`; }
    prev.style.left = `${r.left}px`;
    next.style.left = `${r.right - 56}px`;
    prev.hidden = row.scrollLeft <= 2;
    next.hidden = row.scrollLeft + row.clientWidth >= row.scrollWidth - 2;
  };
  document.addEventListener('mousemove', (e) => {
    const over = e.target.closest && (e.target.closest('.jf-row') || (e.target.closest('.vb-rowarrow') && row));
    if (!over) { if (row) { row = null; place(); } return; }
    if (over !== row) { row = over; if (!prev.isConnected) document.body.append(prev, next); }
    place();
  });
  document.addEventListener('scroll', () => place(), true);
  window.addEventListener('hashchange', () => setTimeout(place, 0)); // the row is gone once another screen is drawn
}

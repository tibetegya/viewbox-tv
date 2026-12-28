// Removing titles from Continue Watching and Favourites (extension: × on hover, or the Delete key; TV: hold OK).
import { h, icon } from './ui.js';
import { isDesktop } from './desktop.js';
import { addCardAction } from './cardmenu.js';

// Continue Watching: only hidden here, until it's watched again. The site's own removal (delWatched) deletes the whole
// show's watch history, which also drives watched marks, Resume and Next Up. Kept per profile (sync code).
const hiddenKey = () => `fc-tv-cw-hidden:${localStorage.getItem('hqs.code') || ''}`;
export const loadHidden = () => { try { return JSON.parse(localStorage.getItem(hiddenKey())) || {}; } catch { return {}; } };
export const notHidden = (entries, hidden) => entries.filter((e) => !(e.ts <= hidden[e.pid]));
const setHidden = (pid, ts) => {
  const all = loadHidden();
  if (ts) all[pid] = ts; else delete all[pid];
  localStorage.setItem(hiddenKey(), JSON.stringify(all));
};
export function hideWatching(e) {
  setHidden(e.pid, e.ts);
  return () => setHidden(e.pid, null);
}

// Favourites: what the site's toggleFavorite() does: the bm:* key, plus its sync queue so other devices follow.
// Returns the undo, or null when a sync code is active but the site's sync isn't there yet (the removal would come back).
export function removeFavourite(type, pid) {
  const id = `${type === 'movie' ? 'm' : 't'}:${pid}`;
  const sync = typeof window.hqsSyncQueue === 'function' ? window.hqsSyncQueue : null;
  if (!sync && localStorage.getItem('hqs.code')) return null;
  localStorage.removeItem(`bm:${id}`);
  if (sync) sync('b', id, null);
  return () => {
    localStorage.setItem(`bm:${id}`, `${Math.round(Date.now() / 1000)}|`); // a new time: newer than the removal
    if (sync) sync('b', id, '');
  };
}

let undoToast = null;
// refocus: on the TV, Undo takes the focus (the remote can't point at it) and gives it back when the toast goes.
export function showUndo(text, undo, refocus) {
  if (undoToast) undoToast.remove();
  const t = undoToast = h('div', { class: 'fc-toast vb-undo', role: 'status' }, text,
    undo && h('button', { type: 'button', onclick: () => { undo(); t.dismiss(); } }, 'Undo'));
  t.dismiss = () => { const had = t.contains(document.activeElement); t.remove(); if (had && !isDesktop()) refocus(); };
  document.body.appendChild(t);
  if (undo && !isDesktop()) t.querySelector('button').focus({ preventScroll: true });
  setTimeout(() => t.isConnected && t.dismiss(), 7000);
}

// Makes a card removable. `remove` does it and returns its undo (null: not possible yet); `redraw` runs after an undo.
export function removable(card, title, list, remove, redraw) {
  const go = () => {
    if (!document.body) return; // drawn from the cache, page still loading
    const undo = remove();
    if (!undo) return showUndo('Still loading. Try again in a moment.');
    const near = card.nextElementSibling || card.previousElementSibling;
    const section = card.closest('.jf-section');
    card.remove();
    if (near) near.focus({ preventScroll: true }); else if (section) section.remove();
    showUndo(`Removed ${title} from ${list}`, () => { undo(); redraw(); },
      () => { const to = near && near.isConnected ? near : document.querySelector('.jf-personal .jf-card, .jf-grid .jf-card') || document.querySelector('#fc-app main .jf-card'); if (to) to.focus({ preventScroll: true }); });
  };
  if (!isDesktop()) { addCardAction(card, `Remove from ${list}`, go); return card; }
  const press = (e) => { e.preventDefault(); e.stopPropagation(); go(); }; // the card is a link
  // Not a <button>: it sits inside a link. Delete on the focused card is the keyboard way.
  card.querySelector('.jf-card__img').append(h('span', { class: 'vb-remove', title: `Remove from ${list}`, 'aria-hidden': 'true', onclick: press }, icon('close')));
  card.setAttribute('aria-keyshortcuts', `${card.getAttribute('aria-keyshortcuts') || ''} Delete`.trim());
  card.addEventListener('keydown', (e) => { if (e.key === 'Delete') press(e); });
  return card;
}

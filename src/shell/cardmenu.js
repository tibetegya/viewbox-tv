// TV: hold OK on a card for its extra actions (trailer, remove). With a mouse, the extension has buttons on the card instead,
// and episodes have the menu too (right-click).
import { h } from './ui.js';
import { isDesktop } from './desktop.js';

const actions = new WeakMap(); // card → [{ label, run }]
export const cardActions = (card) => actions.get(card);
export function addCardAction(card, label, run) {
  if (!actions.has(card)) {
    actions.set(card, []);
    if (!isDesktop()) card.querySelector('.jf-card__img, .vb-ep__img').append(h('span', { class: 'vb-hold', 'aria-hidden': 'true' }, 'Hold OK for options'));
  }
  actions.get(card).push({ label, run });
}

// Keys are handled in main.js: arrows stay inside an open dialog, OK presses, Back closes (and focus returns to the card).
export function openCardMenu(card, open = card.matches('.vb-ep') ? 'Play' : 'Open') {
  const item = (label, run) => h('button', { type: 'button', class: 'vb-menu__item', onclick: () => { box.close(); run(); } }, label);
  const title = card.querySelector('.jf-card__title, .vb-ep__title').textContent;
  const box = h('dialog', { class: 'vb-menu', 'aria-label': title }, h('div', { class: 'vb-menu__title' }, title),
    item(open, () => card.click()), actions.get(card).map((a) => item(a.label, a.run)));
  box.addEventListener('click', (e) => { if (e.target === box) box.close(); }); // outside it
  box.addEventListener('close', () => box.remove());
  document.documentElement.append(box);
  box.showModal();
}

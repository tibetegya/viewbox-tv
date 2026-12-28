// Full-screen "enter this code on your other device" screen: signing in (signin.js) and casting (casting.js).
// A native <dialog> on <html>, like the trailer: main.js sends the remote's keys to an open dialog, and Back closes it.
import { h } from './ui.js';

export const splitCode = (code) => { const c = String(code); return c.length >= 8 && /^\w+$/.test(c) ? `${c.slice(0, Math.ceil(c.length / 2))}-${c.slice(Math.ceil(c.length / 2))}` : c; };

export function codeDialog(title, body, side) {
  const code = h('div', { class: 'vb-code__code' }, '…');
  const status = h('p', { class: 'vb-code__status', role: 'status' });
  const box = h('dialog', { class: 'vb-code', 'aria-label': title },
    h('div', { class: 'vb-code__main' }, h('h1', {}, title), body, code, status, h('button', { type: 'button', class: 'vb-code__close', onclick: () => box.close() }, 'Cancel')), side);
  box.addEventListener('close', () => box.remove());
  box.addEventListener('keydown', (e) => e.stopPropagation()); // the site has its own shortcuts
  document.documentElement.append(box);
  box.showModal();
  return { box, isOpen: () => box.open, code: (c) => { code.textContent = splitCode(c); }, say: (t) => { status.textContent = t; } };
}

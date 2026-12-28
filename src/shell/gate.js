// Signed out and the site sent no titles (usually: it's full): the whole screen is the app's logo, a cinema ticket
// around a screen, with the ways in on that screen. No sidebar: none of its pages would open.
import { h, clock } from './ui.js';
import { isDesktop } from './desktop.js';
import { fullscreenButton } from './fullscreen.js';
import { openPairing } from './signin.js';
import wordmark from './logos/viewbox.png';

export function gateView(app, full) {
  const retry = h('button', { class: 'vb-gate__btn vb-gate__btn--quiet', onclick: () => { retry.textContent = 'Trying again…'; location.reload(); } }, 'Try again');
  app.append(h('main', { class: 'vb-gate' }, h('div', { class: 'vb-gate__ticket' }, h('div', { class: 'vb-gate__screen' },
    h('header', { class: 'vb-gate__top' }, h('img', { src: wordmark, alt: 'Viewbox' }), h('div', { class: 'vb-gate__corner' }, fullscreenButton(), clock())),
    h('div', { class: 'vb-gate__say' },
      h('h1', {}, full ? 'The site is full right now' : 'The site didn’t send any titles'),
      h('p', {}, full ? 'Only VIP members can get in at the moment. Sign in, or try again later.' : 'It may be down, showing a message, or asking you to sign in.')),
    h('div', { class: 'vb-gate__ways' },
      !isDesktop() && h('button', { class: 'vb-gate__btn', onclick: () => openPairing() }, 'Sign in with your laptop or phone'),
      h('a', { class: 'vb-gate__btn', href: '/home#settings' }, 'Sign in with email'),
      retry,
      h('button', { class: 'vb-gate__btn vb-gate__btn--quiet', onclick: () => document.dispatchEvent(new Event('vb-show-site')) }, 'Show the site’s own page'))))));
  setTimeout(() => { if (!document.activeElement || document.activeElement === document.body) app.querySelector('.vb-gate__btn')?.focus({ preventScroll: true }); }, 0);
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto as real } from 'node:crypto';
import { linkKey, normalizeCode, open, randomCode, seal } from '../../ext/link-crypto.js';
import { playTarget } from '../src/shell/casting.js';
import { pairStep } from '../src/shell/signin.js';
import { splitCode } from '../src/shell/codedialog.js';

// The TV's AES takes its whole service down (Node 16.5 on a TU8000), so the link may only use PBKDF2 and random numbers there.
const webcrypto = { getRandomValues: (a) => real.getRandomValues(a), subtle: {
  importKey(...a) { assert.equal(a[2], 'PBKDF2'); return real.subtle.importKey(...a); }, deriveBits: (...a) => real.subtle.deriveBits(...a) } };

test('link: only the right code opens a message, in the right direction, unchanged', async () => {
  const code = randomCode(webcrypto);
  assert.match(code, /^[A-HJ-NP-Z2-9]{10}$/);
  const key = await linkKey(webcrypto, code);
  assert.equal(await linkKey(webcrypto, ` ${splitCode(code).toLowerCase()} `), key); // typed with a dash, in lower case
  const m = await seal(webcrypto, key, 'req', { cmd: 'ping', n: 1 });
  assert.deepEqual(await open(webcrypto, key, 'req', m), { cmd: 'ping', n: 1 });
  await assert.rejects(open(webcrypto, key, 'res', m));
  await assert.rejects(open(webcrypto, await linkKey(webcrypto, 'AAAAAAAAAA'), 'req', m));
  await assert.rejects(open(webcrypto, key, 'req', { ...m, data: `AAAA${m.data.slice(4)}` }));
  assert.equal(normalizeCode('abcde-fghjk'), 'ABCDEFGHJK');
});

test('playTarget: site titles only, with a resume position in the site\'s format', () => {
  const ep = playTarget({ path: '/watch/tv/12/a-show/season/2/episode/3', pos: 100.7, dur: 2000 });
  assert.equal(ep.pos[0], 'pos:12:2:3');
  assert.match(ep.pos[1], /^100:2000:\d{10}$/);
  const mv = playTarget({ path: '/watch/movie/9/a-film', pos: 5, dur: 100 });
  assert.ok(mv.movie && mv.pos[0] === 'pos:9');
  assert.equal(playTarget({ path: '/watch/tv/12/a-show', pos: 5, dur: 100 }).pos, null); // a show's page: nothing to resume
  assert.equal(playTarget({ path: '/watch/movie/9/x' }).pos, null);
  assert.equal(playTarget({ path: '/watch/movie/9/x', pos: 200, dur: 100 }).pos, null);
  for (const path of ['https://evil.example/', '//evil.example/watch/movie/1', '/account', '/watch/movie/1/../../account', 'javascript:alert(1)', undefined]) assert.equal(playTarget({ path }), null);
});

test('pairStep: the site\'s answers while waiting for approval', () => {
  assert.equal(pairStep(200, 'pending'), 'wait');
  assert.equal(pairStep(0), 'wait');
  assert.equal(pairStep(503), 'wait');
  assert.equal(pairStep(200, 'done'), 'done');
  assert.equal(pairStep(200, 'done', true), 'membership');
  assert.equal(pairStep(200, 'expired'), 'renew');
  assert.equal(pairStep(200, 'blocked'), 'blocked');
  assert.equal(pairStep(404), 'failed');
  assert.equal(pairStep(200, 'odd'), 'failed');
});

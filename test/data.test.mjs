import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { parsePos, continueWatching, nextUp, backdropFromHtml, nextEpisodes, isFull } from '../src/shell/data.js';

test('parsePos reads episode and movie positions', () => {
  assert.deepEqual(parsePos('pos:78346:1:1', '21:1802:1790649158'), { pid: '78346', pos: 21, dur: 1802, ts: 1790649158000, pct: 21 / 1802, type: 'tv', season: 1, episode: 1 });
  assert.equal(parsePos('pos:22383370', '17:5476:1790677047').type, 'movie');
  assert.equal(parsePos('pos:1', 'garbage'), null);
  assert.equal(parsePos('bm:t:1', '1|'), null);
});

const e = (pid, season, episode, pct, ts, type = 'tv') => ({ pid, season, episode, pct, ts, type });

test('continueWatching: in progress only, newest first, one per show', () => {
  const list = continueWatching([e('a', 1, 1, 0.5, 1), e('a', 1, 2, 0.3, 5), e('b', 1, 1, 0.95, 9), e('c', 2, 3, 0.04, 8), e('m', null, null, 0.4, 3, 'movie')]);
  assert.deepEqual(list.map((x) => `${x.pid}:${x.episode}`), ['a:2', 'm:null']);
});

test('nextUp: next episode after a finished latest one, across seasons', () => {
  const eps = { s: [{ season: 1, episode: 1 }, { season: 1, episode: 2 }, { season: 2, episode: 1 }], t: [{ season: 1, episode: 1 }] };
  const out = nextUp([e('s', 1, 2, 0.97, 10), e('s', 1, 1, 1, 2), e('t', 1, 1, 0.99, 5), e('u', 1, 1, 0.5, 7)], eps);
  assert.deepEqual(out.map((x) => `${x.pid} S${x.season}E${x.episode}`), ['s S2E1']); // t has no next; u not finished
});

test('backdropFromHtml finds the page background image', () => {
  assert.equal(backdropFromHtml('<style>body {background-image: linear-gradient(x), url("https://img.xcdn.to/t/p/w1280/x4lxFIhhrDI4nWtV8osnYwbGESV.jpg");'), 'x4lxFIhhrDI4nWtV8osnYwbGESV.jpg');
  assert.equal(backdropFromHtml('<html></html>'), null);
});

import { parseThumbs, thumbAt } from '../src/shell/thumbs.js';
import { notHidden } from '../src/shell/remove.js';
import { changes } from '../src/shell/watched.js';
import { SERVICES, serviceFromHash, mergePages, pickTitle, titleServices } from '../src/shell/services.js';
import { formatCode, validCode } from '../src/shell/profiles.js';
test('sync code formatting and validation', () => {
  assert.equal(formatCode('abcd1234x'), 'ABCD-1234-X');
  assert.equal(formatCode('ABCD-1234-X'), 'ABCD-1234-X');
  assert.equal(formatCode(' ab cd'), 'ABCD');
  assert.ok(validCode('ABCD-1234-X'));
  assert.ok(!validCode('ABCD-1234'));
});

import { progressIndex, progressOf } from '../src/shell/data.js';
test('progressIndex: movies, shows (latest episode) and episodes, 5–90 % only', () => {
  const idx = progressIndex([
    { type: 'movie', pid: 'm1', pct: 0.4, ts: 1 }, { type: 'movie', pid: 'm2', pct: 0.95, ts: 1 },
    { type: 'tv', pid: 's1', season: 1, episode: 1, pct: 1, ts: 1 }, { type: 'tv', pid: 's1', season: 1, episode: 2, pct: 0.3, ts: 2 },
    { type: 'tv', pid: 's2', season: 2, episode: 5, pct: 0.5, ts: 1 }, { type: 'tv', pid: 's2', season: 2, episode: 6, pct: 0.99, ts: 3 },
  ]);
  assert.equal(progressOf(idx, { type: 'movie', pid: 'm1' }), 0.4);
  assert.equal(progressOf(idx, { type: 'movie', pid: 'm2' }), 0); // finished → no bar
  assert.equal(progressOf(idx, { type: 'tv', pid: 's1' }), 0.3); // latest episode in progress
  assert.equal(progressOf(idx, { type: 'tv', pid: 's2' }), 0); // latest episode finished
  assert.equal(progressOf(idx, { type: 'tv', pid: 's2', season: 2, episode: 5 }), 0.5); // that episode card
});

test('services: hash lookup, and merged pages hold each show once and no movies', () => {
  assert.deepEqual([serviceFromHash('#service-apple').service.name, serviceFromHash('#service-apple').kind], ['Apple TV', 'tv']);
  assert.equal(serviceFromHash('#service-apple-movies').kind, 'movies');
  assert.equal(serviceFromHash('#service-fox-movies'), null);
  assert.equal(serviceFromHash('#service-nope'), null);
  assert.equal(serviceFromHash('#settings'), null);
  assert.equal(new Set(SERVICES.map((s) => s.id)).size, SERVICES.length);
  const c = (pid, type = 'tv') => ({ pid, type });
  const r = mergePages([{ cards: [c('1'), c('2'), c('9', 'movie')], lastPage: 1 }, { cards: [c('3'), c('1')], lastPage: 4 }]);
  assert.deepEqual(r.cards.map((x) => x.pid), ['1', '3', '2']);
  assert.equal(r.lastPage, 4);
  assert.deepEqual(mergePages([]), { cards: [], lastPage: 1 });
});

test('pickTitle: poster first, then title within a year; never a show or an empty title', () => {
  const c = (pid, title, year, poster = '', type = 'movie') => ({ pid, title, year, poster, type });
  const cards = [c('1', 'Dune', '1984'), c('2', 'Dune', '2021'), c('3', 'Dune: Part Two', '2024', 'p.jpg'), c('4', 'Dune', '2000', '', 'tv'), c('5', '???', '2020')];
  assert.equal(pickTitle(cards, { title: 'Dune', year: '2021' }).pid, '2');
  assert.equal(pickTitle(cards, { title: 'Dune', year: '1985' }).pid, '1');
  assert.equal(pickTitle(cards, { title: 'Renamed', year: '2024', poster: 'p.jpg' }).pid, '3');
  assert.equal(pickTitle(cards, { title: 'Dune', year: '2000' }), null);
  assert.equal(pickTitle(cards, { title: '!!!', year: '2020' }), null);
});

test('notHidden: a removed title stays out of Continue Watching until it is watched again', () => {
  const list = [e('a', 1, 1, 0.5, 10), e('b', 1, 1, 0.5, 10), e('c', 1, 1, 0.5, 10)];
  assert.deepEqual(notHidden(list, { a: 10, b: 9 }).map((x) => x.pid), ['b', 'c']);
});

test('every streaming service has a logo', () => {
  for (const s of SERVICES) assert.ok(existsSync(new URL(`../src/shell/logos/${s.id}.svg`, import.meta.url)), s.id);
});

test('nextEpisodes: site order across seasons, capped; none after the last or for an unknown episode', () => {
  const eps = [[1, 1, 5], [1, 2, 4], [1, 3, 3], [2, 1, 2], [2, 2, 1]].map(([season, episode, epid]) => ({ season, episode, epid }));
  const ids = (...a) => nextEpisodes(eps, ...a).map((x) => `${x.season}x${x.episode}`);
  assert.deepEqual(ids(1, 2), ['1x3', '2x1', '2x2']);
  assert.deepEqual(ids(1, 1, 2), ['1x2', '1x3']);
  assert.deepEqual(ids(2, 2), []);
  assert.deepEqual(ids(9, 9), []);
});

test('timeline pictures: sheet parts and whole files, with or without hours', () => {
  const cues = parseThumbs('WEBVTT\r\n\r\n1\r\n00:00.000 --> 00:10.000\r\ns.jpg#xywh=0,0,160,90\r\n\r\n01:00:10.500 --> 01:00:20.000\r\n/b/s.jpg#xywh=160,90,160,90\r\n\r\nNOTE x\r\n', 'https://a.test/t/x.vtt');
  assert.deepEqual(cues, [{ start: 0, src: 'https://a.test/t/s.jpg', x: 0, y: 0, w: 160, h: 90 }, { start: 3610.5, src: 'https://a.test/b/s.jpg', x: 160, y: 90, w: 160, h: 90 }]);
  assert.equal(thumbAt(cues, 3610), cues[0]);
  assert.equal(thumbAt(cues, 9999), cues[1]);
  assert.equal(thumbAt([], 5), undefined);
  assert.deepEqual(parseThumbs('WEBVTT\n\n00:00:00.000 --> 00:00:05.000\n1.jpg', 'https://a.test/'), [{ start: 0, src: 'https://a.test/1.jpg' }]);
});

test('isFull recognises the busy page and nothing else', () => {
  assert.ok(isFull('<div>...all our servers are full right now.</div>'));
  assert.ok(!isFull('<div id="content">Full House</div>'));
  assert.ok(!isFull(undefined));
});

test('titleServices: the own network first, each service once', () => {
  const names = (...a) => titleServices(...a).map((s) => s.name);
  assert.deepEqual(names('Netflix', [{ id: 'hulu' }, { id: 'netflix' }, { name: 'MUBI' }]), ['Netflix', 'Hulu', 'MUBI']);
  assert.deepEqual(names('Paramount+ with Showtime'), ['Paramount+']);
  assert.deepEqual(names('Starz', [{ id: 'starz' }]), ['STARZ']);
  assert.deepEqual(names('ABC', [{ id: 'nope' }]), []);
  assert.deepEqual(names('', null || undefined), []);
});

test('changes: completed = watched to the end; Resume stays where you are', () => {
  const had = { 'pos:7:1:2': '100:1500:900' };
  const get = (k) => had[k] || null;
  assert.deepEqual(changes('7', [{ season: 1, episode: 2 }], true, get, null, 1000), [['pos:7:1:2', '1500:1500:1000']]);
  assert.deepEqual(changes('7', [{ season: 1, episode: 2 }], false, get, null, 1000), [['pos:7:1:2', null]]);
  // before the latest one (S2E1 at 800): older than it, but newer than its own entry
  const latest = { season: 2, episode: 1, ts: 800e3 };
  assert.deepEqual(changes('7', [{ season: 1, episode: 4, seconds: 60 }, { season: 1, episode: 3 }], true, get, latest, 1000), [['pos:7:1:3', '2400:2400:798'], ['pos:7:1:4', '60:60:799']]);
  assert.deepEqual(changes('7', [{ season: 1, episode: 2 }], true, get, latest, 1000)[0][1], '1500:1500:901');
  // after it: the last one is the latest
  assert.deepEqual(changes('7', [{ season: 2, episode: 2 }, { season: 2, episode: 3 }], true, get, latest, 1000).map(([, v]) => v.split(':')[2]), ['999', '1000']);
});

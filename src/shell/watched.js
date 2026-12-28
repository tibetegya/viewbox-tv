// Marking episodes as completed or not: what the site's player and its "reset" button do, i.e. the pos:* history entry plus
// the site's sync queue so other devices follow. Everything else (Resume, Next Up, ticks) reads that history.
const now = () => Math.round(Date.now() / 1000);
const DEFAULT_SECONDS = 40 * 60; // length not known yet; playing it stores the real one
const parts = (v) => String(v || '').split(':').map(Number);
const order = (e) => e.season * 1e4 + e.episode;

// eps: [{ season, episode, seconds? }]. → [[key, value]], value null: remove. Pure (tested).
// Resume follows the latest entry, so an episode from before where you are is dated just before that, not now.
export function changes(pid, eps, done, get, latest, time = now()) {
  return [...eps].sort((a, b) => order(a) - order(b)).map((e, i, all) => {
    const key = `pos:${pid}:${e.season}:${e.episode}`;
    if (!done) return [key, null];
    const [, dur, ts] = parts(get(key));
    const len = Math.round(dur > 0 ? dur : e.seconds || DEFAULT_SECONDS);
    const earlier = latest && order(e) < order(latest);
    const at = (earlier ? Math.min(time, Math.floor(latest.ts / 1000)) - 1 : time) - (all.length - 1 - i);
    return [key, `${len}:${len}:${Math.max(at, (ts || 0) + 1)}`];
  });
}

function apply(list, each = false) {
  for (const [k, v] of list) if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
  const id = (k) => `t:${k.slice(4)}`;
  const sets = list.filter(([, v]) => v !== null);
  const gone = list.filter(([, v]) => v === null).map(([k]) => ({ k: 'p', f: id(k) }));
  if (gone.length && window.hqsSyncQueueBatch) window.hqsSyncQueueBatch(gone);
  if (!window.hqsSyncQueue) return;
  if (!each && sets.length > 3 && window.hqsSyncNow) window.hqsSyncNow(null, true); // sends what's newer here in one request; the queue makes one each
  else for (const [k, v] of sets) window.hqsSyncQueue('p', id(k), parts(v).slice(0, 2).join(':'));
}

// → the undo, or null while a sync code is active but the site's sync isn't there yet (the change would be lost).
export function setCompleted(pid, eps, done, latest) {
  if (localStorage.getItem('hqs.code') && !(window.hqsSyncQueue && window.hqsSyncQueueBatch)) return null;
  const list = changes(pid, eps, done, (k) => localStorage.getItem(k), latest);
  const before = list.map(([k]) => [k, localStorage.getItem(k)]);
  apply(list);
  const undo = () => apply(before, true); // (as they were, dates too; the queue says so outright, a merge would pick the newer mark)
  undo.lost = before.some(([, v]) => v !== null); // a position or a mark was replaced
  return undo;
}

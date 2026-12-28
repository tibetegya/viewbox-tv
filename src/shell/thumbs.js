// Pictures for the player's timeline: the site gives its own player a "thumbnails" track, a WebVTT file whose cues point
// at parts of a picture sheet (sheet.jpg#xywh=x,y,w,h).
const secs = (t) => t.split(':').reduce((sum, n) => sum * 60 + Number(n), 0);

export function parseThumbs(vtt, base) {
  const cues = [];
  for (const block of vtt.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const [, start, rest] = /([\d:.]+)[ \t]+-->[^\n]*\n([^\n]+)/.exec(block) || [];
    if (!rest) continue;
    const [file, x, y, w, h] = (/^(.*?)(?:#xywh=(?:pixel:)?(\d+),(\d+),(\d+),(\d+))?$/.exec(rest.trim()) || []).slice(1);
    try { cues.push({ start: secs(start), src: new URL(file, base).href, ...(w && { x: +x, y: +y, w: +w, h: +h }) }); } catch (e) {} // not an address
  }
  return cues;
}
export const thumbAt = (cues, t) => cues.reduce((best, c) => (c.start <= t ? c : best), cues[0]);

let last = {}; // the current video's: { url, cues }
// The cues of what the player has loaded; [] until they're here, and when the video has none.
export function thumbsOf(player, onLoad) {
  let url;
  try { url = (player.getPlaylistItem().tracks || []).find((t) => t.kind === 'thumbnails').file; } catch (e) { return []; }
  if (last.url !== url) {
    const mine = last = { url, cues: [] };
    const base = new URL(url, location.href).href;
    fetch(base).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status)))).then((text) => {
      mine.cues = parseThumbs(text, base);
      if (mine.cues[0]) new Image().src = mine.cues[0].src; // ready before the first hover
      onLoad();
    }).catch((e) => console.warn(`[viewbox-tv] timeline pictures: ${e.message}`));
  }
  return last.cues;
}

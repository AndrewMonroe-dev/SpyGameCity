// SpyGame advertising. Every panel in the world is a slot with a fixed id that depends only on the
// place, for example "wall-17034567-24991234-8-0-14". Slot kinds: wall, fin, roof, float, ground.
// For now every slot shows a made-up ad. All names are placeholders invented for the game.
//
// LATER, when slots are sold: put the buyer's ad in ADS and the slot id in BOOKED (or load both from a
// server). Nothing else has to change. Paid ads must be marked as ads, and an ad must never be chosen
// from a player's position, history or identity, only from the slot.
(function (root, make) { const m = make(); if (typeof module === 'object' && module.exports) module.exports = m; else root.SpyAds = m; })(typeof self !== 'undefined' ? self : this, function () {
'use strict';
const ADS = [
  { name: 'TYCHO SPRINGS', line: 'water from the dark side', hue: 190, art: 'moon' },
  { name: 'OLD SKY COFFEE', line: 'grown under glass', hue: 28, art: 'steam' },
  { name: 'DORMOUSE', line: 'a full night in forty minutes', hue: 255, art: 'waves' },
  { name: 'KITE & DAUGHTERS', line: 'coats for bad weather and worse company', hue: 345, art: 'kite' },
  { name: 'SECOND FACE', line: 'be someone else by eight', hue: 300, art: 'faces' },
  { name: 'LOW ORBIT FERRY', line: 'up by lunch, home by dinner', hue: 205, art: 'orbit' },
  { name: 'MOSSWORKS', line: 'walls that breathe', hue: 130, art: 'leaf' },
  { name: 'PAPER', line: 'never been hacked', hue: 50, art: 'sheet' },
  { name: 'THE QUIET ROOM', line: 'no signal. no questions.', hue: 220, art: 'door' },
  { name: 'GRANDMOTHER NOODLE', line: 'not printed', hue: 12, art: 'steam' },
  { name: 'LOST CAT', line: 'answers to admiral. reward.', hue: 40, art: 'cat' },
  { name: 'VESPERINE', line: 'a watch you wind yourself', hue: 45, art: 'clock' },
  { name: 'SABLE & FINCH', line: 'attorneys. you were never there.', hue: 355, art: 'faces' },
  { name: 'REAL DIRT', line: 'real tomatoes', hue: 8, art: 'leaf' },
  { name: 'THE LONG WINTER', line: 'a play in three acts', hue: 200, art: 'moon' },
  { name: 'THIS SPACE IS OPEN', line: 'someone is already reading it', hue: 165, art: 'orbit' }
];
const BOOKED = {}; // slot id -> index in ADS

function pick(slot) {
  if (Object.prototype.hasOwnProperty.call(BOOKED, slot.id)) return BOOKED[slot.id];
  let h = 2166136261; for (let i = 0; i < slot.id.length; i++) h = Math.imul(h ^ slot.id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507); return ((h ^ (h >>> 13)) >>> 0) % ADS.length;
}

// One picture holds every ad twice: wide ones (512 x 256) in the top half, tall ones (256 x 512) below.
const SIZE = 2048;
function cell(i, tall) { return tall ? { x: i % 8 * 256, y: 1024 + Math.floor(i / 8) * 512, w: 256, h: 512 } : { x: i % 4 * 512, y: Math.floor(i / 4) * 256, w: 512, h: 256 }; }
const ART = {
  moon(g, r) { g.arc(0, 0, r, 0, 7); g.moveTo(r * .55, -r * .83); g.quadraticCurveTo(-r * .5, 0, r * .55, r * .83); },
  steam(g, r) { for (const x of [-.5, 0, .5]) { g.moveTo(x * r, 0); g.bezierCurveTo((x - .4) * r, -.4 * r, (x + .4) * r, -.6 * r, x * r, -r); } g.moveTo(-r, .2 * r); g.lineTo(r, .2 * r); g.arc(0, .2 * r, r, 0, Math.PI); },
  waves(g, r) { for (let i = -2; i <= 2; i++) { g.moveTo(-r, i * r * .35); g.bezierCurveTo(-r * .4, i * r * .35 - r * .5, r * .4, i * r * .35 + r * .5, r, i * r * .35); } },
  kite(g, r) { g.moveTo(0, -r); g.lineTo(r * .7, -r * .2); g.lineTo(0, r * .7); g.lineTo(-r * .7, -r * .2); g.closePath(); g.moveTo(0, -r); g.lineTo(0, r); g.moveTo(-r * .7, -r * .2); g.lineTo(r * .7, -r * .2); },
  faces(g, r) { for (const s of [-1, 1]) { g.moveTo(s * r * .1, -r); g.bezierCurveTo(s * r * 1.3, -r, s * r * 1.1, r * .6, s * r * .15, r); g.moveTo(s * r * .3, -r * .15); g.lineTo(s * r * .65, -r * .25); } g.moveTo(0, -r); g.lineTo(0, r); },
  orbit(g, r) { g.ellipse(0, 0, r, r * .35, -.5, 0, 7); g.moveTo(r * .35, 0); g.arc(0, 0, r * .35, 0, 7); g.moveTo(r * .98, -r * .48); g.arc(r * .88, -r * .48, r * .1, 0, 7); },
  leaf(g, r) { g.moveTo(0, r); g.quadraticCurveTo(-r * 1.1, 0, 0, -r); g.quadraticCurveTo(r * 1.1, 0, 0, r); g.lineTo(0, -r); for (const y of [-.3, .1, .5]) { g.moveTo(-r * .4, (y - .25) * r); g.lineTo(0, y * r); g.lineTo(r * .4, (y - .25) * r); } },
  sheet(g, r) { g.moveTo(-r * .65, -r); g.lineTo(r * .3, -r); g.lineTo(r * .65, -r * .65); g.lineTo(r * .65, r); g.lineTo(-r * .65, r); g.closePath(); for (const y of [-.35, 0, .35]) { g.moveTo(-r * .4, y * r); g.lineTo(r * .4, y * r); } },
  door(g, r) { g.rect(-r * .55, -r, r * 1.1, r * 2); g.moveTo(-r * .2, -r); g.lineTo(-r * .2, r); g.moveTo(r * .35, 0); g.arc(r * .28, 0, r * .07, 0, 7); },
  cat(g, r) { g.moveTo(-r * .7, r * .2); g.lineTo(-r * .7, -r * .9); g.lineTo(-r * .3, -r * .5); g.lineTo(r * .3, -r * .5); g.lineTo(r * .7, -r * .9); g.lineTo(r * .7, r * .2); g.quadraticCurveTo(0, r * 1.2, -r * .7, r * .2); for (const s of [-1, 1]) { g.moveTo(s * r * .3, -r * .15); g.lineTo(s * r * .3, r * .1); g.moveTo(s * r * .3, r * .4); g.lineTo(s * r, r * .3); } },
  clock(g, r) { g.arc(0, 0, r, 0, 7); g.moveTo(0, -r * .7); g.lineTo(0, 0); g.lineTo(r * .45, r * .25); for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; g.moveTo(Math.cos(a) * r * .85, Math.sin(a) * r * .85); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } }
};
function fit(g, text, font, max, size) { do { g.font = font.replace('#', size); size -= 1; } while (size > 8 && g.measureText(text).width > max); }
function wrap(g, text, max) { const out = ['']; for (const w of text.split(' ')) { const t = (out[out.length - 1] + ' ' + w).trim(); if (g.measureText(t).width <= max || !out[out.length - 1]) out[out.length - 1] = t; else out.push(w); } return out; }
function paint(canvas) {
  canvas.width = canvas.height = SIZE; const g = canvas.getContext('2d'), F = 'Consolas, Menlo, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = g.lineCap = 'round';
  ADS.forEach((ad, i) => { for (const tall of [false, true]) {
    const c = cell(i, tall), hi = `hsl(${ad.hue},95%,72%)`, lo = `hsl(${ad.hue},80%,50%)`; g.save(); g.beginPath(); g.rect(c.x, c.y, c.w, c.h); g.clip(); g.translate(c.x, c.y);
    const bg = g.createLinearGradient(0, 0, c.w, c.h); bg.addColorStop(0, `hsl(${ad.hue},70%,9%)`); bg.addColorStop(1, `hsl(${ad.hue},80%,20%)`); g.fillStyle = bg; g.fillRect(0, 0, c.w, c.h);
    g.strokeStyle = hi; g.lineWidth = 5; g.shadowColor = lo; g.shadowBlur = 16; g.save(); g.translate(tall ? 128 : 112, tall ? 160 : 128); g.beginPath(); ART[ad.art](g, tall ? 82 : 66); g.stroke(); g.restore();
    const x = tall ? 128 : 346, max = tall ? 226 : 300; g.fillStyle = '#fff'; g.font = `bold 34px ${F}`;
    const words = wrap(g, ad.name, max), size = Math.min(...words.map(w => { fit(g, w, `bold #px ${F}`, max, tall ? 44 : 50); return parseInt(g.font.match(/(\d+)px/)[1], 10); })), y0 = tall ? 318 : 108 - (words.length - 1) * size * .5;
    g.font = `bold ${size}px ${F}`; words.forEach((w, j) => g.fillText(w, x, y0 + j * size * 1.08)); g.shadowBlur = 6; g.fillStyle = hi; g.font = `20px ${F}`;
    const y1 = y0 + (words.length - 1) * size * 1.08 + size * .6 + 22; wrap(g, ad.line, max).forEach((w, j) => g.fillText(w, x, y1 + j * 24)); g.restore();
  } });
  return canvas;
}
return { ADS, BOOKED, pick, cell, paint, SIZE };
});

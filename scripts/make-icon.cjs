#!/usr/bin/env node
/* Draws the home-screen icon, the splash art and the little mark the app shows next to its name, and renders them to PNG.
   One drawing for all three: a classroom board in a yellow frame, a teacher in white at the front, two classmates in light
   green behind, and an eraser resting on the bottom edge of the frame. It is meant to be spotted at a glance among the other apps
   as "the Classroom one", so it keeps Classroom's own colours (green board, yellow frame, white and light-green people).
   The shapes are drawn here from circles, ellipses and rounded rectangles: nothing is copied from Google's artwork.
   Dev tool only (not a dependency): uses the copy of `sharp` that lives in ../remote-control.
   Run: node scripts/make-icon.cjs [previewFolder] */
const path = require('path');
const fs = require('fs');
const sharp = require(path.resolve(__dirname, '..', '..', 'remote-control', 'node_modules', 'sharp'));

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'assets');

// ---------- the board, in its own 832 x 720 space ----------
const BW = 832, BH = 720, F = 76; // F = the frame's thickness

function board(id) {
  const g = (n) => `${id}-${n}`;
  const iw = BW - 2 * F, ih = BH - 2 * F, cx = BW / 2, floor = 494;
  // a person = a head over low, wide shoulders with a flat bottom edge
  const person = (x, headY, r, half, top, fill) => `<circle cx="${x}" cy="${headY}" r="${r}" fill="${fill}"/><path d="M${x - half} ${floor}V${top + 52}C${x - half} ${top + 18} ${x - half * 0.45} ${top} ${x} ${top}S${x + half} ${top + 18} ${x + half} ${top + 52}V${floor}Z" fill="${fill}"/>`;
  return `<defs>
    <linearGradient id="${g('frame')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBC02D"/><stop offset="0.5" stop-color="#FABB0B"/><stop offset="1" stop-color="#F9C846"/></linearGradient>
    <linearGradient id="${g('green')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1DA361"/><stop offset="1" stop-color="#43AC78"/></linearGradient>
  </defs>
  <rect width="${BW}" height="${BH}" rx="62" fill="url(#${g('frame')})"/>
  <rect x="7" y="7" width="${BW - 14}" height="${BH - 14}" rx="55" fill="none" stroke="#FFE37A" stroke-width="9"/>
  <rect x="${F}" y="${F}" width="${iw}" height="${ih}" rx="8" fill="url(#${g('green')})"/>
  <rect x="${F + 3}" y="${F + 3}" width="${iw - 6}" height="${ih - 6}" rx="6" fill="none" stroke="#0B8A4C" stroke-opacity="0.55" stroke-width="6"/>
  ${person(262, 340, 42, 94, 406, '#86CBA6')}
  ${person(BW - 262, 340, 42, 94, 406, '#86CBA6')}
  ${person(cx, 288, 57, 133, 378, '#FFFFFF')}
  <path d="M488 ${BH - F}H660L732 ${BH}H560Z" fill="#E09B00" opacity="0.28"/>
  <rect x="488" y="${BH - F - 38}" width="172" height="38" fill="#F7F7F5"/>`;
}

const S = 1024;
const place = (id, cx, cy, width) => { const k = width / BW; return `<g transform="translate(${cx - (BW * k) / 2} ${cy - (BH * k) / 2}) scale(${k})">${board(id)}</g>`; };

// ---------- the home-screen icon: the board on white, with a soft shadow ----------
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
  <defs>
    <radialGradient id="bg" cx="0.5" cy="0.42" r="0.75"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E9EBEC"/></radialGradient>
    <filter id="blur" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="26"/></filter>
  </defs>
  <rect width="${S}" height="${S}" fill="url(#bg)"/>
  <rect x="150" y="205" width="724" height="650" rx="80" fill="#3C4043" opacity="0.22" filter="url(#blur)"/>
  ${place('ic', S / 2, S / 2 - 4, 768)}
</svg>`;

// ---------- the splash: the board alone on a transparent square (the white behind it comes from app.json) ----------
const splash = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${place('sp', S / 2, S / 2, 0.5 * S)}</svg>`;

// ---------- the mark next to the app's name (a tight crop, transparent) ----------
const MW = 372, MH = Math.round(MW * BH / BW);
const mark = `<svg xmlns="http://www.w3.org/2000/svg" width="${MW}" height="${MH}" viewBox="0 0 ${BW} ${BH}">${board('mk')}</svg>`;

(async () => {
  await sharp(Buffer.from(icon)).resize(S, S).flatten({ background: '#FFFFFF' }).png().toFile(path.join(out, 'icon.png'));
  await sharp(Buffer.from(splash)).resize(S, S).png().toFile(path.join(out, 'splash.png'));
  await sharp(Buffer.from(mark)).resize(MW, MH).png().toFile(path.join(out, 'mark.png'));
  const meta = await sharp(path.join(out, 'icon.png')).metadata();
  console.log(`icon.png ${meta.width}x${meta.height} alpha=${meta.hasAlpha} · ${fs.statSync(path.join(out, 'icon.png')).size} bytes`);
  console.log(`splash.png · ${fs.statSync(path.join(out, 'splash.png')).size} bytes · mark.png ${MW}x${MH} · ${fs.statSync(path.join(out, 'mark.png')).size} bytes`);
  if (process.argv[2]) { // optional: also write previews as the home screen shows them, for a visual check
    const dir = path.resolve(process.argv[2]);
    const mask = (px) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}"><rect width="${px}" height="${px}" rx="${px * 0.2237}" fill="#fff"/></svg>`);
    for (const px of [1024, 180, 120, 60]) await sharp(path.join(out, 'icon.png')).resize(px, px).composite([{ input: mask(px), blend: 'dest-in' }]).png().toFile(path.join(dir, `icon-home-${px}.png`));
    await sharp({ create: { width: 600, height: 600, channels: 4, background: '#FFFFFF' } }).composite([{ input: await sharp(path.join(out, 'splash.png')).resize(600, 600).toBuffer() }]).png().toFile(path.join(dir, 'splash-preview.png'));
  }
})();

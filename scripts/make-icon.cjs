#!/usr/bin/env node
/* Draws the home-screen icon, the splash art and the little mark the app shows next to its name, and renders them to PNG.
   One drawing for all three: a classroom board in a yellow frame, a teacher in white at the front, two classmates in light
   green behind, and a chalk tray with chalk along the bottom. It is meant to be spotted at a glance among the other apps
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
const BW = 832, BH = 720;
const FRAME = 44;            // frame thickness (sides and top)
const IN = { x: FRAME, y: FRAME, w: BW - 2 * FRAME, h: 580 };      // the green, down to the tray
const TRAY_TOP = IN.y + IN.h; // 624

function board(id) {
  const g = (n) => `${id}-${n}`;
  const clip = `<clipPath id="${g('in')}"><rect x="${IN.x}" y="${IN.y}" width="${IN.w}" height="${IN.h}" rx="56"/></clipPath>`;
  const defs = `<defs>
    <linearGradient id="${g('frame')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#FFD23F"/><stop offset="0.55" stop-color="#F9B908"/><stop offset="1" stop-color="#EBA000"/></linearGradient>
    <linearGradient id="${g('green')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1CB26B"/><stop offset="0.6" stop-color="#0F9D58"/><stop offset="1" stop-color="#0B8649"/></linearGradient>
    <linearGradient id="${g('ledge')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFE17A"/><stop offset="1" stop-color="#FBC72C"/></linearGradient>
    <linearGradient id="${g('shade')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.28"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
    <linearGradient id="${g('shine')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="${g('body')}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#E9EEEC"/></linearGradient>
    ${clip}
  </defs>`;
  // a person = a head and shoulders; the shoulders run down behind the tray, so the board clips them (a dome on top, straight sides below)
  const BOT = TRAY_TOP + 8;
  const person = (cx, headY, headR, shW, shTop, fill) => {
    const h = BOT - shTop, x0 = cx - shW, x1 = cx + shW, yS = shTop + 0.6 * h;
    return `<circle cx="${cx}" cy="${headY}" r="${headR}" fill="${fill}"/>` +
      `<path d="M${x0} ${BOT}V${yS}C${x0} ${shTop + 0.1 * h} ${cx - 0.5 * shW} ${shTop} ${cx} ${shTop}S${x1} ${shTop + 0.1 * h} ${x1} ${yS}V${BOT}Z" fill="${fill}"/>`;
  };
  const cx = BW / 2;
  return `${defs}
  <rect x="0" y="0" width="${BW}" height="${BH}" rx="96" fill="url(#${g('frame')})"/>
  <rect x="${IN.x}" y="${IN.y}" width="${IN.w}" height="${IN.h}" rx="56" fill="url(#${g('green')})"/>
  <g clip-path="url(#${g('in')})">
    <rect x="${IN.x}" y="${IN.y}" width="${IN.w}" height="${IN.h * 0.5}" fill="url(#${g('shine')})"/>
    <rect x="${IN.x}" y="${IN.y}" width="${IN.w}" height="26" fill="url(#${g('shade')})"/>
    ${person(190, 376, 62, 156, 486, '#7AD3A2')}
    ${person(BW - 190, 376, 62, 156, 486, '#7AD3A2')}
    ${person(cx, 270, 96, 214, 430, 'url(#' + g('body') + ')')}
  </g>
  <rect x="${IN.x - 6}" y="${TRAY_TOP}" width="${IN.w + 12}" height="46" rx="12" fill="url(#${g('ledge')})"/>
  <rect x="${IN.x - 6}" y="${TRAY_TOP + 46}" width="${IN.w + 12}" height="6" fill="#B87F00" opacity="0.28"/>
  <rect x="566" y="${TRAY_TOP + 12}" width="92" height="22" rx="11" fill="#FFFFFF"/>
  <rect x="676" y="${TRAY_TOP + 15}" width="56" height="19" rx="9.5" fill="#F3F3EE" transform="rotate(-4 704 ${TRAY_TOP + 24})"/>
  <rect x="0" y="0" width="${BW}" height="${BH}" rx="96" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="3"/>`;
}

const S = 1024;
const place = (id, cx, cy, width) => { const k = width / BW; return `<g transform="translate(${cx - (BW * k) / 2} ${cy - (BH * k) / 2}) scale(${k})">${board(id)}</g>`; };

// ---------- the home-screen icon: the board on white, with a soft shadow ----------
const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">
  <defs>
    <radialGradient id="bg" cx="0.5" cy="0.42" r="0.75"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#EEF3F0"/></radialGradient>
    <filter id="blur" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="26"/></filter>
  </defs>
  <rect width="${S}" height="${S}" fill="url(#bg)"/>
  <rect x="104" y="170" width="816" height="730" rx="100" fill="#0B3D24" opacity="0.30" filter="url(#blur)"/>
  ${place('ic', S / 2, S / 2 - 6, 872)}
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

// Reading a figure out of a study sheet — plain code, no React, so it can be tested with node.
//
// A figure is { w, h, alt, prims }: lines, polygons, circles, arcs, rectangles and text in a w x h box (origin top-left, y grows downwards, colours
// are '#RRGGBB'). The sheet writer makes them; figure.js draws them. Reading is strict, and anything odd drops the FIGURE (never the sheet, never a
// crash): more than 250 prims, a coordinate that is not a finite number, an absurd size. A prim of a kind this app does not know is simply
// skipped (a newer writer may add kinds).
//
//   {t:'line',   x1,y1,x2,y2, c, w, dash:[on,off]}
//   {t:'poly',   pts:[[x,y],...], c, w, fill, close}            close:false = an open polyline (a curve); anything else = closed
//   {t:'circle', cx,cy,r, c, w, fill}
//   {t:'arc',    cx,cy,r, a0,a1, c, w}                          degrees, 0 = right, 90 = UP on screen, counter-clockwise from a0 to a1
//   {t:'rect',   x,y, wd,ht, c, w, fill, r}                     r = corner radius
//   {t:'text',   x,y, s, size, c, anchor:'start'|'middle'|'end', base:'alphabetic'|'middle'|'hanging', weight:'bold', italic:true}
export const FIG_MAX_PRIMS = 250;
export const FIG_MAX_PTS = 2000;   // all the points of all the polygons together
export const FIG_MAX_SIDE = 2000;

const NAMED = { black: '#1F1F1F', white: '#FFFFFF', red: '#D93025', blue: '#1A73E8', green: '#1E8E3E', orange: '#E8710A', purple: '#8E4EC6', gray: '#5F6368', grey: '#5F6368' };
const hexOf = (c) => {
  const s = typeof c === 'string' ? c.trim() : '';
  if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(s)) return s;
  return NAMED[s.toLowerCase()] || '';
};
const fnum = (x) => (typeof x === 'number' ? x : typeof x === 'string' && x.trim() !== '' ? Number(x) : NaN);
const text = (x) => (x == null ? '' : String(x)).replace(/\r\n?/g, '\n').trim();
const BAD = { bad: true };

/** A prim's optional look: colour, stroke width, fill (only the fields that are really there). */
function lookOf(p) {
  const o = {};
  const c = hexOf(p.c); if (c) o.c = c;
  const w = fnum(p.w); if (Number.isFinite(w) && w > 0) o.w = Math.min(w, 24);
  const f = hexOf(p.fill); if (f) o.fill = f;
  return o;
}
function numsOf(p, keys) {
  const o = {};
  for (const k of keys) { const v = fnum(p[k]); if (!Number.isFinite(v)) return null; o[k] = v; }
  return o;
}

/** One prim -> a clean one, null (skip it: unknown kind or nothing to draw) or BAD (a broken coordinate: the whole figure is dropped). */
function cleanPrim(p, tally) {
  if (!p || typeof p !== 'object') return null;
  const t = text(p.t);
  if (t === 'line') {
    const v = numsOf(p, ['x1', 'y1', 'x2', 'y2']);
    if (!v) return BAD;
    const o = { t, ...v, ...lookOf(p) };
    if (Array.isArray(p.dash) && p.dash.length >= 2) { const a = fnum(p.dash[0]), b = fnum(p.dash[1]); if (a > 0 && b > 0 && Number.isFinite(a) && Number.isFinite(b)) o.dash = [a, b]; }
    return o;
  }
  if (t === 'poly') {
    if (!Array.isArray(p.pts) || p.pts.length < 2 || p.pts.length > 600) return BAD;
    const pts = [];
    for (const q of p.pts) {
      const x = Array.isArray(q) ? fnum(q[0]) : NaN, y = Array.isArray(q) ? fnum(q[1]) : NaN;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return BAD;
      pts.push([x, y]);
    }
    tally.pts += pts.length;
    return { t, pts, close: p.close !== false, ...lookOf(p) };
  }
  if (t === 'circle') {
    const v = numsOf(p, ['cx', 'cy', 'r']);
    if (!v || v.r <= 0) return BAD;
    return { t, ...v, ...lookOf(p) };
  }
  if (t === 'arc') {
    const v = numsOf(p, ['cx', 'cy', 'r', 'a0', 'a1']);
    if (!v || v.r <= 0) return BAD;
    return { t, ...v, ...lookOf(p) };
  }
  if (t === 'rect') {
    const v = numsOf(p, ['x', 'y', 'wd', 'ht']);
    if (!v || v.wd <= 0 || v.ht <= 0) return BAD;
    const o = { t, ...v, ...lookOf(p) };
    const r = fnum(p.r); if (Number.isFinite(r) && r > 0) o.r = r;
    return o;
  }
  if (t === 'text') {
    const x = fnum(p.x), y = fnum(p.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return BAD;
    const s = text(p.s).slice(0, 120);
    if (!s) return null;
    const size = fnum(p.size);
    const o = { t, x, y, s, size: Number.isFinite(size) && size > 0 ? Math.min(80, Math.max(6, size)) : 14 };
    const c = hexOf(p.c); if (c) o.c = c;
    o.anchor = p.anchor === 'middle' || p.anchor === 'end' ? p.anchor : 'start';
    o.base = p.base === 'middle' || p.base === 'hanging' ? p.base : 'alphabetic';
    if (p.weight === 'bold' || fnum(p.weight) >= 600) o.weight = 'bold';
    if (p.italic === true) o.italic = true;
    return o;
  }
  return null; // a kind this app does not know
}

/** A figure as the sheet carries it -> a clean { w, h, alt, prims }, or null (no figure). Never throws. */
export function cleanFig(f) {
  try {
    if (!f || typeof f !== 'object') return null;
    const w = fnum(f.w), h = fnum(f.h);
    if (!(w >= 20 && w <= FIG_MAX_SIDE && h >= 20 && h <= FIG_MAX_SIDE)) return null;
    if (!Array.isArray(f.prims) || !f.prims.length || f.prims.length > FIG_MAX_PRIMS) return null;
    const tally = { pts: 0 }, prims = [];
    for (const p of f.prims) {
      const q = cleanPrim(p, tally);
      if (q === BAD) return null;
      if (q) prims.push(q);
    }
    if (!prims.length || tally.pts > FIG_MAX_PTS) return null;
    return { w, h, alt: text(f.alt).slice(0, 400), prims };
  } catch { return null; }
}

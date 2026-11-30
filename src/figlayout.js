// Where everything in a study-sheet figure goes on screen — plain code (no React), so it can be tested with node.
//
// layoutFig(fig, width) -> { w, h, sc, ops }. `fig` is a figure as figdata.cleanFig gives it ({ w, h, prims }), `width` is how wide it is drawn in
// pixels; every op is in pixels inside the w x h box (origin top-left). figure.js turns each op into one plain React Native view:
//   { k:'seg',  cx, cy, len, ang, th, c }                      a thin bar rotated by `ang` radians around its centre: a line, or one piece of a polyline / arc
//   { k:'rect', left, top, width, height, bw, c, fill, r }     a rectangle (outline and/or fill); also the strips that fill a polygon
//   { k:'ring', left, top, size, bw, c, fill }                 a circle (outline and/or fill)
//   { k:'text', left, top, width, height, s, size, c, align, weight, italic }   a label, aligned inside a box that is a little wider than the text
// The installed app has no native SVG module, so figures are drawn like this: lines as rotated bars, curves as many short bars, fills as thin strips.

const D2R = Math.PI / 180;
export const INK = '#1F1F1F';
const BASELINE = 0.79;    // where the baseline sits inside a line box (share of its height) for Google Sans and Comic Relief
const MAX_DASHES = 300;   // a dashed line with more dashes than this is drawn solid
const MAX_STRIPS = 160;   // the most strips a filled polygon is cut into

/** One thin bar from (x1,y1) to (x2,y2). `cap` makes the ends round (and joins between pieces of a polyline seamless). */
function seg(ops, x1, y1, x2, y2, th, c, cap) {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy);
  if (len < 0.05 && !cap) return;
  ops.push({ k: 'seg', cx: (x1 + x2) / 2, cy: (y1 + y2) / 2, len: len + (cap ? th : 0), ang: len < 0.05 ? 0 : Math.atan2(dy, dx), th, c });
}

function dashed(ops, x1, y1, x2, y2, th, c, on, off) {
  const len = Math.hypot(x2 - x1, y2 - y1), period = on + off;
  if (!(period > 0) || len / period > MAX_DASHES) { seg(ops, x1, y1, x2, y2, th, c, true); return; }
  const ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  for (let d = 0; d < len; d += period) {
    const e = Math.min(len, d + on);
    seg(ops, x1 + ux * d, y1 + uy * d, x1 + ux * e, y1 + uy * e, th, c, false);
  }
}

/** A chain of points as bars with round joins (closed = the last point joins the first again). */
function chain(ops, pts, closed, th, c) {
  const n = pts.length;
  for (let i = 0; i + 1 < n; i++) seg(ops, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], th, c, true);
  if (closed && n > 2) seg(ops, pts[n - 1][0], pts[n - 1][1], pts[0][0], pts[0][1], th, c, true);
}

/** The inside of a polygon (any polygon: even-odd rule) as horizontal strips, each snapped to whole pixels so no seams show. */
function fillPoly(ops, pts, fill) {
  let y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const H = y1 - y0;
  if (!(H > 0.5)) return;
  const strips = Math.min(MAX_STRIPS, Math.max(1, Math.ceil(H / 2))), sh = H / strips;
  let prev = Math.round(y0);
  for (let i = 0; i < strips; i++) {
    const top = prev, bottom = Math.round(y0 + (i + 1) * sh);
    prev = bottom;
    if (bottom <= top) continue;
    const yy = y0 + (i + 0.5) * sh, xs = [];
    for (let j = 0; j < pts.length; j++) {
      const a = pts[j], b = pts[(j + 1) % pts.length];
      if ((a[1] <= yy && b[1] > yy) || (b[1] <= yy && a[1] > yy)) xs.push(a[0] + ((yy - a[1]) / (b[1] - a[1])) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let j = 0; j + 1 < xs.length; j += 2) {
      const l = Math.round(xs[j]), r = Math.round(xs[j + 1]);
      if (r > l) ops.push({ k: 'rect', left: l, top, width: r - l, height: bottom - top, bw: 0, c: 'transparent', fill, r: 0 });
    }
  }
}

/**
 * Does the figure draw its own grid (a graph on a coordinate plane)? Then it needs no graph paper behind it. A grid = at least 6 long, level or
 * upright, pale grey lines.
 */
export function figHasGrid(fig) {
  let n = 0;
  const pale = (c) => {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(c || '');
    if (!m) return false;
    const r = parseInt(m[1], 16), g = parseInt(m[2], 16), b = parseInt(m[3], 16);
    return Math.min(r, g, b) >= 170 && Math.max(r, g, b) - Math.min(r, g, b) <= 40;
  };
  const long = Math.min((fig && fig.w) || 0, (fig && fig.h) || 0) * 0.5;
  // a straight bar that is level or upright and long (a line, or one stretch of a polyline: a writer may draw a whole grid as one zig-zag polyline)
  const bar = (x1, y1, x2, y2) => (Math.abs(y1 - y2) < 0.5 || Math.abs(x1 - x2) < 0.5) && Math.hypot(x2 - x1, y2 - y1) >= long;
  for (const p of (fig && fig.prims) || []) {
    if (!pale(p.c)) continue;
    if (p.t === 'line') { if (bar(p.x1, p.y1, p.x2, p.y2)) n++; }
    else if (p.t === 'poly') for (let i = 0; i + 1 < p.pts.length; i++) if (bar(p.pts[i][0], p.pts[i][1], p.pts[i + 1][0], p.pts[i + 1][1])) n++;
  }
  return n >= 6;
}

/** The points of an arc (degrees, 0 = right, 90 = up on screen, counter-clockwise from a0 to a1), a chord of at most ~3 px apart. */
export function arcPoints(cx, cy, r, a0, a1) {
  let sweep = (((a1 - a0) % 360) + 360) % 360;
  if (sweep === 0 && a1 !== a0) sweep = 360;
  if (sweep === 0) return [];
  const n = Math.min(180, Math.max(6, Math.ceil((sweep * D2R * r) / 3)));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = (a0 + (sweep * i) / n) * D2R;
    out.push([cx + r * Math.cos(a), cy - r * Math.sin(a)]);
  }
  return out;
}

export function layoutFig(fig, width) {
  const W = Math.max(1, Number(width) || 1);
  const sc = W / fig.w;
  const H = Math.max(1, fig.h * sc);
  const ops = [];
  for (const p of fig.prims || []) {
    const th = Math.max(1, (p.w || 2) * sc), c = p.c || INK;
    if (p.t === 'line') {
      const a = [p.x1 * sc, p.y1 * sc], b = [p.x2 * sc, p.y2 * sc];
      if (p.dash) dashed(ops, a[0], a[1], b[0], b[1], th, c, p.dash[0] * sc, p.dash[1] * sc);
      else seg(ops, a[0], a[1], b[0], b[1], th, c, true);
    } else if (p.t === 'poly') {
      const pts = p.pts.map((q) => [q[0] * sc, q[1] * sc]);
      if (p.fill && p.close !== false && pts.length > 2) fillPoly(ops, pts, p.fill);
      chain(ops, pts, p.close !== false, th, c);
    } else if (p.t === 'circle') {
      const r = p.r * sc, size = 2 * r + th;
      ops.push({ k: 'ring', left: p.cx * sc - r - th / 2, top: p.cy * sc - r - th / 2, size, bw: th, c, fill: p.fill || 'transparent' });
    } else if (p.t === 'arc') {
      const pts = arcPoints(p.cx * sc, p.cy * sc, p.r * sc, p.a0, p.a1);
      if (pts.length > 1) chain(ops, pts, false, th, c);
    } else if (p.t === 'rect') {
      ops.push({ k: 'rect', left: p.x * sc - th / 2, top: p.y * sc - th / 2, width: p.wd * sc + th, height: p.ht * sc + th, bw: th, c, fill: p.fill || 'transparent', r: p.r ? p.r * sc + th / 2 : 0 });
    } else if (p.t === 'text') {
      const size = Math.max(5, (p.size || 14) * sc), lh = Math.round(size * 1.25 * 100) / 100;
      const anchor = p.anchor || 'start', base = p.base || 'alphabetic';
      const box = Math.ceil(String(p.s).length * size * 0.75 + 12); // a little wider than the text will be, so it never wraps or gets cut
      const x = p.x * sc, y = p.y * sc;
      ops.push({
        k: 'text', s: String(p.s), size, c: p.c || INK, width: box, height: lh,
        left: anchor === 'middle' ? x - box / 2 : anchor === 'end' ? x - box : x,
        top: base === 'hanging' ? y : base === 'middle' ? y - lh / 2 : y - lh * BASELINE,
        align: anchor === 'middle' ? 'center' : anchor === 'end' ? 'right' : 'left',
        weight: p.weight === 'bold' ? 'bold' : 'normal', italic: !!p.italic,
      });
    }
  }
  return { w: W, h: H, sc, ops };
}

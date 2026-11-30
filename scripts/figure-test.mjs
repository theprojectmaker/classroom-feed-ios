// Unit tests for the study-sheet figure code: src/figdata.js (reading a figure strictly) and src/figlayout.js (where every prim goes on screen).
//   node scripts/figure-test.mjs
import { cleanFig, FIG_MAX_PRIMS } from '../src/figdata.js';
import { arcPoints, figHasGrid, layoutFig } from '../src/figlayout.js';

let passed = 0, failed = 0;
const ok = (cond, name) => { if (cond) passed++; else { failed++; console.log('FAIL: ' + name); } };
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), `${name}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);

/* ---------- cleanFig ---------- */
const tri = {
  w: 360, h: 240, alt: 'Triangle ABC',
  prims: [
    { t: 'poly', pts: [[40, 200], [320, 200], [120, 40]], c: '#1F1F1F', w: 2, fill: '#E8F0FE', close: true },
    { t: 'text', x: 30, y: 215, s: 'A', size: 16, anchor: 'end' },
    { t: 'arc', cx: 40, cy: 200, r: 26, a0: 0, a1: 52, c: '#D93025' },
    { t: 'line', x1: 120, y1: 40, x2: 120, y2: 200, dash: [5, 4] },
    { t: 'circle', cx: 120, cy: 40, r: 3, fill: '#1F1F1F' },
    { t: 'rect', x: 120, y: 188, wd: 12, ht: 12 },
  ],
};
const f = cleanFig(tri);
ok(f && f.w === 360 && f.h === 240 && f.alt === 'Triangle ABC' && f.prims.length === 6, 'a good figure is kept whole');
ok(f.prims[0].close === true && f.prims[0].fill === '#E8F0FE', 'poly keeps fill and close');
eq(f.prims[1].anchor, 'end', 'text anchor kept');
eq(f.prims[1].base, 'alphabetic', 'text base defaults to alphabetic');
eq(f.prims[3].dash, [5, 4], 'dash kept');
ok(cleanFig(null) === null && cleanFig(undefined) === null && cleanFig('x') === null && cleanFig([]) === null && cleanFig(42) === null, 'junk is no figure');
ok(cleanFig({ w: 360, h: 240 }) === null && cleanFig({ w: 360, h: 240, prims: [] }) === null && cleanFig({ w: 360, h: 240, prims: 'x' }) === null, 'no prims is no figure');
ok(cleanFig({ w: 5, h: 240, prims: tri.prims }) === null && cleanFig({ w: 360, h: 99999, prims: tri.prims }) === null && cleanFig({ w: 'wide', h: 240, prims: tri.prims }) === null, 'absurd sizes drop the figure');
ok(cleanFig({ w: '360', h: '240', prims: [{ t: 'line', x1: '1', y1: '2', x2: '30', y2: '40' }] }), 'numbers written as strings are read');
const many = { w: 100, h: 100, prims: Array.from({ length: FIG_MAX_PRIMS + 1 }, (_, i) => ({ t: 'line', x1: 0, y1: 0, x2: i % 90, y2: 5 })) };
ok(cleanFig(many) === null, 'more than 250 prims drops the figure');
ok(cleanFig({ ...many, prims: many.prims.slice(0, FIG_MAX_PRIMS) }) !== null, 'exactly 250 prims is fine');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'line', x1: 0, y1: 0, x2: null, y2: 5 }] }) === null, 'a null coordinate drops the figure');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'line', x1: 0, y1: 0, x2: 'abc', y2: 5 }] }) === null, 'a coordinate that is not a number drops the figure');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'circle', cx: 5, cy: 5, r: Infinity }] }) === null, 'an infinite radius drops the figure');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'circle', cx: 5, cy: 5, r: -3 }] }) === null, 'a negative radius drops the figure');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'poly', pts: [[1, 2]] }] }) === null, 'a one-point polygon drops the figure');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'poly', pts: [[1, 2], [3, NaN]] }] }) === null, 'a NaN point drops the figure');
const mixed = cleanFig({ w: 100, h: 100, prims: [{ t: 'sparkle', x: 1 }, { t: 'line', x1: 0, y1: 0, x2: 9, y2: 9 }, null, 'junk', { t: 'text', x: 1, y: 2 }] });
ok(mixed && mixed.prims.length === 1, 'unknown kinds, junk and a text with no words are skipped, the rest is drawn');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'sparkle' }] }) === null, 'nothing drawable left = no figure');
const styled = cleanFig({ w: 100, h: 100, prims: [{ t: 'line', x1: 0, y1: 0, x2: 9, y2: 9, c: 'red', w: 999 }, { t: 'line', x1: 0, y1: 0, x2: 9, y2: 9, c: 'not a colour', w: -4 }] });
ok(styled.prims[0].c === '#D93025' && styled.prims[0].w === 24, 'a named colour and an oversize stroke are tamed');
ok(styled.prims[1].c === undefined && styled.prims[1].w === undefined, 'a bad colour and a negative stroke fall back to the defaults');
const tx = cleanFig({ w: 100, h: 100, prims: [{ t: 'text', x: 1, y: 2, s: 'x', size: 9999, weight: 700, italic: true, anchor: 'sideways' }] }).prims[0];
ok(tx.size === 80 && tx.weight === 'bold' && tx.italic === true && tx.anchor === 'start', 'text size is capped, weight 700 is bold, an odd anchor falls back to start');
ok(cleanFig({ w: 100, h: 100, prims: [{ t: 'poly', pts: [[0, 0], [5, 5], [9, 0]], close: false }] }).prims[0].close === false, 'close:false (an open curve) is kept');
const big = { w: 100, h: 100, prims: Array.from({ length: 5 }, () => ({ t: 'poly', pts: Array.from({ length: 500 }, (_, i) => [i % 90, (i * 7) % 90]) })) };
ok(cleanFig(big) === null, 'far too many points together drop the figure');

/* ---------- layoutFig ---------- */
const L = layoutFig({ w: 100, h: 50, prims: [{ t: 'line', x1: 0, y1: 10, x2: 100, y2: 10, w: 2 }, { t: 'line', x1: 20, y1: 0, x2: 20, y2: 50, w: 2 }] }, 200);
ok(L.w === 200 && L.h === 100 && L.sc === 2, 'width sets the scale and the height follows');
const h0 = L.ops[0], v0 = L.ops[1];
ok(near(h0.ang, 0) && near(h0.cx, 100) && near(h0.cy, 20), 'a horizontal line: angle 0, centred');
ok(near(h0.len, 200 + h0.th), 'a line is as long as it is plus its round caps');
ok(near(v0.ang, Math.PI / 2) && near(v0.cx, 40) && near(v0.cy, 50), 'a vertical line: angle 90 degrees, centred');
ok(near(h0.th, 4), 'stroke width scales');
ok(layoutFig({ w: 100, h: 100, prims: [{ t: 'line', x1: 0, y1: 0, x2: 10, y2: 0, w: 0.1 }] }, 100).ops[0].th >= 1, 'a hairline is never thinner than a pixel');

const diag = layoutFig({ w: 100, h: 100, prims: [{ t: 'line', x1: 0, y1: 0, x2: 100, y2: 100 }] }, 100).ops[0];
ok(near(diag.ang, Math.PI / 4) && near(diag.cx, 50), 'a diagonal down to the right turns 45 degrees (y grows downwards)');

const d = layoutFig({ w: 100, h: 20, prims: [{ t: 'line', x1: 0, y1: 5, x2: 100, y2: 5, dash: [5, 5] }] }, 100);
ok(d.ops.length === 10 && d.ops.every((o) => o.k === 'seg' && near(o.len, 5)), 'a dashed line: 10 dashes of 5');
const dtiny = layoutFig({ w: 1000, h: 20, prims: [{ t: 'line', x1: 0, y1: 5, x2: 1000, y2: 5, dash: [1, 1] }] }, 1000);
ok(dtiny.ops.length === 1, 'a line with far too many dashes is drawn solid');

const ap = arcPoints(0, 0, 10, 0, 90);
ok(near(ap[0][0], 10) && near(ap[0][1], 0) && near(ap[ap.length - 1][0], 0) && near(ap[ap.length - 1][1], -10), 'an arc from 0 to 90 degrees runs from the right to the top (screen y is -r)');
const apw = arcPoints(0, 0, 10, 350, 10);
ok(near(apw[0][1], 10 * Math.sin(10 * Math.PI / 180), 0.01) && near(apw[apw.length - 1][1], -10 * Math.sin(10 * Math.PI / 180), 0.01), 'an arc may cross 0 degrees (350 -> 10)');
ok(arcPoints(0, 0, 10, 30, 30).length === 0, 'a zero-sweep arc has no points');
ok(arcPoints(0, 0, 10, 0, 360).length > 10, 'a full 360 sweep is a circle');
ok(arcPoints(0, 0, 10, 90, 0).length > 2 && near(arcPoints(0, 0, 10, 90, 0)[1][0] < 1 ? 1 : 0, 1), 'an arc from 90 to 0 sweeps counter-clockwise the long way (270 degrees)');
const ar = layoutFig({ w: 100, h: 100, prims: [{ t: 'arc', cx: 50, cy: 50, r: 20, a0: 0, a1: 90 }] }, 100);
ok(ar.ops.length >= 6 && ar.ops.every((o) => o.k === 'seg'), 'an arc becomes a chain of short bars');

const ring = layoutFig({ w: 100, h: 100, prims: [{ t: 'circle', cx: 50, cy: 50, r: 20, w: 2, fill: '#fee' }] }, 200).ops[0];
ok(ring.k === 'ring' && near(ring.size, 80 + ring.bw) && near(ring.left + ring.size / 2, 100) && near(ring.top + ring.size / 2, 100) && ring.fill === '#fee', 'a circle: centred where it should be, the border sits on the circle line');
const rect = layoutFig({ w: 100, h: 100, prims: [{ t: 'rect', x: 10, y: 20, wd: 30, ht: 40, w: 2, r: 4 }] }, 100).ops[0];
ok(rect.k === 'rect' && near(rect.left + rect.width / 2, 25) && near(rect.top + rect.height / 2, 40) && rect.r > 0 && rect.fill === 'transparent', 'a rectangle is centred on its outline and rounded');

// fills: the strips add up to the polygon's area
const area = (pts) => Math.abs(pts.reduce((s, p, i) => s + (p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1]), 0)) / 2;
const polyPts = [[40, 200], [320, 200], [120, 40]];
const fl = layoutFig({ w: 360, h: 240, prims: [{ t: 'poly', pts: polyPts, fill: '#abc', close: true, w: 2 }] }, 360);
const strips = fl.ops.filter((o) => o.k === 'rect');
const got = strips.reduce((s, o) => s + o.width * o.height, 0);
ok(strips.length > 20 && strips.length <= 160, `a filled triangle is cut into a sensible number of strips (${strips.length})`);
ok(Math.abs(got - area(polyPts)) / area(polyPts) < 0.03, `the strips cover the triangle (area ${got} vs ${area(polyPts)})`);
ok(strips.every((o) => o.fill === '#abc' && o.bw === 0), 'strips carry the fill and no border');
ok(strips.every((o, i) => i === 0 || o.top >= strips[i - 1].top), 'strips run top to bottom');
const concave = [[0, 0], [100, 0], [100, 100], [50, 40], [0, 100]]; // a notch: even-odd must leave the notch empty
const cf = layoutFig({ w: 100, h: 100, prims: [{ t: 'poly', pts: concave, fill: '#abc' }] }, 100).ops.filter((o) => o.k === 'rect');
const cgot = cf.reduce((s, o) => s + o.width * o.height, 0);
ok(Math.abs(cgot - area(concave)) / area(concave) < 0.04, `a notched polygon is filled around the notch (${cgot} vs ${area(concave)})`);
const open = layoutFig({ w: 100, h: 100, prims: [{ t: 'poly', pts: [[0, 0], [50, 80], [100, 0]], fill: '#abc', close: false }] }, 100).ops;
ok(open.every((o) => o.k === 'seg') && open.length === 2, 'an open polyline is never filled and has no closing bar');
const closed = layoutFig({ w: 100, h: 100, prims: [{ t: 'poly', pts: [[0, 0], [50, 80], [100, 0]] }] }, 100).ops;
ok(closed.length === 3, 'a closed polygon without a fill is three bars');

// text: anchors and baselines
const tm = layoutFig({ w: 100, h: 100, prims: [{ t: 'text', x: 50, y: 50, s: 'B', size: 20, anchor: 'middle', base: 'middle' }] }, 100).ops[0];
ok(tm.k === 'text' && near(tm.left + tm.width / 2, 50) && near(tm.top + tm.height / 2, 50) && tm.align === 'center', 'middle/middle text is centred on its point');
const ts = layoutFig({ w: 100, h: 100, prims: [{ t: 'text', x: 10, y: 60, s: 'A', size: 20 }] }, 100).ops[0];
ok(near(ts.left, 10) && ts.align === 'left' && ts.top < 60 && ts.top + ts.height > 60, 'start-anchored text begins at its point and its baseline is the point');
const te = layoutFig({ w: 100, h: 100, prims: [{ t: 'text', x: 90, y: 60, s: 'C', size: 20, anchor: 'end' }] }, 100).ops[0];
ok(near(te.left + te.width, 90) && te.align === 'right', 'end-anchored text finishes at its point');
const th = layoutFig({ w: 100, h: 100, prims: [{ t: 'text', x: 10, y: 60, s: 'D', size: 20, base: 'hanging' }] }, 100).ops[0];
ok(near(th.top, 60), 'hanging text hangs from its point');
const t2 = layoutFig({ w: 100, h: 100, prims: [{ t: 'text', x: 10, y: 60, s: 'E', size: 20 }] }, 200).ops[0];
ok(near(t2.size, 40), 'text size scales with the figure');
const wide = layoutFig({ w: 100, h: 100, prims: [{ t: 'text', x: 10, y: 60, s: 'the quick brown fox', size: 10 }] }, 100).ops[0];
ok(wide.width > 19 * 10 * 0.6, 'a long label gets a box wide enough not to wrap');
eq(layoutFig({ w: 100, h: 100, prims: [{ t: 'text', x: 1, y: 2, s: 'x', weight: 'bold', italic: true }] }, 100).ops[0].weight, 'bold', 'bold text stays bold');

// does a figure draw its own grid?
const gridFig = { w: 300, h: 200, prims: [...Array.from({ length: 5 }, (_, i) => ({ t: 'line', x1: 0, y1: 20 + i * 40, x2: 300, y2: 20 + i * 40, c: '#D5DAE1' })), ...Array.from({ length: 5 }, (_, i) => ({ t: 'line', x1: 30 + i * 60, y1: 0, x2: 30 + i * 60, y2: 200, c: '#D5DAE1' }))] };
ok(figHasGrid(gridFig) === true, 'ten long pale grid lines = a graph that has its own grid');
ok(figHasGrid(f) === false, 'a triangle has no grid');
ok(figHasGrid({ w: 300, h: 200, prims: gridFig.prims.slice(0, 4) }) === false, 'four lines are not a grid');
ok(figHasGrid({ w: 300, h: 200, prims: gridFig.prims.map((p) => ({ ...p, c: '#1F1F1F' })) }) === false, 'dark lines are drawn lines, not a grid');
ok(figHasGrid(null) === false && figHasGrid({}) === false, 'no figure, no grid');
const zig = { w: 341, h: 343, prims: [{ t: 'poly', c: '#D5DAE1', close: false, pts: [[45, 28], [45, 328], [75, 328], [75, 28], [105, 28], [105, 328], [135, 328], [135, 28], [165, 28], [165, 328], [195, 328], [195, 28], [225, 28], [225, 328], [255, 328], [255, 28]] }] };
ok(figHasGrid(zig) === true, 'a whole grid drawn as one zig-zag polyline is a grid');
ok(figHasGrid({ w: 341, h: 343, prims: [{ t: 'poly', c: '#D5DAE1', close: false, pts: [[0, 0], [30, 20], [60, 5], [90, 40]] }] }) === false, 'a pale squiggle is not a grid');

// a whole figure
const all = layoutFig(f, 340);
ok(all.ops.length > 40 && all.ops.every((o) => ['seg', 'rect', 'ring', 'text'].includes(o.k)), `a whole figure lays out to plain ops (${all.ops.length})`);
ok(all.ops.every((o) => Object.values(o).every((v) => typeof v !== 'number' || Number.isFinite(v))), 'no op has a NaN or infinite number');
ok(layoutFig({ w: 100, h: 100, prims: [] }, 100).ops.length === 0, 'no prims, no ops');
ok(layoutFig({ w: 100, h: 100, prims: [{ t: 'line', x1: 0, y1: 0, x2: 1, y2: 1 }] }, 0).w === 1, 'a zero width still gives a drawable box');

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

// Study sheets in plain code: reading a sheet's JSON without ever throwing, the small per-sheet progress store (what you got right and
// where you stopped, kept on the device), grading helpers, day wording and right-to-left detection. No React components in here:
// the screens are in screens/Study.js, the pieces the Item page shares are in studyui.js.
import { useEffect, useSyncExternalStore } from 'react';
import { load, save } from './lib';
import { DAY, niceCourse, startOfToday } from './util';
import { cleanFig } from './figdata';

export { cleanFig };

/** The sheet kinds a request may ask for. The PC writes the sheet (engine.requestStudy). 'guide' = a study guide (teaching, key terms, a short self-check);
 *  'worksheet' = a printable worksheet LIKE the source (same sections and question types, new content, an answer key). */
export const STUDY_KINDS = ['custom', 'teacher', 'reteach', 'notes', 'review', 'guide', 'worksheet', 'runthrough'];
/** What a request studies from: 'class' = everything the class posted, 'pick' = the chosen posts (`items`); none = the old one-post / latest-day request. */
export const STUDY_SCOPES = ['class', 'pick'];
export const STUDY_WAIT = 15 * 60 * 1000;      // an asked-for sheet is "being made" for this long, then "still working — check back soon"
export const STUDY_WAIT_LONG = 30 * 60 * 1000; // a whole class, a pile of picked assignments, a guide or a worksheet is much more to read and write: ten minutes and more is normal
export const STUDY_KEEP = 3 * 60 * 60 * 1000;  // …and forgotten after this
const LONG_KINDS = ['guide', 'worksheet', 'runthrough'];
/** How long a request is "being made" before the card says "still working": longer for a whole class / picked assignments / a guide / a worksheet / a baby or hard level. */
export const studyWait = (q) => (q && (STUDY_SCOPES.includes(q.scope) || LONG_KINDS.includes(q.kind) || diffSlow(q.diff)) ? STUDY_WAIT_LONG : STUDY_WAIT);

/* ---------- the 15 difficulty levels (the op's `diff`, 1..15; 8 = what a class test is like) ---------- */
export const DIFF_DEFAULT = 8;
// [level, name, one line about the sheet]. 1-4 baby: easy questions, a lot of reading and relearning; 15: no notes at all, six crazy hard questions.
const DIFF_TABLE = [
  [1, 'Baby', 'Very easy questions, with the longest explanations'],
  [2, 'Tiny steps', 'Easy questions, every tiny step explained'],
  [3, 'Gentle', 'Easy questions, very long explanations'],
  [4, 'Easy', 'Easy questions, long explanations and lots to relearn'],
  [5, 'Warm-up', 'A little below class level, every step shown'],
  [6, 'Easy', 'Easier than class, full worked solutions'],
  [7, 'Easier than class', 'Just under class level, full worked solutions'],
  [8, 'Normal', 'Like a class test: several steps, some parts'],
  [9, 'Solid', 'Like a class test, a little tighter'],
  [10, 'Hard', 'Mostly several steps and parts, short notes'],
  [11, 'Harder', 'Parts, extended answers, answers that are not whole numbers'],
  [12, 'Tough', 'Parts and extended answers, little help'],
  [13, 'Brutal', 'Every question has parts or needs an essay, at most 10'],
  [14, 'Nasty', 'Combines lessons, answers are rarely whole numbers, at most 10'],
  [15, 'Impossible', 'No notes, no keys: 6 crazy hard questions across your assignments'],
];
/** Any number -> a level 1..15 (anything else = the default 8). */
export const clampDiff = (d) => { const x = Math.round(Number(d)); return x >= 1 && x <= 15 ? x : DIFF_DEFAULT; };
export const diffName = (d) => DIFF_TABLE[clampDiff(d) - 1][1];
/** "Level 12 · Tough". */
export const diffLabel = (d) => `Level ${clampDiff(d)} · ${diffName(d)}`;
/** One line about what the level makes. */
export const diffLine = (d) => DIFF_TABLE[clampDiff(d) - 1][2];
/** The five landmarks under the meter and the level each one jumps to. */
export const DIFF_ANCHORS = [['Baby', 2], ['Easy', 6], ['Normal', 8], ['Hard', 11], ['Impossible', 15]];
/** The most questions a level allows (13-14 stop at 10, 15 is exactly 6) and the count that is really asked for given the one picked. */
export const diffCountMax = (d) => (d >= 15 ? 6 : d >= 13 ? 10 : 50);
export const diffCount = (d, n) => (d >= 15 ? 6 : d >= 13 ? Math.min(n, 10) : n);
/** Baby (1-4) and hard (10-15) sheets take longer to write and check than a normal one. */
export const diffSlow = (d) => { const x = Math.round(Number(d)); return x >= 10 || (x >= 1 && x <= 4); };
/** A short stable key for a list of ids (so two different picks of the same class, or two different file choices, are two different requests). */
export function idsKey(ids) {
  const s = [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '')).filter(Boolean))].sort().join('|');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/* ---------- wording ---------- */
export const KIND_LABEL = { review: 'Review', notes: 'Notes review', reteach: 'Re-teach', hebrew: 'Hebrew week', math: 'Practice', custom: 'Custom', teacher: 'Study teacher', guide: 'Study guide', worksheet: 'Worksheet', runthrough: 'Mega worksheet' };
export const KIND_TONE = { review: 'blue', notes: 'violet', reteach: 'amber', hebrew: 'green', math: 'blue', custom: 'gray', teacher: 'violet', guide: 'gray', worksheet: 'gray', runthrough: 'gray' };
export const KIND_ICON = { review: 'book-open-page-variant-outline', notes: 'notebook-outline', reteach: 'lightbulb-on-outline', hebrew: 'translate', math: 'calculator-variant-outline', custom: 'text-box-edit-outline', teacher: 'human-male-board', guide: 'book-open-page-variant-outline', worksheet: 'file-document-outline', runthrough: 'file-document-multiple-outline' };
export const kindLabel = (k) => KIND_LABEL[k] || (k ? String(k).charAt(0).toUpperCase() + String(k).slice(1) : 'Review');
export const TYPE_LABEL = { mc: 'Multiple choice', tf: 'True or false', short: 'Short answer', fill: 'Fill in the blank', solve: 'Solve it', translate: 'Translate', graph: 'Graph it', parts: 'Multi-part', extended: 'Extended response' };
/** What a request is called while it is being made ("Making your review sheet…"). */
export const REQ_WORD = { custom: 'review sheet', teacher: 'practice problems', reteach: 'teaching sheet', notes: 'notes review', review: 'review sheet', guide: 'study guide', worksheet: 'worksheet', runthrough: 'mega worksheet' };
export const reqWord = (q) => `${q && q.scope === 'class' ? 'whole-class ' : ''}${REQ_WORD[q && q.kind] || 'sheet'}`;
const plural0 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** How long the writer needs, in words, for a request that reads `count` posts (scope 'class' or 'pick'), or for one assignment (no scope). */
export function studyEta(scope, count, kind, diff) {
  const slow = diffSlow(diff); // a baby or a hard sheet is much to write and every answer of it is checked more: a few minutes longer
  if (scope === 'class') return slow ? 'about 15 minutes' : 'about 10 minutes';
  if (!scope && (kind === 'guide' || kind === 'worksheet')) return kind === 'worksheet' ? (slow ? 'about 6 to 9 minutes' : 'about 4 to 6 minutes') : 'about 3 to 5 minutes';
  const n = Math.max(1, Number(count) || 1);
  if (slow) return n <= 2 ? 'about 5 to 8 minutes' : n <= 6 ? 'about 8 to 12 minutes' : 'about 12 to 18 minutes';
  return n <= 2 ? 'about 3 to 5 minutes' : n <= 6 ? 'about 5 to 8 minutes' : 'about 8 to 12 minutes';
}
/** The line a "Making your sheet…" card shows for a request that is bigger than a minute: a whole class, picked assignments, one assignment's guide or worksheet. */
export function scopeWaitLine(q) {
  const lv = q.diff ? `${diffLabel(q.diff)}. ` : ''; // (a request with a difficulty says which level it is writing)
  if (q.scope === 'class') return `${lv}Reading everything ${q.course || 'the class'} has posted. A whole class can take ${diffSlow(q.diff) ? '15' : '10'} minutes.`;
  if (q.scope === 'pick') return `${lv}Reading ${plural0(q.nItems || 1, 'assignment')}. This takes ${studyEta('pick', q.nItems, q.kind, q.diff)}.`;
  const what = q.nFiles ? plural0(q.nFiles, 'file') : 'the assignment and its files';
  return q.kind === 'worksheet' ? `${lv}Reading ${what}, then writing a worksheet like it. This takes ${studyEta('', 1, 'worksheet', q.diff)}.` : `${lv}Reading ${what}. This takes ${studyEta('', 1, q.kind, q.diff)}.`;
}

/** "10 questions · Plasma membrane" -> "Plasma membrane": the card already says how many questions there are. */
export const cleanSubtitle = (s) => String(s || '').replace(/^\s*\d+\s+questions?\s*[·•\-–—:]?\s*/i, '').trim();

/* ---------- reading a sheet ---------- */
const TYPES = ['mc', 'tf', 'short', 'fill', 'solve', 'translate', 'graph', 'extended', 'parts'];
const str = (x) => (x == null ? '' : String(x)).replace(/\r\n?/g, '\n').trim();
const arr = (x) => (Array.isArray(x) ? x : []);

const FIGS_PER_SHEET = 30; // a sheet that carries more pictures than this is drawn without the extra ones
const FONTS = ['comic', 'serif', 'sans', 'hebrew'];
const SCOPES = ['class', 'pick', 'item', 'day'];

/** A worksheet's sections: [{ h, directions, from, to }] with from / to = question numbers; ones that name no question of this sheet are dropped. */
function cleanSections(list, qs) {
  const ns = qs.map((q) => q.n);
  const lo = ns.length ? Math.min(...ns) : 0, hi = ns.length ? Math.max(...ns) : 0;
  const out = [];
  for (const x of arr(list).slice(0, 12)) {
    if (!x || typeof x !== 'object') continue;
    let from = Math.round(Number(x.from)), to = Math.round(Number(x.to));
    if (!(from > 0)) from = lo;
    if (!(to > 0)) to = hi;
    if (to < from) [from, to] = [to, from];
    if (!ns.some((n) => n >= from && n <= to)) continue;
    const h = str(x.h).slice(0, 120), directions = str(x.directions).slice(0, 600);
    if (h || directions) out.push({ h, directions, from, to });
  }
  return out.sort((a, b) => a.from - b.from);
}
/** A sheet's own level: an integer 1..15, or 0 when it does not say. */
const diffOf = (x) => { const d = Math.round(Number(x)); return d >= 1 && d <= 15 ? d : 0; };
/** The format a sheet says (or, when it says none, the one its level implies: 1-4 baby, 15 impossible). */
const formatOf = (x, d) => { const f = str(x).toLowerCase(); return ['baby', 'standard', 'impossible'].includes(f) ? f : d === 15 ? 'impossible' : d >= 1 && d <= 4 ? 'baby' : ''; };
/** Where a sheet came from: the post's id and the names of the files it read (both optional). */
function cleanSource(x) {
  if (!x || typeof x !== 'object') return null;
  const itemId = str(x.itemId);
  const fileNames = arr(x.fileNames).map(str).filter(Boolean).slice(0, 8);
  return itemId || fileNames.length ? { itemId, fileNames } : null;
}

function normalize(j, item) {
  let figs = 0;
  const takeFig = (f) => { if (figs >= FIGS_PER_SHEET) return null; const c = cleanFig(f); if (c) figs++; return c; };
  const qs = arr(j.questions).filter((q) => q && typeof q === 'object').slice(0, 200).map((q, k) => {
    const choices = arr(q.choices).map(str).filter(Boolean).slice(0, 8);
    let type = str(q.type).toLowerCase();
    if (!type && choices.length >= 2) type = 'mc';
    if (!TYPES.includes(type)) type = 'short';               // an unknown type is shown like a short answer
    if (type === 'mc' && choices.length < 2) type = 'short'; // a "multiple choice" with nothing to choose from too
    // (v5) a question with parts: q is the shared stem, each part (a) (b) (c) has its own text, answer and worked solution
    const parts = arr(q.parts).filter((p) => p && typeof p === 'object').slice(0, 8).map((p, i) => {
      const o = { l: str(p.l).slice(0, 3) || String.fromCharCode(97 + i), q: str(p.q), a: str(p.a), why: str(p.why) };
      const pf = takeFig(p.fig), pa = takeFig(p.afig);
      if (pf) o.fig = pf;
      if (pa) o.afig = pa;
      return o;
    }).filter((p) => p.q || p.a);
    if (parts.length) type = 'parts'; else if (type === 'parts') type = 'short'; // parts make it a multi-part question; "parts" with none shows like a short answer
    const n = Math.round(Number(q.n));
    const out = { n: n > 0 ? n : k + 1, type, q: str(q.q), choices: type === 'mc' ? choices : [], a: str(q.a), why: str(q.why), topic: str(q.topic), hint: str(q.hint) };
    if (parts.length) out.parts = parts;
    const fig = takeFig(q.fig), afig = takeFig(q.afig); // (v2) the picture drawn with the question / with its answer
    if (fig) out.fig = fig;
    if (afig) out.afig = afig;
    return out;
  }).filter((q) => q.q || (q.parts && q.parts.length));
  const seen = new Set();
  qs.forEach((q, k) => { if (seen.has(q.n)) q.n = 1000 + k; seen.add(q.n); }); // numbers key the progress, so they must be unique
  const date = str(j.date);
  const st = j.style && typeof j.style === 'object' ? j.style : {};
  const font = str(st.font).toLowerCase(), accent = str(st.accent);
  const scope = str(j.scope).toLowerCase();
  return {
    v: Number(j.v) >= 2 ? 2 : 1,
    kind: str(j.kind).toLowerCase() || 'review',
    course: str(j.course) || (item && item.course) || '',
    period: str(j.period),
    date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : '',
    title: str(j.title) || (item && item.title) || 'Study sheet',
    subtitle: str(j.subtitle),
    scope: SCOPES.includes(scope) ? scope : '',             // (v2) what it was made from: the whole class, picked assignments, one post, a school day
    diff: diffOf(j.diff),                                  // (v5) how hard (1..15; 0 = not said: an older sheet)
    diffName: str(j.diffName) || (diffOf(j.diff) ? diffName(diffOf(j.diff)) : ''),
    format: formatOf(j.format, diffOf(j.diff)),            // (v5) 'baby' (long lessons) | 'standard' | 'impossible' (no notes at all, six hard questions)
    layout: str(j.layout).toLowerCase() === 'worksheet' ? 'worksheet' : '', // (v3) 'worksheet': printed like a teacher's worksheet, in sections
    sections: cleanSections(j.sections, qs),               // (v3) [{ h, directions, from, to }]: a worksheet's parts, from / to = question numbers
    source: cleanSource(j.source),                         // (v3) { itemId, fileNames }: the post (and files) the sheet was made from
    sources: arr(j.sources).filter((x) => x && typeof x === 'object').map((x) => ({ id: str(x.id), title: str(x.title), kind: str(x.kind) })),
    topics: arr(j.topics).map(str).filter(Boolean).slice(0, 30),
    teach: arr(j.teach).filter((b) => b && typeof b === 'object').map((b) => { const o = { h: str(b.h), t: str(b.t) }; const fig = takeFig(b.fig); if (fig) o.fig = fig; return o; }).filter((b) => b.h || b.t),
    formulas: arr(j.formulas).filter((x) => x && typeof x === 'object').map((x) => ({ n: str(x.n), f: str(x.f) })).filter((x) => x.n || x.f).slice(0, 24), // (v2) the quick-reference box
    questions: qs,
    tips: arr(j.tips).map(str).filter(Boolean),
    rtl: j.rtl === true,
    fallback: j.fallback === true,                          // nothing was posted that day: the sheet reviews the latest notes / lab instead
    made: Number(j.made) > 0 ? Number(j.made) : 0,          // when the PC wrote it (ms)
    style: { font: FONTS.includes(font) ? font : '', accent: /^#[0-9a-f]{6}$/i.test(accent) ? accent : '' }, // (v2) the look of the sheet: 'comic' = the Comic Sans look of the math worksheets
  };
}

const CACHE = new Map();
/**
 * item.body is the sheet as a JSON string. -> { ok, sheet } — never throws; a body that cannot be read gives { ok: false }.
 * The parsed copy is remembered only for this exact version of the item (id + updated_at + length): a regenerated sheet is read again.
 */
export function parseSheet(item) {
  const raw = item && item.body;
  const key = item ? `${item.id}:${item.updated_at || 0}:${typeof raw === 'string' ? raw.length : typeof raw}` : '';
  const hit = CACHE.get(key);
  if (hit) return hit;
  let out;
  try {
    const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('not a sheet');
    out = { ok: true, sheet: normalize(j, item) };
  } catch { out = { ok: false, sheet: null }; }
  if (CACHE.size > 300) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(key, out);
  return out;
}

/** The printable PDF that comes with a sheet (a normal attachment). */
export const pdfOf = (item) => { const f = (item && item.files) || []; return f.find((x) => /pdf/i.test(x.mime || '') || /\.pdf$/i.test(x.name || '')) || f[0] || null; };

/** The little chip on a sheet card: what the sheet was made from ("Whole class", "5 assignments", "Today"). '' when there is nothing to say. */
export function scopeLabel(sheet) {
  if (!sheet) return '';
  const n = (sheet.sources || []).length;
  if (sheet.scope === 'class') return 'Whole class';
  if (sheet.scope === 'pick') return n ? `${n} assignment${n === 1 ? '' : 's'}` : 'Picked work';
  if (sheet.scope === 'item') return n === 1 ? '1 post' : n ? `${n} posts` : '';
  if (sheet.scope !== 'day') return ''; // an older sheet (no scope) says nothing here: the list already groups it under its day
  const ms = sheet.date ? parseDay(sheet.date) : 0;
  return ms ? dayLabel(ms) : '';
}
/** The sheet's own typeface: 'comic' = the Comic Sans look of the math worksheets; '' = the app's normal Google Sans. */
export const sheetFont = (sheet) => (sheet && sheet.style && sheet.style.font) || '';

/* ---------- right to left (Hebrew) ---------- */
// Letters only (not the vowel points around them), so "more than half of its letters" means what it says.
const HEB = /[א-תװ-ײיִ-ﭏ]/g;
const LAT = /[A-Za-zÀ-ɏ]/g;
/**
 * A string runs right to left when MORE THAN HALF of its letters are Hebrew: "• חופשה – vacation, the main theme" is an English line with
 * a Hebrew word in it and reads left to right. Text with no letters at all (numbers) follows `fallback`.
 */
export function isRtl(s, fallback = false) {
  const t = String(s || '');
  const h = (t.match(HEB) || []).length, l = (t.match(LAT) || []).length;
  return h || l ? h > l : !!fallback;
}
export const dirStyle = (s, fallback = false) => (isRtl(s, fallback) ? { writingDirection: 'rtl', textAlign: 'right' } : { writingDirection: 'ltr', textAlign: 'left' });

/* ---------- grading ---------- */
const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[\s.,;:!?'"“”‘’()[\]{}\-–—]+/g, ' ').trim();
/**
 * How a question is marked: { kind: 'mc', index } / { kind: 'tf', value } when the model answer can be matched to a choice, else null
 * (written answers, or a model answer that matches nothing: those are marked by you — "I got it" / "Missed it").
 */
export function answerOf(q) {
  if (q.type === 'mc') {
    const a = norm(q.a);
    let i = q.choices.findIndex((c) => norm(c) === a);
    if (i < 0) { const m = String(q.a).trim().match(/^\(?([A-Ha-h])(?:[).:]|\s|$)/); if (m) { const k = m[1].toUpperCase().charCodeAt(0) - 65; if (k < q.choices.length) i = k; } }
    if (i < 0 && a) { const hits = q.choices.map((c, k) => (a.includes(norm(c)) || norm(c).includes(a) ? k : -1)).filter((k) => k >= 0); if (hits.length === 1) i = hits[0]; }
    return i >= 0 ? { kind: 'mc', index: i } : null;
  }
  if (q.type === 'tf') {
    const a = norm(q.a);
    if (/^(true|t|yes)\b/.test(a)) return { kind: 'tf', value: true };
    if (/^(false|f|no)\b/.test(a)) return { kind: 'tf', value: false };
  }
  return null;
}

/* ---------- days ---------- */
export const parseDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : 0; }; // local midnight (new Date('2026-11-19') would be UTC)
const midnight = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** The school day a sheet is about (its own date, else when it was made), as local midnight. */
export const dayOf = (item, sheet) => (sheet && parseDay(sheet.date)) || midnight(item.posted_at || item.created_at || Date.now());
/** "Today", "Yesterday", a weekday for the last week, then "Nov 19" (with the year when it is not this one). */
export function dayLabel(ms) {
  const d = Math.round((startOfToday() - ms) / DAY);
  if (d === 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d === -1) return 'Tomorrow';
  if (d > 1 && d < 7) return new Date(ms).toLocaleDateString([], { weekday: 'long' });
  const sameYear = new Date(ms).getFullYear() === new Date().getFullYear();
  return new Date(ms).toLocaleDateString([], sameYear ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' });
}
export const longDay = (s) => { const ms = parseDay(s); return ms ? new Date(ms).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }) : ''; };

/* ---------- requests that are waiting for their sheet ---------- */
/** When a sheet was made or last rewritten (the PC's clock). */
export const sheetStamp = (s) => Math.max(s.updated_at || 0, s.created_at || 0, s.posted_at || 0);
/**
 * Has the sheet that request `q` asked for arrived? Any sheet of that class newer than everything the class had when the request
 * was made (q.base, both on the PC's clock, so this iPad's clock does not matter) — and not older than the request by more than 10 min.
 */
/** Was this sheet made from post `id` (v3 sheets say so in `source`, older ones list it in `sources`)? */
export const fromItem = (sheet, id) => !!id && !!sheet && ((!!sheet.source && sheet.source.itemId === id) || sheet.sources.some((x) => x.id === id));
export const studyArrived = (q, sheets) => sheets.some((s) => {
  if (!(niceCourse(s.course) === niceCourse(q.course) && sheetStamp(s) > (q.base || 0) && sheetStamp(s) >= q.at - 10 * 60 * 1000)) return false;
  const scoped = STUDY_SCOPES.includes(q.scope), long = LONG_KINDS.includes(q.kind);
  if (!scoped && !long) return true; // an older-style request: any newer sheet of the class answers it
  // A whole-class / picked-assignments request is answered by a sheet that says it was made that way (a school day's own sheet arriving
  // while the long one is still being written must not clear it): scope 'class', or scope 'pick' with at least one of the picked posts.
  // A guide / worksheet is answered by a sheet of that kind (made from the asked-for post, when it names one).
  const r = parseSheet(s);
  if (!r.ok) return false;
  if (long && r.sheet.kind !== q.kind) return false;
  if (scoped) {
    if (r.sheet.scope !== q.scope) return false;
    if (q.scope === 'class') return true;
    const want = new Set(q.ids || []);
    return !want.size || r.sheet.sources.some((x) => want.has(x.id));
  }
  return !q.item || fromItem(r.sheet, q.item);
});

/* ---------- progress, per sheet, on this device ---------- */
// { [sheet id]: { u: the sheet's updated_at when this was written, got: { [question n]: 1 | 0 }, run: [question n…] | null (the round being
// played), idx: place in that round, cur: the question on screen (answered or revealed, not moved past yet), seen, at } }.
// Progress written for an older version of a regenerated sheet (u differs) is ignored, so a rewritten sheet starts fresh.
let PROG = {};
let loading = null;
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const subscribe = (f) => { subs.add(f); return () => { subs.delete(f); }; };
const getProg = () => PROG;
let timer = null;
const persist = () => { clearTimeout(timer); timer = setTimeout(() => save('studyProg', PROG), 250); };

export function loadProg() {
  if (!loading) {
    loading = load('studyProg', {}).then((v) => {
      const old = Date.now() - 150 * DAY, kept = {};
      if (v && typeof v === 'object') for (const [id, p] of Object.entries(v)) if (p && (p.at || 0) > old) kept[id] = p;
      PROG = { ...kept, ...PROG }; // anything tapped while this was loading wins
      emit();
    });
  }
  return loading;
}
/** The progress of every sheet (re-renders when any changes). */
export function useProg() {
  useEffect(() => { loadProg(); }, []);
  return useSyncExternalStore(subscribe, getProg, getProg);
}
export const freshProg = (item) => ({ u: (item && item.updated_at) || 0, got: {}, run: null, idx: 0, cur: null, seen: false, at: 0 });
/** This sheet's progress out of `prog` (the whole map from useProg): a fresh record when there is none for this version of the sheet. */
export const progOf = (prog, item) => { const p = prog[item.id]; return p && p.u === (item.updated_at || 0) ? p : freshProg(item); };
/** Changes this sheet's progress. patch = fields to set, or a function of the current record returning them. */
export function setSheetProg(item, patch) {
  const cur = progOf(PROG, item);
  const next = { ...cur, ...(typeof patch === 'function' ? patch(cur) : patch), u: item.updated_at || 0, at: Date.now() };
  PROG = { ...PROG, [item.id]: next };
  emit(); persist();
}
/** Wipes what you got right on one sheet (it stays "seen"). */
export const resetSheetProg = (item) => setSheetProg(item, { got: {}, run: null, idx: 0, cur: null });

/** How many questions you have got / missed / answered on a sheet. */
export function sheetStats(sheet, p) {
  const total = sheet.questions.length;
  let got = 0;
  const missed = [];
  for (const q of sheet.questions) { const g = p.got[q.n]; if (g === 1) got++; else if (g === 0) missed.push(q.n); }
  return { total, got, missed, answered: got + missed.length };
}
/** Sheets made in the last three days that you have not opened yet (the little number on the Study entry in the menu). */
export const unseenCount = (sheets, prog, now = Date.now()) => sheets.filter((s) => { const p = prog[s.id]; return !(p && p.u === (s.updated_at || 0) && p.seen) && now - sheetStamp(s) < 3 * DAY; }).length;

/* ---------- key terms (what the flashcards are made from) ---------- */
/** [{ term, meaning }] from the sheet's "Key terms" teaching block (its lines read "• term: meaning"); empty when it has none. */
export function keyTerms(sheet) {
  const out = [];
  for (const b of (sheet && sheet.teach) || []) {
    if (!/^key terms?$/i.test(String(b.h || '').trim())) continue;
    for (const raw of String(b.t || '').split('\n')) {
      const m = raw.trim().replace(/^[•●▪\-–]\s*/, '').match(/^(.{1,80}?)\s*[:：]\s+(.+)$/);
      if (m) out.push({ term: m[1].trim(), meaning: m[2].trim() });
    }
  }
  return out;
}

/* ---------- the quiet line under the class chips, and the search above them ---------- */
/** How the listed sheets are going: { sheets, finished (every question right), answered, got, pct }. `rows` = [{ ok, item, sheet }]. */
export function studySummary(rows, prog) {
  let sheets = 0, finished = 0, answered = 0, got = 0;
  for (const r of rows) {
    if (!r.ok) continue;
    sheets++;
    const st = sheetStats(r.sheet, progOf(prog, r.item));
    answered += st.answered; got += st.got;
    if (st.total > 0 && st.answered > 0 && st.got === st.total) finished++;
  }
  return { sheets, finished, answered, got, pct: answered ? Math.round((got / answered) * 100) : 0 };
}
/** "7 sheets · 3 finished · 56% right"; '' (nothing to say) until you have answered something. */
export function summaryLine(sum) {
  if (!sum || !sum.sheets || !sum.answered) return '';
  return [plural0(sum.sheets, 'sheet'), sum.finished ? `${sum.finished} finished` : '', `${sum.pct}% right`].filter(Boolean).join(' · ');
}
/** Everything a search looks in for one sheet, in lower case: its name, class, subtitle, topics and key terms. */
export function sheetHaystack(item, sheet, title) {
  const parts = [title || (sheet && sheet.title) || (item && item.title) || '', niceCourse((item && item.course) || (sheet && sheet.course) || '')];
  if (sheet) { parts.push(sheet.subtitle || '', ...(sheet.topics || [])); for (const t of keyTerms(sheet)) parts.push(t.term, t.meaning); }
  return parts.join(' ').toLowerCase();
}
/** Does a search ("enzyme membrane") match: every word must be somewhere in the haystack. Nothing typed matches everything. */
export const sheetMatches = (hay, query) => String(query || '').toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));

/* ---------- make another like this ---------- */
/**
 * The request that makes another sheet like `sheet` (the library item `item`): the same kind, the same class, from the same place — the whole class, the same
 * picked posts, the same post (with the files it read, found by name among `posts`' attachments) or, for a school day's own sheet, the latest day again.
 * The sheet keeps its own level (an older sheet that has none asks without one); `delta` moves it (-2 easier, +2 harder, clamped 1..15, from 8 when the sheet has no level).
 * -> the arguments for engine.requestStudy, or null when there is nothing to ask from.
 */
export function againArgs(item, sheet, { posts = [], delta = 0 } = {}) {
  if (!item || !sheet) return null;
  const course = niceCourse(item.course || sheet.course);
  if (!course) return null;
  const kind = STUDY_KINDS.includes(sheet.kind) ? sheet.kind : sheet.kind === 'math' ? 'teacher' : 'custom';
  const diff = delta ? Math.max(1, Math.min(15, (sheet.diff || DIFF_DEFAULT) + delta)) : sheet.diff || 0; // (two levels either way, never past Baby or Impossible)
  const n0 = Math.max(5, Math.min(50, sheet.questions.length || 20));
  const n = diff ? Math.max(5, diffCount(diff, n0)) : n0; // (level 15 is always six questions, 13-14 stop at ten)
  const d = diff ? { diff } : {};
  const src = sheet.source && sheet.source.itemId;
  if (sheet.scope === 'class') return { course, kind, n, scope: 'class', ...d };
  if (sheet.scope === 'pick') {
    const ids = [...new Set(sheet.sources.map((x) => x.id).filter(Boolean))].slice(0, 40);
    if (ids.length) return { course, kind, n, scope: 'pick', items: ids, ...d };
  }
  if (src) {
    const post = posts.find((p) => p.id === src);
    const names = new Set(sheet.source.fileNames || []);
    const files = post && names.size ? (post.files || []).filter((f) => names.has(f.name)).map((f) => f.id).slice(0, 6) : [];
    return { course, kind, n, item: src, files, ...d };
  }
  return { course, kind, n, ...d };
}

/* ---------- a test date for a class (kept on this device) ---------- */
/** `d` days from today, as local midnight. */
export const dayAt = (d, now = Date.now()) => { const x = new Date(now); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + d); return x.getTime(); };
/** Whole days from today to the day `ms` falls on (0 = today, negative = it has passed). */
export const daysUntil = (ms, now = Date.now()) => Math.round((midnight(ms) - midnight(now)) / DAY);
export const testWhen = (d) => (d <= 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`);
/** "12/14", "12-14" or "12/14/27" -> local midnight, or 0 when it is not a date. A month and day that already passed this year mean next year. */
export function parseTestDate(txt, now = Date.now()) {
  const m = String(txt || '').trim().match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/);
  if (!m) return 0;
  const mo = +m[1], da = +m[2];
  let yr = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : new Date(now).getFullYear();
  let d = new Date(yr, mo - 1, da);
  if (d.getMonth() !== mo - 1 || d.getDate() !== da) return 0; // 2/30, month 13…
  if (!m[3] && d.getTime() < midnight(now)) { yr++; d = new Date(yr, mo - 1, da); if (d.getMonth() !== mo - 1) return 0; }
  return d.getTime();
}
/** "GEOMETRY HONORS" -> "Geometry", "P3 BIOLOGY H" -> "Biology", "Hebrew 9H Period 7" -> "Hebrew 9H": a class as people say it. */
export function friendlyClass(name) {
  const t = niceCourse(name).replace(/^P\d+\s+/i, '').replace(/\s+Period\s+\d+$/i, '').replace(/\s+(H|HONORS|REG|REGENTS|AP)$/i, '').trim() || niceCourse(name);
  return t === t.toUpperCase() ? t.toLowerCase().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()) : t;
}
/** "Geometry test in 3 days"; '' once the day has passed. */
export const testLabel = (course, ms, now = Date.now()) => { const d = daysUntil(ms, now); return d < 0 ? '' : `${friendlyClass(course)} test ${testWhen(d)}`; };

/* ---------- small saved maps shared by every screen: renamed / deleted sheets, test dates ---------- */
/** { get, set(fn | value), use() }: a map kept in memory, loaded from the device the first time anything reads it, saved a moment after every change. */
function makeStore(key, tidy) {
  let state = {}, loading = null, timer = null;
  const subs = new Set();
  const emit = () => subs.forEach((f) => f());
  const subscribe = (f) => { subs.add(f); return () => { subs.delete(f); }; };
  const get = () => state;
  const ensure = () => {
    if (!loading) loading = load(key, {}).then((v) => { state = { ...(v && typeof v === 'object' ? (tidy ? tidy(v) : v) : {}), ...state }; emit(); }); // anything changed while this was loading wins
    return loading;
  };
  const set = (fn) => { state = typeof fn === 'function' ? fn(state) : fn; emit(); clearTimeout(timer); timer = setTimeout(() => save(key, state), 250); };
  const use = () => { useEffect(() => { ensure(); }, []); return useSyncExternalStore(subscribe, get, get); };
  return { get, set, use, ensure };
}
// { [sheet id]: { t: the name you gave it, x: "deleted" — hidden until the sheet itself is rewritten (its updated_at goes past this) } }
const META = makeStore('studyMeta');
export const useMeta = META.use;
export const getMeta = META.get;
export const isHidden = (meta, item) => { const m = meta[item.id]; return !!m && typeof m.x === 'number' && (item.updated_at || 0) <= m.x; };
/** The name to show for a sheet: the one you gave it, else `fallback` (the sheet's own title). */
export const sheetName = (meta, item, fallback) => (meta[item.id] && meta[item.id].t) || fallback || item.title || 'Study sheet';
/** Gives a sheet a name of your own (only on this device); an empty name goes back to the sheet's own. */
export function renameSheet(item, title) {
  const t = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  META.set((m) => {
    const cur = { ...(m[item.id] || {}) };
    if (t) cur.t = t; else delete cur.t;
    const next = { ...m };
    if (Object.keys(cur).length) next[item.id] = cur; else delete next[item.id];
    return next;
  });
}
/** Takes a sheet off the Study list on this device (and forgets its answers). Asking for it again brings a newer one, which shows. */
export function deleteSheet(item) {
  META.set((m) => ({ ...m, [item.id]: { ...(m[item.id] || {}), x: item.updated_at || 0 } }));
  setSheetProg(item, { got: {}, run: null, idx: 0, cur: null, seen: true, cards: {} });
}
// { [class name as the app shows it]: the day of the test, local midnight }
const TESTS = makeStore('studyTests', (v) => { const old = startOfToday() - DAY; return Object.fromEntries(Object.entries(v).filter(([, ms]) => typeof ms === 'number' && ms >= old)); });
export const useTests = TESTS.use;
export const getTests = TESTS.get;
/** Sets (or, with 0, removes) the test date of a class. */
export function setTestDate(course, ms) {
  const c = niceCourse(course);
  TESTS.set((m) => { const n = { ...m }; if (ms) n[c] = ms; else delete n[c]; return n; });
}

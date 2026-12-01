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
export const STUDY_KINDS = ['custom', 'teacher', 'reteach', 'notes', 'review', 'guide', 'worksheet'];
/** What a request studies from: 'class' = everything the class posted, 'pick' = the chosen posts (`items`); none = the old one-post / latest-day request. */
export const STUDY_SCOPES = ['class', 'pick'];
export const LEVELS = ['easier', 'same', 'harder'];
export const STUDY_WAIT = 15 * 60 * 1000;      // an asked-for sheet is "being made" for this long, then "still working — check back soon"
export const STUDY_WAIT_LONG = 30 * 60 * 1000; // a whole class, a pile of picked assignments, a guide or a worksheet is much more to read and write: ten minutes and more is normal
export const STUDY_KEEP = 3 * 60 * 60 * 1000;  // …and forgotten after this
const LONG_KINDS = ['guide', 'worksheet'];
/** How long a request is "being made" before the card says "still working": longer for a whole class / picked assignments / a guide / a worksheet. */
export const studyWait = (q) => (q && (STUDY_SCOPES.includes(q.scope) || LONG_KINDS.includes(q.kind)) ? STUDY_WAIT_LONG : STUDY_WAIT);
/** A short stable key for a list of ids (so two different picks of the same class, or two different file choices, are two different requests). */
export function idsKey(ids) {
  const s = [...new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '')).filter(Boolean))].sort().join('|');
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/* ---------- wording ---------- */
export const KIND_LABEL = { review: 'Review', notes: 'Notes review', reteach: 'Re-teach', hebrew: 'Hebrew week', math: 'Practice', custom: 'Review questions', teacher: 'Practice problems', guide: 'Study guide', worksheet: 'Worksheet' };
export const KIND_TONE = { review: 'blue', notes: 'violet', reteach: 'amber', hebrew: 'green', math: 'blue', custom: 'gray', teacher: 'violet', guide: 'gray', worksheet: 'gray' };
export const KIND_ICON = { review: 'book-open-page-variant-outline', notes: 'notebook-outline', reteach: 'lightbulb-on-outline', hebrew: 'translate', math: 'calculator-variant-outline', custom: 'text-box-edit-outline', teacher: 'human-male-board', guide: 'book-open-page-variant-outline', worksheet: 'file-document-outline' };
export const kindLabel = (k) => KIND_LABEL[k] || (k ? String(k).charAt(0).toUpperCase() + String(k).slice(1) : 'Review');
export const TYPE_LABEL = { mc: 'Multiple choice', tf: 'True or false', short: 'Short answer', fill: 'Fill in the blank', solve: 'Solve it', translate: 'Translate', graph: 'Graph it' };
/** What a request is called while it is being made ("Making your review sheet…"). */
export const REQ_WORD = { custom: 'review sheet', teacher: 'practice problems', reteach: 'teaching sheet', notes: 'notes review', review: 'review sheet', guide: 'study guide', worksheet: 'worksheet' };
export const reqWord = (q) => `${q && q.scope === 'class' ? 'whole-class ' : ''}${REQ_WORD[q && q.kind] || 'sheet'}`;
const plural0 = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** How long the writer needs, in words, for a request that reads `count` posts (scope 'class' or 'pick'), or for one assignment (no scope). */
export function studyEta(scope, count, kind) {
  if (scope === 'class') return 'about 10 minutes';
  if (!scope) return kind === 'worksheet' ? 'about 4 to 6 minutes' : 'about 3 to 5 minutes';
  const n = Math.max(1, Number(count) || 1);
  return n <= 2 ? 'about 3 to 5 minutes' : n <= 6 ? 'about 5 to 8 minutes' : 'about 8 to 12 minutes';
}
/** The line a "Making your sheet…" row shows for a request that is bigger than a minute: a whole class, picked assignments, one assignment's guide or worksheet. */
export function scopeWaitLine(q) {
  if (q.scope === 'class') return `Reading everything ${q.course || 'the class'} has posted. A whole class can take 10 minutes.`;
  if (q.scope === 'pick') return `Reading ${plural0(q.nItems || 1, 'assignment')}. This takes ${studyEta('pick', q.nItems)}.`;
  const what = q.nFiles ? plural0(q.nFiles, 'file') : 'the assignment and its files';
  return q.kind === 'worksheet' ? `Reading ${what}, then writing a worksheet like it. This takes ${studyEta('', 1, 'worksheet')}.` : `Reading ${what}. This takes ${studyEta('', 1, q.kind)}.`;
}

/** "10 questions · Plasma membrane" -> "Plasma membrane": the card already says how many questions there are. */
export const cleanSubtitle = (s) => String(s || '').replace(/^\s*\d+\s+questions?\s*[·•\-–—:]?\s*/i, '').trim();

/* ---------- reading a sheet ---------- */
const TYPES = ['mc', 'tf', 'short', 'fill', 'solve', 'translate', 'graph'];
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
    const n = Math.round(Number(q.n));
    const out = { n: n > 0 ? n : k + 1, type, q: str(q.q), choices: type === 'mc' ? choices : [], a: str(q.a), why: str(q.why), topic: str(q.topic), hint: str(q.hint) };
    const fig = takeFig(q.fig), afig = takeFig(q.afig); // (v2) the picture drawn with the question / with its answer
    if (fig) out.fig = fig;
    if (afig) out.afig = afig;
    return out;
  }).filter((q) => q.q);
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

/** The sheets made from one post, newest first: [{ item (the sheet's library item), sheet }]. */
export function sheetsFor(study, post) {
  const out = [];
  for (const s of study || []) {
    const r = parseSheet(s);
    if (!r.ok) continue;
    if (fromItem(r.sheet, post.id) || String(s.id).endsWith('-' + post.id)) out.push({ item: s, sheet: r.sheet });
  }
  return out.sort((a, b) => sheetStamp(b.item) - sheetStamp(a.item));
}
/** How many pictures (figures beside questions and in the teaching) a sheet carries. */
export const figCount = (sheet) => (sheet ? sheet.questions.filter((q) => q.fig).length + sheet.teach.filter((b) => b.fig).length : 0);
/** The look of a sheet in words, for a list row ('' for the app's normal look). */
export const styleWord = (sheet) => (sheet && sheet.style && sheet.style.font === 'comic' ? 'Comic worksheet' : '');
/** Open a sheet already on a tab ('learn' | 'practice' | 'all' | 'test' | 'cards'): set just before openSheet(id); the sheet screen takes it once. */
const START = new Map();
export const startSheetIn = (id, mode) => { START.set(id, mode); };
export const takeSheetStart = (id) => { const m = START.get(id); START.delete(id); return m || null; };
/** The sheet open in the right-hand pane of the Study tab on a wide screen (an iPad): the tab and the full-page sheet screen both read and set it. */
let SELECTED = '';
const selSubs = new Set();
const selSubscribe = (f) => { selSubs.add(f); return () => { selSubs.delete(f); }; };
export const selectedSheet = () => SELECTED;
export function selectSheet(id) { SELECTED = id || ''; selSubs.forEach((f) => f()); }
export const useSelectedSheet = () => useSyncExternalStore(selSubscribe, selectedSheet, selectedSheet);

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

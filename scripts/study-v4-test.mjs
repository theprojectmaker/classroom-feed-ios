// Unit tests for what the Study tab's v4 features run on (src/study.js): the guide / worksheet kinds, sheet sections and source, "make another like this",
// the quiet progress line, the search words, test dates, and the on-device rename / delete / test-date stores. (The difficulty meter, parts and extended
// questions are in study-v5-test.mjs.)
//   node scripts/study-v4-test.mjs
import { register } from 'node:module';
register('./test-loader.mjs', import.meta.url);
const S = await import('../src/study.js');

let passed = 0, failed = 0;
const ok = (cond, name) => { if (cond) passed++; else { failed++; console.log('FAIL: ' + name); } };
const eq = (a, b, name) => ok(JSON.stringify(a) === JSON.stringify(b), `${name}: got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
const DAY = 86400000;
const midnight = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

/* ---------- kinds, waits, wording ---------- */
ok(S.STUDY_KINDS.includes('guide') && S.STUDY_KINDS.includes('worksheet'), 'the request kinds include guide and worksheet');
ok(S.LEVELS === undefined, 'the Easier / Same / Harder chips are gone (the 15-level meter replaced them; see study-v5-test.mjs)');
eq(S.kindLabel('guide'), 'Study guide', 'guide label');
eq(S.kindLabel('worksheet'), 'Worksheet', 'worksheet label');
eq(S.kindLabel('custom'), 'Custom', 'the old label of a review sheet did not change');
eq(S.kindLabel('teacher'), 'Study teacher', 'the old label of the teacher sheet did not change');
eq(S.studyWait({ kind: 'custom' }), S.STUDY_WAIT, 'a review sheet waits the normal time');
eq(S.studyWait({ kind: 'guide' }), S.STUDY_WAIT_LONG, 'a guide waits longer');
eq(S.studyWait({ kind: 'custom', scope: 'class' }), S.STUDY_WAIT_LONG, 'a whole class waits longer');
eq(S.studyEta('', 1, 'worksheet'), 'about 4 to 6 minutes', 'worksheet time');
eq(S.studyEta('', 1, 'guide'), 'about 3 to 5 minutes', 'guide time');
eq(S.studyEta('class', 9), 'about 10 minutes', 'class time');
ok(/Reading 2 files, then writing a worksheet like it/.test(S.scopeWaitLine({ kind: 'worksheet', nFiles: 2 })), 'the worksheet wait line');
ok(/Reading the assignment and its files/.test(S.scopeWaitLine({ kind: 'guide' })), 'the guide wait line');
eq(S.reqWord({ kind: 'guide' }), 'study guide', 'req word guide');

/* ---------- reading a guide / worksheet sheet ---------- */
const item = (body, extra = {}) => ({ id: 's1', course: 'GEOMETRY HONORS', title: 'T', updated_at: 1000, created_at: 1000, kind: 'study', body: JSON.stringify(body), ...extra });
const ws = S.parseSheet(item({
  v: 2, kind: 'worksheet', layout: 'worksheet', course: 'GEOMETRY HONORS', title: 'WS',
  source: { itemId: 'p3x', fileNames: ['a.pdf', 'b.docx'] },
  sections: [{ h: 'Part A', directions: 'Show your work.', from: 1, to: 2 }, { h: 'Part B', directions: '', from: 3, to: 3 }, { h: 'Ghost', directions: 'x', from: 40, to: 41 }],
  questions: [1, 2, 3].map((n) => ({ n, q: 'Q' + n, a: 'A' + n, type: 'short' })),
}));
ok(ws.ok, 'a worksheet reads');
eq(ws.sheet.layout, 'worksheet', 'layout');
eq(ws.sheet.sections.map((x) => x.h), ['Part A', 'Part B'], 'a section that names no question of the sheet is dropped');
eq(ws.sheet.source, { itemId: 'p3x', fileNames: ['a.pdf', 'b.docx'] }, 'source');
ok(S.fromItem(ws.sheet, 'p3x') && !S.fromItem(ws.sheet, 'zzz'), 'fromItem');
const old = S.parseSheet(item({ v: 1, kind: 'review', title: 'Old', questions: [{ q: 'q', a: 'a' }] }, { id: 's2' }));
eq([old.sheet.layout, old.sheet.sections, old.sheet.source], ['', [], null], 'an older sheet has no layout, sections or source');

/* ---------- which request a sheet answers ---------- */
const guideItem = item({ v: 2, kind: 'guide', scope: 'item', source: { itemId: 'p3x', fileNames: [] }, questions: [{ n: 1, q: 'q', a: 'a' }] }, { id: 'g1', updated_at: 5000, created_at: 5000 });
const reviewItem = item({ v: 2, kind: 'custom', scope: 'item', questions: [{ n: 1, q: 'q', a: 'a' }] }, { id: 'r1', updated_at: 5000, created_at: 5000 });
const q = { course: 'GEOMETRY HONORS', kind: 'guide', item: 'p3x', at: 4000, base: 100 };
ok(S.studyArrived(q, [guideItem]), 'a guide from the asked-for post answers a guide request');
ok(!S.studyArrived(q, [reviewItem]), 'a newer review sheet does not answer a guide request');
ok(!S.studyArrived({ ...q, item: 'other' }, [guideItem]), 'a guide from another post does not');

/* ---------- make another like this ---------- */
const posts = [{ id: 'p3x', files: [{ id: 'f1', name: 'a.pdf' }, { id: 'f2', name: 'b.docx' }, { id: 'f3', name: 'c.png' }] }];
const base = { course: 'GEOMETRY HONORS 2026-27' };
eq(S.againArgs({ ...base }, ws.sheet, { posts }), { course: 'GEOMETRY HONORS', kind: 'worksheet', n: 5, item: 'p3x', files: ['f1', 'f2'] }, 'another worksheet: same post, the files it read, no level of its own to repeat (at least 5 questions)');
eq(S.againArgs({ ...base }, ws.sheet, { posts, delta: 2 }).diff, 10, 'harder: two levels up from Normal (an older sheet counts as 8)');
ok(!('level' in S.againArgs({ ...base }, ws.sheet, { posts, delta: 2 })), 'the old level word is not sent any more');
const cls = S.parseSheet(item({ v: 2, kind: 'custom', scope: 'class', questions: [{ n: 1, q: 'q', a: 'a' }] }, { id: 'c1' })).sheet;
eq(S.againArgs({ ...base }, cls, { posts }), { course: 'GEOMETRY HONORS', kind: 'custom', n: 5, scope: 'class' }, 'a whole-class sheet asks for the whole class again (at least 5 questions)');
const pick = S.parseSheet(item({ v: 2, kind: 'custom', scope: 'pick', sources: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], questions: [{ n: 1, q: 'q', a: 'a' }] }, { id: 'k1' })).sheet;
eq(S.againArgs({ ...base }, pick, { posts }).items, ['a', 'b'], 'a picked-assignments sheet asks for the same posts');
const day = S.parseSheet(item({ v: 1, kind: 'hebrew', questions: [{ q: 'q', a: 'a' }] }, { id: 'd1' })).sheet;
eq(S.againArgs({ ...base }, day, { posts }), { course: 'GEOMETRY HONORS', kind: 'custom', n: 5 }, 'an older school-day sheet asks for the latest day again');
ok(S.againArgs({ ...base }, null, { posts }) === null, 'nothing to ask from an unreadable sheet');

/* ---------- the quiet progress line ---------- */
const row = (id, n) => ({ ok: true, item: { id, updated_at: 1 }, sheet: { questions: Array.from({ length: n }, (_, i) => ({ n: i + 1 })) } });
const prog = { a: { u: 1, got: { 1: 1, 2: 1 } }, b: { u: 1, got: { 1: 1, 2: 0 } } };
const sum = S.studySummary([row('a', 2), row('b', 3), row('c', 4)], prog);
eq([sum.sheets, sum.finished, sum.answered, sum.got, sum.pct], [3, 1, 4, 3, 75], 'summary numbers');
eq(S.summaryLine(sum), '3 sheets · 1 finished · 75% right', 'summary line');
eq(S.summaryLine(S.studySummary([row('c', 4)], {})), '', 'nothing answered: nothing to say');
eq(S.summaryLine(S.studySummary([], prog)), '', 'no sheets: nothing to say');
eq(S.summaryLine({ sheets: 1, finished: 0, answered: 2, got: 1, pct: 50 }), '1 sheet · 50% right', 'no "0 finished"');

/* ---------- search ---------- */
const hay = S.sheetHaystack({ course: 'P3 BIOLOGY H 2026-27' }, { title: 'Cells and enzymes', subtitle: 'Review', topics: ['osmosis'], teach: [{ h: 'Key terms', t: '• enzyme: a protein that speeds up a reaction\n• substrate: what it works on' }] }, 'Cells and enzymes');
ok(S.sheetMatches(hay, 'enzymes'), 'search: title');
ok(S.sheetMatches(hay, 'biology'), 'search: class');
ok(S.sheetMatches(hay, 'substrate'), 'search: key term');
ok(S.sheetMatches(hay, 'speeds reaction'), 'search: words in any order');
ok(S.sheetMatches(hay, 'osmosis'), 'search: topic');
ok(!S.sheetMatches(hay, 'trapezoid'), 'search: no match');
ok(S.sheetMatches(hay, '   '), 'search: nothing typed matches everything');
eq(S.keyTerms({ teach: [{ h: 'Key terms', t: '• a: one\n• b - not a term\n• c: three' }, { h: 'Other', t: '• x: y' }] }).map((t) => t.term), ['a', 'c'], 'key terms');

/* ---------- test dates ---------- */
const now = new Date(2026, 11, 1, 15, 0).getTime(); // 1 Dec 2026
eq(S.daysUntil(new Date(2026, 11, 4, 8).getTime(), now), 3, 'days until');
eq(S.daysUntil(now, now), 0, 'today');
eq(S.testWhen(0), 'today', 'when 0'); eq(S.testWhen(1), 'tomorrow', 'when 1'); eq(S.testWhen(3), 'in 3 days', 'when 3');
eq(S.parseTestDate('12/14', now), new Date(2026, 11, 14).getTime(), 'month/day');
eq(S.parseTestDate('12-14', now), new Date(2026, 11, 14).getTime(), 'month-day');
eq(S.parseTestDate('12/14/27', now), new Date(2027, 11, 14).getTime(), 'month/day/yy');
eq(S.parseTestDate('1/5', now), new Date(2027, 0, 5).getTime(), 'a date that already passed this year means next year');
eq(S.parseTestDate('2/30', now), 0, 'not a date'); eq(S.parseTestDate('hello', now), 0, 'text'); eq(S.parseTestDate('13/2', now), 0, 'month 13');
eq(S.dayAt(3, now), new Date(2026, 11, 4).getTime(), 'dayAt');
eq(S.friendlyClass('GEOMETRY HONORS'), 'Geometry', 'friendly class: honors dropped');
eq(S.friendlyClass('P3 BIOLOGY H'), 'Biology', 'friendly class: period and level dropped');
eq(S.friendlyClass('Hebrew 9H Period 7'), 'Hebrew 9H', 'friendly class: period dropped');
eq(S.testLabel('GEOMETRY HONORS', new Date(2026, 11, 4).getTime(), now), 'Geometry test in 3 days', 'test label');
eq(S.testLabel('GEOMETRY HONORS', new Date(2026, 10, 30).getTime(), now), '', 'a test that has passed says nothing');

/* ---------- on-device rename / delete / test dates ---------- */
const it = { id: 'sheet-1', title: 'Original', updated_at: 100 };
eq(S.sheetName(S.getMeta(), it, 'Original'), 'Original', 'no rename: the sheet name');
S.renameSheet(it, '  My notes  ');
eq(S.sheetName(S.getMeta(), it, 'Original'), 'My notes', 'renamed');
S.renameSheet(it, '');
eq(S.sheetName(S.getMeta(), it, 'Original'), 'Original', 'an empty name goes back to the original');
ok(!S.isHidden(S.getMeta(), it), 'not hidden');
S.deleteSheet(it);
ok(S.isHidden(S.getMeta(), it), 'deleted: hidden');
ok(!S.isHidden(S.getMeta(), { ...it, updated_at: 101 }), 'a rewrite of the sheet (newer updated_at) shows again');
S.setTestDate('GEOMETRY HONORS', now + 3 * DAY);
eq(S.getTests()['GEOMETRY HONORS'], now + 3 * DAY, 'a test date is kept');
S.setTestDate('GEOMETRY HONORS', 0);
ok(!('GEOMETRY HONORS' in S.getTests()), 'a test date can be removed');
await new Promise((r) => setTimeout(r, 400)); // the stores save a moment after a change
ok(!!globalThis.__mem && !!globalThis.__mem.studyMeta && !!globalThis.__mem.studyMeta['sheet-1'], 'the rename / delete record was saved to the device');

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

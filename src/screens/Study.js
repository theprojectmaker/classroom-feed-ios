// The Study tab: a short header with one button (Make a sheet), the practice you can do (flashcards, redo what you missed, the Geometry study teacher, test
// yourself), and your sheets as a plain list grouped by day, with class chips to filter. Then the sheet itself: Learn (the teaching, or a worksheet's sections),
// Practice (one question at a time, marked as you go), All questions, Flashcards and a Test. Plain white page, #1F1F1F text, hairlines, Google Sans: the look
// of the real Classroom app (no tinted cards, no icon tiles). A math sheet keeps its Comic Relief worksheet type.
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCtx } from '../ctx';
import { T, classTone } from '../theme';
import { Chip, IconBtn, MIcon, Tabs, Text, niceCourse, useLayoutWidth, useNow, whenLabel } from '../ui';
import { byClassroomOrder, useClassList } from '../classes';
import { studyView } from '../conn';
import { QuillBtn, QuillZip } from '../quillui';
import { Choice, DText, FormulaBox, LookCtx, Para, QFig, afterMenu, tick, useLook, webDir } from '../studyui';
import { Indeterminate, PillBtn, SectionHead, TextBtn, ThinProgress } from '../cleanui';
import { useLayout } from '../layout';
import { StudyBuilder, StudyBuilderModal } from './StudyBuilder';
import { Flashcards, FlashcardsModal, collectTerms, keyTerms } from './Flashcards';
import { TestRun } from './TestRun';
import { MissesModal, collectMisses } from './Misses';
import { sendFileToQuill } from '../quill';
import { STUDY_KEEP, TYPE_LABEL, answerOf, cleanSubtitle, dayLabel, dayOf, dirStyle, figCount, kindLabel, longDay, parseSheet, pdfOf, progOf, resetSheetProg, scopeLabel, setSheetProg, sheetStats, selectSheet, startSheetIn, studyArrived, studyWait, takeSheetStart, useProg, useSelectedSheet } from '../study';

const LAST = { cls: '' }; // the class chosen on the Study list is still chosen when you come back from a sheet
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const MATH = /geometry|algebra|calculus|trigonometry|\bmath/i;

/* ======================================================================= the list */

/** A row of the Practice group: a title, a line under it, a count at the right. */
function PracticeRow({ title, sub, right, onPress, disabled, busy, last }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${title}. ${sub || ''} ${right || ''}`}
      style={({ pressed, hovered }) => [s.prow, !last && s.hair, (pressed || hovered) && !disabled && { backgroundColor: '#1F1F1F0A' }]}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.prowTitle, disabled && { color: T.faint }]}>{title}</Text>
        {!!sub && <Text style={s.prowSub} numberOfLines={2}>{sub}</Text>}
        {busy && <Indeterminate style={{ marginTop: 8, maxWidth: 240 }} />}
      </View>
      {!!right && <Text style={[s.prowCount, disabled && { color: T.faint }]}>{right}</Text>}
      {!disabled && <MIcon n="chevron-right" s={22} c={T.faint} />}
    </Pressable>
  );
}

/** One sheet in the list: a small class dot, the title, one line about it, a thin progress line, "New" in plain blue text, quiet three dots. */
function SheetRow({ row, p, fresh, last, selected, onOpen, onMore }) {
  const { item, sheet, ok } = row;
  const tone = classTone(item.course);
  const stt = ok ? sheetStats(sheet, p) : null;
  const done = !!stt && stt.answered > 0 && stt.got === stt.total;
  const comic = useLook(ok ? sheet : null).comic; // a math sheet keeps its worksheet typeface even in the list
  const figs = ok ? figCount(sheet) : 0;
  const scope = ok ? scopeLabel(sheet) : '';
  const word = ok && ['guide', 'worksheet', 'teacher', 'reteach'].includes(sheet.kind) ? kindLabel(sheet.kind) : '';
  const meta = ok
    ? [niceCourse(item.course), scope && (sheet.scope === 'class' || sheet.scope === 'pick') ? scope : '', word, sheet.questions.length ? plural(sheet.questions.length, 'question') : '', figs ? plural(figs, 'figure') : '', comic || (sheet.style && sheet.style.font === 'comic') ? (sheet.kind === 'worksheet' ? 'Comic font' : 'Comic worksheet') : ''].filter(Boolean).join(' · ')
    : 'This sheet could not be read';
  return (
    <View style={[s.row, !last && s.hair, selected && s.rowOn]}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={`${ok ? sheet.title : item.title}. ${meta}`} style={({ pressed, hovered }) => [s.rowMain, (pressed || hovered) && { backgroundColor: '#1F1F1F0A' }]}>
        <View style={[s.dot, { backgroundColor: tone.solid }]} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <DText comic={false} style={s.rowTitle} numberOfLines={2}>{ok ? sheet.title : item.title}</DText>
          <Text style={[s.rowMeta, !ok && { color: T.red }]} numberOfLines={2}>{meta}</Text>
          {ok && stt.answered > 0 && (
            <View style={s.rowProg}>
              <ThinProgress value={stt.got / stt.total} color={done ? T.greenFill : T.brand} style={{ flex: 1, maxWidth: 220 }} />
              <Text style={[s.rowProgTxt, done && { color: T.green }]}>{stt.got} of {stt.total} right</Text>
            </View>
          )}
        </View>
        {fresh && <Text style={s.newTxt}>New</Text>}
      </Pressable>
      <IconBtn mi="dots-vertical" onPress={onMore} size={22} color={T.sub} />
    </View>
  );
}

/** A sheet that was asked for and is being written: a plain row with a thin line that keeps moving and an honest time; a note once it has taken long. */
function PendingRow({ q, view, last, onDismiss }) {
  const scope = q.scope === 'class' ? 'whole class' : q.scope === 'pick' ? plural(q.nItems || 1, 'assignment') : '';
  return (
    <View style={[s.row, !last && s.hair, { paddingVertical: 14, alignItems: 'flex-start' }]}>
      <View style={[s.dot, { backgroundColor: classTone(q.course).solid, marginLeft: 2, marginTop: 20 }]} />
      <View style={{ flex: 1, minWidth: 0, marginLeft: 14 }}>
        <Text style={s.rowTitle}>{view.title}</Text>
        <Text style={s.rowMeta} numberOfLines={2}>{[niceCourse(q.course), scope, q.note].filter(Boolean).join(' · ')}</Text>
        <Text style={[s.rowMeta, { marginTop: 2 }]}>{view.line}</Text>
        {!view.late && <Indeterminate style={{ marginTop: 10, maxWidth: 320 }} />}
      </View>
      {view.late && <TextBtn label="Dismiss" onPress={onDismiss} />}
    </View>
  );
}

/** "Test yourself": pick one of your sheets to be tested on (no answers until the end). */
function TestPicker({ rows, onPick, onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: Math.max(insets.top, Platform.OS === 'ios' ? 12 : 0) }}>
        <View style={s.mbar}><IconBtn mi="close" onPress={onClose} color={T.ink} /><Text style={s.mbarTitle}>Test yourself</Text></View>
        <ScrollView contentContainerStyle={s.page}>
          <View style={s.wrap}>
            <Text style={s.lead}>Pick a sheet. You answer every question first; it is marked at the end.</Text>
            {rows.map((r, k) => (
              <Pressable key={r.item.id} onPress={() => onPick(r)} accessibilityRole="button" style={({ pressed, hovered }) => [s.row, k < rows.length - 1 && s.hair, s.rowMain, (pressed || hovered) && { backgroundColor: '#1F1F1F0A' }]}>
                <View style={[s.dot, { backgroundColor: classTone(r.item.course).solid }]} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.rowTitle} numberOfLines={2}>{r.sheet.title}</Text>
                  <Text style={s.rowMeta} numberOfLines={1}>{niceCourse(r.item.course)} · {plural(r.sheet.questions.length, 'question')}</Text>
                </View>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

/** The right pane when nothing is open: where you stand, in plain rows, and the one big way to make something. */
function Overview({ stats, misses, terms, cls, onMake, onRedo, onCards }) {
  const pct = stats.answered ? Math.round((stats.right / Math.max(1, stats.answered)) * 100) : 0;
  const rows = [
    ['Sheets', stats.sheets ? `${stats.finished} finished of ${stats.sheets}` : 'None yet', stats.sheets ? stats.finished / stats.sheets : 0],
    ['Questions right', stats.qs ? `${stats.right} of ${stats.qs}${stats.answered ? ` (${pct}% of those you answered)` : ''}` : 'None yet', stats.qs ? stats.right / stats.qs : 0],
  ];
  return (
    <ScrollView contentContainerStyle={s.overPage}>
      <View style={s.overWrap}>
        <Text style={s.overTitle}>{cls ? niceCourse(cls) : 'Your study'}</Text>
        <Text style={s.overSub}>Open a sheet from the list, or make a new one.</Text>
        <View style={s.ctaRow}><PillBtn on icon="plus" label="Make a sheet" onPress={onMake} /></View>
        <SectionHead title="Where you stand" />
        {rows.map(([k, v, f], i) => (
          <View key={k} style={[s.stat, i < rows.length - 1 && s.hair]}>
            <Text style={s.statK}>{k}</Text>
            <Text style={s.statV}>{v}</Text>
            {f > 0 && <ThinProgress value={f} color={f === 1 ? T.greenFill : T.brand} style={{ marginTop: 8, maxWidth: 320 }} />}
          </View>
        ))}
        <SectionHead title="Next" />
        <PracticeRow title="Redo what you missed" sub={misses ? 'Get one right and it leaves the list' : 'Nothing missed yet'} right={misses ? plural(misses, 'question') : ''} disabled={misses < 1} onPress={onRedo} />
        <PracticeRow title="Flashcards" sub={terms ? 'The key terms from your sheets' : 'Key terms show up here when a sheet has them'} right={terms ? plural(terms, 'term') : ''} disabled={terms < 1} onPress={onCards} last />
      </View>
    </ScrollView>
  );
}

export function StudyScreen() {
  const e = useContext(AppCtx);
  const { study, studyReq, items, refresh, refreshing } = e;
  const L = useLayout();
  const split = L.cw >= 860;                // an iPad: the list on the left, the open sheet on the right
  const sel = useSelectedSheet();
  const [pane, setPane] = useState('');      // '' = the sheet (or your progress) | 'builder' = the Make a sheet form
  const openSheet = (id) => { if (split) { setPane(''); selectSheet(id); } else e.openSheet(id); };
  const prog = useProg();
  const now = useNow(15000);
  const [cls, setClsRaw] = useState(LAST.cls);
  const setCls = (v) => { LAST.cls = v; setClsRaw(v); };
  const [redo, setRedo] = useState(false);      // the "Redo what you missed" deck is open
  const [cards, setCards] = useState(false);    // the flashcards of the class are open
  const [pick, setPick] = useState(false);      // the "Test yourself" list is open
  const [builder, setBuilder] = useState(null); // { course }: the "Make a sheet" page in a pop-up, when the shell has no page for it
  const [zip, setZip] = useState(null);         // 'today' | 'week': a Send to Quill zip is being set up
  const classes = useClassList(items);

  const rows = useMemo(() => study.map((item) => { const r = parseSheet(item); return { item, ok: r.ok, sheet: r.sheet, day: dayOf(item, r.sheet), course: niceCourse(item.course) }; }), [study]);
  // every class there is (Classroom's own order), then any a sheet names that the list does not
  const allCourses = useMemo(() => [...new Set([...classes.map((c) => c.name), ...rows.map((r) => r.course)])], [classes, rows]);
  const sheetCourses = useMemo(() => allCourses.filter((c) => rows.some((r) => r.course === c)), [allCourses, rows]);
  const misses = useMemo(() => collectMisses(study, prog, cls), [study, prog, cls]); // what you got wrong on this class's sheets (all classes when none is chosen)
  const terms = useMemo(() => collectTerms(study, cls), [study, cls]);
  const geo = allCourses.filter((c) => MATH.test(c) && (!cls || cls === c));
  const shown = rows.filter((r) => !cls || r.course === cls);
  const testable = shown.filter((r) => r.ok && r.sheet.questions.length > 0);
  const pend = Object.values(studyReq || {}).filter((q) => now - q.at < STUDY_KEEP && !studyArrived(q, study) && (!cls || niceCourse(q.course) === cls)).sort((a, b) => b.at - a.at);
  const teacherQ = (c) => pend.find((q) => q.kind === 'teacher' && !q.scope && !q.item && niceCourse(q.course) === c && now - q.at < studyWait(q));

  const groups = useMemo(() => {
    const days = new Map();
    for (const r of shown) { if (!days.has(r.day)) days.set(r.day, []); days.get(r.day).push(r); }
    return [...days].sort((a, b) => b[0] - a[0]).map(([day, list]) => ({
      day, list: list.sort((a, b) => (b.item.posted_at || b.item.created_at || 0) - (a.item.posted_at || a.item.created_at || 0) || byClassroomOrder({ name: a.course }, { name: b.course })),
    }));
  }, [shown]);

  // "Make a sheet": the shell shows the builder as a page when it can (ctx.openBuilder); otherwise it opens here in a full-screen pop-up
  const startBuilder = () => { if (split) { setPane('builder'); selectSheet(''); } else if (e.openBuilder) e.openBuilder({ course: cls || '' }); else setBuilder({ course: cls || '' }); };
  const askTeacher = (course) => { const r = e.requestStudy({ course, kind: 'teacher', n: 10 }); e.notify(r === 'duplicate' ? 'Already asked: those problems are being written.' : 'Asked for practice problems. They show up here in a few minutes.'); };
  const quillMenu = () => e.openMenu([
    { label: 'Send today’s work to Quill', mi: 'calendar-today', onPress: () => afterMenu(() => setZip('today')) },
    { label: 'Send this week to Quill', mi: 'calendar-week', onPress: () => afterMenu(() => setZip('week')) },
  ]);
  const moreFor = (row) => () => {
    const f = pdfOf(row.item), st = row.ok ? sheetStats(row.sheet, progOf(prog, row.item)) : null;
    e.openMenu([
      { label: 'Open the sheet', mi: 'book-open-page-variant-outline', onPress: () => openSheet(row.item.id) },
      ...(row.ok && row.sheet.questions.length ? [{ label: 'Take it as a test', mi: 'timer-outline', onPress: () => { startSheetIn(row.item.id, 'test'); openSheet(row.item.id); } }] : []),
      ...(f ? [{ label: 'Send to Quill', mi: 'notebook-edit-outline', onPress: () => afterMenu(() => sendFileToQuill(e, f)) }, { label: 'Open the PDF', mi: 'file-pdf-box', onPress: () => afterMenu(() => e.openPreview(f, row.item.files)) }] : []),
      ...(st && st.answered ? [{ label: 'Start over', mi: 'restart', onPress: () => resetSheetProg(row.item) }] : []),
    ]);
  };
  const isFresh = (item) => { const p = prog[item.id]; return !(p && p.u === (item.updated_at || 0) && p.seen) && now - Math.max(item.updated_at || 0, item.posted_at || 0, item.created_at || 0) < 3 * 86400000; };

  const practice = [
    { k: 'cards', title: 'Flashcards', sub: terms.length ? 'The key terms from your sheets' : 'Key terms show up here when a sheet has them', right: terms.length ? plural(terms.length, 'term') : '', disabled: terms.length < 1, onPress: () => setCards(true) },
    { k: 'redo', title: 'Redo what you missed', sub: misses.length ? 'Get one right and it leaves the list' : 'Nothing missed yet', right: misses.length ? plural(misses.length, 'question') : '', disabled: misses.length < 1, onPress: () => setRedo(true) },
    ...geo.map((c) => { const q = teacherQ(c); return { k: 'teacher-' + c, title: 'Study teacher', sub: q ? `Writing practice problems · about 4 minutes` : `More practice on today’s lesson in ${c}`, right: q ? '' : '10 problems', busy: !!q, onPress: () => (q ? e.notify('Still being written. It shows up below when it is ready.') : askTeacher(c)) }; }),
    { k: 'test', title: 'Test yourself', sub: testable.length ? 'Answer without help, then see your score' : 'Make a sheet first', right: testable.length ? plural(testable.length, 'sheet') : '', disabled: testable.length < 1, onPress: () => setPick(true) },
  ];

  const stats = useMemo(() => {
    let sheets = 0, started = 0, finished = 0, qs = 0, right = 0, answered = 0;
    for (const r of shown) {
      if (!r.ok || !r.sheet.questions.length) continue;
      const st = sheetStats(r.sheet, progOf(prog, r.item));
      sheets++; qs += st.total; right += st.got; answered += st.answered;
      if (st.answered) started++;
      if (st.answered > 0 && st.got === st.total) finished++;
    }
    return { sheets, started, finished, qs, right, answered };
  }, [shown, prog]);

  const list = (
      <ScrollView contentContainerStyle={[s.page, split && s.pageSplit]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={T.faint} />}>
        <View style={split ? null : s.wrap}>
          <View style={s.headRow}>
            <Text style={s.headTxt} numberOfLines={2}>{rows.length ? `${plural(rows.length, 'sheet')} · ${sheetCourses.length} ${sheetCourses.length === 1 ? 'class' : 'classes'}` : 'Sheets, worksheets and practice for your classes'}</Text>
            <PillBtn on icon="plus" label="Make a sheet" onPress={startBuilder} />
            <IconBtn mi="dots-vertical" onPress={quillMenu} size={22} color={T.sub} />
          </View>

          <SectionHead title="Practice" style={{ marginTop: 18 }} />
          {practice.map((r, k) => <PracticeRow key={r.k} {...r} last={k === practice.length - 1} />)}

          <SectionHead title="Your sheets" count={shown.length || ''} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={{ marginHorizontal: -4 }}>
            <Chip label="All classes" on={!cls} onPress={() => setCls('')} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />
            {sheetCourses.map((c) => <Chip key={c} label={c} on={cls === c} onPress={() => setCls(c)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}
          </ScrollView>

          {pend.length > 0 && (
            <View style={{ marginTop: 4 }}>
              {pend.map((q, k) => <PendingRow key={q.key} q={q} view={studyView(e, q, now)} last={k === pend.length - 1 && groups.length === 0} onDismiss={() => e.dismissStudyReq(q.key)} />)}
            </View>
          )}

          {groups.length === 0 && pend.length === 0 && (
            <View style={s.emptyBox}>
              <Text style={s.emptyTitle}>{cls ? 'No sheets for this class yet' : 'No sheets yet'}</Text>
              <Text style={s.emptyTxt}>After each class the sheets for that class show up here. You can also make one yourself: a study guide, a worksheet like an assignment, review questions or practice problems.</Text>
              <PillBtn on icon="plus" label="Make a sheet" onPress={startBuilder} style={{ alignSelf: 'flex-start', marginTop: 14 }} />
            </View>
          )}

          {groups.map((g) => (
            <View key={g.day} style={{ marginTop: 16 }}>
              <Text style={s.day}>{dayLabel(g.day)}</Text>
              {g.list.map((row, k) => <SheetRow key={row.item.id} row={row} p={progOf(prog, row.item)} fresh={isFresh(row.item)} last={k === g.list.length - 1} selected={split && !pane && sel === row.item.id} onOpen={() => openSheet(row.item.id)} onMore={moreFor(row)} />)}
            </View>
          ))}
        </View>
      </ScrollView>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      {split ? (
        <View style={s.split}>
          <View style={s.master}>{list}</View>
          <View style={s.detail}>
            {pane === 'builder' ? <StudyBuilder key={'b' + cls} embedded course={cls} onClose={() => setPane('')} onDone={() => setPane('')} />
              : sel && study.some((i) => i.id === sel) ? <SheetScreen key={sel} id={sel} embedded />
                : <Overview stats={stats} misses={misses.length} terms={terms.length} cls={cls} onMake={startBuilder} onRedo={() => setRedo(true)} onCards={() => setCards(true)} />}
          </View>
        </View>
      ) : list}
      {redo && <MissesModal study={study} course={cls} onClose={() => setRedo(false)} />}
      {cards && <FlashcardsModal terms={terms} title={cls ? `Flashcards · ${cls}` : 'Flashcards'} onClose={() => setCards(false)} />}
      {pick && <TestPicker rows={testable} onClose={() => setPick(false)} onPick={(r) => { setPick(false); startSheetIn(r.item.id, 'test'); openSheet(r.item.id); }} />}
      {!!builder && <StudyBuilderModal course={builder.course} onClose={() => setBuilder(null)} />}
      {!!zip && <QuillZip scope={zip} onClose={() => setZip(null)} />}
    </View>
  );
}

/* ======================================================================= one sheet */

/** "Based on: …": what the sheet was made from. A title that is a post in the library opens that post. */
function BasedOn({ sources, source }) {
  const e = useContext(AppCtx);
  const list = sources.filter((x) => x.title);
  const files = (source && source.fileNames) || [];
  if (!list.length && !files.length) return null;
  const shown = list.slice(0, 3);
  return (
    <Text style={s.based} numberOfLines={3}>
      Based on{' '}
      {shown.map((x, i) => (
        <Text key={x.id || i}>
          {i > 0 ? ', ' : ''}
          {x.id && e.items.some((it) => it.id === x.id)
            ? <Text style={s.basedLink} onPress={() => e.openItem(x.id)} accessibilityRole="link">{x.title}</Text>
            : x.title}
        </Text>
      ))}
      {list.length > shown.length ? ` and ${list.length - shown.length} more` : ''}
      {files.length ? `${shown.length ? ' · ' : ''}${files.slice(0, 2).join(', ')}${files.length > 2 ? ` and ${files.length - 2} more` : ''}` : ''}
    </Text>
  );
}

/** A worksheet's sections, read out: "Part A: …", its directions and which problems it holds. */
const rangeText = (sec) => (sec.from === sec.to ? `Problem ${sec.from}` : `Problems ${sec.from} to ${sec.to}`);
function SectionsList({ sheet }) {
  if (!sheet.sections.length) return null;
  return (
    <View>
      <SectionHead title="Sections" count={sheet.sections.length} />
      {sheet.sections.map((sec, i) => (
        <View key={i} style={[s.secRow, i < sheet.sections.length - 1 && s.hair]}>
          <DText style={s.secH}>{sec.h || `Part ${i + 1}`}</DText>
          {!!sec.directions && <DText style={s.secDir}>{sec.directions}</DText>}
          <Text style={s.secRange}>{rangeText(sec)}</Text>
        </View>
      ))}
    </View>
  );
}
const sectionOf = (sheet, q) => sheet.sections.find((sc) => q.n >= sc.from && q.n <= sc.to) || null;

/** The teaching: a block for each heading (the heading with a hairline under it, the text with its bullets, then its picture when it has one). */
function Teach({ sheet, room }) {
  const look = useContext(LookCtx);
  return sheet.teach.map((b, i) => (
    <View key={i}>
      {!!b.h && <View style={s.tHeadBox}><DText style={s.tHead}>{b.h}</DText><View style={s.rule} /></View>}
      <View style={{ marginTop: b.h ? 12 : 22 }}>
        <Para text={b.t} size={look.comic ? 16.5 : 16} />
        {!!b.fig && <View style={{ marginTop: 14 }}><QFig fig={b.fig} width={Math.max(160, room - 4)} comic={look.comic} max={420} /></View>}
      </View>
    </View>
  ));
}

function Learn({ sheet, onPractice, onTest, room }) {
  const nQ = sheet.questions.length;
  const ws = sheet.layout === 'worksheet' || sheet.kind === 'worksheet';
  return (
    <View>
      {sheet.topics.length > 0 && <DText style={s.topicsLine}>{sheet.topics.join('  ·  ')}</DText>}
      {!sheet.teach.length && !sheet.tips.length && !sheet.formulas.length && !sheet.sections.length && (
        <Text style={s.quietTxt}>This sheet has no notes to read. Go straight to the questions.</Text>
      )}
      {ws && <SectionsList sheet={sheet} />}
      <FormulaBox formulas={sheet.formulas} />
      <Teach sheet={sheet} room={room} />
      {sheet.tips.length > 0 && (
        <View>
          <SectionHead title="How to use this" />
          {sheet.tips.map((t, i) => (
            <View key={i} style={s.tip}><Text style={s.tipN}>{i + 1}.</Text><DText style={s.tipTxt} selectable>{t}</DText></View>
          ))}
        </View>
      )}
      {nQ > 0 && (
        <View style={s.ctaRow}>
          <PillBtn on icon="play" label={sheet.kind === 'guide' ? `Check yourself · ${plural(nQ, 'question')}` : `Start practice · ${plural(nQ, 'question')}`} onPress={onPractice} />
          {!!onTest && <PillBtn icon="timer-outline" label="Take it as a test" onPress={onTest} />}
        </View>
      )}
    </View>
  );
}

/** What you did on the sheet: the score, what to revisit, and what to do next. */
function Summary({ item, sheet, p, run, byN, all, onTop, onTest }) {
  const stt = sheetStats(sheet, p);
  const runGot = run.filter((n) => p.got[n] === 1).length;
  const part = run.length < stt.total;
  const pct = Math.round((runGot / Math.max(1, run.length)) * 100);
  const topics = new Map();
  for (const n of stt.missed) { const t = (byN.get(n) || {}).topic; if (t) topics.set(t, (topics.get(t) || 0) + 1); }
  const missedQs = stt.missed.map((n) => byN.get(n)).filter(Boolean);
  const tone = pct >= 90 ? T.green : pct >= 70 ? T.amber : T.red;
  const msg = pct === 100 ? 'Perfect. You know this one.' : pct >= 90 ? 'Excellent. Nearly there.' : pct >= 70 ? 'Good work. Look at what you missed, then try those again.' : 'Keep going. Redo the ones you missed: it sticks the second time.';
  return (
    <View>
      <View style={s.score}>
        <Text style={[s.scoreBig, { color: tone }]}>{runGot} of {run.length}</Text>
        <Text style={s.scoreSub}>{part ? 'this round' : 'got it'} · {pct}%{part ? `  ·  overall ${stt.got} of ${stt.total}` : ''}</Text>
        <Text style={s.scoreMsg}>{msg}</Text>
      </View>
      {topics.size > 0 && <Text style={s.again}>To look at again: {[...topics].map(([t, n]) => `${t}${n > 1 ? ` (${n})` : ''}`).join('  ·  ')}</Text>}
      <View style={s.ctaRow}>
        {stt.missed.length > 0 && <PillBtn on icon="restart" label={`Redo the ${stt.missed.length === 1 ? 'one' : stt.missed.length} I missed`} onPress={() => { setSheetProg(item, { run: stt.missed.slice(), idx: 0, cur: null }); onTop(); }} />}
        <PillBtn on={!stt.missed.length} icon="refresh" label="Start over" onPress={() => { setSheetProg(item, { got: {}, run: all, idx: 0, cur: null }); onTop(); }} />
        {!!onTest && <PillBtn icon="timer-outline" label="Take it as a test" onPress={onTest} />}
      </View>
      {missedQs.length > 0 && (
        <View>
          <SectionHead title="What you missed" />
          {missedQs.slice(0, 12).map((q, k) => (
            <View key={q.n} style={[s.missed, k < Math.min(12, missedQs.length) - 1 && s.hair]}>
              <DText fallback={sheet.rtl} style={s.missedQ} selectable>{q.q}</DText>
              <Text style={s.ansL}>Answer</Text>
              <Para text={q.a} size={15} rtl={sheet.rtl} />
            </View>
          ))}
          {missedQs.length > 12 && <Text style={s.fine}>and {missedQs.length - 12} more: see All questions.</Text>}
        </View>
      )}
    </View>
  );
}

/** Practice: one question at a time. Multiple choice and True / False are marked at once; the written kinds show the answer, then you say how it went. */
function Practice({ item, sheet, p, onTop, onReveal, onTest, room }) {
  const qs = sheet.questions, total = qs.length, rtl = sheet.rtl;
  const look = useContext(LookCtx);
  const side = room >= 640;                                                      // room for the figure beside the question
  const figW = side ? Math.min(340, Math.round(room * 0.4)) : Math.min(room - 42, 420);
  const byN = useMemo(() => new Map(qs.map((q) => [q.n, q])), [qs]);
  const all = useMemo(() => qs.map((q) => q.n), [qs]);
  const run = useMemo(() => (p.run && p.run.length ? p.run.filter((n) => byN.has(n)) : all), [p.run, byN, all]);
  const idx = p.run ? Math.min(p.idx || 0, run.length) : 0;
  const stt = sheetStats(sheet, p);
  const started = !!p.run || stt.answered > 0;
  const finished = !!p.run && idx >= run.length;
  const q = finished ? null : byN.get(run[idx]);
  const cur = p.cur && q && p.cur.n === q.n ? p.cur : null;
  const [intro, setIntro] = useState(true);
  const [typed, setTyped] = useState('');
  const [hint, setHint] = useState(false);
  useEffect(() => { setTyped((cur && cur.typed) || ''); setHint(false); }, [q ? q.n : 0, p.run]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!total) return <Text style={s.quietTxt}>This sheet has no questions.</Text>;
  if (!started && intro && sheet.kind === 'teacher' && sheet.teach.length) {
    return (
      <View>
        <Text style={s.lead}>Read the method first, then try the problems.</Text>
        <FormulaBox formulas={sheet.formulas} />
        <Teach sheet={sheet} room={room} />
        <View style={s.ctaRow}><PillBtn on icon="play" label={`Start the problems · ${plural(total, 'question')}`} onPress={() => { setIntro(false); onTop(); }} /></View>
      </View>
    );
  }
  if (finished) return <Summary item={item} sheet={sheet} p={p} run={run} byN={byN} all={all} onTop={onTop} onTest={onTest} />;

  const put = (patch) => setSheetProg(item, patch);
  const base = { run: p.run || all };
  const ans = answerOf(q);
  const picked = cur && cur.pick != null ? cur.pick : null;
  const answered = !!(cur && cur.done);
  const shown = answered || !!(cur && cur.shown);
  const last = idx + 1 >= run.length;
  const mark = (ok, extra) => { tick(ok ? 'ok' : 'bad'); put({ ...base, idx, got: { ...p.got, [q.n]: ok ? 1 : 0 }, cur: { n: q.n, ...extra, done: true, ok } }); onReveal(); }; // marked: the answer and why appear
  const reveal = (extra) => { tick('tap'); put({ ...base, idx, cur: { n: q.n, shown: true, typed, ...extra } }); onReveal(); };                            // shown: you mark it yourself
  const next = () => put({ ...base, idx: idx + 1, cur: null });
  const grade = (ok) => { tick(ok ? 'ok' : 'bad'); put({ ...base, idx: idx + 1, got: { ...p.got, [q.n]: ok ? 1 : 0 }, cur: null }); };
  const choose = (value) => (ans && (ans.kind === 'mc' ? ans.index : ans.value) !== undefined ? mark(value === (ans.kind === 'mc' ? ans.index : ans.value), { pick: value }) : reveal({ pick: value }));
  const isSelf = shown && !answered; // the answer is up and waiting for "I got it" / "Missed it"
  const redo = run.length < total;
  const stateOf = (value, isRight) => (answered ? (isRight ? 'right' : value === picked ? 'wrong' : 'dim') : shown && picked === value ? 'picked' : 'idle');
  const sec = sectionOf(sheet, q);

  return (
    <View>
      {!started && !!onTest && <TextBtn label="Prefer a real test? Take it with no answers until the end" icon="timer-outline" onPress={onTest} style={{ alignSelf: 'flex-start', marginLeft: -12, marginBottom: 6 }} />}
      <View style={s.pTop}>
        <Text style={s.pCount}>{redo ? 'Redo · ' : ''}Question {idx + 1} of {run.length}</Text>
        <Text style={s.pGot}>{stt.got} of {total} right</Text>
      </View>
      <ThinProgress value={idx / run.length} style={{ marginTop: 8 }} />
      {!!sec && <DText style={s.pSection}>{[sec.h, sec.directions].filter(Boolean).join(' · ')}</DText>}

      <View style={[s.qCard, look.comic && s.qCardPaper]}>
        <View style={s.qMeta}>
          {look.comic && <Text style={s.qNum}>{q.n}.</Text>}
          <Text style={s.qType}>{TYPE_LABEL[q.type] || 'Question'}</Text>
          {!!q.topic && <DText style={s.qTopic} numberOfLines={1}>{q.topic}</DText>}
        </View>
        <View style={q.fig && side ? s.qSide : null}>
          <DText selectable fallback={rtl} style={[s.qText, look.comic && s.qTextComic, q.fig && side && { flex: 1 }]}>{q.q}</DText>
          {!!q.fig && <View style={side ? { marginLeft: 18 } : { marginTop: 14 }}><QFig fig={q.fig} width={figW} comic={look.comic} /></View>}
        </View>

        {q.type === 'mc' && (
          <View style={{ gap: 10, marginTop: 18 }}>
            {q.choices.map((c, i) => <Choice key={i} letter={String.fromCharCode(65 + i)} text={c} rtl={rtl} state={stateOf(i, !!ans && ans.kind === 'mc' && i === ans.index)} disabled={shown} onPress={() => choose(i)} />)}
          </View>
        )}
        {q.type === 'tf' && (
          <View style={s.tfRow}>
            {[true, false].map((v) => (
              <View key={String(v)} style={{ flex: 1 }}>
                <Choice letter={v ? 'T' : 'F'} text={v ? 'True' : 'False'} state={stateOf(v, !!ans && ans.kind === 'tf' && ans.value === v)} disabled={shown} onPress={() => choose(v)} />
              </View>
            ))}
          </View>
        )}
        {q.type !== 'mc' && q.type !== 'tf' && !shown && (
          <TextInput value={typed} onChangeText={setTyped} multiline placeholderTextColor={T.faint}
            placeholder={q.type === 'graph' ? 'Sketch it on paper (or in Quill), then show the answer' : q.type === 'solve' ? 'Show your work here (optional), or on paper' : 'Type your answer (optional), or just think it through'}
            style={[s.input, dirStyle(typed, rtl)]} {...webDir(dirStyle(typed, rtl))} textAlignVertical="top" />
        )}

        {!shown && !!q.hint && (
          <View style={{ marginTop: 10 }}>
            <TextBtn label={hint ? 'Hide the hint' : 'Hint'} icon="lightbulb-on-outline" onPress={() => setHint((h) => !h)} style={{ alignSelf: 'flex-start', marginLeft: -12 }} />
            {hint && <View style={s.hint}><DText style={s.hintTxt}>{q.hint}</DText></View>}
          </View>
        )}

        {q.type !== 'mc' && q.type !== 'tf' && !shown && <View style={{ marginTop: 12 }}><PillBtn on icon="eye-outline" label="Show answer" onPress={() => reveal()} style={{ alignSelf: 'flex-start' }} /></View>}
        {shown && q.type !== 'mc' && q.type !== 'tf' && !!(cur && cur.typed) && (
          <View style={s.mine}><Text style={s.ansL}>Your answer</Text><DText selectable fallback={rtl} style={s.mineTxt}>{cur.typed}</DText></View>
        )}

        {answered && (
          <View style={s.ans}>
            <Text style={[s.fbTitle, { color: cur.ok ? T.green : T.red }]}>{cur.ok ? 'Correct' : 'Not quite'}</Text>
            {!cur.ok && <DText selectable text={q.a} fallback={rtl} style={s.fbLine}>The answer is <Text style={{ fontWeight: '500' }}>{q.a}</Text></DText>}
            {!!q.why && <Para text={q.why} size={15} style={{ marginTop: 6 }} />}
            {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={Math.min(figW, room - 74)} comic={look.comic} /></View>}
          </View>
        )}
        {isSelf && (
          <View style={s.ans}>
            <Text style={s.ansL}>Answer</Text>
            <Para text={q.a || 'No model answer on this sheet.'} size={17} rtl={rtl} />
            {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={Math.min(figW, room - 74)} comic={look.comic} /></View>}
            {!!q.why && (<><Text style={[s.ansL, { marginTop: 14 }]}>{sheet.v >= 2 && q.type === 'solve' ? 'Worked solution' : 'Why'}</Text><Para text={q.why} size={15} color={T.sub} /></>)}
          </View>
        )}
      </View>

      {answered && <View style={s.ctaRow}><PillBtn on label={last ? 'See my results' : 'Next question'} onPress={next} /></View>}
      {isSelf && (
        <View style={s.ctaRow}>
          <PillBtn icon="close" label="Missed it" onPress={() => grade(false)} style={{ flex: 1 }} />
          <PillBtn on icon="check" label="I got it" onPress={() => grade(true)} style={{ flex: 1 }} />
        </View>
      )}
    </View>
  );
}

/** Every question in a list, answers behind a tap: for skimming. A worksheet shows its sections, with their directions, between the problems. */
function AllQuestions({ sheet, p, room }) {
  const [open, setOpen] = useState({});
  const [every, setEvery] = useState(false);
  const rtl = sheet.rtl;
  const look = useContext(LookCtx);
  const ws = sheet.layout === 'worksheet' || sheet.kind === 'worksheet';
  const figW = Math.min(room - 34, 400);
  const startsAt = useMemo(() => {
    const m = new Map();
    for (const sec of sheet.sections) { const first = sheet.questions.find((q) => q.n >= sec.from && q.n <= sec.to); if (first && !m.has(first.n)) m.set(first.n, sec); }
    return m;
  }, [sheet]);
  return (
    <View>
      <View style={s.allBar}>
        <Text style={s.allCount}>{plural(sheet.questions.length, 'question')}</Text>
        <TextBtn label={every ? 'Hide all answers' : 'Show all answers'} icon={every ? 'eye-off-outline' : 'eye-outline'} onPress={() => { setEvery((v) => !v); setOpen({}); }} />
      </View>
      {sheet.questions.map((q, k) => {
        const on = q.n in open ? open[q.n] : every; // a tap on one answer decides for that one; otherwise "show all" / "hide all" decides
        const g = p.got[q.n];
        const sec = startsAt.get(q.n);
        return (
          <View key={q.n}>
            {!!sec && (
              <View style={{ marginTop: k ? 8 : 0 }}>
                <SectionHead title={sec.h || 'Part'} count={rangeText(sec)} style={{ marginTop: k ? 18 : 6 }} />
                {!!sec.directions && <DText style={s.secDir}>{sec.directions}</DText>}
              </View>
            )}
            <View style={[s.aq, !sec && k > 0 && s.hairTop]}>
              <Text style={[s.aqNum, look.comic && s.aqNumComic]}>{ws ? q.n : k + 1}.</Text>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.aqType}>{TYPE_LABEL[q.type] || 'Question'}{q.topic ? ` · ${q.topic}` : ''}{g === 1 ? '  ·  got it' : g === 0 ? '  ·  missed' : ''}</Text>
                <DText selectable fallback={rtl} style={[s.aQ, look.comic && { fontSize: 18, lineHeight: 27 }]}>{q.q}</DText>
                {!!q.fig && <View style={{ marginTop: 12 }}><QFig fig={q.fig} width={figW} comic={look.comic} /></View>}
                {q.type === 'mc' && (
                  <View style={{ gap: 6, marginTop: 10 }}>
                    {q.choices.map((c, i) => (
                      <View key={i} style={[s.aChoice, { flexDirection: isRtlText(c, rtl) ? 'row-reverse' : 'row' }]}>
                        <Text style={s.aLetter}>{String.fromCharCode(65 + i)}</Text>
                        <DText selectable fallback={rtl} style={[s.aChoiceTxt, { flex: 1 }]}>{c}</DText>
                      </View>
                    ))}
                  </View>
                )}
                {on ? (
                  <View style={s.ans}>
                    <Text style={s.ansL}>Answer</Text>
                    <Para text={q.a || 'No model answer on this sheet.'} size={16} rtl={rtl} />
                    {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={Math.min(figW, room - 66)} comic={look.comic} /></View>}
                    {!!q.why && (<><Text style={[s.ansL, { marginTop: 12 }]}>{sheet.v >= 2 && q.type === 'solve' ? 'Worked solution' : 'Why'}</Text><Para text={q.why} size={14.5} color={T.sub} /></>)}
                    <TextBtn label="Hide" onPress={() => setOpen((o) => ({ ...o, [q.n]: !on }))} style={{ alignSelf: 'flex-start', marginLeft: -12, marginTop: 4 }} />
                  </View>
                ) : (
                  <TextBtn label="Show answer" icon="eye-outline" onPress={() => setOpen((o) => ({ ...o, [q.n]: !on }))} style={{ alignSelf: 'flex-start', marginLeft: -12, marginTop: 6 }} />
                )}
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}
const isRtlText = (t, rtl) => dirStyle(t, rtl).writingDirection === 'rtl';

export function SheetScreen({ id, embedded }) {
  const e = useContext(AppCtx);
  const L = useLayout();
  // On an iPad the sheet lives in the Study tab's right pane: opened as a full page from anywhere, this hands over to the tab with the sheet selected.
  const handOver = !embedded && L.cw >= 860;
  useEffect(() => { if (handOver) { selectSheet(id); e.goTab('study'); } }, [handOver, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const item = e.study.find((i) => i.id === id);
  const prog = useProg();
  const { width } = useWindowDimensions();
  const [cw, onPageLayout] = useLayoutWidth(width - (e.sideW || 0));
  const [mode, setMode] = useState(() => takeSheetStart(id)); // the tab you picked (or were sent to); until then a sensible one
  const scroller = useRef(null);
  const parsed = useMemo(() => (item ? parseSheet(item) : { ok: false, sheet: null }), [item]);
  const look = useLook(parsed.ok ? parsed.sheet : null); // a math sheet is drawn in Comic Relief, like the worksheets it copies
  const p = item ? progOf(prog, item) : null;
  // opening a sheet marks it seen (the "New" tag and the number beside Study in the menu go)
  useEffect(() => { if (item && !p.seen) setSheetProg(item, { seen: true }); }, [item && item.id, item && item.updated_at, p && p.seen]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = () => scroller.current && scroller.current.scrollTo({ y: 0, animated: false });
  useEffect(() => { top(); }, [mode, p && p.idx, p && p.run]); // a new question or tab starts at the top
  const reveal = () => setTimeout(() => scroller.current && scroller.current.scrollToEnd({ animated: true }), 140); // the answer and the Next button come into view

  if (handOver) return <View style={{ flex: 1, backgroundColor: '#fff' }} />;
  if (!item) {
    return (
      <View style={s.none}>
        <Text style={s.noneTxt}>This sheet is not here any more.</Text>
        <PillBtn label="Back to Study" onPress={() => e.goTab('study')} />
      </View>
    );
  }
  const pdf = pdfOf(item);
  if (!parsed.ok) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <ScrollView contentContainerStyle={s.sheetPage}>
          <View style={s.wrapSheet}>
            <Text style={s.badTitle}>This sheet could not be read</Text>
            <Text style={s.fine}>Pull down on the Study list to refresh: the sheet may still be being rewritten.</Text>
            {pdf ? <View style={s.actions}><QuillBtn file={pdf} kind="outline" /><PillBtn icon="file-pdf-box" label="Open PDF" onPress={() => e.openPreview(pdf, item.files)} /></View> : null}
          </View>
        </ScrollView>
      </View>
    );
  }
  const sheet = parsed.sheet, stt = sheetStats(sheet, p), tone = classTone(item.course);
  const guide = sheet.kind === 'guide', nQ = sheet.questions.length;
  const startMode = p.run || stt.answered ? 'practice' : guide || sheet.kind === 'worksheet' || sheet.teach.length || sheet.tips.length ? 'learn' : 'practice';
  const tab = mode || startMode;
  const hasCards = keyTerms(sheet).length >= 3;
  const tabs = guide
    ? [['learn', 'Learn'], ...(nQ ? [['practice', 'Self-check']] : []), ...(hasCards ? [['cards', 'Flashcards']] : []), ...(tab === 'test' ? [['test', 'Test']] : [])]
    : [['learn', 'Learn'], ['practice', 'Practice'], ['all', 'All questions'], ...(hasCards ? [['cards', 'Flashcards']] : []), ...(tab === 'test' ? [['test', 'Test']] : [])];
  const scopeTxt = scopeLabel(sheet);
  const meta = [nQ ? plural(nQ, 'question') : '', figCount(sheet) ? plural(figCount(sheet), 'figure') : '', sheet.date ? longDay(sheet.date) : '', sheet.period ? `Period ${sheet.period}` : '', (sheet.made || item.posted_at) ? `made ${whenLabel(sheet.made || item.posted_at).toLowerCase()}` : ''].filter(Boolean).join(' · ');
  const sub = cleanSubtitle(sheet.subtitle);

  const header = (
    <View style={s.head}>
      <View style={s.kicker}>
        <View style={[s.dot, { backgroundColor: tone.solid, marginLeft: 0 }]} />
        <Text style={s.kickerTxt} numberOfLines={1}>{[niceCourse(item.course), kindLabel(sheet.kind), scopeTxt && (sheet.scope === 'class' || sheet.scope === 'pick') ? scopeTxt : ''].filter(Boolean).join(' · ')}</Text>
      </View>
      <DText style={s.hTitle}>{sheet.title}</DText>
      {!!sub && <DText style={s.hSub}>{sub}</DText>}
      <BasedOn sources={sheet.sources} source={sheet.source} />
      <Text style={s.hMeta}>{meta}</Text>
      {sheet.fallback && <Text style={s.fallbackTxt}>Nothing new was posted in this class that day, so this reviews the latest notes or lab instead.</Text>}
      <View style={s.actions}>
        {pdf ? <QuillBtn file={pdf} kind="outline" /> : null}
        {pdf ? <PillBtn icon="file-pdf-box" label="Open PDF" onPress={() => e.openPreview(pdf, item.files)} /> : <Text style={s.fine}>No printable PDF came with this sheet.</Text>}
        {nQ > 0 && <PillBtn icon="timer-outline" label="Take it as a test" onPress={() => setMode('test')} />}
      </View>
      <View style={[s.rule, { marginTop: 18 }]} />
    </View>
  );

  const room = Math.max(280, Math.min(cw - 32, 780)); // the width the sheet's own content has (the page's padding and its maximum width taken off)
  return (
    <LookCtx.Provider value={look}>
      <View style={{ flex: 1, backgroundColor: '#fff' }} onLayout={onPageLayout}>
        <Tabs fill={cw < 640} options={tabs} value={tab} onChange={setMode} />
        <ScrollView ref={scroller} contentContainerStyle={s.sheetPage} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive">
          <View style={s.wrapSheet}>
            {tab !== 'practice' && tab !== 'cards' && tab !== 'test' && header}
            {tab === 'learn' && <Learn sheet={sheet} onPractice={() => setMode('practice')} onTest={nQ ? () => setMode('test') : null} room={room} />}
            {tab === 'practice' && <View style={{ paddingTop: 14 }}><Practice item={item} sheet={sheet} p={p} onTop={top} onReveal={reveal} onTest={() => setMode('test')} room={room} /></View>}
            {tab === 'all' && <AllQuestions sheet={sheet} p={p} room={room} />}
            {tab === 'cards' && <View style={{ paddingTop: 14 }}><Flashcards sheet={sheet} /></View>}
            {tab === 'test' && <View style={{ paddingTop: 14 }}><TestRun item={item} sheet={sheet} room={room} onRedo={(ns) => { setSheetProg(item, { run: ns.slice(), idx: 0, cur: null }); setMode('practice'); }} onDone={() => setMode('learn')} /></View>}
          </View>
        </ScrollView>
      </View>
    </LookCtx.Provider>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 140 },
  sheetPage: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 56 }, // (little room under a sheet, so scrolling to the Next button keeps the question in view)
  wrap: { width: '100%', maxWidth: 820, alignSelf: 'center' },
  wrapSheet: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  hair: { borderBottomWidth: 1, borderBottomColor: T.line },
  split: { flex: 1, flexDirection: 'row' },
  master: { width: 380, borderRightWidth: 1, borderRightColor: T.line },
  detail: { flex: 1, minWidth: 0 },
  pageSplit: { paddingHorizontal: 16, paddingBottom: 60 },
  rowOn: { backgroundColor: '#F1F3F4' },
  rowProg: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
  rowProgTxt: { fontSize: 12.5, color: T.sub },
  overPage: { paddingHorizontal: 32, paddingTop: 24, paddingBottom: 60 },
  overWrap: { width: '100%', maxWidth: 560 },
  overTitle: { fontSize: 24, lineHeight: 32, color: T.ink },
  overSub: { fontSize: 14, color: T.sub, marginTop: 4 },
  stat: { paddingVertical: 14 },
  statK: { fontSize: 13, color: T.sub },
  statV: { fontSize: 18, lineHeight: 24, color: T.ink, marginTop: 2 },
  hairTop: { borderTopWidth: 1, borderTopColor: T.line },
  rule: { height: 1, backgroundColor: T.line },
  lead: { fontSize: 15, lineHeight: 22, color: T.sub, marginTop: 4, marginBottom: 10 },

  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48 },
  headTxt: { flex: 1, fontSize: 14, lineHeight: 20, color: T.sub },
  chips: { gap: 8, paddingVertical: 12, paddingHorizontal: 4, alignItems: 'center' },
  day: { fontSize: 14, fontWeight: '500', color: T.sub, marginBottom: 2 },
  prow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64, paddingVertical: 10 },
  prowTitle: { fontSize: 16, lineHeight: 22, color: T.ink },
  prowSub: { fontSize: 13, lineHeight: 18, color: T.sub, marginTop: 1 },
  prowCount: { fontSize: 14, color: T.sub },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 14, paddingRight: 6 },
  dot: { width: 10, height: 10, borderRadius: 5, marginTop: 7, marginLeft: 2 },
  rowTitle: { fontSize: 16, lineHeight: 22, fontWeight: '400', color: T.ink },
  rowMeta: { fontSize: 13, lineHeight: 18, color: T.sub, marginTop: 2 },
  newTxt: { fontSize: 12.5, fontWeight: '500', color: T.brand, marginTop: 3 },
  emptyBox: { paddingVertical: 24 },
  emptyTitle: { fontSize: 16, color: T.ink },
  emptyTxt: { fontSize: 14, lineHeight: 21, color: T.sub, marginTop: 4, maxWidth: 520 },
  mbar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4 },
  mbarTitle: { fontSize: 18, fontWeight: '400', color: T.ink, marginLeft: 4 },

  head: { paddingTop: 6 },
  kicker: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kickerTxt: { flexShrink: 1, fontSize: 13, color: T.sub },
  hTitle: { fontSize: 24, lineHeight: 32, color: T.ink, marginTop: 8 },
  hSub: { fontSize: 15, color: T.sub, marginTop: 4, lineHeight: 21 },
  hMeta: { fontSize: 13, color: T.faint, marginTop: 8 },
  based: { fontSize: 14, color: T.sub, marginTop: 8, lineHeight: 20 },
  basedLink: { color: T.brand },
  fallbackTxt: { fontSize: 13.5, lineHeight: 19, color: T.sub, marginTop: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16, alignItems: 'center' },
  fine: { fontSize: 13, color: T.sub, lineHeight: 18 },
  topicsLine: { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 14 },
  quietTxt: { fontSize: 15, color: T.sub, lineHeight: 21, marginTop: 16 },
  secRow: { paddingVertical: 14 },
  secH: { fontSize: 16, fontWeight: '500', color: T.ink, lineHeight: 22 },
  secDir: { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 3 },
  secRange: { fontSize: 13, color: T.faint, marginTop: 4 },
  tHeadBox: { marginTop: 28 },
  tHead: { fontSize: 18, lineHeight: 24, color: T.ink, paddingBottom: 6 },
  tip: { flexDirection: 'row', gap: 8, paddingTop: 10 },
  tipN: { fontSize: 15, lineHeight: 22, color: T.sub, minWidth: 22 },
  tipTxt: { flex: 1, fontSize: 15, lineHeight: 22, color: T.ink },
  ctaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 24 },

  pTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  pCount: { fontSize: 14, fontWeight: '500', color: T.ink },
  pGot: { fontSize: 13, color: T.sub },
  pSection: { fontSize: 13.5, lineHeight: 19, color: T.sub, marginTop: 12 },
  qCard: { marginTop: 16, backgroundColor: '#fff', borderRadius: 12, borderWidth: 1, borderColor: T.line, padding: 20 },
  qCardPaper: { borderColor: '#C4C7C5' },
  qNum: { fontSize: 20, lineHeight: 24, fontWeight: '700', color: T.ink, fontFamily: 'ComicRelief_700Bold' },
  qSide: { flexDirection: 'row', alignItems: 'flex-start' },
  qTextComic: { fontSize: 20, lineHeight: 31 },
  qMeta: { flexDirection: 'row', alignItems: 'baseline', gap: 10, marginBottom: 8 },
  qType: { fontSize: 12.5, color: T.faint },
  qTopic: { flex: 1, fontSize: 13, color: T.sub },
  qText: { fontSize: 21, lineHeight: 30, color: T.ink },
  tfRow: { flexDirection: 'row', gap: 12, marginTop: 18 },
  input: { minHeight: 110, maxHeight: 280, marginTop: 18, borderRadius: 8, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, lineHeight: 24, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none' },
  hint: { marginTop: 4, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: T.line },
  hintTxt: { fontSize: 15, lineHeight: 21, color: T.sub },
  mine: { marginTop: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: T.line },
  mineTxt: { fontSize: 15.5, lineHeight: 22, color: T.ink, marginTop: 2 },
  ans: { marginTop: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: T.line },
  ansL: { fontSize: 12, fontWeight: '700', color: T.sub, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4 },
  fbTitle: { fontSize: 17, fontWeight: '500' },
  fbLine: { fontSize: 16, lineHeight: 23, color: T.ink, marginTop: 6 },
  score: { paddingTop: 12, paddingBottom: 6 },
  scoreBig: { fontSize: 48, lineHeight: 56 },
  scoreSub: { fontSize: 15, color: T.sub },
  scoreMsg: { fontSize: 16, color: T.ink, marginTop: 8, lineHeight: 23 },
  again: { fontSize: 14, lineHeight: 20, color: T.red, marginTop: 14 },
  missed: { paddingVertical: 14 },
  missedQ: { fontSize: 15.5, lineHeight: 22, color: T.ink, marginBottom: 8, fontWeight: '500' },
  allBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 },
  allCount: { fontSize: 14, color: T.sub },
  aq: { flexDirection: 'row', gap: 12, paddingVertical: 18 },
  aqNum: { width: 30, fontSize: 16, lineHeight: 25, fontWeight: '500', color: T.sub },
  aqNumComic: { fontFamily: 'ComicRelief_700Bold', fontWeight: '700', color: T.ink, fontSize: 18 },
  aqType: { fontSize: 12.5, color: T.faint, marginBottom: 3 },
  aQ: { fontSize: 17, lineHeight: 25, color: T.ink },
  aChoice: { gap: 10, alignItems: 'flex-start', paddingVertical: 2 },
  aLetter: { width: 22, fontSize: 14, fontWeight: '500', color: T.sub, lineHeight: 22 },
  aChoiceTxt: { fontSize: 15.5, lineHeight: 22, color: T.ink },
  none: { flex: 1, backgroundColor: '#fff', alignItems: 'flex-start', justifyContent: 'center', gap: 14, padding: 30 },
  noneTxt: { fontSize: 16, color: T.sub },
  badTitle: { fontSize: 18, fontWeight: '500', color: T.red, marginTop: 20 },
});

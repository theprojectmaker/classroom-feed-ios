// The Study tab: the review and teaching sheets your PC writes after each class (and the ones you ask for), grouped by day and class, with
// progress; and the sheet itself, in three ways: Learn (the teaching), Practice (one question at a time, marked as you go) and All questions.
// Looks like the rest of the app (Google Classroom's colours and Google Sans, Classroom's cards and tabs).
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { AppCtx } from '../ctx';
import { T, classTone } from '../theme';
import { Btn, Chip, Empty, GroupHead, IconBtn, MIcon, Pill, Progress, Tabs, Text, niceCourse, st, useLayoutWidth, useNow, whenLabel } from '../ui';
import { byClassroomOrder, classSection, useClassList } from '../classes';
import { studyView } from '../conn';
import { QuillBtn, QuillZip } from '../quillui';
import { AnswerBody, Choice, DText, FormulaBox, LookCtx, Para, QFig, QParts, afterMenu, isBigQuestion, tick, useLook, webDir } from '../studyui';
import { StudyBuilderModal } from './StudyBuilder';
import { Flashcards, keyTerms } from './Flashcards';
import { TestRun } from './TestRun';
import { MissesModal, collectMisses } from './Misses';
import { useSheetActions } from './SheetActions';
import { sendFileToQuill } from '../quill';
import { KIND_ICON, KIND_TONE, STUDY_KEEP, STUDY_WAIT, TYPE_LABEL, answerOf, cleanSubtitle, dayLabel, dayOf, daysUntil, diffLabel, dirStyle, isHidden, kindLabel, longDay, parseSheet, pdfOf, progOf, resetSheetProg, scopeLabel, setSheetProg, sheetHaystack, sheetMatches, sheetName, sheetStats, studyArrived, studySummary, summaryLine, testLabel, useMeta, useProg, useTests } from '../study';

const LAST = { cls: '' }; // the class chosen on the Study list is still chosen when you come back from a sheet
const letterOf = (name) => String(name || '?').trim().charAt(0).toUpperCase() || '?';
const chunk = (list, k) => { const out = []; for (let i = 0; i < list.length; i += k) out.push(list.slice(i, i + k)); return out; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const BIG = { height: 48, borderRadius: 24 }; // main buttons here are 48 high (the app's own are 40): quicker to hit while studying
const MAGNIFIER_W = 58;                        // the search magnifier beside Send to Quill: 48 wide + the gap before it

/* ======================================================================= the list */

/** The round badge of a class, as in the side menu. */
function ClassLabel({ name }) {
  const tone = classTone(name), sec = classSection(name);
  return (
    <View style={s.clsRow}>
      <View style={[s.clsDot, { backgroundColor: tone.bg }]}><Text style={[s.clsDotTxt, { color: tone.fg }]}>{letterOf(name)}</Text></View>
      <Text style={s.clsName} numberOfLines={1}>{niceCourse(name)}</Text>
      {!!sec && <Text style={s.clsSec} numberOfLines={1}>{sec}</Text>}
    </View>
  );
}

/** One sheet in the list: title, subtitle, kind, number of questions, a PDF mark and how far you are. */
function SheetCard({ row, p, fresh, onOpen, onMore }) {
  const { item, sheet, ok } = row;
  const tone = classTone(item.course);
  const kind = ok ? sheet.kind : 'review';
  const stt = ok ? sheetStats(sheet, p) : null;
  const sub = ok ? cleanSubtitle(sheet.subtitle) : 'This sheet could not be read';
  const done = stt && stt.answered > 0 && stt.got === stt.total;
  const chip = ok ? scopeLabel(sheet) : '';
  const comic = useLook(ok ? sheet : null).comic; // a math sheet keeps its worksheet typeface even in the list
  const figs = ok ? sheet.questions.filter((q) => q.fig).length : 0;
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${row.name}, ${ok ? plural(sheet.questions.length, 'question') : ''}`} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
      <View style={[s.cardIcon, { backgroundColor: done ? T.greenSoft : tone.bg }]}><MIcon n={done ? 'check' : KIND_ICON[kind] || KIND_ICON.review} s={22} c={done ? T.green : tone.fg} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <DText comic={comic} style={s.cardTitle} numberOfLines={2}>{row.name}</DText>
        {!!sub && <DText comic={comic} style={[s.cardSub, !ok && { color: T.red }]} numberOfLines={2}>{sub}</DText>}
        <View style={s.meta}>
          <Pill label={kindLabel(kind)} tone={KIND_TONE[kind] || 'gray'} />
          {ok && !!sheet.diff && <Pill label={diffLabel(sheet.diff)} tone="gray" />}
          {!!chip && <Pill label={chip} tone={sheet.scope === 'class' ? 'violet' : sheet.scope === 'pick' ? 'green' : 'gray'} icon={sheet.scope === 'class' ? 'school-outline' : sheet.scope === 'pick' ? 'checkbox-outline' : undefined} />}
          {ok && <Text style={s.metaTxt}>{plural(sheet.questions.length, 'question')}</Text>}
          {figs > 0 && <View style={s.pdf}><MIcon n="chart-line-variant" s={18} c={T.sub} /><Text style={s.metaTxt}>{plural(figs, 'figure')}</Text></View>}
          {!!pdfOf(item) && <View style={s.pdf}><MIcon n="file-pdf-box" s={18} c="#D93025" /><Text style={s.metaTxt}>PDF</Text></View>}
          {fresh && <Pill label="New" tone="blue" />}
        </View>
        {ok && (stt.answered === 0
          ? <Text style={s.notStarted}>Not started</Text>
          : (
            <View style={s.progRow}>
              <Progress value={stt.got / stt.total} color={done ? T.greenFill : T.brand} style={{ flex: 1, backgroundColor: '#fff' }} />
              <Text style={[s.progTxt, done && { color: T.green }]}>{stt.got} of {stt.total} got it</Text>
            </View>
          ))}
      </View>
      <IconBtn mi="dots-vertical" onPress={onMore} size={22} style={{ marginRight: -10, alignSelf: 'flex-start' }} />
    </Pressable>
  );
}

/** A sheet that was asked for and is being written: a spinner while it is, a note once it has taken long. */
function PendingCard({ q, view, onDismiss }) {
  const tone = classTone(q.course);
  return (
    <View style={[s.card, s.cardPending]}>
      <View style={[s.cardIcon, { backgroundColor: tone.bg }]}>{view.late ? <MIcon n="clock-outline" s={22} c={tone.fg} /> : <ActivityIndicator size="small" color={tone.fg} />}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.cardTitle}>{view.title}</Text>
        <Text style={s.cardSub} numberOfLines={2}>{niceCourse(q.course)}{q.scope === 'class' ? ' · whole class' : q.scope === 'pick' ? ` · ${plural(q.nItems || 1, 'assignment')}` : ''}{q.diff ? ` · ${diffLabel(q.diff)}` : ''}{q.note ? ` · ${q.note}` : ''}</Text>
        <Text style={[s.cardSub, { marginTop: 4 }]}>{view.line}</Text>
      </View>
      {view.late && <Btn small kind="ghost" label="Dismiss" onPress={onDismiss} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} />}
    </View>
  );
}

/** The big way in: pick a whole class or specific assignments and make a review sheet from them. */
function Hero({ course, onStart }) {
  return (
    <View style={s.hero}>
      <View style={s.heroGlow} />
      <View style={s.heroTop}>
        <View style={s.heroIcon}><MIcon n="book-open-page-variant" s={30} c={T.brandContainerOn} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.heroTitle}>Make a review sheet</Text>
          <Text style={s.heroSub}>{course ? niceCourse(course) : 'A whole class, or just the assignments your test is on'}</Text>
        </View>
      </View>
      <Text style={s.heroTxt}>Teaching, questions with answers, and a printable PDF. Math sheets look like your teacher’s worksheets, with real graphs and figures.</Text>
      <Btn mi="plus" label="Choose what to study" onPress={onStart} style={[BIG, { alignSelf: 'flex-start' }]} />
    </View>
  );
}

/** What you got wrong on your sheets, ready to redo in one go. */
function MissesCard({ n, sheets, onStart }) {
  return (
    <Pressable onPress={onStart} accessibilityRole="button" accessibilityLabel={`Redo what you missed: ${n} questions`} style={({ pressed }) => [s.misses, pressed && { opacity: 0.88 }]}>
      <View style={s.missesIcon}><MIcon n="history" s={26} c={T.red} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.missesTitle}>Redo what you missed</Text>
        <Text style={s.missesSub}>{plural(n, 'question')} from {plural(sheets, 'sheet')}. Get one right and it leaves the list.</Text>
      </View>
      <MIcon n="chevron-right" s={24} c={T.sub} />
    </Pressable>
  );
}

/** Geometry only: more practice on today's lesson (the PC picks the material: today's, or the last day that had any). */
function TeacherCard({ course, busy, onAsk }) {
  const tone = classTone(course);
  return (
    <View style={[s.teacher, { backgroundColor: tone.bg }]}>
      <View style={[s.tGlow, { backgroundColor: tone.solid }]} />
      <View style={s.tTop}>
        <View style={s.tIcon}><MIcon n="human-male-board" s={28} c={tone.fg} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.tTitle}>Study teacher</Text>
          <Text style={s.tSub}>More practice on today’s lesson</Text>
        </View>
      </View>
      <Text style={s.tTxt}>Ten practice problems on today’s material (or the last day that had any), with the method explained first.</Text>
      <Btn mi="lightning-bolt-outline" label={busy ? 'Writing your problems…' : 'Give me practice problems'} loading={busy} onPress={onAsk} style={[BIG, { alignSelf: 'flex-start' }]} />
    </View>
  );
}

export function StudyScreen() {
  const e = useContext(AppCtx);
  const { study, studyReq, items, openSheet, refresh, refreshing } = e;
  const prog = useProg();
  const now = useNow(15000);
  const { width } = useWindowDimensions();
  const [cw, onPageLayout] = useLayoutWidth(width - (e.sideW || 0));
  const [cls, setClsRaw] = useState(LAST.cls);
  const setCls = (v) => { LAST.cls = v; setClsRaw(v); };
  const [redo, setRedo] = useState(false); // the "Redo what you missed" deck is open
  const [builder, setBuilder] = useState(null); // { course }: the "Make a review sheet" page in a pop-up, when the shell has no page for it
  const [zip, setZip] = useState(null); // 'today' | 'week': a Send to Quill zip is being set up
  const classes = useClassList(items);
  const narrow = cw < 600;
  const cols = cw >= 920 ? 2 : 1;
  const meta = useMeta();                      // sheets you renamed or deleted here (only on this device)
  const tests = useTests();                    // the test dates you set
  const actions = useSheetActions();
  const [searching, setSearching] = useState(false); // the magnifier next to Send to Quill: a plain search field above the chips
  const [query, setQuery] = useState('');
  const [redoCls, setRedoCls] = useState('');        // the class whose misses the "Redo what you missed" of a test date opens
  const [chipBox, setChipBox] = useState(0);         // how wide the strip of class chips is, and how wide the chips themselves are: does the magnifier fit beside Send to Quill?
  const [chipFull, setChipFull] = useState(0);
  const [inBar, setInBar] = useState(cw >= 920);

  const visibleStudy = useMemo(() => study.filter((i) => !isHidden(meta, i)), [study, meta]);
  const rows = useMemo(() => visibleStudy.map((item) => {
    const r = parseSheet(item), name = sheetName(meta, item, r.ok ? r.sheet.title : item.title);
    return { item, ok: r.ok, sheet: r.sheet, name, hay: sheetHaystack(item, r.sheet, name), day: dayOf(item, r.sheet), course: niceCourse(item.course) };
  }), [visibleStudy, meta]);
  // every class there is (Classroom's own order), then any a sheet names that the list does not
  const allCourses = useMemo(() => [...new Set([...classes.map((c) => c.name), ...rows.map((r) => r.course)])], [classes, rows]);
  const sheetCourses = useMemo(() => allCourses.filter((c) => rows.some((r) => r.course === c)), [allCourses, rows]);
  const misses = useMemo(() => collectMisses(visibleStudy, prog, cls), [visibleStudy, prog, cls]); // what you got wrong on this class's sheets (all classes when none is chosen)
  const geo = allCourses.filter((c) => /geometry/i.test(c) && (!cls || cls === c));
  const words = searching ? query.trim() : '';
  const shown = rows.filter((r) => (!cls || r.course === cls) && sheetMatches(r.hay, words));
  const line = summaryLine(studySummary(shown, prog)); // "7 sheets · 3 finished · 56% right": quiet, and only once you have answered something
  // the next test you set a date for (this class's when one is chosen): a thin row with the two things worth doing before it
  const nextTest = useMemo(() => { const hit = Object.entries(tests).filter(([c, ms]) => daysUntil(ms, now) >= 0 && (!cls || c === cls)).sort((a, b) => a[1] - b[1])[0]; return hit ? { course: hit[0], ms: hit[1] } : null; }, [tests, cls, now]);
  const testMisses = useMemo(() => (nextTest ? collectMisses(visibleStudy, prog, nextTest.course).length : 0), [nextTest, visibleStudy, prog]);
  const pend = Object.values(studyReq || {}).filter((q) => now - q.at < STUDY_KEEP && !studyArrived(q, study) && (!cls || niceCourse(q.course) === cls)).sort((a, b) => b.at - a.at);
  const teacherBusy = (c) => pend.some((q) => q.kind === 'teacher' && niceCourse(q.course) === c && now - q.at < STUDY_WAIT);

  const groups = useMemo(() => {
    const days = new Map();
    for (const r of shown) {
      if (!days.has(r.day)) days.set(r.day, new Map());
      const byCls = days.get(r.day);
      if (!byCls.has(r.course)) byCls.set(r.course, []);
      byCls.get(r.course).push(r);
    }
    return [...days].sort((a, b) => b[0] - a[0]).map(([day, byCls]) => ({
      day, count: [...byCls.values()].reduce((n, l) => n + l.length, 0),
      classes: [...byCls].map(([name, list]) => ({ name, list: list.sort((a, b) => (b.item.posted_at || b.item.created_at || 0) - (a.item.posted_at || a.item.created_at || 0)) }))
        .sort((a, b) => byClassroomOrder({ name: a.name }, { name: b.name })),
    }));
  }, [shown]);

  // "Make a review sheet": the shell shows the builder as a page when it can (ctx.openBuilder); otherwise it opens here in a full-screen pop-up
  const startBuilderFor = (course) => { if (e.openBuilder) e.openBuilder({ course }); else setBuilder({ course }); };
  const startBuilder = () => startBuilderFor(cls || '');
  const askTeacher = (course) => { const r = e.requestStudy({ course, kind: 'teacher', n: 10 }); e.notify(r === 'duplicate' ? 'Already asked: your PC is writing those problems.' : 'Asked your PC for practice problems. They show up here in about a minute.'); };
  const quillMenu = () => e.openMenu([
    { label: 'Today’s work', mi: 'calendar-today', onPress: () => afterMenu(() => setZip('today')) },
    { label: 'This week', mi: 'calendar-week', onPress: () => afterMenu(() => setZip('week')) },
  ]);
  const moreFor = (row) => () => {
    const f = pdfOf(row.item), st = row.ok ? sheetStats(row.sheet, progOf(prog, row.item)) : null;
    e.openMenu([
      { label: 'Open the sheet', mi: 'book-open-page-variant-outline', onPress: () => openSheet(row.item.id) },
      ...(f ? [{ label: 'Send to Quill', mi: 'notebook-edit-outline', onPress: () => afterMenu(() => sendFileToQuill(e, f)) }, { label: 'Open the PDF', mi: 'file-pdf-box', onPress: () => afterMenu(() => e.openPreview(f, row.item.files)) }] : []),
      ...(st && st.answered ? [{ label: 'Start over', mi: 'restart', onPress: () => resetSheetProg(row.item) }] : []),
      ...actions.items(row.item, row.sheet, row.name),
    ]);
  };
  const isFresh = (item) => { const p = prog[item.id]; return !(p && p.u === (item.updated_at || 0) && p.seen) && now - Math.max(item.updated_at || 0, item.posted_at || 0, item.created_at || 0) < 3 * 86400000; };

  // the magnifier sits next to Send to Quill when the class chips still fit with it there; when they would be cut off by it, it moves to the line under the chips
  // instead, so the chips row looks exactly as it did (a phone: its own row has room)
  useEffect(() => {
    if (narrow || !chipBox || !chipFull) return;
    const room = chipBox + (inBar ? MAGNIFIER_W : 0); // the room the chips have without the magnifier
    const next = chipFull + MAGNIFIER_W <= room;
    if (next !== inBar) setInBar(next);
  }, [narrow, chipBox, chipFull, inBar]);
  const iconInBar = narrow || inBar;
  const chips = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} style={{ flex: 1 }} onLayout={(ev) => setChipBox(ev.nativeEvent.layout.width)} onContentSizeChange={(w) => setChipFull(w)}>
      <Chip label="All classes" on={!cls} onPress={() => setCls('')} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />
      {sheetCourses.map((c) => <Chip key={c} label={c} on={cls === c} onPress={() => setCls(c)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}
    </ScrollView>
  );
  const searchBtn = (
    <Pressable onPress={() => { setSearching((v) => !v); setQuery(''); }} accessibilityRole="button" accessibilityLabel={searching ? 'Close the search' : 'Search your sheets'} accessibilityState={{ expanded: searching }}
      style={({ pressed }) => [st.iconBtn, searching && { backgroundColor: T.brandSoft }, pressed && { backgroundColor: T.fill }]}>
      <MIcon n={searching ? 'close' : 'magnify'} s={24} c={searching ? T.brandOn : T.sub} />
    </Pressable>
  );
  const buttons = (
    <View style={s.btns}>
      <Btn kind="soft" mi="notebook-edit-outline" label="Send to Quill" onPress={quillMenu} style={BIG} />
      {iconInBar && searchBtn}
    </View>
  );
  // a plain search field above the chips: the name, the class, the topics and the key terms of every sheet
  const searchField = searching && (
    <View style={s.search}>
      <MIcon n="magnify" s={22} c={T.sub} />
      <TextInput value={query} onChangeText={setQuery} autoFocus placeholder="Search your sheets" placeholderTextColor={T.faint} style={s.searchInput} autoCorrect={false} returnKeyType="search" accessibilityLabel="Search your sheets" />
      {!!query && <IconBtn mi="close" size={20} onPress={() => setQuery('')} style={{ width: 36, height: 36, marginRight: -6 }} />}
    </View>
  );
  // a test date you set: one thin row, with the two things worth doing before it
  const testRow = !!nextTest && (
    <View style={s.testBar}>
      <MIcon n="calendar-check-outline" s={20} c={T.sub} />
      <Pressable onPress={() => actions.openTest(nextTest.course)} accessibilityRole="button" accessibilityLabel={`${testLabel(nextTest.course, nextTest.ms, now)}. Change the date`} style={{ flexShrink: 1 }}>
        <Text style={s.testBarTxt} numberOfLines={2}>{testLabel(nextTest.course, nextTest.ms, now)}</Text>
      </Pressable>
      <Btn small kind="ghost" label="Make a review sheet" onPress={() => startBuilderFor(nextTest.course)} hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} />
      {testMisses > 0 && <Btn small kind="ghost" label="Redo what you missed" onPress={() => { setRedoCls(nextTest.course); setRedo(true); }} hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} />}
    </View>
  );
  // with a class chosen and no test date yet: the way to add one
  const addTest = !!cls && !tests[cls] && <Btn small kind="ghost" label="Add a test date" onPress={() => actions.openTest(cls)} style={{ alignSelf: 'flex-start', marginLeft: -4 }} hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }} />;

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }} onLayout={onPageLayout}>
      <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={T.faint} />}>
        <View style={s.wrap}>
          <Hero course={cls} onStart={startBuilder} />
          {misses.length > 0 && <MissesCard n={misses.length} sheets={new Set(misses.map((m) => m.item.id)).size} onStart={() => setRedo(true)} />}
          {geo.map((c) => <TeacherCard key={c} course={c} busy={teacherBusy(c)} onAsk={() => askTeacher(c)} />)}

          {narrow ? (<>{buttons}{searchField}<View style={{ marginHorizontal: -16 }}>{chips}</View></>) : (<>{searchField}<View style={s.topRow}>{chips}{buttons}</View></>)}
          {iconInBar
            ? !!line && <Text style={s.quietLine}>{line}</Text>
            : (
              <View style={s.lineRow}>
                {!!line && <Text style={[s.quietLine, { flexShrink: 1 }]}>{line}</Text>}
                <View style={{ flex: 1 }} />
                {searchBtn}
              </View>
            )}
          {addTest}
          {testRow}

          {pend.length > 0 && (
            <View style={{ marginTop: 8 }}>
              {pend.map((q) => <PendingCard key={q.key} q={q} view={studyView(e, q, now)} onDismiss={() => e.dismissStudyReq(q.key)} />)}
            </View>
          )}

          {groups.length === 0 && !!words && <Text style={s.noMatch}>No sheets match “{words}”.</Text>}
          {groups.length === 0 && pend.length === 0 && !words && (
            <Empty icon="book-outline" title={cls ? 'No sheets for this class yet' : 'No study sheets yet'}
              text="After each class, the sheets for that class show up here: questions on what was posted, with the teaching if you need it. You can also ask for one yourself.">
              <View style={{ marginTop: 14 }}><Btn mi="plus" label="Make a review sheet" onPress={startBuilder} style={BIG} /></View>
            </Empty>
          )}

          {groups.map((g) => (
            <View key={g.day} style={{ marginTop: 18 }}>
              <GroupHead title={dayLabel(g.day)} count={g.count} />
              <View style={s.rule} />
              {g.classes.map((c) => (
                <View key={c.name} style={{ marginTop: 14 }}>
                  <ClassLabel name={c.name} />
                  {chunk(c.list, cols).map((rr, ri) => (
                    <View key={ri} style={s.gridRow}>
                      {rr.map((row) => (
                        <View key={row.item.id} style={{ flex: 1, minWidth: 0 }}>
                          <SheetCard row={row} p={progOf(prog, row.item)} fresh={isFresh(row.item)} onOpen={() => openSheet(row.item.id)} onMore={moreFor(row)} />
                        </View>
                      ))}
                      {Array.from({ length: cols - rr.length }).map((_, k) => <View key={'pad' + k} style={{ flex: 1 }} />)}
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {redo && <MissesModal study={visibleStudy} course={redoCls || cls} onClose={() => { setRedo(false); setRedoCls(''); }} />}
      {!!builder && <StudyBuilderModal course={builder.course} onClose={() => setBuilder(null)} />}
      {!!zip && <QuillZip scope={zip} onClose={() => setZip(null)} />}
      {actions.dialogs}
    </View>
  );
}

/* ======================================================================= one sheet */

/** "Based on: …": what the sheet was made from. A title that is a post in the library opens that post. */
function BasedOn({ sheet }) {
  const e = useContext(AppCtx);
  const list = sheet.sources.filter((x) => x.title);
  const src = sheet.source; // a guide / worksheet also names the post it was made from and the files it read
  if (!list.length && src && src.itemId) { const it = e.items.find((x) => x.id === src.itemId); if (it) list.push({ id: it.id, title: it.title }); }
  const files = (src && src.fileNames) || [];
  if (!list.length && !files.length) return null;
  const shown = list.slice(0, 3);
  return (
    <Text style={s.based} numberOfLines={2}>
      Based on:{' '}
      {shown.map((x, i) => (
        <Text key={x.id || i}>
          {i > 0 ? ', ' : ''}
          {x.id && e.items.some((it) => it.id === x.id)
            ? <Text style={s.basedLink} onPress={() => e.openItem(x.id)} accessibilityRole="link">{x.title}</Text>
            : x.title}
        </Text>
      ))}
      {list.length > shown.length ? ` and ${list.length - shown.length} more` : ''}
      {files.length ? `${shown.length ? ' · ' : ''}${files.join(', ')}` : ''}
    </Text>
  );
}

/** The teaching: a card for each block (heading, then the text with its bullets, then its picture when it has one). */
function Teach({ sheet, room }) {
  const look = useContext(LookCtx);
  return sheet.teach.map((b, i) => (
    <View key={i} style={[s.tCard, look.comic && s.tCardPaper]}>
      {!!b.h && <DText style={s.tHead}>{b.h}</DText>}
      <Para text={b.t} size={look.comic ? 16.5 : 17} />
      {!!b.fig && <View style={{ marginTop: 14, alignItems: 'center' }}><QFig fig={b.fig} width={Math.max(160, room - 80)} comic={look.comic} /></View>}
    </View>
  ));
}

function Learn({ sheet, onPractice, onTest, room }) {
  const nQ = sheet.questions.length;
  return (
    <View>
      {sheet.topics.length > 0 && <View style={s.topics}>{sheet.topics.map((t, i) => <View key={i} style={s.topic}><DText style={s.topicTxt}>{t}</DText></View>)}</View>}
      {!sheet.teach.length && !sheet.tips.length && !sheet.formulas.length && (
        <View style={s.quiet}><MIcon n="lightbulb-on-outline" s={24} c={T.faint} /><Text style={s.quietTxt}>This sheet has no notes to read. Go straight to the questions.</Text></View>
      )}
      <FormulaBox formulas={sheet.formulas} />
      <Teach sheet={sheet} room={room} />
      {sheet.tips.length > 0 && (
        <View style={s.tips}>
          <View style={s.tipsHead}><MIcon n="lightbulb-on-outline" s={22} c={T.brandOn} /><Text style={s.tipsTitle}>How to review this</Text></View>
          {sheet.tips.map((t, i) => (
            <View key={i} style={s.tip}><Text style={s.tipN}>{i + 1}</Text><DText style={s.tipTxt} selectable>{t}</DText></View>
          ))}
        </View>
      )}
      {nQ > 0 && <Btn mi="play" label={`${sheet.kind === 'guide' ? 'Start the self-check' : 'Start practice'} · ${plural(nQ, 'question')}`} onPress={onPractice} style={[BIG, s.cta]} />}
      {nQ > 0 && !!onTest && <Btn kind="outline" mi="timer-outline" label="Or take it as a test" onPress={onTest} style={[BIG, { marginTop: 10, alignSelf: 'stretch' }]} />}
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
        <Text style={s.scoreSub}>{part ? 'this round' : 'got it'} · {pct}%</Text>
        {part && <Text style={s.scoreSub}>Overall on this sheet: {stt.got} of {stt.total} got it</Text>}
        <Text style={s.scoreMsg}>{msg}</Text>
      </View>
      {topics.size > 0 && (
        <View style={{ marginTop: 18 }}>
          <Text style={s.h2}>To look at again</Text>
          <View style={s.topics}>{[...topics].map(([t, n]) => <View key={t} style={[s.topic, { backgroundColor: T.redSoft }]}><DText text={t} style={[s.topicTxt, { color: T.red }]}>{t}{n > 1 ? ` · ${n}` : ''}</DText></View>)}</View>
        </View>
      )}
      <View style={s.sumBtns}>
        {stt.missed.length > 0 && <Btn mi="restart" label={`Redo the ${stt.missed.length === 1 ? 'one' : stt.missed.length} I missed`} onPress={() => { setSheetProg(item, { run: stt.missed.slice(), idx: 0, cur: null }); onTop(); }} style={BIG} />}
        <Btn kind={stt.missed.length ? 'outline' : 'primary'} mi="refresh" label="Start over" onPress={() => { setSheetProg(item, { got: {}, run: all, idx: 0, cur: null }); onTop(); }} style={BIG} />
        {!!onTest && <Btn kind="outline" mi="timer-outline" label="Take it as a test" onPress={onTest} style={BIG} />}
      </View>
      {missedQs.length > 0 && (
        <View style={{ marginTop: 22 }}>
          <Text style={s.h2}>What you missed</Text>
          {missedQs.slice(0, 12).map((q) => (
            <View key={q.n} style={s.missed}>
              <DText fallback={sheet.rtl} style={s.missedQ} selectable>{q.q}</DText>
              <Text style={s.missedL}>Answer</Text>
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

  if (!total) return <View style={s.quiet}><MIcon n="help-circle-outline" s={24} c={T.faint} /><Text style={s.quietTxt}>This sheet has no questions.</Text></View>;
  if (!started && intro && sheet.kind === 'teacher' && sheet.teach.length) {
    return (
      <View>
        <View style={s.quiet}><MIcon n="human-male-board" s={24} c={T.brand} /><Text style={[s.quietTxt, { color: T.ink }]}>Read the method first, then try the problems.</Text></View>
        <FormulaBox formulas={sheet.formulas} />
        <Teach sheet={sheet} room={room} />
        <Btn mi="play" label={`Start the problems · ${plural(total, 'question')}`} onPress={() => { setIntro(false); onTop(); }} style={[BIG, s.cta]} />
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
  const sec = (sheet.sections || []).find((x) => q.n >= x.from && q.n <= x.to); // a worksheet: which part this problem is in

  return (
    <View>
      {!started && !!onTest && (
        <Pressable onPress={onTest} accessibilityRole="button" style={({ pressed }) => [s.testRow, pressed && { opacity: 0.8 }]}>
          <MIcon n="timer-outline" s={22} c={T.brandOn} />
          <Text style={s.testRowTxt}>Prefer a real test? Take it with no answers until the end.</Text>
          <MIcon n="chevron-right" s={22} c={T.brandOn} />
        </Pressable>
      )}
      <View style={s.pTop}>
        <Text style={s.pCount}>{redo ? 'Redo · ' : ''}Question {idx + 1} of {run.length}</Text>
        <Text style={s.pGot}>{stt.got} of {total} right</Text>
      </View>
      <Progress value={idx / run.length} style={{ marginTop: 8, backgroundColor: T.tonal2 }} />
      {!!sec && (
        <View style={s.secLine}>
          <DText style={s.secLineName}>{sec.h || 'Part'}</DText>
          {!!sec.directions && <DText style={s.secLineDir}>{sec.directions}</DText>}
        </View>
      )}

      <View style={[s.qCard, look.comic && s.qCardPaper]}>
        <View style={s.qMeta}>
          {look.comic && <View style={s.qBubble}><Text style={s.qBubbleTxt}>{q.n}</Text></View>}
          <Text style={s.qType}>{TYPE_LABEL[q.type] || 'Question'}</Text>
          {!!q.topic && <DText style={s.qTopic} numberOfLines={1}>{q.topic}</DText>}
        </View>
        <View style={q.fig && side ? s.qSide : null}>
          <DText selectable fallback={rtl} style={[s.qText, look.comic && s.qTextComic, q.fig && side && { flex: 1 }]}>{q.q}</DText>
          {!!q.fig && <View style={side ? { marginLeft: 18 } : { marginTop: 14 }}><QFig fig={q.fig} width={figW} comic={look.comic} /></View>}
        </View>
        {q.type === 'parts' && <QParts parts={q.parts} rtl={rtl} size={look.comic ? 18 : 17} figW={Math.min(figW, room - 74)} comic={look.comic} />}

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
            placeholder={q.type === 'graph' ? 'Sketch it on paper (or in Quill), then show the answer' : q.type === 'solve' ? 'Show your work here (optional), or on paper' : q.type === 'parts' ? 'Work through the parts here (optional), or on paper' : q.type === 'extended' ? 'Write your answer here (optional), or on paper' : 'Type your answer (optional), or just think it through'}
            style={[s.input, q.type === 'extended' && s.inputBig, dirStyle(typed, rtl)]} {...webDir(dirStyle(typed, rtl))} textAlignVertical="top" />
        )}

        {!shown && !!q.hint && (
          <View style={{ marginTop: 12 }}>
            <Btn small kind="ghost" mi="lightbulb-on-outline" label={hint ? 'Hide the hint' : 'Hint'} onPress={() => setHint((h) => !h)} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} style={{ alignSelf: 'flex-start', paddingHorizontal: 8 }} />
            {hint && <View style={s.hint}><DText style={s.hintTxt}>{q.hint}</DText></View>}
          </View>
        )}

        {q.type !== 'mc' && q.type !== 'tf' && !shown && <Btn mi="eye-outline" label="Show answer" onPress={() => reveal()} style={[BIG, { marginTop: 14 }]} />}
        {shown && q.type !== 'mc' && q.type !== 'tf' && !!(cur && cur.typed) && (
          <View style={s.mine}><Text style={s.ansL}>Your answer</Text><DText selectable fallback={rtl} style={s.mineTxt}>{cur.typed}</DText></View>
        )}

        {answered && (
          <View style={[s.fb, cur.ok ? s.fbOk : s.fbBad]}>
            <View style={s.fbHead}>
              <MIcon n={cur.ok ? 'check-circle' : 'close-circle'} s={24} c={cur.ok ? T.green : T.red} />
              <Text style={[s.fbTitle, { color: cur.ok ? T.green : T.red }]}>{cur.ok ? 'Correct' : 'Not quite'}</Text>
            </View>
            {!cur.ok && <DText selectable text={q.a} fallback={rtl} style={s.fbLine}>The answer is <Text style={{ fontWeight: '500' }}>{q.a}</Text></DText>}
            {!!q.why && <Para text={q.why} size={15} style={{ marginTop: 6 }} />}
            {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={Math.min(figW, room - 74)} comic={look.comic} /></View>}
          </View>
        )}
        {isSelf && isBigQuestion(q) && <View style={s.ans}><AnswerBody q={q} size={17} rtl={rtl} figW={Math.min(figW, room - 74)} comic={look.comic} /></View>}
        {isSelf && !isBigQuestion(q) && (
          <View style={s.ans}>
            <Text style={s.ansL}>Answer</Text>
            <Para text={q.a || 'No model answer on this sheet.'} size={17} rtl={rtl} />
            {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={Math.min(figW, room - 74)} comic={look.comic} /></View>}
            {!!q.why && (<><Text style={[s.ansL, { marginTop: 14 }]}>{sheet.v >= 2 && q.type === 'solve' ? 'Worked solution' : 'Why'}</Text><Para text={q.why} size={15} color={T.sub} /></>)}
          </View>
        )}
      </View>

      {answered && <Btn label={last ? 'See my results' : 'Next question'} iconRight="arrow-forward" onPress={next} style={[BIG, s.cta]} />}
      {isSelf && (
        <View style={s.gradeRow}>
          <Btn kind="gray" mi="close" label="Missed it" onPress={() => grade(false)} style={[BIG, { flex: 1 }]} />
          <Btn kind="green" mi="check" label="I got it" onPress={() => grade(true)} style={[BIG, { flex: 1 }]} />
        </View>
      )}
    </View>
  );
}

/** Every question in a list, answers hidden behind a tap: for skimming. */
function AllQuestions({ sheet, p, room }) {
  const [open, setOpen] = useState({});
  const [every, setEvery] = useState(false);
  const rtl = sheet.rtl;
  const look = useContext(LookCtx);
  const figW = Math.min(room - 34, 400);
  const secs = sheet.sections || []; // a worksheet is shown in its sections, each with its directions
  return (
    <View>
      <View style={s.allBar}>
        <Text style={s.allCount}>{plural(sheet.questions.length, 'question')}</Text>
        <Btn small kind="soft" mi={every ? 'eye-off-outline' : 'eye-outline'} label={every ? 'Hide all answers' : 'Show all answers'} onPress={() => { setEvery((v) => !v); setOpen({}); }} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} />
      </View>
      {sheet.questions.map((q, k) => {
        const on = q.n in open ? open[q.n] : every; // a tap on one answer decides for that one; otherwise "show all" / "hide all" decides
        const g = p.got[q.n];
        const sec = secs.find((x) => q.n >= x.from && q.n <= x.to);
        const firstOfPart = !!sec && sheet.questions.find((x) => x.n >= sec.from && x.n <= sec.to) === q;
        return (
          <React.Fragment key={q.n}>
            {firstOfPart && (
              <View style={s.secHead}>
                <DText style={s.secName}>{sec.h || 'Part'}</DText>
                <Text style={s.secRange}>{rangeText(sec)}</Text>
                {!!sec.directions && <DText style={s.secDir}>{sec.directions}</DText>}
              </View>
            )}
          <View style={s.aCard}>
            <View style={s.aHead}>
              <View style={s.aNum}><Text style={s.aNumTxt}>{secs.length ? q.n : k + 1}</Text></View>
              <Text style={s.aType}>{TYPE_LABEL[q.type] || 'Question'}{q.topic ? ` · ${q.topic}` : ''}</Text>
              {g === 1 && <MIcon n="check-circle" s={20} c={T.greenFill} />}
              {g === 0 && <MIcon n="close-circle" s={20} c={T.red} />}
            </View>
            <DText selectable fallback={rtl} style={[s.aQ, look.comic && { fontSize: 18, lineHeight: 27 }]}>{q.q}</DText>
            {!!q.fig && <View style={{ marginTop: 12 }}><QFig fig={q.fig} width={figW} comic={look.comic} /></View>}
            {q.type === 'parts' && <QParts parts={q.parts} rtl={rtl} size={look.comic ? 17 : 16} figW={Math.min(figW, room - 66)} comic={look.comic} />}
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
                {isBigQuestion(q) ? <AnswerBody q={q} size={16} rtl={rtl} figW={Math.min(figW, room - 66)} comic={look.comic} /> : (<>
                  <Text style={s.ansL}>Answer</Text>
                  <Para text={q.a || 'No model answer on this sheet.'} size={16} rtl={rtl} />
                  {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={Math.min(figW, room - 66)} comic={look.comic} /></View>}
                  {!!q.why && (<><Text style={[s.ansL, { marginTop: 12 }]}>{sheet.v >= 2 && q.type === 'solve' ? 'Worked solution' : 'Why'}</Text><Para text={q.why} size={14.5} color={T.sub} /></>)}
                </>)}
                <Btn small kind="ghost" label="Hide" onPress={() => setOpen((o) => ({ ...o, [q.n]: !on }))} style={{ alignSelf: 'flex-start', marginTop: 6 }} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} />
              </View>
            ) : (
              <Btn kind="soft" mi="eye-outline" label="Show answer" onPress={() => setOpen((o) => ({ ...o, [q.n]: !on }))} style={[BIG, { marginTop: 12, alignSelf: 'flex-start' }]} />
            )}
          </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}
const isRtlText = (t, rtl) => dirStyle(t, rtl).writingDirection === 'rtl';
/** "Problems 1 to 4" / "Problem 3": the numbers a worksheet section covers. */
const rangeText = (sec) => (sec.from === sec.to ? `Problem ${sec.from}` : `Problems ${sec.from} to ${sec.to}`);

export function SheetScreen({ id }) {
  const e = useContext(AppCtx);
  const item = e.study.find((i) => i.id === id);
  const prog = useProg();
  const names = useMeta();                     // the name you gave this sheet, if you did (only on this device)
  useTests();
  const acts = useSheetActions({ onAsked: () => e.goTab('study'), onGone: () => e.goTab('study') }); // another sheet / a delete: the Study list is where that shows
  const { width } = useWindowDimensions();
  const [cw, onPageLayout] = useLayoutWidth(width - (e.sideW || 0));
  const [mode, setMode] = useState(null); // the tab you picked; until then a sensible one
  const scroller = useRef(null);
  const parsed = useMemo(() => (item ? parseSheet(item) : { ok: false, sheet: null }), [item]);
  const look = useLook(parsed.ok ? parsed.sheet : null); // a math sheet is drawn in Comic Relief, like the worksheets it copies
  const p = item ? progOf(prog, item) : null;
  // opening a sheet marks it seen (the "New" tag and the number beside Study in the menu go)
  useEffect(() => { if (item && !p.seen) setSheetProg(item, { seen: true }); }, [item && item.id, item && item.updated_at, p && p.seen]); // eslint-disable-line react-hooks/exhaustive-deps
  const top = () => scroller.current && scroller.current.scrollTo({ y: 0, animated: false });
  useEffect(() => { top(); }, [mode, p && p.idx, p && p.run]); // a new question or tab starts at the top
  const reveal = () => setTimeout(() => scroller.current && scroller.current.scrollToEnd({ animated: true }), 140); // the answer and the Next button come into view

  if (!item) {
    return (
      <View style={s.none}>
        <MIcon n="book-open-page-variant-outline" s={40} c={T.faint} />
        <Text style={s.noneTxt}>This sheet is not here any more.</Text>
        <Btn kind="outline" label="Back to Study" onPress={() => e.goTab('study')} style={BIG} />
      </View>
    );
  }
  const pdf = pdfOf(item);
  const actions = (
    <View style={s.actions}>
      {pdf ? <QuillBtn file={pdf} style={BIG} /> : null}
      {pdf ? <Btn kind="outline" mi="file-pdf-box" label="Open PDF" onPress={() => e.openPreview(pdf, item.files)} style={BIG} /> : <Text style={s.fine}>No printable PDF came with this sheet.</Text>}
    </View>
  );
  if (!parsed.ok) {
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }}>
        <ScrollView contentContainerStyle={s.sheetPage}>
          <View style={s.wrapSheet}>
            <View style={s.bad}><MIcon n="alert-circle-outline" s={28} c={T.red} /><Text style={s.badTitle}>This sheet could not be read</Text><Text style={s.fine}>Pull down on the Study list to refresh: your PC may be rewriting it.</Text></View>
            {actions}
          </View>
        </ScrollView>
      </View>
    );
  }
  const sheet = parsed.sheet, stt = sheetStats(sheet, p), tone = classTone(item.course);
  const guide = sheet.kind === 'guide', worksheet = sheet.kind === 'worksheet' || sheet.kind === 'runthrough', nQ = sheet.questions.length;
  const title = sheetName(names, item, sheet.title);
  // a guide opens on its teaching; a worksheet with nothing to read first opens on its sections and problems
  const impossible = sheet.format === 'impossible'; // no notes, no keys, no formulas: just the questions
  const startMode = p.run || stt.answered || impossible ? 'practice' : guide ? 'learn' : worksheet ? (sheet.teach.length || sheet.tips.length || sheet.formulas.length ? 'learn' : 'all') : sheet.teach.length || sheet.tips.length ? 'learn' : 'practice';
  const tab = impossible && (mode || startMode) === 'learn' ? 'practice' : mode || startMode;
  const hasCards = keyTerms(sheet).length >= 3;
  const tabOptions = guide
    ? [['learn', 'Learn'], ...(nQ ? [['practice', 'Self-check']] : []), ...(hasCards ? [['cards', 'Flashcards']] : []), ...(tab === 'test' ? [['test', 'Test']] : [])]
    : [...(impossible ? [] : [['learn', 'Learn']]), ['practice', 'Practice'], ['all', 'All questions'], ...(hasCards ? [['cards', 'Flashcards']] : []), ...(tab === 'test' ? [['test', 'Test']] : [])];
  const sheetMenu = () => e.openMenu(acts.items(item, sheet, title));
  const meta = [plural(sheet.questions.length, 'question'), sheet.date ? longDay(sheet.date) : '', sheet.period ? `Period ${sheet.period}` : ''].filter(Boolean).join(' · ');
  const sub = cleanSubtitle(sheet.subtitle);
  const made = sheet.made || item.posted_at || 0;

  const header = (
    <View style={s.head}>
      <View style={s.headTop}>
        <View style={[s.clsPill, { backgroundColor: tone.bg }]}><Text style={[s.clsPillTxt, { color: tone.fg }]} numberOfLines={1}>{niceCourse(item.course)}</Text></View>
        <Pill label={kindLabel(sheet.kind)} tone={KIND_TONE[sheet.kind] || 'gray'} />
        {!!sheet.diff && <Pill label={diffLabel(sheet.diff)} tone="gray" />}
      </View>
      <DText style={s.hTitle}>{title}</DText>
      {!!sub && <DText style={s.hSub}>{sub}</DText>}
      <BasedOn sheet={sheet} />
      <Text style={s.hMeta}>{meta}{made ? ` · made ${whenLabel(made).toLowerCase()}` : ''}</Text>
      {sheet.fallback && (
        <View style={s.fallback}>
          <MIcon n="information-outline" s={20} c={T.sub} />
          <Text style={s.fallbackTxt}>Nothing new was posted in this class that day, so this reviews the latest notes/lab instead.</Text>
        </View>
      )}
      {actions}
      <View style={s.testLine}>
        {sheet.questions.length > 0 && <Btn kind="outline" mi="timer-outline" label="Take it as a test" onPress={() => setMode('test')} style={BIG} />}
        <Pressable onPress={sheetMenu} accessibilityRole="button" accessibilityLabel="More: make another like this, rename, delete" style={({ pressed }) => [st.iconBtn, pressed && { backgroundColor: T.fill }]}><MIcon n="dots-vertical" s={24} c={T.sub} /></Pressable>
      </View>
    </View>
  );

  const room = Math.max(280, Math.min(cw - 32, 780)); // the width the sheet's own content has (the page's padding and its maximum width taken off)
  return (
    <LookCtx.Provider value={look}>
      <View style={{ flex: 1, backgroundColor: '#fff' }} onLayout={onPageLayout}>
        <Tabs fill={cw < 640} options={tabOptions} value={tab} onChange={setMode} />
        <ScrollView ref={scroller} contentContainerStyle={s.sheetPage} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive">
          <View style={s.wrapSheet}>
            {tab !== 'practice' && tab !== 'cards' && tab !== 'test' && header}
            {tab === 'learn' && <Learn sheet={sheet} onPractice={() => setMode('practice')} onTest={() => setMode('test')} room={room} />}
            {tab === 'practice' && <View style={{ paddingTop: 14 }}><Practice item={item} sheet={sheet} p={p} onTop={top} onReveal={reveal} onTest={() => setMode('test')} room={room} /></View>}
            {tab === 'all' && <AllQuestions sheet={sheet} p={p} room={room} />}
            {tab === 'cards' && <View style={{ paddingTop: 14 }}><Flashcards sheet={sheet} item={item} /></View>}
            {tab === 'test' && <View style={{ paddingTop: 14 }}><TestRun item={item} sheet={sheet} room={room} onRedo={(ns) => { setSheetProg(item, { run: ns.slice(), idx: 0, cur: null }); setMode('practice'); }} onDone={() => setMode(impossible ? 'all' : 'learn')} /></View>}
          </View>
        </ScrollView>
        {acts.dialogs}
      </View>
    </LookCtx.Provider>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 140 },
  sheetPage: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 56 }, // (little room under a sheet, so scrolling to the Next button keeps the question in view)
  wrap: { width: '100%', maxWidth: 1060, alignSelf: 'center' },
  wrapSheet: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4, marginBottom: 4 },
  chips: { gap: 8, paddingVertical: 8, paddingHorizontal: 16, alignItems: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, borderRadius: 26, backgroundColor: T.tonal, paddingHorizontal: 18, marginTop: 6 },
  searchInput: { flex: 1, minWidth: 0, fontSize: 16, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none', height: 48 },
  quietLine: { fontSize: 13, color: T.sub, marginTop: 2, marginBottom: 2 },
  lineRow: { flexDirection: 'row', alignItems: 'center', minHeight: 48 }, // the line under the chips with the magnifier at its right end (when the chips leave no room for it beside Send to Quill)
  noMatch: { fontSize: 15, color: T.sub, marginTop: 22, textAlign: 'center' },
  testBar: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 8, minHeight: 44, paddingLeft: 14, paddingRight: 6, paddingVertical: 4, borderRadius: 14, backgroundColor: T.tonal },
  testBarTxt: { fontSize: 14, fontWeight: '500', color: T.ink },
  rule: { height: 1, backgroundColor: T.line },
  clsRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  clsDot: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  clsDotTxt: { fontSize: 13, fontWeight: '500', lineHeight: 17 },
  clsName: { flexShrink: 1, fontSize: 14, fontWeight: '500', color: T.sub },
  clsSec: { fontSize: 12, color: T.faint },
  gridRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  card: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, backgroundColor: T.tonal, borderRadius: 16, padding: 16 },
  cardPending: { backgroundColor: '#fff', borderWidth: 1, borderColor: T.line, borderStyle: 'dashed', marginBottom: 12, alignItems: 'center' },
  cardIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '500', color: T.ink, lineHeight: 22 },
  cardSub: { fontSize: 13, color: T.sub, lineHeight: 18, marginTop: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  metaTxt: { fontSize: 13, color: T.sub },
  pdf: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  notStarted: { fontSize: 13, color: T.faint, marginTop: 10 },
  progRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 },
  progTxt: { fontSize: 13, fontWeight: '500', color: T.sub },
  hero: { borderRadius: 28, padding: 20, marginBottom: 12, overflow: 'hidden', gap: 12, backgroundColor: T.brandContainer },
  heroGlow: { position: 'absolute', right: -60, top: -80, width: 240, height: 240, borderRadius: 120, backgroundColor: T.brand, opacity: 0.12 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#ffffffb3', alignItems: 'center', justifyContent: 'center' },
  heroTitle: { fontSize: 24, lineHeight: 30, color: T.brandContainerOn },
  heroSub: { fontSize: 14, fontWeight: '500', color: T.brandContainerOn, marginTop: 1 },
  heroTxt: { fontSize: 14, lineHeight: 21, color: T.brandContainerOn },
  misses: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: T.redSoft, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, marginBottom: 12, minHeight: 72 },
  missesIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#ffffffb3', alignItems: 'center', justifyContent: 'center' },
  missesTitle: { fontSize: 17, fontWeight: '500', color: '#410E0B' },
  missesSub: { fontSize: 13, lineHeight: 18, color: '#410E0B', marginTop: 1 },
  teacher: { borderRadius: 24, padding: 20, marginBottom: 12, overflow: 'hidden', gap: 12 },
  tGlow: { position: 'absolute', right: -50, top: -70, width: 200, height: 200, borderRadius: 100, opacity: 0.16 },
  tTop: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  tIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#ffffff99', alignItems: 'center', justifyContent: 'center' },
  tTitle: { fontSize: 22, color: T.ink, lineHeight: 28 },
  tSub: { fontSize: 14, fontWeight: '500', color: T.ink, marginTop: 1 },
  tTxt: { fontSize: 14, color: T.ink, lineHeight: 20 },

  head: { paddingTop: 8, paddingBottom: 6 },
  headTop: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  clsPill: { paddingHorizontal: 12, height: 28, borderRadius: 14, justifyContent: 'center', maxWidth: '80%' },
  clsPillTxt: { fontSize: 13, fontWeight: '500' },
  hTitle: { fontSize: 28, lineHeight: 36, color: T.ink, marginTop: 12 },
  hSub: { fontSize: 16, color: T.sub, marginTop: 4, lineHeight: 22 },
  hMeta: { fontSize: 13, color: T.faint, marginTop: 8 },
  based: { fontSize: 14, color: T.sub, marginTop: 8, lineHeight: 20 },
  basedLink: { color: T.brand, fontWeight: '500' },
  fallback: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14, padding: 12, borderRadius: 12, backgroundColor: T.tonal },
  fallbackTxt: { flex: 1, fontSize: 13.5, lineHeight: 19, color: T.sub },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 16, alignItems: 'center' },
  fine: { fontSize: 13, color: T.sub, lineHeight: 18 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  topic: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: T.tonal },
  topicTxt: { fontSize: 13, fontWeight: '500', color: T.sub },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, backgroundColor: T.tonal, marginTop: 16 },
  quietTxt: { flex: 1, fontSize: 15, color: T.sub, lineHeight: 21 },
  tCard: { backgroundColor: T.tonal, borderRadius: 20, padding: 20, marginTop: 16 },
  tCardPaper: { backgroundColor: '#FBFCFF', borderWidth: 1, borderColor: '#D5DEEC' },
  tHead: { fontSize: 20, lineHeight: 27, color: T.ink, marginBottom: 10 },
  tips: { backgroundColor: T.brandSoft, borderRadius: 20, padding: 20, marginTop: 16, gap: 10 },
  tipsHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tipsTitle: { fontSize: 18, color: T.brandOn },
  tip: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  tipN: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff', textAlign: 'center', fontSize: 13, lineHeight: 24, fontWeight: '500', color: T.brandOn, overflow: 'hidden' },
  tipTxt: { flex: 1, fontSize: 15.5, lineHeight: 23, color: T.brandOn },
  cta: { marginTop: 20, alignSelf: 'stretch' },

  testRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, marginBottom: 12, borderRadius: 14, backgroundColor: T.brandSoft },
  testRowTxt: { flex: 1, fontSize: 14, color: T.brandOn },
  pTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 },
  pCount: { fontSize: 14, fontWeight: '500', color: T.ink },
  pGot: { fontSize: 13, color: T.sub },
  qCard: { marginTop: 16, backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: T.line, padding: 20 },
  qCardPaper: { borderColor: '#BFCBE0', borderWidth: 1.5, ...Platform.select({ web: { boxShadow: '0 2px 0 #E1E8F3, 0 6px 14px rgba(60,64,67,0.10)' }, default: { shadowColor: '#3C4043', shadowOpacity: 0.1, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 2 } }) },
  qBubble: { minWidth: 36, height: 36, borderRadius: 18, paddingHorizontal: 8, backgroundColor: T.brand, alignItems: 'center', justifyContent: 'center' },
  qBubbleTxt: { fontSize: 16, fontWeight: '700', color: '#fff' },
  qSide: { flexDirection: 'row', alignItems: 'flex-start' },
  qTextComic: { fontSize: 20, lineHeight: 31 },
  qMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  qType: { fontSize: 12, fontWeight: '500', color: T.brandOn, backgroundColor: T.brandSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  qTopic: { flex: 1, fontSize: 13, color: T.sub },
  qText: { fontSize: 21, lineHeight: 30, color: T.ink },
  tfRow: { flexDirection: 'row', gap: 12, marginTop: 18 },
  inputBig: { minHeight: 200, maxHeight: 360 }, // an extended response: room to write
  input: { minHeight: 110, maxHeight: 280, marginTop: 18, borderRadius: 12, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, lineHeight: 24, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none' },
  hint: { marginTop: 8, padding: 12, borderRadius: 12, backgroundColor: T.amberSoft },
  hintTxt: { fontSize: 15, lineHeight: 21, color: '#5B3400' },
  mine: { marginTop: 16, padding: 14, borderRadius: 12, backgroundColor: T.tonal },
  mineTxt: { fontSize: 15.5, lineHeight: 22, color: T.ink, marginTop: 2 },
  ans: { marginTop: 16, padding: 16, borderRadius: 14, backgroundColor: T.tonal2 },
  ansL: { fontSize: 12, fontWeight: '700', color: T.sub, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4 },
  fb: { marginTop: 18, padding: 16, borderRadius: 14 },
  fbOk: { backgroundColor: T.greenSoft },
  fbBad: { backgroundColor: T.redSoft },
  fbHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  fbTitle: { fontSize: 18, fontWeight: '500' },
  fbLine: { fontSize: 16, lineHeight: 23, color: T.ink, marginTop: 8 },
  gradeRow: { flexDirection: 'row', gap: 12, marginTop: 18 },
  score: { alignItems: 'center', backgroundColor: T.tonal2, borderRadius: 24, padding: 28, marginTop: 8, gap: 4 },
  scoreBig: { fontSize: 52, lineHeight: 60 },
  scoreSub: { fontSize: 15, color: T.sub },
  scoreMsg: { fontSize: 16, color: T.ink, textAlign: 'center', marginTop: 10, lineHeight: 23 },
  h2: { fontSize: 20, color: T.ink, marginBottom: 4 },
  sumBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 20 },
  missed: { backgroundColor: T.tonal, borderRadius: 14, padding: 14, marginTop: 10 },
  missedQ: { fontSize: 15.5, lineHeight: 22, color: T.ink, marginBottom: 8, fontWeight: '500' },
  missedL: { fontSize: 12, fontWeight: '700', color: T.sub, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 2 },
  allBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8 },
  allCount: { fontSize: 14, color: T.sub },
  aCard: { marginTop: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: T.line, backgroundColor: '#fff' },
  aHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  aNum: { width: 28, height: 28, borderRadius: 14, backgroundColor: T.brandSoft, alignItems: 'center', justifyContent: 'center' },
  aNumTxt: { fontSize: 13, fontWeight: '500', color: T.brandOn },
  aType: { flex: 1, fontSize: 12.5, color: T.sub },
  aQ: { fontSize: 17, lineHeight: 25, color: T.ink },
  aChoice: { gap: 10, alignItems: 'flex-start', paddingVertical: 2 },
  aLetter: { width: 22, fontSize: 14, fontWeight: '500', color: T.sub, lineHeight: 22 },
  aChoiceTxt: { fontSize: 15.5, lineHeight: 22, color: T.ink },
  testLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  secHead: { marginTop: 22 },
  secName: { fontSize: 20, lineHeight: 27, color: T.ink },
  secRange: { fontSize: 13, color: T.faint, marginTop: 2 },
  secDir: { fontSize: 15, lineHeight: 22, color: T.sub, marginTop: 6 },
  secLine: { marginTop: 12, marginBottom: -4 },
  secLineName: { fontSize: 13, fontWeight: '500', color: T.sub },
  secLineDir: { fontSize: 13.5, lineHeight: 19, color: T.sub, marginTop: 2 },
  none: { flex: 1, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 },
  noneTxt: { fontSize: 16, color: T.sub, textAlign: 'center' },
  bad: { alignItems: 'center', gap: 10, padding: 24, marginTop: 20, borderRadius: 16, backgroundColor: T.redSoft },
  badTitle: { fontSize: 18, fontWeight: '500', color: T.red },
});

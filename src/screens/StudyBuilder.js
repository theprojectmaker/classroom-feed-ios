// Make a review sheet: pick a class, then the WHOLE class or just the assignments you want, choose the kind of sheet, and ask for it.
// One scrolling page, top to bottom: 1 Which class? · 2 What do you want to study? · (3 Pick the assignments) · 4 Sheet options · a bar at the
// bottom that is always there ("5 selected — Make review sheet"). After asking, the page says what happens next and takes you to Study.
// It is a page (the shell draws the app bar); StudyBuilderModal wraps it in a full-screen pop-up for places where the shell cannot show a page.
import React, { memo, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCtx } from '../ctx';
import { T, classTone } from '../theme';
import { Btn, Chip, Empty, IconBtn, MIcon, Text, niceCourse, useLayoutWidth, useNow } from '../ui';
import { Banner } from '../banner';
import { teacherName, useClassList } from '../classes';
import { connInfo } from '../conn';
import { fmtBytes } from '../lib';
import { isWork, monthKey, monthLabel, postedLabel, shortDue, workState } from '../util';
import { DIFF_ANCHORS, DIFF_DEFAULT, diffCount, diffCountMax, diffLabel, diffLine, diffName, diffSlow, studyEta } from '../study';

const BIG = { height: 48, borderRadius: 24 };
const posted = (i) => i.posted_at || i.created_at || 0;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const MATH = /geometry|algebra|calculus|trigonometry|\bmath/i;
// Posts about how the class runs, not what it teaches: left out of the list (and of "whole class") unless you ask to see them.
const LOGISTICS = /^(lateness|late work|syllabus|course (outline|overview|expectations)|binder check|supply list|supplies\b|class (rules|expectations|policies|procedures)|welcome\b|attendance|permission slip|field trip|sign[- ]?up|parent\b|contact\b|office hours|extra help|survey\b|zoom\b|google meet)/i;
const isLogistics = (i) => LOGISTICS.test(String(i.title || '').trim());
const KIND_CHOICES = [
  { k: 'custom', mi: 'help-circle-outline', title: 'Review questions', sub: 'Questions to test yourself. After each one you see the answer and why.' },
  { k: 'reteach', mi: 'lightbulb-on-outline', title: 'Teach me, then quiz me', sub: 'Explains the ideas first, then questions to check you got them.' },
  { k: 'teacher', mi: 'calculator-variant-outline', title: 'Practice problems', sub: 'Worked problems from easy to hard, with hints. Best for math.', math: true },
];
// What ONE assignment can become, with the files attached to it as the source: the same review questions, a study guide, a worksheet like the teacher's.
const ITEM_KINDS = [
  KIND_CHOICES[0],
  { k: 'guide', mi: 'book-open-page-variant-outline', title: 'Study guide', sub: 'The teaching on clean pages, with the key terms and a short self-check.' },
  { k: 'worksheet', mi: 'file-document-outline', title: 'Worksheet like this', sub: 'A printable worksheet with the same parts and kinds of questions, new content, and an answer key.' },
];
// Picked assignments only: their own questions one after the other (nothing new is written), the answer key at the back. No level, no count.
const RUN_KIND = { k: 'runthrough', mi: 'file-document-multiple-outline', title: 'Mega worksheet (run-through)', sub: 'Every assignment you picked, in order, with its own questions. The answer key is at the back.' };
const ALL_KINDS = [...KIND_CHOICES, ...ITEM_KINDS.slice(1), RUN_KIND];
const MAKE_LABEL = { custom: 'Make review sheet', guide: 'Make study guide', worksheet: 'Make worksheet' };
const COUNTS = [10, 20, 30, 50];
const kindTitle = (k) => (ALL_KINDS.find((x) => x.k === k) || KIND_CHOICES[0]).title;

/** A round tick box: 'on', 'off' or 'some' (some of a group). */
function Check({ state, size = 24 }) {
  const lit = state === 'on' || state === 'some';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: lit ? 0 : 2, borderColor: '#747775', backgroundColor: lit ? T.brand : '#fff', alignItems: 'center', justifyContent: 'center' }}>
      {state === 'on' ? <MIcon n="check" s={size - 6} c="#fff" /> : state === 'some' ? <MIcon n="minus" s={size - 6} c="#fff" /> : null}
    </View>
  );
}

/** A Material switch (the rest of the app is Material): on = a blue track with a white knob, off = an outlined track with a small grey knob. */
function Toggle({ value, onChange, label }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} hitSlop={8} style={[tg.track, value ? tg.on : tg.off]}>
      <View style={[tg.knob, value ? tg.knobOn : tg.knobOff]} />
    </Pressable>
  );
}
const tg = StyleSheet.create({
  track: { width: 52, height: 32, borderRadius: 16 },
  on: { backgroundColor: T.brand },
  off: { borderWidth: 2, borderColor: '#747775' },
  knob: { position: 'absolute' },
  knobOn: { width: 24, height: 24, borderRadius: 12, top: 4, right: 4, backgroundColor: '#fff' },
  knobOff: { width: 16, height: 16, borderRadius: 8, top: 6, left: 4, backgroundColor: '#747775' },
});

/**
 * How hard: a meter of 15 small segments filled up to the level, the level's name above ("Level 12 · Tough"), five landmarks under it that jump to a level
 * (Baby 2, Easy 6, Normal 8, Hard 11, Impossible 15), minus and plus at the sides, and one line about what that level makes.
 */
function LevelMeter({ value, onChange }) {
  const step = (d) => onChange(Math.max(1, Math.min(15, value + d)));
  return (
    <View style={mt.box} accessible={false}>
      <Text style={mt.big} accessibilityRole="header">{diffLabel(value)}</Text>
      <View style={mt.row} accessibilityRole="adjustable" accessibilityLabel="Difficulty" accessibilityValue={{ min: 1, max: 15, now: value, text: diffLabel(value) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]} onAccessibilityAction={(ev) => step(ev.nativeEvent.actionName === 'increment' ? 1 : -1)}>
        <Pressable onPress={() => step(-1)} disabled={value <= 1} accessibilityRole="button" accessibilityLabel="Easier by one level" hitSlop={4} style={({ pressed }) => [mt.btn, value <= 1 && mt.btnOff, pressed && { backgroundColor: T.tonal }]}><MIcon n="minus" s={20} c={T.ink} /></Pressable>
        <View style={mt.segs}>
          {Array.from({ length: 15 }, (_, k) => k + 1).map((i) => (
            <Pressable key={i} onPress={() => onChange(i)} accessibilityRole="button" accessibilityLabel={`Level ${i}, ${diffName(i)}`} accessibilityState={{ selected: i === value }} hitSlop={{ top: 12, bottom: 12 }}
              style={[mt.seg, i <= value && mt.segOn, i === value && mt.segNow]} />
          ))}
        </View>
        <Pressable onPress={() => step(1)} disabled={value >= 15} accessibilityRole="button" accessibilityLabel="Harder by one level" hitSlop={4} style={({ pressed }) => [mt.btn, value >= 15 && mt.btnOff, pressed && { backgroundColor: T.tonal }]}><MIcon n="plus" s={20} c={T.ink} /></Pressable>
      </View>
      <View style={mt.anchors}>
        {DIFF_ANCHORS.map(([name, lv]) => (
          <Pressable key={name} onPress={() => onChange(lv)} accessibilityRole="button" accessibilityLabel={`${name}, level ${lv}`} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}>
            <Text style={[mt.anchor, value === lv && mt.anchorOn]}>{name}</Text>
          </Pressable>
        ))}
      </View>
      <Text style={mt.desc}>{diffLine(value)}</Text>
    </View>
  );
}
const mt = StyleSheet.create({
  box: { marginTop: 2 },
  big: { fontSize: 22, lineHeight: 28, color: T.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  btn: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: '#747775', alignItems: 'center', justifyContent: 'center' },
  btnOff: { opacity: 0.35 },
  segs: { flex: 1, flexDirection: 'row', gap: 3, height: 32 },
  seg: { flex: 1, borderRadius: 4, backgroundColor: '#E3E3E3' },
  segOn: { backgroundColor: T.brand },
  segNow: { backgroundColor: T.brandDark }, // the chosen level: one shade darker than the rest of the fill
  anchors: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8, paddingHorizontal: 48 }, // under the segments (the minus and plus buttons are 40 + 8 wide)
  anchor: { fontSize: 13, color: T.sub },
  anchorOn: { color: T.brand, fontWeight: '500' },
  desc: { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 8 },
});

/** A numbered step heading. */
function Step({ n, title, right, sub }) {
  return (
    <View style={s.stepHead}>
      <View style={s.stepN}><Text style={s.stepNTxt}>{n}</Text></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.stepTitle}>{title}</Text>
        {!!sub && <Text style={s.stepSub}>{sub}</Text>}
      </View>
      {right}
    </View>
  );
}

/** One assignment / material in the picking list. */
const PickRow = memo(function PickRow({ item, on, onToggle, tone, single }) {
  const w = isWork(item), st = w ? workState(item) : '';
  const mark = st === 'late' ? { t: 'Missing', c: T.red } : st === 'graded' ? { t: item.grade || 'Graded', c: T.green } : st === 'turnedin' ? { t: 'Turned in', c: T.green } : null;
  const sub = [item.kind === 'material' ? 'Material' : 'Assignment', w && item.dueAt && st !== 'graded' ? 'Due ' + shortDue(item) : postedLabel(item)].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={() => onToggle(item.id)} accessibilityRole={single ? 'radio' : 'checkbox'} accessibilityState={single ? { selected: on } : { checked: on }} accessibilityLabel={`${item.title}. ${sub}`}
      style={({ pressed, hovered }) => [s.row, on && s.rowOn, (pressed || hovered) && !on && { backgroundColor: T.tonal }]}>
      <Check state={on ? 'on' : 'off'} />
      <View style={[s.rowIcon, { backgroundColor: tone.bg }]}><MIcon n={item.kind === 'material' ? 'book-outline' : 'clipboard-text-outline'} s={20} c={tone.fg} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.rowTitle} numberOfLines={2}>{item.title}</Text>
        <Text style={s.rowSub} numberOfLines={1}>{sub}</Text>
      </View>
      {mark && <Text style={[s.rowMark, { color: mark.c }]} numberOfLines={1}>{mark.t}</Text>}
    </Pressable>
  );
});

export function StudyBuilder({ course: startCourse, items: startItems, onClose }) {
  const e = useContext(AppCtx);
  const insets = useSafeAreaInsets();
  const now = useNow(30000);
  const conn = connInfo(e, now);
  const [cw, onPageLayout] = useLayoutWidth(600);
  const scroller = useRef(null);
  const classes = useClassList(e.items);

  // opening with posts already chosen (from a post's page, say) starts on "Pick assignments" with those ticked
  const first = useMemo(() => {
    const ids = Array.isArray(startItems) ? startItems.filter(Boolean) : [];
    const it = ids.length ? e.items.find((x) => x.id === ids[0]) : null;
    return { course: startCourse ? niceCourse(startCourse) : it ? niceCourse(it.course || '') : '', ids };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [course, setCourse] = useState(first.course);
  const [classOpen, setClassOpen] = useState(!first.course);
  const [scope, setScope] = useState(first.ids.length ? 'pick' : '');
  const [picked, setPicked] = useState(() => Object.fromEntries(first.ids.map((id) => [id, true])));
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [showAll, setShowAll] = useState(false); // also list the posts about how the class runs
  const [fold, setFold] = useState({});
  const [kind, setKind] = useState('custom');
  const [n, setN] = useState(20);
  const [note, setNote] = useState('');
  const [optsOpen, setOptsOpen] = useState(false);
  const [diff, setDiff] = useState(DIFF_DEFAULT); // how hard, 1 (baby) .. 15 (impossible); 8 is a class test
  const [answers, setAnswers] = useState(true);  // (one assignment, worksheet) print the answer key at the end of the PDF
  const [fileOff, setFileOff] = useState({});    // (one assignment) the attached files switched off as a source
  const [result, setResult] = useState(null); // after asking: { r, ... }
  const two = cw >= 620;

  // everything a class has that a sheet could be made from: assignments and materials, newest first
  const poolAll = useMemo(() => e.items.filter((i) => niceCourse(i.course || 'Other') === course && i.kind !== 'announcement' && i.kind !== 'email' && i.kind !== 'study' && !i.mine).sort((a, b) => posted(b) - posted(a)), [e.items, course]);
  const hidden = useMemo(() => poolAll.filter(isLogistics), [poolAll]);
  const pool = useMemo(() => (showAll ? poolAll : poolAll.filter((i) => !isLogistics(i))), [poolAll, showAll]);
  const counts = useMemo(() => {
    const m = new Map();
    for (const i of e.items) { if (i.kind === 'announcement' || i.kind === 'email' || i.kind === 'study' || i.mine || isLogistics(i)) continue; const k = niceCourse(i.course || 'Other'); m.set(k, (m.get(k) || 0) + 1); }
    return m;
  }, [e.items]);
  const shownClasses = useMemo(() => classes.filter((c) => (counts.get(c.name) || 0) > 0), [classes, counts]);
  const math = MATH.test(course);
  const tone = classTone(course || 'x');

  // the list: filtered by the search words and the kind, grouped under Classroom's topics (months when no topics have been read yet)
  const visible = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return pool.filter((i) => (kindFilter === 'all' || (kindFilter === 'material' ? i.kind === 'material' : i.kind !== 'material'))
      && words.every((w) => `${i.title} ${i.topic || ''}`.toLowerCase().includes(w)));
  }, [pool, query, kindFilter]);
  const groups = useMemo(() => {
    if (visible.some((i) => (i.io ?? -1) >= 0)) {
      const m = new Map();
      for (const i of visible) {
        const placed = (i.io ?? -1) >= 0, key = placed ? `t${i.to}` : 'new';
        let g = m.get(key);
        if (!g) { g = { k: key, label: placed ? (i.topic || 'No topic') : 'Just posted', ord: placed ? i.to : -1, list: [] }; m.set(key, g); }
        g.list.push(i);
      }
      return [...m.values()].sort((a, b) => a.ord - b.ord); // each list is already newest first
    }
    const out = [];
    for (const i of visible) {
      const k = monthKey(i);
      let g = out[out.length - 1];
      if (!g || g.k !== k) { g = { k, label: monthLabel(i), list: [] }; out.push(g); }
      g.list.push(i);
    }
    return out;
  }, [visible]);

  const poolIds = useMemo(() => new Set(pool.map((i) => i.id)), [pool]);
  const pickedIds = useMemo(() => Object.keys(picked).filter((id) => picked[id] && poolIds.has(id)), [picked, poolIds]);
  const nPicked = pickedIds.length;
  const post = scope === 'item' && nPicked === 1 ? e.items.find((x) => x.id === pickedIds[0]) : null; // (one assignment) the post, and the files it came with
  const postFiles = useMemo(() => (post ? (post.files || []).filter((f) => f.origin !== 'upload') : []), [post]);
  const filesOn = postFiles.filter((f) => !fileOff[f.id]);
  const toggle = useCallback((id) => setPicked((p) => ({ ...p, [id]: !p[id] })), []);
  const pickOne = useCallback((id) => { setPicked((p) => (p[id] ? {} : { [id]: true })); setFileOff({}); }, []); // one assignment: choosing another replaces it
  const setMany = (ids, on) => setPicked((p) => { const q = { ...p }; for (const id of ids) q[id] = on; return q; });
  const groupState = (g) => { const k = g.list.filter((i) => picked[i.id]).length; return k === 0 ? 'off' : k === g.list.length ? 'on' : 'some'; };
  const toggleGroup = (g) => setMany(g.list.map((i) => i.id), groupState(g) !== 'on');

  const chooseClass = (name) => {
    if (name !== course) { setPicked({}); setQuery(''); setKindFilter('all'); setFold({}); setShowAll(false); setKind('custom'); setN(20); setDiff(DIFF_DEFAULT); setAnswers(true); setFileOff({}); }
    setCourse(name); setClassOpen(false);
    setTimeout(() => scroller.current && scroller.current.scrollTo({ y: 0, animated: false }), 0); // the list of classes folds into one card: start from the top again (the page is taller now, so it would otherwise keep a scrolled position)
  };
  const chooseKind = (k) => { setKind(k); setN(k === 'teacher' || k === 'guide' ? 10 : 20); };
  // one assignment keeps only one post ticked and offers the review sheet, the study guide and the worksheet; the other two offer the older three kinds
  const chooseScope = (k) => {
    setScope(k);
    if (k === 'item') { setPicked((p) => { const one = Object.keys(p).find((id) => p[id]); return one ? { [one]: true } : {}; }); setFileOff({}); if (!ITEM_KINDS.some((x) => x.k === kind)) chooseKind('custom'); }
    else if (kind === 'guide' || kind === 'worksheet' || (kind === 'runthrough' && k !== 'pick')) chooseKind('custom');
  };
  const canMake = !!course && (scope === 'class' ? pool.length > 0 : scope === 'pick' ? nPicked > 0 : scope === 'item' && nPicked === 1);
  const studyCount = scope === 'class' ? pool.length : nPicked;

  const effN = diffCount(diff, n); // the questions really asked for: level 15 is always six, 13 and 14 stop at ten
  const make = () => {
    if (!canMake) return;
    if (scope === 'item') {
      // the files to read: none listed = all of the readable ones; the writer reads at most six
      const files = filesOn.length === postFiles.length ? [] : filesOn.map((f) => f.id).slice(0, 6);
      const num = kind === 'guide' ? 10 : effN, dq = kind === 'guide' ? 0 : diff; // (a study guide is teaching: no level)
      const r = e.requestStudy({ course, kind, n: num, note, item: pickedIds[0], files, diff: dq, ...(kind === 'worksheet' && !answers ? { answers: false } : {}) });
      setResult({ r, scope, count: 1, course, kind, n: num, diff: dq, title: post ? post.title : '', nFiles: filesOn.length });
    } else if (kind === 'runthrough') {
      const r = e.requestStudy({ course, kind, scope: 'pick', items: pickedIds.slice(0, 40) });
      setResult({ r, scope, count: studyCount, course, kind, n: 0, diff: 0 });
    } else {
      const r = e.requestStudy({ course, kind, n: effN, note, scope, items: scope === 'pick' ? pickedIds.slice(0, 40) : [], diff });
      setResult({ r, scope, count: studyCount, course, kind, n: effN, diff });
    }
    setTimeout(() => scroller.current && scroller.current.scrollTo({ y: 0, animated: true }), 60);
  };
  const reset = () => { setResult(null); setPicked({}); setScope(''); };
  const toStudy = () => { if (onClose) onClose(); e.goTab('study'); };

  /* ---------- after asking ---------- */
  if (result) {
    const ok = result.r === 'queued', dup = result.r === 'duplicate';
    const machine = conn.pcName;
    const one = result.scope === 'item'; // one assignment (and the files it came with)
    const run = result.kind === 'runthrough';
    const noun = run ? 'mega worksheet' : result.kind === 'guide' ? 'study guide' : result.kind === 'worksheet' ? 'worksheet' : 'review sheet';
    const steps = [
      result.scope === 'class' ? `${cap(machine)} reads everything ${niceCourse(result.course)} has posted (${plural(result.count, 'post')}).`
        : one ? `${cap(machine)} reads the assignment${result.nFiles ? ` and ${plural(result.nFiles, 'file')}` : ''} you picked.` : `${cap(machine)} reads the ${plural(result.count, 'assignment')} you picked.`,
      run ? 'It puts their own questions in order and works out the answer key. Answers it cannot be sure of say “not determined”.' : result.diff >= 15 ? 'It writes six hard questions and their answers, then double-checks every one. The sheet has no notes.'
        : result.diff >= 1 && result.diff <= 4 ? 'It writes long, slow lessons, easy questions and every step of the answers, then double-checks every one.'
          : 'It writes the teaching, the questions and the answers, then double-checks every one.',
      `The sheet shows up in Study in ${studyEta(one ? '' : result.scope, result.count, result.kind, result.diff)}, with a notification.`,
    ];
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }} onLayout={onPageLayout}>
        <ScrollView ref={scroller} contentContainerStyle={s.page}>
          <View style={s.wrap}>
            <View style={s.doneCard}>
              <View style={[s.doneIcon, { backgroundColor: ok ? T.greenSoft : dup ? T.brandSoft : T.redSoft }]}>
                <MIcon n={ok ? 'check' : dup ? 'timer-sand' : 'alert-circle-outline'} s={36} c={ok ? T.green : dup ? T.brandOn : T.red} />
              </View>
              <Text style={s.doneTitle}>{ok ? `Your ${noun} is on its way` : dup ? 'That sheet is already being made' : 'Choose a class and what to study first'}</Text>
              <Text style={s.doneSub}>{kindTitle(result.kind)} · {result.kind === 'guide' || run ? '' : `${plural(result.n, 'question')} · `}{result.scope === 'class' ? 'whole class' : plural(result.count, 'assignment')}{result.diff ? ` · ${diffLabel(result.diff)}` : ''}</Text>
              {(ok || dup) && (
                <View style={s.steps}>
                  {steps.map((t, i) => (
                    <View key={i} style={s.stepLine}><View style={s.stepDot}><Text style={s.stepDotTxt}>{i + 1}</Text></View><Text style={s.stepLineTxt}>{t}</Text></View>
                  ))}
                </View>
              )}
              {ok && diffSlow(result.diff) && <Text style={s.fine}>{diffLabel(result.diff)} takes a few minutes longer: {result.diff >= 10 ? 'every answer is checked again before it is kept.' : 'the lessons are long.'}</Text>}
              {ok && !e.canSend && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>It goes out as soon as you are connected.</Text>}
              {ok && e.canSend && conn.pcKnown && !conn.pcOnline && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>{cap(machine)} looks off: it starts as soon as it is back on.</Text>}
              <View style={s.doneBtns}>
                <Btn mi="book-open-page-variant-outline" label="Go to Study" onPress={toStudy} style={BIG} />
                <Btn kind="outline" mi="plus" label="Make another" onPress={reset} style={BIG} />
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  /* ---------- the page ---------- */
  // A class is its own banner (the teacher's picture, as on Home) with how many posts it has, and a ring + "Change" once it is chosen.
  const classCard = (c, selected, grid) => {
    const k = counts.get(c.name) || 0;
    return (
      <Pressable key={c.name} onPress={() => (selected ? setClassOpen(true) : chooseClass(c.name))} accessibilityRole="button" accessibilityState={{ selected: !!selected }}
        accessibilityLabel={`${c.name}, ${plural(k, 'post')}${selected ? ', chosen. Tap to change class' : ''}`}
        style={({ pressed }) => [grid && two && { width: '49%' }, pressed && { opacity: 0.88 }]}>
        <Banner name={c.name} teacher={teacherName(e.remote, e.items, c.name)} height={two ? 100 : 120} radius={14}>
          <View style={s.clsChips} pointerEvents="none">
            <View style={s.clsChip}><Text style={s.clsChipTxt}>{plural(k, 'post')}</Text></View>
            {selected && <View style={[s.clsChip, { backgroundColor: '#fff' }]}><Text style={[s.clsChipTxt, { color: T.brandOn }]}>Change</Text></View>}
          </View>
          {selected && <View pointerEvents="none" style={s.clsRing} />}
        </Banner>
      </Pressable>
    );
  };

  // one of the three ways to choose what to study: a card with an icon, a title, a line about it and a radio mark
  const scopeCard = (x, grow) => {
    const on = scope === x.k;
    return (
      <Pressable key={x.k} onPress={() => chooseScope(x.k)} accessibilityRole="radio" accessibilityState={{ selected: on }}
        style={({ pressed }) => [s.scope, grow && { flex: 1 }, on && { backgroundColor: T.brandSoft, borderColor: T.brand, borderWidth: 2 }, pressed && { opacity: 0.85 }]}>
        <View style={[s.scopeIcon, on && { backgroundColor: '#fff' }]}><MIcon n={x.mi} s={26} c={on ? T.brand : T.sub} /></View>
        <Text style={[s.scopeTitle, on && { color: T.brandOn }]}>{x.title}</Text>
        <Text style={s.scopeSub}>{x.sub}</Text>
        <View style={s.scopeRadio}><MIcon n={on ? 'radiobox-marked' : 'radiobox-blank'} s={22} c={on ? T.brand : T.faint} /></View>
      </Pressable>
    );
  };
  // one kind of sheet in the list of kinds: an icon, a title, a line, a radio mark
  const kindRow = (x) => {
    const on = kind === x.k;
    return (
      <Pressable key={x.k} onPress={() => chooseKind(x.k)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={({ pressed }) => [s.type, on && s.typeOn, pressed && { opacity: 0.85 }]}>
        <MIcon n={x.mi} s={24} c={on ? T.brandOn : T.sub} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.typeTitle, on && { color: T.brandOn }]}>{x.title}</Text>
          <Text style={s.typeSub}>{x.sub}</Text>
        </View>
        <MIcon n={on ? 'radiobox-marked' : 'radiobox-blank'} s={22} c={on ? T.brand : T.faint} />
      </Pressable>
    );
  };
  const focusField = <TextInput value={note} onChangeText={setNote} multiline maxLength={400} placeholder={math ? 'e.g. more word problems, or just the angle rules' : 'e.g. focus on osmosis'} placeholderTextColor={T.faint} style={s.field} />;
  const countChips = diff >= 15
    ? <View style={s.wrapRow}><Chip label="6 questions" on onPress={() => {}} /><Text style={s.lockNote}>Level 15 is always six questions.</Text></View>
    : (
      <View style={s.wrapRow}>
        {COUNTS.map((k) => (k > diffCountMax(diff)
          ? <View key={k} style={{ opacity: 0.35 }} pointerEvents="none" accessibilityElementsHidden><Chip label={String(k)} on={false} onPress={() => {}} /></View>
          : <Chip key={k} label={String(k)} on={effN === k} onPress={() => setN(k)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />))}
        {diff >= 13 && <Text style={s.lockNote}>Level {diff} stops at ten questions.</Text>}
      </View>
    );
  // the options of ONE assignment: which sheet, how hard, how many questions, the answer key, which files to read
  const itemOptions = (
    <View style={s.opts}>
      <Text style={s.lbl}>What kind of sheet?</Text>
      <View style={{ gap: 8 }}>{ITEM_KINDS.map(kindRow)}</View>
      {kind !== 'guide' && (<>
        <Text style={s.lbl}>How hard?</Text>
        <LevelMeter value={diff} onChange={setDiff} />
        <Text style={s.lbl}>How many questions?</Text>
        {countChips}
      </>)}
      {kind === 'worksheet' && (
        <View style={s.keyRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.keyTitle}>Answer key</Text>
            <Text style={s.keySub}>Printed on its own pages at the end of the PDF. The app always has the answers.</Text>
          </View>
          <Toggle value={answers} onChange={setAnswers} label="Include the answer key" />
        </View>
      )}
      <Text style={s.lbl}>{postFiles.length ? `Files to read · ${filesOn.length} of ${postFiles.length}` : 'Files to read'}</Text>
      {postFiles.length === 0
        ? <Text style={s.fileNone}>This assignment has no files, so the sheet is made from its instructions.</Text>
        : postFiles.map((f) => {
          const on = !fileOff[f.id];
          return (
            <Pressable key={f.id} onPress={() => { if (on && filesOn.length <= 1) return; setFileOff((o) => ({ ...o, [f.id]: on })); }} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`${f.name}${f.size ? ', ' + fmtBytes(f.size) : ''}`}
              style={({ pressed, hovered }) => [s.fileRow, (pressed || hovered) && { backgroundColor: T.tonal }]}>
              <Check state={on ? 'on' : 'off'} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.fileName} numberOfLines={2}>{f.name}</Text>
                {!!f.size && <Text style={s.fileSub}>{fmtBytes(f.size)}</Text>}
              </View>
            </Pressable>
          );
        })}
      <Text style={s.lbl}>Anything to focus on? (optional)</Text>
      {focusField}
    </View>
  );
  const optionsBody = (
    <View style={s.opts}>
      <Text style={s.lbl}>What kind of sheet?</Text>
      <View style={{ gap: 8 }}>
        {KIND_CHOICES.filter((x) => !x.math || math).map(kindRow)}
      </View>
      <Text style={s.lbl}>How hard?</Text>
      <LevelMeter value={diff} onChange={setDiff} />
      <Text style={s.lbl}>How many questions?</Text>
      {countChips}
      <Text style={s.lbl}>Anything to focus on? (optional)</Text>
      <TextInput value={note} onChangeText={setNote} multiline maxLength={400} placeholder={math ? 'e.g. more word problems, or just the angle rules' : 'e.g. focus on osmosis'} placeholderTextColor={T.faint} style={s.field} />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }} onLayout={onPageLayout}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView ref={scroller} contentContainerStyle={[s.page, canMake && { paddingBottom: 150 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          <View style={s.wrap}>
            <Text style={s.h1}>Make a review sheet</Text>
            <Text style={s.lead}>Choose what to study. {cap(conn.pcName)} turns it into teaching, questions with answers, and a printable PDF.</Text>

            {/* 1 */}
            <Step n="1" title="Which class?" />
            {classOpen || !course ? (
              shownClasses.length === 0
                ? <Empty icon="school-outline" title="No classes with work yet" text="Classes show up here once they have assignments or materials. Pull down on Home to refresh." />
                : <View style={[s.clsGrid, two && { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' }]}>{shownClasses.map((c) => classCard(c, c.name === course, true))}</View>
            ) : classCard({ name: course }, true)}

            {/* 2 */}
            {!!course && !classOpen && (<>
              <Step n="2" title="What do you want to study?" />
              <View style={[s.scopes, two && { flexDirection: 'row' }]}>
                {[
                  { k: 'class', mi: 'school-outline', title: 'Whole class', sub: `Everything ${niceCourse(course)} has posted: ${plural(pool.length, 'assignment')} and materials. Best before a midterm or a final.` },
                  { k: 'pick', mi: 'checkbox-multiple-marked-outline', title: 'Pick assignments', sub: 'Choose the ones your test or quiz is on.' },
                ].map((x) => scopeCard(x, two))}
              </View>
              {/* a third way in, under the other two (so they keep their size): one assignment, and the files it came with */}
              <View style={{ marginTop: 12 }}>
                {scopeCard({ k: 'item', mi: 'file-document-outline', title: 'One assignment', sub: 'A study guide or a worksheet like one assignment, made from its files.' }, false)}
              </View>
            </>)}

            {/* 3 */}
            {!!course && !classOpen && (scope === 'pick' || scope === 'item') && (<>
              <Step n="3" title={scope === 'item' ? 'Pick the assignment' : 'Pick the assignments'} sub={scope === 'item' ? (nPicked ? '1 selected' : 'Tap the one to study from') : nPicked ? `${nPicked} of ${pool.length} selected` : 'Tap the ones to study from'}
                right={scope === 'pick' && nPicked > 0 ? <Btn small kind="ghost" label="Clear" onPress={() => setPicked({})} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} /> : null} />
              <View style={s.search}>
                <MIcon n="magnify" s={22} c={T.sub} />
                <TextInput value={query} onChangeText={setQuery} placeholder="Search assignments" placeholderTextColor={T.faint} style={s.searchInput} autoCorrect={false} returnKeyType="search" />
                {!!query && <IconBtn mi="close" size={20} onPress={() => setQuery('')} style={{ width: 36, height: 36, marginRight: -6 }} />}
              </View>
              <View style={s.filters}>
                {[['all', 'All'], ['assignment', 'Assignments'], ['material', 'Materials']].map(([k, l]) => <Chip key={k} label={l} on={kindFilter === k} onPress={() => setKindFilter(k)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}
                <View style={{ flex: 1 }} />
                {scope === 'pick' && <Btn small kind="ghost" label={visible.length && visible.every((i) => picked[i.id]) ? 'Deselect all' : 'Select all'} onPress={() => setMany(visible.map((i) => i.id), !(visible.length && visible.every((i) => picked[i.id])))} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} />}
              </View>
              {nPicked > 40 && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>A sheet reads up to 40 assignments at a time: the first 40 you ticked are used.</Text>}
              {groups.length === 0 && <Empty icon="search-outline" title={query ? 'Nothing matches that' : 'Nothing here yet'} text={query ? 'Try other words, or clear the search.' : 'This class has no assignments or materials the app knows about yet.'} />}
              {groups.map((g) => {
                const open = !fold[g.k], gs = groupState(g), k = g.list.filter((i) => picked[i.id]).length;
                return (
                  <View key={g.k} style={{ marginTop: 14 }}>
                    <View style={s.gHead}>
                      {scope === 'item'
                        ? <View style={s.gCheck} />
                        : <Pressable onPress={() => toggleGroup(g)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: gs === 'on' }} accessibilityLabel={`Select all in ${g.label}`} style={s.gCheck}><Check state={gs} /></Pressable>}
                      <Pressable onPress={() => setFold((f) => ({ ...f, [g.k]: !f[g.k] }))} style={s.gTitleBox} accessibilityRole="button" accessibilityLabel={`${g.label}, ${open ? 'folds the list' : 'shows the list'}`}>
                        <Text style={s.gTitle} numberOfLines={2}>{g.label}</Text>
                        <Text style={s.gCount}>{k ? `${k} of ${g.list.length}` : g.list.length}</Text>
                        <MIcon n={open ? 'chevron-up' : 'chevron-down'} s={24} c={T.sub} />
                      </Pressable>
                    </View>
                    <View style={s.gLine} />
                    {open && g.list.map((i) => <PickRow key={i.id} item={i} on={!!picked[i.id]} onToggle={scope === 'item' ? pickOne : toggle} tone={tone} single={scope === 'item'} />)}
                  </View>
                );
              })}
              {hidden.length > 0 && (
                <Pressable onPress={() => setShowAll((v) => !v)} style={s.hiddenRow} hitSlop={6} accessibilityRole="button">
                  <MIcon n={showAll ? 'eye-off-outline' : 'eye-outline'} s={20} c={T.sub} />
                  <Text style={s.hiddenTxt}>{showAll ? `Showing ${plural(hidden.length, 'post')} about how the class runs.` : `${plural(hidden.length, 'post')} about how the class runs (syllabus, lateness…) ${hidden.length === 1 ? 'is' : 'are'} left out.`} <Text style={{ color: T.brand, fontWeight: '500' }}>{showAll ? 'Hide them' : 'Show them'}</Text></Text>
                </Pressable>
              )}
            </>)}

            {/* 4 */}
            {!!course && !classOpen && !!scope && (<>
              <Step n={scope === 'pick' || scope === 'item' ? '4' : '3'} title="Sheet options"
                right={scope === 'pick' ? <Btn small kind="ghost" label={optsOpen ? 'Done' : 'Change'} onPress={() => setOptsOpen((o) => !o)} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }} /> : null} />
              {scope === 'item'
                ? (nPicked === 1 ? itemOptions : <Text style={s.fine}>Pick the assignment above first. Then you choose the sheet, how hard it is and which of its files to read.</Text>)
                : scope === 'pick' && (<View style={{ marginBottom: 8 }}>{kindRow(RUN_KIND)}</View>)}
              {scope === 'item' ? null : kind === 'runthrough'
                  ? (
                    <Pressable onPress={() => { chooseKind('custom'); setOptsOpen(true); }} style={s.optsSummary} accessibilityRole="button" accessibilityLabel="Make a new review sheet instead">
                      <MIcon n="tune-variant" s={22} c={T.sub} />
                      <Text style={s.optsSummaryTxt}>Or make a new review sheet from them</Text>
                    </Pressable>
                  ) : scope === 'pick' && !optsOpen
                  ? (
                    <Pressable onPress={() => setOptsOpen(true)} style={s.optsSummary} accessibilityRole="button" accessibilityLabel="Change the sheet options">
                      <MIcon n="tune-variant" s={22} c={T.sub} />
                      <Text style={s.optsSummaryTxt}>{kindTitle(kind)} · {plural(effN, 'question')} · {diffLabel(diff)}{note.trim() ? ' · focus: ' + note.trim().slice(0, 40) : ''}</Text>
                    </Pressable>
                  ) : optionsBody}
              {!e.canSend && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>It goes out as soon as you are connected.</Text>}
            </>)}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {canMake && (
        <View style={[s.bar, { paddingBottom: 12 + Math.max(0, insets.bottom - 6) }]}>
          <View style={s.barInner}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.barTitle} numberOfLines={1}>{scope === 'class' ? 'Whole class' : scope === 'item' ? (post ? post.title : '1 selected') : `${nPicked} selected`}</Text>
              <Text style={s.barSub} numberOfLines={1}>
                {scope === 'class' ? `${plural(pool.length, 'post')} · ` : ''}{kindTitle(kind)}
                {kind === 'guide' || kind === 'runthrough' ? '' : ` · ${plural(effN, 'question')} · level ${diff}`}{scope === 'item' && postFiles.length ? ` · ${plural(filesOn.length, 'file')}` : ''}
              </Text>
            </View>
            <Btn mi="book-open-page-variant-outline" label={kind === 'runthrough' ? 'Make mega worksheet' : scope === 'item' ? MAKE_LABEL[kind] || 'Make review sheet' : 'Make review sheet'} onPress={make} style={BIG} />
          </View>
        </View>
      )}
    </View>
  );
}

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** The same page in a full-screen pop-up, with its own close button (for places where the shell cannot show a page). */
export function StudyBuilderModal({ course, items, onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: Math.max(insets.top, Platform.OS === 'ios' ? 12 : 0) }}>
        <View style={s.modalBar}>
          <IconBtn mi="close" onPress={onClose} color={T.ink} />
          <Text style={s.modalTitle}>New review sheet</Text>
        </View>
        <StudyBuilder course={course} items={items} onClose={onClose} />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 60 },
  wrap: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  h1: { fontSize: 30, lineHeight: 38, color: T.ink, marginTop: 6 },
  lead: { fontSize: 15, lineHeight: 22, color: T.sub, marginTop: 4, marginBottom: 6 },
  fine: { fontSize: 13, color: T.sub, lineHeight: 18, marginTop: 14 },
  lbl: { fontSize: 14, fontWeight: '500', color: T.sub, marginTop: 20, marginBottom: 8 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 28, marginBottom: 12, minHeight: 36 },
  stepN: { width: 32, height: 32, borderRadius: 16, backgroundColor: T.brand, alignItems: 'center', justifyContent: 'center' },
  stepNTxt: { fontSize: 15, fontWeight: '500', color: '#fff' },
  stepTitle: { fontSize: 22, lineHeight: 28, color: T.ink },
  stepSub: { fontSize: 13, color: T.sub, marginTop: 1 },

  clsGrid: { gap: 10 },
  clsChips: { position: 'absolute', right: 10, bottom: 10, flexDirection: 'row', gap: 6 },
  clsChip: { paddingHorizontal: 11, height: 26, borderRadius: 13, backgroundColor: '#ffffffd9', alignItems: 'center', justifyContent: 'center' },
  clsChipTxt: { fontSize: 12.5, fontWeight: '500', color: '#1F1F1F' },
  clsRing: { ...StyleSheet.absoluteFillObject, borderWidth: 3, borderColor: T.brand, borderRadius: 14 },

  scopes: { gap: 12 },
  scope: { backgroundColor: T.tonal, borderRadius: 20, padding: 18, paddingRight: 48, borderWidth: 2, borderColor: 'transparent', minHeight: 132 },
  scopeIcon: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  scopeTitle: { fontSize: 19, lineHeight: 25, color: T.ink },
  scopeSub: { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 3 },
  scopeRadio: { position: 'absolute', top: 16, right: 16 },

  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, borderRadius: 26, backgroundColor: T.tonal, paddingHorizontal: 18 },
  searchInput: { flex: 1, fontSize: 16, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none', height: 48 },
  filters: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12 },

  gHead: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  gCheck: { width: 48, height: 48, alignItems: 'flex-start', justifyContent: 'center', paddingLeft: 12 },
  gTitleBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48 },
  gTitle: { flex: 1, fontSize: 20, lineHeight: 26, color: T.ink },
  gCount: { fontSize: 14, fontWeight: '500', color: T.brand },
  gLine: { height: 1, backgroundColor: T.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14 },
  rowOn: { backgroundColor: T.brandSoft + '99' },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 15, lineHeight: 20, fontWeight: '500', color: T.ink },
  rowSub: { fontSize: 12.5, lineHeight: 17, color: T.sub, marginTop: 1 },
  rowMark: { fontSize: 12.5, fontWeight: '500', maxWidth: 90, textAlign: 'right' },
  hiddenRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 18, padding: 12, borderRadius: 12, backgroundColor: T.tonal },
  lockNote: { fontSize: 13, lineHeight: 18, color: T.sub, alignSelf: 'center' },
  hiddenTxt: { flex: 1, fontSize: 13, lineHeight: 19, color: T.sub },

  keyRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20, paddingVertical: 4 },
  keyTitle: { fontSize: 15, fontWeight: '500', color: T.ink },
  keySub: { fontSize: 12.5, lineHeight: 17, color: T.sub, marginTop: 1 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 14 },
  fileName: { fontSize: 15, lineHeight: 20, fontWeight: '500', color: T.ink },
  fileSub: { fontSize: 12.5, lineHeight: 17, color: T.sub, marginTop: 1 },
  fileNone: { fontSize: 14, lineHeight: 20, color: T.sub },
  opts: { backgroundColor: '#fff' },
  optsSummary: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, borderRadius: 16, backgroundColor: T.tonal },
  optsSummaryTxt: { flex: 1, fontSize: 15, color: T.ink },
  type: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, minHeight: 64, borderRadius: 14, borderWidth: 1, borderColor: T.line, backgroundColor: '#fff' },
  typeOn: { backgroundColor: T.brandSoft, borderColor: T.brandSoft },
  typeTitle: { fontSize: 15, fontWeight: '500', color: T.ink },
  typeSub: { fontSize: 12.5, color: T.sub, marginTop: 1, lineHeight: 17 },
  field: { minHeight: 76, maxHeight: 140, borderRadius: 12, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, lineHeight: 22, color: T.ink, fontFamily: 'GoogleSans_400Regular', textAlignVertical: 'top', outlineStyle: 'none' },

  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: T.line, paddingTop: 12, paddingHorizontal: 16, ...Platform.select({ web: { boxShadow: '0 -2px 12px rgba(60,64,67,0.15)' }, default: { elevation: 8, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 8, shadowOffset: { width: 0, height: -2 } } }) },
  barInner: { width: '100%', maxWidth: 760, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12 },
  barTitle: { fontSize: 16, fontWeight: '500', color: T.ink },
  barSub: { fontSize: 13, color: T.sub, marginTop: 1 },

  doneCard: { alignItems: 'center', backgroundColor: T.tonal, borderRadius: 28, padding: 28, marginTop: 24, gap: 10 },
  doneIcon: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  doneTitle: { fontSize: 24, lineHeight: 31, color: T.ink, textAlign: 'center', marginTop: 6 },
  doneSub: { fontSize: 14, color: T.sub, textAlign: 'center' },
  steps: { alignSelf: 'stretch', gap: 12, marginTop: 14, backgroundColor: '#fff', borderRadius: 20, padding: 18 },
  stepLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  stepDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: T.brandSoft, alignItems: 'center', justifyContent: 'center', marginTop: -1 },
  stepDotTxt: { fontSize: 13, fontWeight: '500', color: T.brandOn },
  stepLineTxt: { flex: 1, fontSize: 15, lineHeight: 22, color: T.ink },
  doneBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14, justifyContent: 'center' },

  modalBar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4 },
  modalTitle: { fontSize: 18, fontWeight: '500', color: T.ink, marginLeft: 4 },
});

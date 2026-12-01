// Make a sheet: pick a class, say what to study (the whole class, some assignments, or ONE assignment and which of its files), choose the kind of sheet
// (study guide, worksheet like this, review questions, teach me then quiz me, practice problems) and its few options, and ask for it. A plain page: headings with
// hairlines, radio rows, one bar at the bottom that is always there ("5 selected · Study guide — Make sheet"). On an iPad it is a form in two columns (what to
// study on the left, the sheet on the right); on a phone the same things in one column. After asking, the page says what happens next.
// It is a page (the shell draws the app bar); StudyBuilderModal wraps it in a full-screen pop-up where the shell cannot show a page; `embedded` = it sits in the
// Study tab's right pane.
import React, { memo, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCtx } from '../ctx';
import { T, classMeta, classTone } from '../theme';
import { Chip, IconBtn, MIcon, Text, niceCourse, useLayoutWidth, useNow } from '../ui';
import { fullName, useBannerUri } from '../banner';
import { classSection, teacherName, useClassList } from '../classes';
import { connInfo } from '../conn';
import { fmtBytes } from '../lib';
import { isWork, monthKey, monthLabel, postedLabel, shortDue, workState } from '../util';
import { LEVELS, studyEta } from '../study';
import { PillBtn, SectionHead, TextBtn } from '../cleanui';

const posted = (i) => i.posted_at || i.created_at || 0;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const MATH = /geometry|algebra|calculus|trigonometry|\bmath/i;
// Posts about how the class runs, not what it teaches: left out of the list (and of "whole class") unless you ask to see them.
const LOGISTICS = /^(lateness|late work|syllabus|course (outline|overview|expectations)|binder check|supply list|supplies\b|class (rules|expectations|policies|procedures)|welcome\b|attendance|permission slip|field trip|sign[- ]?up|parent\b|contact\b|office hours|extra help|survey\b|zoom\b|google meet)/i;
const isLogistics = (i) => LOGISTICS.test(String(i.title || '').trim());
const KINDS = [
  { k: 'guide', title: 'Study guide', sub: 'The teaching on clean pages, with the key terms and a short self-check.' },
  { k: 'worksheet', title: 'Worksheet like this', plain: 'Worksheet', sub: 'A printable worksheet with the same sections and kinds of questions, new content and an answer key.' },
  { k: 'custom', title: 'Review questions', sub: 'Questions to test yourself, each with the answer and why.' },
  { k: 'reteach', title: 'Teach me, then quiz me', sub: 'Explains the ideas first, then questions to check you got them.' },
  { k: 'teacher', title: 'Practice problems', sub: 'Worked problems from easy to hard, with hints. Best for math.', math: true },
];
const kindTitle = (k, scope) => { const x = KINDS.find((y) => y.k === k) || KINDS[2]; return scope !== 'item' && x.plain ? x.plain : x.title; };
const COUNTS = { worksheet: [10, 15, 20, 30], other: [10, 20, 30, 50] };

/** A round tick box: 'on', 'off' or 'some' (some of a group). */
function Check({ state, size = 22 }) {
  const lit = state === 'on' || state === 'some';
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: lit ? 0 : 2, borderColor: '#747775', backgroundColor: lit ? T.brand : '#fff', alignItems: 'center', justifyContent: 'center' }}>
      {state === 'on' ? <MIcon n="check" s={size - 6} c="#fff" /> : state === 'some' ? <MIcon n="minus" s={size - 6} c="#fff" /> : null}
    </View>
  );
}
const Radio = ({ on }) => <MIcon n={on ? 'radiobox-marked' : 'radiobox-blank'} s={22} c={on ? T.brand : T.faint} />;

/** The class's own picture, small: the real banner when it is here, else the class colour. No text on it: the name sits beside it. */
function Thumb({ name }) {
  const meta = classMeta(name), tone = classTone(name);
  const uri = useBannerUri(meta);
  const [bad, setBad] = useState(false);
  return (
    <View style={[s.thumb, { backgroundColor: tone.solid }]}>
      {!!uri && !bad && <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" onError={() => setBad(true)} accessibilityIgnoresInvertColors />}
    </View>
  );
}

function ClassRow({ name, sub, selected, last, onPress, trailing }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected: !!selected }} accessibilityLabel={`${name}. ${sub}`}
      style={({ pressed, hovered }) => [s.crow, !last && s.hair, (pressed || hovered) && { backgroundColor: '#1F1F1F0A' }]}>
      <Thumb name={name} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.cname} numberOfLines={2}>{fullName(name)}</Text>
        <Text style={s.csub} numberOfLines={1}>{sub}</Text>
      </View>
      {trailing || <Radio on={selected} />}
    </Pressable>
  );
}

/** One assignment / material in a list: a tick (or radio) box, its title, what it is and when, and its state in words. */
const PostRow = memo(function PostRow({ item, on, radio, onToggle }) {
  const w = isWork(item), st = w ? workState(item) : '';
  const mark = st === 'late' ? { t: 'Missing', c: T.red } : st === 'graded' ? { t: item.grade || 'Graded', c: T.green } : st === 'turnedin' ? { t: 'Turned in', c: T.green } : null;
  const nf = (item.files || []).filter((f) => f.origin !== 'upload').length;
  const sub = [item.kind === 'material' ? 'Material' : 'Assignment', w && item.dueAt && st !== 'graded' ? 'Due ' + shortDue(item) : postedLabel(item), nf ? plural(nf, 'file') : ''].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={() => onToggle(item.id)} accessibilityRole={radio ? 'radio' : 'checkbox'} accessibilityState={radio ? { selected: on } : { checked: on }} accessibilityLabel={`${item.title}. ${sub}`}
      style={({ pressed, hovered }) => [s.prow, (pressed || hovered) && { backgroundColor: '#1F1F1F0A' }]}>
      {radio ? <Radio on={on} /> : <Check state={on ? 'on' : 'off'} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.ptitle} numberOfLines={2}>{item.title}</Text>
        <Text style={s.psub} numberOfLines={1}>{sub}</Text>
      </View>
      {mark && <Text style={[s.pmark, { color: mark.c }]} numberOfLines={1}>{mark.t}</Text>}
    </Pressable>
  );
});

export function StudyBuilder({ course: startCourse, items: startItems, embedded, onClose, onDone }) {
  const e = useContext(AppCtx);
  const insets = useSafeAreaInsets();
  const now = useNow(30000);
  const conn = connInfo(e, now);
  const [pw, onPageLayout] = useLayoutWidth(600);
  const scroller = useRef(null);
  const classes = useClassList(e.items);

  // opening with posts already chosen (from an assignment's page) starts on that assignment (one) or those posts (several)
  const first = useMemo(() => {
    const ids = Array.isArray(startItems) ? startItems.filter(Boolean) : [];
    const it = ids.length ? e.items.find((x) => x.id === ids[0]) : null;
    return { course: startCourse ? niceCourse(startCourse) : it ? niceCourse(it.course || '') : '', ids };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [course, setCourse] = useState(first.course);
  const [classOpen, setClassOpen] = useState(!first.course);
  const [scope, setScope] = useState(first.ids.length === 1 ? 'item' : first.ids.length > 1 ? 'pick' : '');
  const [picked, setPicked] = useState(() => (first.ids.length > 1 ? Object.fromEntries(first.ids.map((id) => [id, true])) : {}));
  const [oneId, setOneId] = useState(first.ids.length === 1 ? first.ids[0] : '');
  const [fileOff, setFileOff] = useState({}); // file id -> true when it is switched off (all of an assignment's files are read unless you switch some off)
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [showAll, setShowAll] = useState(false); // also list the posts about how the class runs
  const [fold, setFold] = useState({});
  const [kind, setKind] = useState(first.ids.length === 1 ? 'guide' : 'custom');
  const [n, setN] = useState(20);
  const [level, setLevel] = useState('same');
  const [answers, setAnswers] = useState(true);
  const [note, setNote] = useState('');
  const [result, setResult] = useState(null); // after asking: { r, ... }
  const two = pw >= 700; // room for two columns: what to study on the left, the sheet on the right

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
  const toggle = useCallback((id) => setPicked((p) => ({ ...p, [id]: !p[id] })), []);
  const setMany = (ids, on) => setPicked((p) => { const q = { ...p }; for (const id of ids) q[id] = on; return q; });
  const groupState = (g) => { const k = g.list.filter((i) => picked[i.id]).length; return k === 0 ? 'off' : k === g.list.length ? 'on' : 'some'; };
  const toggleGroup = (g) => setMany(g.list.map((i) => i.id), groupState(g) !== 'on');

  // ONE assignment, and which of its files are read
  const one = scope === 'item' ? e.items.find((i) => i.id === oneId) : null;
  const oneFiles = useMemo(() => ((one && one.files) || []).filter((f) => f.origin !== 'upload'), [one]);
  const readFiles = oneFiles.filter((f) => !fileOff[f.id]);

  const chooseClass = (name) => {
    if (name !== course) { setPicked({}); setOneId(''); setFileOff({}); setQuery(''); setKindFilter('all'); setFold({}); setShowAll(false); setScope(''); }
    setCourse(name); setClassOpen(false);
  };
  const chooseKind = (k) => { setKind(k); setN(k === 'teacher' ? 10 : k === 'worksheet' ? 15 : 20); };
  const chooseScope = (k) => { setScope(k); if (k === 'item' && kind !== 'guide' && kind !== 'worksheet' && !oneId) setKind('guide'); };
  const canMake = !!course && (scope === 'class' ? pool.length > 0 : scope === 'pick' ? nPicked > 0 : scope === 'item' ? !!one && (oneFiles.length === 0 || readFiles.length > 0) : false);
  const counts2 = kind === 'worksheet' ? COUNTS.worksheet : COUNTS.other;
  const hasN = kind !== 'guide', hasLevel = kind !== 'guide', hasKey = kind === 'worksheet';
  const what = scope === 'class' ? 'Whole class' : scope === 'pick' ? `${nPicked} selected` : one ? one.title : '';

  const make = () => {
    if (!canMake) return;
    const base = { course, kind, n: hasN ? n : 10, note, level: hasLevel ? level : '', answers: hasKey ? answers : undefined };
    const req = scope === 'class' ? { scope: 'class' } : scope === 'pick' ? { scope: 'pick', items: pickedIds.slice(0, 40) } : { item: oneId, files: readFiles.length === oneFiles.length ? [] : readFiles.map((f) => f.id) };
    const r = e.requestStudy({ ...base, ...req });
    setResult({ r, scope, count: scope === 'class' ? pool.length : scope === 'pick' ? nPicked : 1, course, kind, n: base.n, files: scope === 'item' ? readFiles.length : 0 });
    setTimeout(() => scroller.current && scroller.current.scrollTo({ y: 0, animated: true }), 60);
  };
  const reset = () => { setResult(null); setPicked({}); setScope(''); setOneId(''); };
  const toStudy = () => { if (onClose) onClose(); if (onDone) onDone(); if (!embedded) e.goTab('study'); };

  /* ---------- after asking ---------- */
  if (result) {
    const ok = result.r === 'queued', dup = result.r === 'duplicate';
    const machine = conn.pcName;
    const eta = studyEta(result.scope === 'item' ? '' : result.scope, result.count, result.kind);
    const steps = [
      result.scope === 'class' ? `${cap(machine)} reads everything ${niceCourse(result.course)} has posted (${plural(result.count, 'post')}).`
        : result.scope === 'pick' ? `${cap(machine)} reads the ${plural(result.count, 'assignment')} you picked.`
          : `${cap(machine)} reads the assignment${result.files ? ` and ${plural(result.files, 'file')}` : ''}.`,
      result.kind === 'worksheet' ? 'It writes a worksheet with the same sections and kinds of questions, then double-checks every answer.' : 'It writes the teaching, the questions and the answers, then double-checks every one.',
      `The sheet shows up in Study in ${eta}, with a notification.`,
    ];
    return (
      <View style={{ flex: 1, backgroundColor: '#fff' }} onLayout={onPageLayout}>
        <ScrollView ref={scroller} contentContainerStyle={s.page}>
          <View style={s.wrap}>
            <Text style={s.h1}>{ok ? 'Your sheet is on its way' : dup ? 'That sheet is already being made' : 'Choose a class and what to study first'}</Text>
            <Text style={s.lead}>{kindTitle(result.kind, result.scope)}{result.kind !== 'guide' ? ` · ${plural(result.n, 'question')}` : ''} · {result.scope === 'class' ? 'whole class' : result.scope === 'pick' ? plural(result.count, 'assignment') : 'one assignment'}</Text>
            {(ok || dup) && (
              <View style={{ marginTop: 6 }}>
                {steps.map((t, i) => (
                  <View key={i} style={s.stepLine}><Text style={s.stepN}>{i + 1}.</Text><Text style={s.stepTxt}>{t}</Text></View>
                ))}
              </View>
            )}
            {ok && !e.canSend && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>It goes out as soon as you are connected.</Text>}
            {ok && e.canSend && conn.pcKnown && !conn.pcOnline && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>{cap(machine)} looks off: it starts as soon as it is back on.</Text>}
            <View style={s.doneBtns}>
              <PillBtn on label={embedded ? 'Back to Study' : 'Go to Study'} onPress={toStudy} />
              <PillBtn icon="plus" label="Make another" onPress={reset} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  /* ---------- the page ---------- */
  const classPicker = (
    <View>
      <SectionHead title="Class" style={{ marginTop: two ? 6 : 14 }} />
      {classOpen || !course ? (
        shownClasses.length === 0
          ? <Text style={s.fine}>No classes with work yet. They show up here once they have assignments or materials. Pull down on Home to refresh.</Text>
          : shownClasses.map((c, k) => <ClassRow key={c.name} name={c.name} selected={c.name === course} last={k === shownClasses.length - 1}
            sub={[classSection(c.name), teacherName(e.remote, e.items, c.name), plural(counts.get(c.name) || 0, 'post')].filter(Boolean).join(' · ')} onPress={() => chooseClass(c.name)} />)
      ) : (
        <ClassRow name={course} selected last sub={[classSection(course), teacherName(e.remote, e.items, course), plural(counts.get(course) || 0, 'post')].filter(Boolean).join(' · ')}
          onPress={() => setClassOpen(true)} trailing={<Text style={s.change}>Change</Text>} />
      )}
    </View>
  );

  const scopes = [
    { k: 'class', title: 'Whole class', sub: `Everything ${niceCourse(course)} has posted: ${plural(pool.length, 'assignment')} and materials. Best before a midterm or a final.` },
    { k: 'pick', title: 'Pick assignments', sub: 'Choose the ones your test or quiz is on.' },
    { k: 'item', title: 'One assignment', sub: 'Study from a single assignment and the files attached to it.' },
  ];
  const scopePicker = !!course && !classOpen && (
    <View>
      <SectionHead title="What to study" />
      {scopes.map((x, k) => (
        <Pressable key={x.k} onPress={() => chooseScope(x.k)} accessibilityRole="radio" accessibilityState={{ selected: scope === x.k }}
          style={({ pressed, hovered }) => [s.orow, k < scopes.length - 1 && s.hair, (pressed || hovered) && { backgroundColor: '#1F1F1F0A' }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={s.otitle}>{x.title}</Text>
            <Text style={s.osub}>{x.sub}</Text>
          </View>
          <Radio on={scope === x.k} />
        </Pressable>
      ))}
    </View>
  );

  const postList = (radio) => (
    <View>
      <View style={s.search}>
        <MIcon n="magnify" s={22} c={T.sub} />
        <TextInput value={query} onChangeText={setQuery} placeholder={radio ? 'Search for the assignment' : 'Search assignments'} placeholderTextColor={T.faint} style={s.searchInput} autoCorrect={false} returnKeyType="search" />
        {!!query && <IconBtn mi="close" size={20} onPress={() => setQuery('')} style={{ width: 36, height: 36, marginRight: -6 }} />}
      </View>
      <View style={s.filters}>
        {[['all', 'All'], ['assignment', 'Assignments'], ['material', 'Materials']].map(([k, l]) => <Chip key={k} label={l} on={kindFilter === k} onPress={() => setKindFilter(k)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}
        <View style={{ flex: 1 }} />
        {!radio && <TextBtn label={visible.length && visible.every((i) => picked[i.id]) ? 'Deselect all' : 'Select all'} onPress={() => setMany(visible.map((i) => i.id), !(visible.length && visible.every((i) => picked[i.id])))} />}
      </View>
      {nPicked > 40 && !radio && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>A sheet reads up to 40 assignments at a time: the first 40 you ticked are used.</Text>}
      {groups.length === 0 && <Text style={s.fine}>{query ? 'Nothing matches that. Try other words, or clear the search.' : 'This class has no assignments or materials the app knows about yet.'}</Text>}
      {groups.map((g) => {
        const open = !fold[g.k], gs = groupState(g), k = g.list.filter((i) => picked[i.id]).length;
        return (
          <View key={g.k} style={{ marginTop: 14 }}>
            <View style={s.gHead}>
              {!radio && <Pressable onPress={() => toggleGroup(g)} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: gs === 'on' }} accessibilityLabel={`Select all in ${g.label}`} style={s.gCheck}><Check state={gs} /></Pressable>}
              <Pressable onPress={() => setFold((f) => ({ ...f, [g.k]: !f[g.k] }))} style={[s.gTitleBox, radio && { paddingLeft: 0 }]} accessibilityRole="button" accessibilityLabel={`${g.label}, ${open ? 'folds the list' : 'shows the list'}`}>
                <Text style={s.gTitle} numberOfLines={2}>{g.label}</Text>
                <Text style={s.gCount}>{!radio && k ? `${k} of ${g.list.length}` : g.list.length}</Text>
                <MIcon n={open ? 'chevron-up' : 'chevron-down'} s={22} c={T.sub} />
              </Pressable>
            </View>
            <View style={s.rule} />
            {open && g.list.map((i) => <PostRow key={i.id} item={i} radio={radio} on={radio ? oneId === i.id : !!picked[i.id]} onToggle={radio ? setOneId : toggle} />)}
          </View>
        );
      })}
      {hidden.length > 0 && (
        <Text style={s.hiddenTxt}>
          {showAll ? `Showing ${plural(hidden.length, 'post')} about how the class runs. ` : `${plural(hidden.length, 'post')} about how the class runs (syllabus, lateness…) ${hidden.length === 1 ? 'is' : 'are'} left out. `}
          <Text style={{ color: T.brand, fontWeight: '500' }} onPress={() => setShowAll((v) => !v)} accessibilityRole="link">{showAll ? 'Hide them' : 'Show them'}</Text>
        </Text>
      )}
    </View>
  );

  const listPart = !!course && !classOpen && (scope === 'pick' ? (
    <View>
      <SectionHead title="Assignments" count={nPicked ? `${nPicked} of ${pool.length} selected` : pool.length} right={nPicked > 0 ? <TextBtn label="Clear" onPress={() => setPicked({})} /> : null} />
      {postList(false)}
    </View>
  ) : scope === 'item' ? (
    <View>
      <SectionHead title="Assignment" count={one ? '' : 'choose one'} />
      {postList(true)}
      {!!one && (
        <View>
          <SectionHead title="Files to read" count={oneFiles.length ? `${readFiles.length} of ${oneFiles.length}` : ''} />
          {oneFiles.length === 0 && <Text style={s.fine}>This assignment has no files. The sheet is made from its instructions.</Text>}
          {oneFiles.map((f, k) => (
            <Pressable key={f.id} onPress={() => setFileOff((o) => ({ ...o, [f.id]: !o[f.id] }))} accessibilityRole="checkbox" accessibilityState={{ checked: !fileOff[f.id] }} accessibilityLabel={`${f.name}, ${fmtBytes(f.size)}`}
              style={({ pressed, hovered }) => [s.prow, k < oneFiles.length - 1 && s.hair, (pressed || hovered) && { backgroundColor: '#1F1F1F0A' }]}>
              <Check state={fileOff[f.id] ? 'off' : 'on'} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.ptitle} numberOfLines={2}>{f.name}</Text>
                <Text style={s.psub}>{fmtBytes(f.size)}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  ) : null);

  const sheetPart = !!course && !classOpen && !!scope && (
    <View>
      <SectionHead title="Sheet" style={{ marginTop: two ? 6 : 28 }} />
      {KINDS.filter((x) => !x.math || math).map((x, k, arr) => {
        const on = kind === x.k;
        return (
          <Pressable key={x.k} onPress={() => chooseKind(x.k)} accessibilityRole="radio" accessibilityState={{ selected: on }}
            style={({ pressed, hovered }) => [s.orow, k < arr.length - 1 && s.hair, (pressed || hovered) && { backgroundColor: '#1F1F1F0A' }]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.otitle}>{kindTitle(x.k, scope)}</Text>
              <Text style={s.osub}>{x.sub}</Text>
            </View>
            <Radio on={on} />
          </Pressable>
        );
      })}
      {hasN && (<>
        <Text style={s.lbl}>{kind === 'worksheet' ? 'Problems' : 'Questions'}</Text>
        <View style={s.chips}>{counts2.map((k) => <Chip key={k} label={String(k)} on={n === k} onPress={() => setN(k)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}</View>
      </>)}
      {hasLevel && (<>
        <Text style={s.lbl}>Level</Text>
        <View style={s.chips}>{LEVELS.map((l) => <Chip key={l} label={cap(l)} on={level === l} onPress={() => setLevel(l)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}</View>
      </>)}
      {hasKey && (
        <View style={s.switchRow}>
          <View style={{ flex: 1 }}><Text style={s.otitle}>Answer key</Text><Text style={s.osub}>Printed on its own pages at the end of the PDF.</Text></View>
          <Switch value={answers} onValueChange={setAnswers} trackColor={{ true: T.brand, false: '#C4C7C5' }} thumbColor="#fff" accessibilityLabel="Include the answer key" />
        </View>
      )}
      <Text style={s.lbl}>Anything to focus on? (optional)</Text>
      <TextInput value={note} onChangeText={setNote} multiline maxLength={400} placeholder={math ? 'e.g. more word problems, or just the angle rules' : 'e.g. focus on osmosis'} placeholderTextColor={T.faint} style={s.field} />
      {!e.canSend && <Text style={[s.fine, { color: T.amber, fontWeight: '500' }]}>It goes out as soon as you are connected.</Text>}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }} onLayout={onPageLayout}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView ref={scroller} contentContainerStyle={[s.page, canMake && { paddingBottom: 130 }]} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
          <View style={[s.wrap, two && s.wrapTwo]}>
            <View style={two ? s.colL : null}>
              {embedded && <Text style={s.h1}>Make a sheet</Text>}
              <Text style={s.lead}>Choose what to study. {cap(conn.pcName)} turns it into a sheet you can read, practice from and print.</Text>
              {classPicker}
              {scopePicker}
              {listPart}
            </View>
            {two ? <View style={s.colR}>{sheetPart}</View> : sheetPart}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      {canMake && (
        <View style={[s.bar, { paddingBottom: 12 + Math.max(0, insets.bottom - 6) }]}>
          <View style={s.barInner}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.barTitle} numberOfLines={1}>{what}</Text>
              <Text style={s.barSub} numberOfLines={1}>{kindTitle(kind, scope)}{hasN ? ` · ${plural(n, kind === 'worksheet' ? 'problem' : 'question')}` : ''}{hasLevel && level !== 'same' ? ` · ${level}` : ''}{scope === 'item' && oneFiles.length ? ` · ${plural(readFiles.length, 'file')}` : ''}</Text>
            </View>
            <PillBtn on icon="plus" label="Make sheet" onPress={make} />
          </View>
        </View>
      )}
    </View>
  );
}

/** The same page in a full-screen pop-up, with its own close button (for places where the shell cannot show a page). */
export function StudyBuilderModal({ course, items, onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: Math.max(insets.top, Platform.OS === 'ios' ? 12 : 0) }}>
        <View style={s.modalBar}>
          <IconBtn mi="close" onPress={onClose} color={T.ink} />
          <Text style={s.modalTitle}>Make a sheet</Text>
        </View>
        <StudyBuilder course={course} items={items} onClose={onClose} />
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 60 },
  wrap: { width: '100%', maxWidth: 760, alignSelf: 'center' },
  wrapTwo: { maxWidth: 1100, flexDirection: 'row', alignItems: 'flex-start', gap: 36 },
  colL: { flex: 1.15, minWidth: 0 },
  colR: { flex: 1, minWidth: 0, maxWidth: 420 },
  h1: { fontSize: 24, lineHeight: 32, color: T.ink, marginTop: 6 },
  lead: { fontSize: 14, lineHeight: 21, color: T.sub, marginTop: 4 },
  fine: { fontSize: 13, color: T.sub, lineHeight: 18, marginTop: 12 },
  lbl: { fontSize: 14, fontWeight: '500', color: T.sub, marginTop: 20, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hair: { borderBottomWidth: 1, borderBottomColor: T.line },
  rule: { height: 1, backgroundColor: T.line },

  thumb: { width: 72, height: 44, borderRadius: 6, overflow: 'hidden' },
  crow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 10 },
  cname: { fontSize: 16, lineHeight: 21, color: T.ink },
  csub: { fontSize: 13, lineHeight: 18, color: T.sub, marginTop: 1 },
  change: { fontSize: 14, fontWeight: '500', color: T.brand, paddingHorizontal: 8 },

  orow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 64, paddingVertical: 12 },
  otitle: { fontSize: 16, lineHeight: 22, color: T.ink },
  osub: { fontSize: 13, lineHeight: 18, color: T.sub, marginTop: 2 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 20 },

  search: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 48, borderRadius: 24, borderWidth: 1, borderColor: '#747775', paddingHorizontal: 16, marginTop: 14 },
  searchInput: { flex: 1, fontSize: 16, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none', height: 44 },
  filters: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  gHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  gCheck: { width: 44, height: 44, alignItems: 'flex-start', justifyContent: 'center', paddingLeft: 2 },
  gTitleBox: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  gTitle: { flex: 1, fontSize: 16, fontWeight: '500', lineHeight: 22, color: T.ink },
  gCount: { fontSize: 13, color: T.sub },
  prow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60, paddingVertical: 8 },
  ptitle: { fontSize: 15, lineHeight: 20, color: T.ink },
  psub: { fontSize: 12.5, lineHeight: 17, color: T.sub, marginTop: 1 },
  pmark: { fontSize: 12.5, fontWeight: '500', maxWidth: 90, textAlign: 'right' },
  hiddenTxt: { fontSize: 13, lineHeight: 19, color: T.sub, marginTop: 16 },
  field: { minHeight: 76, maxHeight: 140, borderRadius: 8, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, lineHeight: 22, color: T.ink, fontFamily: 'GoogleSans_400Regular', textAlignVertical: 'top', outlineStyle: 'none' },

  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fff', borderTopWidth: 1, borderTopColor: T.line, paddingTop: 12, paddingHorizontal: 16 },
  barInner: { width: '100%', maxWidth: 1100, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 12 },
  barTitle: { fontSize: 15, fontWeight: '500', color: T.ink },
  barSub: { fontSize: 13, color: T.sub, marginTop: 1 },

  stepLine: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 8 },
  stepN: { fontSize: 15, lineHeight: 22, color: T.sub, minWidth: 22 },
  stepTxt: { flex: 1, fontSize: 15, lineHeight: 22, color: T.ink },
  doneBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 22 },

  modalBar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4 },
  modalTitle: { fontSize: 18, fontWeight: '400', color: T.ink, marginLeft: 4 },
});

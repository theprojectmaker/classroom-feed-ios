// One class, laid out like the phone / iPad app: a bar of its own, a bottom bar with Stream · Classwork · People, and a centred column.
//  Stream    = the class banner, then every post as a card: an announcement (picture, NAME, date, text) or "New assignment: …" / "New material: …".
//  Classwork = the posts under their topics (heading + hairline), each with a round icon, its title, "Due Nov 23, 8:00 AM" / "Posted Nov 18" and,
//              on the right, where it stands ("Turned in", "Missing", the grade). The bar has a topic filter and "your work" (grades).
//  People    = the teachers by name and how many classmates there are (other students' names are not copied anywhere).
// "Your work" is a page of its own (back arrow): the average, what is missing and everything that has been graded.
//
// On an iPad the page uses its width instead of stretching a phone column:
//  - the tabs move to the top (Stream · Classwork · People · Your work, with the class's colour under the one you are on) when the sidebar is permanent
//  - Stream: a left column with the numbers (average, missing, assigned, graded), what is Upcoming and what is Missing, and the posts on the right
//  - Classwork: a table — title, when it is due, where it stands — under the topic headings
//  - People: teachers and classmates side by side;  Your work: the numbers across the top, Missing and Graded side by side
import React, { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { FlatList, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCtx } from '../ctx';
import { T, avatarColor, classTone } from '../theme';
import { Banner, fullName } from '../banner';
import { Bar, BarBtn, BarTitle, MenuBtn } from '../bars';
import { useLayout } from '../layout';
import { Btn, Empty, GroupHead, MIcon, Text, DONE_STATES, STATE_LABEL, gradeParts, gradeSummary, isOpen, isWork, monthKey, monthLabel, niceName, parseQuestion, postedDetail, realName, teacherOf, workState } from '../ui';
import { classSection } from '../classes';
import { QuillZip } from '../quillui';
import { notifWhen } from './Notifications';
import { dueShort } from './Home';

const posted = (i) => i.posted_at || i.created_at || 0;
const pctColor = (p) => (p >= 85 ? T.green : p >= 70 ? T.amber : T.red);
const initialOf = (name) => { const t = String(name || '?').trim(); const m = t.match(/[A-Za-zÀ-ɏ֐-׿]/); return (m ? m[0] : t.charAt(0) || '?').toUpperCase(); };
/** "Nov 23, 8:00 AM" — a due time as the class page prints it (with the year when it is not this one). */
const dueText = (i) => {
  if (!i.dueAt) return i.due ? String(i.due).replace(/^Due\s*/i, '') : '';
  const d = new Date(i.dueAt), same = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], same ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }) + ', ' + d.toLocaleTimeString([], { hour: 'numeric', minute: 'numeric' });
};
const postedShort = (i) => { const ms = posted(i); if (!ms) return ''; const d = new Date(ms); return d.toLocaleDateString([], d.getFullYear() === new Date().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' }); };

/** The round icon in front of a post: what kind it is (assignment, material, question) in the class's own light colour — it stays that colour whatever the work's state. */
function ClsIcon({ item, size = 40 }) {
  const tone = classTone(item.course);
  const q = isWork(item) && item.kind !== 'material' && (parseQuestion(item.body).is || parseQuestion(item.body).poll);
  const mi = item.kind === 'material' ? 'book-outline' : q ? 'help-box-outline' : 'clipboard-text-outline';
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: tone.bg, alignItems: 'center', justifyContent: 'center' }}><MIcon n={mi} s={size * 0.52} c={tone.fg} /></View>;
}

const TABS = [['stream', 'Stream', 'forum-outline', 'forum'], ['classwork', 'Classwork', 'clipboard-text-outline', 'clipboard-text'], ['people', 'People', 'account-multiple-outline', 'account-multiple']];
const TOP_TABS = [['stream', 'Stream'], ['classwork', 'Classwork'], ['people', 'People'], ['work', 'Your work']];

/** While you pick work to study (Classwork): the bottom bar becomes "whole class" and "make a review sheet from the N you ticked". */
function PickBar({ n, onClass, onMake }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.pickBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <Btn kind="outline" label="Whole class" onPress={onClass} style={{ height: 48, borderRadius: 24 }} />
      <Btn mi="book-open-page-variant-outline" label={n ? `Make a review sheet · ${n}` : 'Tick some work first'} disabled={!n} onPress={onMake} style={{ flex: 1, height: 48, borderRadius: 24 }} />
    </View>
  );
}

/** The bottom bar: three destinations; the one you are on has a pale blue pill behind its icon and a heavier label. */
function BottomNav({ tab, onTab }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.nav, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {TABS.map(([k, label, off, on]) => {
        const sel = tab === k;
        return (
          <Pressable key={k} onPress={() => onTab(k)} accessibilityRole="tab" accessibilityState={{ selected: sel }} accessibilityLabel={label} style={s.navItem}>
            <View style={[s.navPill, sel && { backgroundColor: T.pill }]}><MIcon n={sel ? on : off} s={24} c={sel ? T.brandOn : T.sub} /></View>
            <Text style={[s.navLabel, sel && { fontWeight: '700', color: T.ink }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The tabs under the bar on an iPad in landscape: the class's colour under the one you are on, as on Classroom's website. */
function TopTabs({ tab, onTab, tone }) {
  return (
    <View style={s.tabs} accessibilityRole="tablist">
      {TOP_TABS.map(([k, label]) => {
        const sel = tab === k;
        return (
          <Pressable key={k} onPress={() => onTab(k)} accessibilityRole="tab" accessibilityState={{ selected: sel }} style={({ hovered }) => [s.tabBtn, hovered && !sel && { backgroundColor: '#1F1F1F0A' }]}>
            <Text style={[s.tabTxt, sel && { color: tone.fg, fontWeight: '600' }]}>{label}</Text>
            <View style={[s.tabLine, sel && { backgroundColor: tone.solid }]} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** One card of the Stream. */
function StreamCard({ item, who, onOpen }) {
  const link = <Pressable onPress={onOpen} accessibilityRole="link" hitSlop={4} style={s.cLinkBox}><Text style={s.cLink}>Add class comment</Text></Pressable>;
  if (item.kind === 'announcement') {
    return (
      <View style={s.post}>
        <Pressable onPress={onOpen} style={{ padding: 14, paddingBottom: 12 }}>
          <View style={s.pHead}>
            <View style={[s.av, { backgroundColor: avatarColor(who || 'A') }]}><Text style={s.avTxt}>{initialOf(who || 'A')}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.pWho} numberOfLines={1}>{(who || 'Announcement').toUpperCase()}</Text>
              <Text style={s.pWhen}>{notifWhen(posted(item))}</Text>
            </View>
          </View>
          <Text style={s.pBody} numberOfLines={14}>{String(item.body || item.title || '').trim()}</Text>
        </Pressable>
        <View style={s.rule} />{link}
      </View>
    );
  }
  const word = item.kind === 'material' ? 'New material' : 'New assignment';
  return (
    <View style={s.post}>
      <Pressable onPress={onOpen} style={[s.pHead, { padding: 14, paddingBottom: 12 }]}>
        <ClsIcon item={item} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.pLine} numberOfLines={3}>{word}: {item.title}</Text>
          <Text style={s.pWhen}>Posted {postedShort(item)}</Text>
        </View>
      </Pressable>
      <View style={s.rule} />{link}
    </View>
  );
}

/** One row of Classwork. `table`: the iPad's version — title, when it is due and where it stands in their own columns. */
function WorkLine({ item, onPress, onLongPress, selecting, checked, table }) {
  const work = isWork(item), st = workState(item);
  const done = work && DONE_STATES.includes(st);
  const sub = work ? (item.dueAt || item.due ? `Due ${dueText(item)}` : 'No due date') : `Posted ${postedShort(item)}`;
  const right = !work ? '' : st === 'graded' && item.grade ? item.grade : st === 'open' ? '' : st === 'turnedin' && /late/i.test(item.status || '') ? 'Turned in late' : STATE_LABEL[st];
  const rc = st === 'late' ? T.red : st === 'open' ? T.sub : T.green;
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={380} accessibilityRole={selecting ? 'checkbox' : 'button'} accessibilityState={selecting ? { checked: !!checked } : undefined}
      style={({ pressed, hovered }) => [s.wrow, checked && { backgroundColor: '#D3E3FD66' }, (pressed || hovered) && { backgroundColor: '#1F1F1F0D' }]}>
      {selecting
        ? <View style={{ width: 40, alignItems: 'center' }}><MIcon n={checked ? 'checkbox-marked-circle' : 'checkbox-blank-circle-outline'} s={30} c={checked ? T.brand : T.faint} /></View>
        : <ClsIcon item={item} size={40} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[s.wTitle, done && { color: T.sub }]} numberOfLines={2}>{item.title}</Text>
        <Text style={s.wSub} numberOfLines={1}>{table ? `Posted ${postedShort(item)}` : sub}</Text>
      </View>
      {table ? (
        <>
          <Text style={s.tDue} numberOfLines={1}>{work ? (item.dueAt || item.due ? `Due ${dueText(item)}` : 'No due date') : ''}</Text>
          <View style={s.tStat}>
            {!!right && <View style={[s.pill, { backgroundColor: st === 'late' ? T.redSoft : T.greenSoft }]}><Text style={[s.pillTxt, { color: rc }]} numberOfLines={1}>{right}</Text></View>}
            {item.turnin === 'queued' && <MIcon n="sync" s={18} c={T.brand} />}
          </View>
        </>
      ) : (
        <>
          {!!right && <Text style={[s.wRight, { color: rc }]} numberOfLines={1}>{right}</Text>}
          {item.turnin === 'queued' && <MIcon n="sync" s={18} c={T.brand} />}
        </>
      )}
    </Pressable>
  );
}

/** A number with a caption in a pale card (the iPad's Stream column and Your work). */
function Tile({ label, value, color, sub, style }) {
  return (
    <View style={[s.tile, style]}>
      <Text style={s.tileL} numberOfLines={1}>{label}</Text>
      <Text style={[s.tileV, color && { color }]} numberOfLines={1}>{value}</Text>
      {!!sub && <Text style={s.tileS} numberOfLines={2}>{sub}</Text>}
    </View>
  );
}

/** A compact row of work (the iPad's Upcoming / Missing lists): its icon, title and when it is due. */
function UpRow({ item, onPress, red }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed, hovered }) => [s.upRow, (pressed || hovered) && { backgroundColor: '#1F1F1F0D' }]}>
      <ClsIcon item={item} size={32} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={s.upTitle} numberOfLines={2}>{item.title}</Text>
        {!!item.dueAt && <Text style={[s.upWhen, red && { color: T.red }]} numberOfLines={1}>{red ? 'Was due ' : 'Due '}{dueShort(item.dueAt)}</Text>}
      </View>
    </Pressable>
  );
}

export function ClassScreen({ name, tab: startTab }) {
  const e = useContext(AppCtx);
  const lay = useLayout();
  const { items, openItem } = e;
  const wideTabs = lay.wide;     // iPad in landscape: the tabs sit at the top, "Your work" is a fourth tab
  const roomy = lay.cw >= 820;   // room for two panes on the Stream
  const table = lay.tablet;      // Classwork as a table
  const first = startTab === 'work' || startTab === 'grades' ? 'work' : TABS.some((t) => t[0] === startTab) ? startTab : 'stream';
  const [tab, setTabRaw] = useState(first);          // stream | classwork | people | work
  const [from, setFrom] = useState('stream');        // where "Your work" was opened from (the phone's back arrow returns there)
  const [topic, setTopic] = useState('');
  const [quill, setQuill] = useState(false); // "Send to Quill" for this whole class (one zip) is being set up
  const [info, setInfo] = useState(false);
  const [sel, setSel] = useState(null); // null = not picking; { postId: true } = picking work to make a review sheet from
  const tabRef = useRef(first);
  const setTab = useCallback((t) => { if (t === 'work' && tabRef.current !== 'work') setFrom(tabRef.current); tabRef.current = t; setTabRaw(t); }, []);

  const mine = useMemo(() => items.filter((i) => (i.course || 'Other') === name).sort((a, b) => posted(b) - posted(a)), [items, name]);
  const teacher = useMemo(() => teacherOf(mine), [mine]);
  const missing = useMemo(() => mine.filter((i) => isOpen(i) && workState(i) === 'late'), [mine]);
  const upcoming = useMemo(() => mine.filter((i) => isOpen(i) && workState(i) !== 'late' && i.dueAt).sort((a, b) => a.dueAt - b.dueAt), [mine]);
  const assigned = useMemo(() => mine.filter((i) => isOpen(i) && workState(i) !== 'late').length, [mine]);
  const cid = useMemo(() => { const u = (mine.find((i) => i.url) || {}).url || ''; return (u.match(/\/c\/([^/]+)/) || [])[1] || ''; }, [mine]);

  // Classwork: posts sit under their topic, in the order the teacher arranged them; a post not sorted into a topic yet waits at the top
  // without a heading. Until the topics have been read, months are the fallback.
  const groups = useMemo(() => {
    const list = mine.filter((i) => i.kind !== 'announcement');
    if (list.some((i) => (i.io ?? -1) >= 0)) {
      const m = new Map();
      for (const i of list) {
        const placed = (i.io ?? -1) >= 0 && !!i.topic;
        const key = placed ? `t${i.to}` : 'none';
        let g = m.get(key);
        if (!g) { g = { k: key, label: placed ? i.topic : '', ord: placed ? i.to : -1, list: [] }; m.set(key, g); }
        g.list.push(i);
      }
      const byTopic = [...m.values()].sort((a, b) => a.ord - b.ord);
      byTopic.forEach((g) => g.list.sort((a, b) => (a.io ?? 1e9) - (b.io ?? 1e9) || posted(b) - posted(a)));
      return byTopic;
    }
    const out = [];
    for (const i of list) {
      const k = monthKey(i);
      let g = out[out.length - 1];
      if (!g || g.k !== k) { g = { k, label: monthLabel(i), list: [] }; out.push(g); }
      g.list.push(i);
    }
    return out;
  }, [mine]);
  const shown = groups.filter((g) => !topic || g.k === topic);

  // People: the teachers (read off the class's People page; the names on its posts when that has not been read yet).
  const roster = (e.remote && e.remote.people && cid && e.remote.people[cid]) || null;
  const teachers = useMemo(() => {
    if (roster && roster.t && roster.t.length) return roster.t.map(niceName);
    const n = {};
    for (const i of mine) if (realName(i.author)) n[i.author] = (n[i.author] || 0) + 1;
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([k]) => niceName(k));
  }, [mine, roster]);

  const scored = useMemo(() => mine.filter((i) => gradeParts(i.grade)), [mine]);
  const sum = useMemo(() => gradeSummary(mine), [mine]);
  const waiting = useMemo(() => mine.filter((i) => isWork(i) && workState(i) === 'turnedin' && !gradeParts(i.grade)).length, [mine]);
  const tone = classTone(name);
  const title = fullName(name);
  const sub = [classSection(name), teachers[0] || teacher].filter(Boolean).join(' · ');
  const openWeb = () => { if (cid) Linking.openURL(`https://classroom.google.com/c/${cid}`).catch(() => {}); };

  const pinMenu = (i) => () => e.openMenu([
    { label: 'Open', mi: 'open-in-new', onPress: () => openItem(i.id) },
    { label: i.starred ? 'Unpin' : 'Pin to the top of To-do', mi: i.starred ? 'pin-off-outline' : 'pin-outline', onPress: () => e.togglePin(i) },
    ...(e.openBuilder && (isWork(i) || i.kind === 'material') ? [{ label: 'Study this', mi: 'book-open-page-variant-outline', onPress: () => e.openBuilder({ course: name, items: [i.id] }) }] : []),
  ]);
  const classMenu = () => e.openMenu([
    ...(e.openBuilder ? [{ label: 'Make a review sheet', mi: 'book-open-page-variant-outline', onPress: () => e.openBuilder({ course: name }) }] : []),
    { label: 'Send to Quill', mi: 'notebook-edit-outline', onPress: () => setQuill(true) },
    ...(cid ? [{ label: 'Open in Google Classroom', mi: 'open-in-new', onPress: openWeb }] : []),
    { label: 'Check Classroom now', mi: 'radar', onPress: () => e.scanNow() },
  ]);
  const topicMenu = () => e.openMenu([
    { label: 'All topics', mi: topic ? 'filter-variant' : 'check', onPress: () => setTopic('') },
    ...groups.filter((g) => g.label).map((g) => ({ label: g.label, mi: topic === g.k ? 'check' : 'tag-outline', onPress: () => setTopic(g.k) })),
  ]);

  /* ----- Your work (grades): the numbers, what is missing, everything that has been graded ----- */
  const gradedRow = (i) => {
    const g = gradeParts(i.grade), p = Math.round((g.got / g.of) * 100);
    return (
      <Pressable key={i.id} onPress={() => openItem(i.id)} style={({ pressed, hovered }) => [s.gRow, (pressed || hovered) && { backgroundColor: '#1F1F1F0D' }]}>
        <View style={{ flex: 1 }}>
          <Text style={s.gTitle} numberOfLines={2}>{i.title}</Text>
          <Text style={s.gSub} numberOfLines={1}>{postedDetail(i)}</Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={s.gScore}>{i.grade}</Text>
          <Text style={[s.gPct, { color: pctColor(p) }]}>{p}%</Text>
        </View>
      </Pressable>
    );
  };
  const workBody = (cols2) => {
    const missingList = missing.length > 0 && (<>
      <GroupHead title="Missing" count={missing.length} size={20} style={{ marginTop: cols2 ? 0 : 12 }} /><View style={s.hair} />
      {missing.map((i) => <WorkLine key={i.id} item={i} table={false} onPress={() => openItem(i.id)} onLongPress={pinMenu(i)} />)}
    </>);
    const gradedList = scored.length === 0
      ? <Empty icon="ribbon-outline" title="No grades yet" text="Scores show up here as soon as your teacher grades something." />
      : (<>
        <GroupHead title="Graded" count={scored.length} size={20} style={{ marginTop: cols2 ? 0 : 16 }} /><View style={s.hair} />
        {scored.map(gradedRow)}
      </>);
    const summary = cols2 ? (
      <View style={s.tiles4}>
        <Tile label="Average of graded work" value={sum.pct != null ? `${sum.pct}%` : '—'} color={sum.pct != null ? pctColor(sum.pct) : undefined} sub={sum.n ? `${sum.got} of ${sum.of} points · ${sum.n} graded` : 'Nothing graded yet'} style={{ flex: 1.4 }} />
        <Tile label="Missing" value={missing.length} color={missing.length > 0 ? T.red : undefined} sub={missing.length ? 'still to turn in' : 'nothing is late'} style={{ flex: 1 }} />
        <Tile label="Assigned" value={assigned} sub="to turn in" style={{ flex: 1 }} />
        <Tile label="Turned in" value={waiting} sub="not graded yet" style={{ flex: 1 }} />
      </View>
    ) : (
      <View style={s.sum}>
        <View style={{ flex: 1 }}>
          <Text style={s.sumL}>Average of graded work</Text>
          <Text style={[s.sumBig, sum.pct != null && { color: pctColor(sum.pct) }]}>{sum.pct != null ? `${sum.pct}%` : '—'}</Text>
          <Text style={s.sumSub}>{sum.n ? `${sum.got} of ${sum.of} points · ${sum.n} graded` : 'Nothing graded yet'}</Text>
        </View>
        <View style={s.sumSide}>
          <Text style={[s.sumNum, missing.length > 0 && { color: T.red }]}>{missing.length}</Text><Text style={s.sumCap}>missing</Text>
          <Text style={[s.sumNum, { marginTop: 8 }]}>{waiting}</Text><Text style={s.sumCap}>turned in, not graded yet</Text>
        </View>
      </View>
    );
    return (
      <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
        <View style={cols2 ? s.colWide : s.col}>
          {summary}
          <Text style={s.fine}>Points earned out of points possible, across everything graded here. Your teacher may weigh work differently, so the grade in the school portal can be different.</Text>
          {cols2 ? (
            <View style={s.twoCols}>
              <View style={s.half}>{missingList || <><GroupHead title="Missing" count={0} size={20} /><View style={s.hair} /><Text style={s.pNone}>Nothing missing. Nice.</Text></>}</View>
              <View style={s.half}>{gradedList}</View>
            </View>
          ) : (<>{missingList}{gradedList}</>)}
        </View>
      </ScrollView>
    );
  };

  /* ----- Your work as a page of its own (phone, iPad in portrait) ----- */
  if (tab === 'work' && !wideTabs) {
    return (
      <View style={{ flex: 1, backgroundColor: T.bg }}>
        <Bar left={<BarBtn mi="arrow-left" label="Back" onPress={() => setTab(from)} />}><BarTitle sub={title}>Your work</BarTitle></Bar>
        {workBody(roomy)}
      </View>
    );
  }

  /* ----- the tabs ----- */
  const picking = !!sel && tab === 'classwork';
  const picked = picking ? Object.keys(sel).length : 0;
  const allIds = groups.flatMap((g) => g.list.map((i) => i.id));
  const toggle = (id) => setSel((cur) => { const n = { ...(cur || {}) }; if (n[id]) delete n[id]; else n[id] = true; return n; });
  const toggleGroup = (g) => setSel((cur) => { const n = { ...(cur || {}) }; const all = g.list.every((i) => n[i.id]); g.list.forEach((i) => { if (all) delete n[i.id]; else n[i.id] = true; }); return n; });
  const makeBtn = !!e.openBuilder && (
    <Pressable onPress={() => e.openBuilder({ course: name })} accessibilityRole="button" accessibilityLabel="Make a review sheet" style={({ pressed, hovered }) => [s.make, (pressed || hovered) && { opacity: 0.85 }]}>
      <MIcon n="book-open-page-variant-outline" s={20} c={T.brandOn} /><Text style={s.makeTxt}>Make a review sheet</Text>
    </Pressable>
  );
  const bar = picking
    ? <Bar left={<BarBtn mi="close" label="Stop picking" onPress={() => setSel(null)} />}
      right={<Pressable onPress={() => setSel(picked === allIds.length ? {} : Object.fromEntries(allIds.map((id) => [id, true])))} hitSlop={8} accessibilityRole="button" style={s.selAllBtn}><Text style={s.selAll}>{picked === allIds.length ? 'Clear' : 'Select all'}</Text></Pressable>}>
      <BarTitle size={17}>{picked ? `${picked} selected` : 'Pick work to study'}</BarTitle>
    </Bar>
    : wideTabs
      ? (
        <Bar left={<MenuBtn />}
          right={<>
            {makeBtn}
            {tab === 'classwork' && !!e.openBuilder && <BarBtn mi="checkbox-multiple-marked-outline" label="Pick work to study" onPress={() => setSel({})} />}
            {tab === 'classwork' && <BarBtn mi="filter-variant" label="Filter by topic" onPress={topicMenu} />}
            {!!cid && <BarBtn mi="open-in-new" label="Open in Google Classroom" onPress={openWeb} />}
            <BarBtn mi="information-outline" label="About this class" onPress={() => setInfo(true)} />
            <BarBtn mi="dots-horizontal" label="More options" onPress={classMenu} />
          </>}>
          <BarTitle sub={sub}>{title}</BarTitle>
        </Bar>
      )
      : tab === 'stream'
        ? <Bar left={<MenuBtn />} right={<><BarBtn mi="information-outline" label="About this class" onPress={() => setInfo(true)} /><BarBtn mi="dots-horizontal" label="More options" onPress={classMenu} /></>} />
        : tab === 'classwork'
          ? <Bar left={<MenuBtn />}
            right={<>{!!e.openBuilder && <BarBtn mi="book-open-page-variant-outline" label="Pick work to study" onPress={() => setSel({})} />}<BarBtn mi="filter-variant" label="Filter by topic" onPress={topicMenu} /><BarBtn mi="card-account-details-outline" label="Your work" onPress={() => setTab('work')} /><BarBtn mi="dots-horizontal" label="More options" onPress={classMenu} /></>}>
            <BarTitle size={17}>{title}</BarTitle>
          </Bar>
          : <Bar left={<MenuBtn />} right={<BarBtn mi="dots-horizontal" label="More options" onPress={classMenu} />}><BarTitle center size={17}>{title}</BarTitle></Bar>;

  const streamItem = ({ item: i }) => <View style={roomy ? s.colPane : s.col}><StreamCard item={i} who={niceName(realName(i.author) ? i.author : '')} onOpen={() => openItem(i.id)} /></View>;
  const bannerHead = <View style={roomy ? s.colPane : s.col}><Banner name={name} height={roomy ? 150 : 134} radius={12} showTeacher={false} style={{ marginBottom: 12 }} /></View>;

  return (
    <View style={{ flex: 1, backgroundColor: T.bg }}>
      {bar}
      {wideTabs && !picking && <TopTabs tab={tab} onTab={setTab} tone={tone} />}

      {tab === 'stream' && (roomy ? (
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <ScrollView style={s.left} contentContainerStyle={s.leftIn} showsVerticalScrollIndicator={false}>
            <View style={s.tiles}>
              <Tile label="Average" value={sum.pct != null ? `${sum.pct}%` : '—'} color={sum.pct != null ? pctColor(sum.pct) : undefined} style={s.tile2} />
              <Tile label="Missing" value={missing.length} color={missing.length > 0 ? T.red : undefined} style={s.tile2} />
              <Tile label="Assigned" value={assigned} style={s.tile2} />
              <Tile label="Graded" value={sum.n} style={s.tile2} />
            </View>
            <View style={s.upCard}>
              <Text style={s.upHead}>Upcoming</Text>
              {upcoming.length === 0
                ? <Text style={s.upNone}>Woohoo, no work due soon!</Text>
                : upcoming.slice(0, 5).map((i) => <UpRow key={i.id} item={i} onPress={() => openItem(i.id)} />)}
              <Pressable onPress={() => setTab('classwork')} hitSlop={6} accessibilityRole="link" style={s.upLinkBox}><Text style={s.upLink}>View all</Text></Pressable>
            </View>
            {missing.length > 0 && (
              <View style={s.upCard}>
                <Text style={[s.upHead, { color: T.red }]}>Missing</Text>
                {missing.slice(0, 5).map((i) => <UpRow key={i.id} item={i} red onPress={() => openItem(i.id)} />)}
                {missing.length > 5 && <Pressable onPress={() => setTab('work')} hitSlop={6} accessibilityRole="link" style={s.upLinkBox}><Text style={s.upLink}>All {missing.length} missing</Text></Pressable>}
              </View>
            )}
          </ScrollView>
          <FlatList style={{ flex: 1 }} data={mine} keyExtractor={(i) => i.id} contentContainerStyle={s.scroll} initialNumToRender={8} windowSize={7} showsVerticalScrollIndicator={false}
            ListHeaderComponent={bannerHead}
            ListEmptyComponent={<Empty icon="chatbubble-outline" title="Nothing posted yet" />}
            renderItem={streamItem} />
        </View>
      ) : (
        <FlatList data={mine} keyExtractor={(i) => i.id} contentContainerStyle={s.scroll} initialNumToRender={8} windowSize={7} showsVerticalScrollIndicator={false}
          ListHeaderComponent={bannerHead}
          ListEmptyComponent={<Empty icon="chatbubble-outline" title="Nothing posted yet" />}
          renderItem={streamItem} />
      ))}

      {tab === 'classwork' && (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          <View style={table ? s.colTable : s.col}>
            {shown.length === 0 && <Empty icon="file-tray-outline" title="Nothing here yet" />}
            {shown.map((g, gi) => (
              <View key={g.k} style={{ marginTop: gi === 0 && !g.label ? 4 : 28 }}>
                {!!g.label && (
                  <View style={s.topicRow}>
                    <Text style={[s.topic, { flex: 1 }]} accessibilityRole="header">{g.label}</Text>
                    {table && <Text style={s.topicN}>{g.list.length}</Text>}
                    {picking && <Pressable onPress={() => toggleGroup(g)} hitSlop={8} accessibilityRole="button" style={s.selAllBtn}><Text style={s.selAll}>{g.list.every((i) => sel[i.id]) ? 'Clear' : 'Select all'}</Text></Pressable>}
                  </View>
                )}
                {!!g.label && <View style={s.hair} />}
                {g.list.map((i) => <WorkLine key={i.id} item={i} table={table} selecting={picking} checked={picking && !!sel[i.id]} onPress={() => (picking ? toggle(i.id) : openItem(i.id))} onLongPress={picking ? undefined : pinMenu(i)} />)}
              </View>
            ))}
          </View>
        </ScrollView>
      )}

      {tab === 'people' && (
        <ScrollView contentContainerStyle={s.scroll} showsVerticalScrollIndicator={false}>
          <View style={roomy ? s.colWide : s.col}>
            <View style={roomy ? s.twoCols : undefined}>
              <View style={roomy ? s.half : undefined}>
                <Text style={[s.topic, { marginTop: 12 }]} accessibilityRole="header">Teachers</Text><View style={s.hair} />
                {teachers.length === 0 && <Text style={s.pNone}>Your teacher’s name shows up here after the first check of this class.</Text>}
                {teachers.map((t) => (
                  <View key={t} style={s.pRow}>
                    <View style={[s.av, { backgroundColor: avatarColor(t) }]}><Text style={s.avTxt}>{initialOf(t)}</Text></View>
                    <Text style={s.pName} numberOfLines={1}>{t.toUpperCase()}</Text>
                    <MIcon n="email-outline" s={22} c={T.sub} />
                  </View>
                ))}
              </View>
              <View style={roomy ? s.half : undefined}>
                <Text style={[s.topic, { marginTop: roomy ? 12 : 28 }]} accessibilityRole="header">Classmates</Text><View style={s.hair} />
                <Text style={s.pNote}>{roster && roster.n ? `${roster.n} classmate${roster.n === 1 ? '' : 's'}. Their names stay in Google Classroom: this app only keeps how many there are, so other students’ names are not copied anywhere.` : 'How many classmates there are shows up here after the first check of this class.'}</Text>
              </View>
            </View>
          </View>
        </ScrollView>
      )}

      {tab === 'work' && wideTabs && workBody(true)}

      {picking
        ? <PickBar n={picked} onClass={() => e.openBuilder({ course: name })} onMake={() => e.openBuilder({ course: name, items: Object.keys(sel) })} />
        : !wideTabs && <BottomNav tab={tab} onTab={setTab} />}
      {quill && <QuillZip scope="class" course={name} onClose={() => setQuill(false)} />}
      {info && (
        <Modal visible transparent animationType="fade" onRequestClose={() => setInfo(false)}>
          <Pressable style={s.scrim} onPress={() => setInfo(false)}>
            <Pressable style={s.infoBox} onPress={() => {}}>
              <Text style={s.infoTitle}>{title}</Text>
              {!!classSection(name) && <Text style={s.infoLine}>{classSection(name)}</Text>}
              {!!(teachers[0] || teacher) && <Text style={s.infoLine}>{teachers.length > 1 ? teachers.join(', ') : teachers[0] || teacher}</Text>}
              <View style={s.infoRule} />
              <Text style={s.infoLine}>{mine.length} posts · {mine.filter(isWork).length} assignments · {missing.length} missing</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
                {!!cid && <Btn kind="outline" mi="open-in-new" label="Open in Google Classroom" onPress={() => { setInfo(false); openWeb(); }} />}
                <Btn kind="ghost" label="Close" onPress={() => setInfo(false)} />
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  scroll: { paddingBottom: 28, paddingTop: 4 },
  col: { width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: 16 },
  colPane: { width: '100%', maxWidth: 720, alignSelf: 'center', paddingHorizontal: 20 },
  colTable: { width: '100%', maxWidth: 1000, alignSelf: 'center', paddingHorizontal: 24 },
  colWide: { width: '100%', maxWidth: 1000, alignSelf: 'center', paddingHorizontal: 24 },
  twoCols: { flexDirection: 'row', gap: 32, alignItems: 'flex-start', marginTop: 8 },
  half: { flex: 1, minWidth: 0 },
  nav: { flexDirection: 'row', backgroundColor: T.nav, paddingTop: 12 },
  pickBar: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: T.nav, paddingTop: 12, paddingHorizontal: 16 },
  tabs: { flexDirection: 'row', paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: T.hair },
  tabBtn: { paddingHorizontal: 18, paddingTop: 12, alignItems: 'center', borderTopLeftRadius: 8, borderTopRightRadius: 8 },
  tabTxt: { fontSize: 14.5, lineHeight: 20, color: T.sub, fontWeight: '500', paddingBottom: 10 },
  tabLine: { height: 3, alignSelf: 'stretch', borderTopLeftRadius: 3, borderTopRightRadius: 3, backgroundColor: 'transparent' },
  make: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 16, borderRadius: 20, backgroundColor: T.pill, marginRight: 6 },
  makeTxt: { fontSize: 14, fontWeight: '500', color: T.brandOn },
  topicRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  topicN: { fontSize: 13.5, color: T.sub, paddingBottom: 8 },
  selAllBtn: { paddingHorizontal: 12, paddingVertical: 8 },
  selAll: { fontSize: 14, fontWeight: '500', color: T.brand },
  navItem: { flex: 1, alignItems: 'center', gap: 4, paddingBottom: 4 },
  navPill: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  navLabel: { fontSize: 12, lineHeight: 16, color: T.sub, fontWeight: '500' },
  post: { backgroundColor: T.post, borderRadius: 12, marginBottom: 12, overflow: 'hidden' },
  pHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  av: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avTxt: { color: '#fff', fontSize: 18, fontWeight: '500' },
  pWho: { fontSize: 14, lineHeight: 20, color: T.ink, letterSpacing: 0.35 },
  pWhen: { fontSize: 12.5, lineHeight: 17, color: T.sub, marginTop: 1 },
  pBody: { fontSize: 14, lineHeight: 21, color: T.ink, marginTop: 12 },
  pLine: { fontSize: 14.5, lineHeight: 20, color: T.ink },
  rule: { height: 1, backgroundColor: '#C4C7C5', marginHorizontal: 14 },
  cLinkBox: { paddingHorizontal: 14, paddingVertical: 11, alignSelf: 'flex-start' },
  cLink: { fontSize: 13.5, fontWeight: '500', color: T.brand },
  topic: { fontSize: 18, lineHeight: 26, color: T.ink, paddingBottom: 8 },
  hair: { height: 1, backgroundColor: '#C4C7C5', marginBottom: 6 },
  wrow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 72, paddingVertical: 8, paddingHorizontal: 6, borderRadius: 12 },
  wTitle: { fontSize: 15, lineHeight: 21, color: T.ink },
  wSub: { fontSize: 12.5, lineHeight: 17, color: T.sub, marginTop: 1 },
  wRight: { fontSize: 12.5, fontWeight: '500', maxWidth: 110, textAlign: 'right' },
  tDue: { width: 190, fontSize: 13, color: T.sub },
  tStat: { width: 132, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  pill: { height: 26, borderRadius: 13, paddingHorizontal: 12, justifyContent: 'center', maxWidth: 132 },
  pillTxt: { fontSize: 12.5, fontWeight: '500' },
  pRow: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 60 },
  pName: { flex: 1, fontSize: 14, color: T.ink, letterSpacing: 0.35 },
  pNone: { fontSize: 14, color: T.sub, paddingVertical: 12 },
  pNote: { fontSize: 13.5, color: T.sub, lineHeight: 20, paddingVertical: 10 },
  left: { width: 344, flexGrow: 0 },
  leftIn: { paddingLeft: 24, paddingRight: 8, paddingTop: 8, paddingBottom: 28, gap: 16 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tiles4: { flexDirection: 'row', gap: 12, marginTop: 8 },
  tile: { backgroundColor: T.post, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14 },
  tile2: { width: '47%', flexGrow: 1 },
  tileL: { fontSize: 12.5, lineHeight: 17, color: T.sub },
  tileV: { fontSize: 30, lineHeight: 38, color: T.ink, marginTop: 2 },
  tileS: { fontSize: 12, lineHeight: 16, color: T.sub, marginTop: 1 },
  upCard: { borderWidth: 1, borderColor: '#DADCE0', borderRadius: 16, paddingTop: 14, paddingBottom: 6, paddingHorizontal: 8 },
  upHead: { fontSize: 16, lineHeight: 22, color: T.ink, paddingHorizontal: 8, paddingBottom: 6 },
  upNone: { fontSize: 14, lineHeight: 20, color: T.sub, paddingHorizontal: 8, paddingBottom: 8 },
  upRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6, paddingHorizontal: 8, borderRadius: 12 },
  upTitle: { fontSize: 14, lineHeight: 19, color: T.ink },
  upWhen: { fontSize: 12, lineHeight: 16, color: T.sub, marginTop: 1 },
  upLinkBox: { alignSelf: 'flex-end', paddingHorizontal: 10, paddingVertical: 8 },
  upLink: { fontSize: 13.5, fontWeight: '500', color: T.brand },
  sum: { flexDirection: 'row', backgroundColor: T.post, borderRadius: 16, padding: 20, gap: 16, alignItems: 'center', marginTop: 8 },
  sumL: { fontSize: 14, color: T.sub },
  sumBig: { fontSize: 45, lineHeight: 54, color: T.ink, marginTop: 2 },
  sumSub: { fontSize: 14, color: T.sub, marginTop: 1 },
  sumSide: { alignItems: 'flex-end', maxWidth: 150 },
  sumNum: { fontSize: 24, color: T.ink },
  sumCap: { fontSize: 12, color: T.sub, textAlign: 'right' },
  fine: { fontSize: 12, color: T.faint, lineHeight: 17, marginTop: 10, marginHorizontal: 4 },
  gRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 60, borderRadius: 12, paddingHorizontal: 6 },
  gTitle: { fontSize: 15, color: T.ink, lineHeight: 21 },
  gSub: { fontSize: 12, color: T.sub, marginTop: 2 },
  gScore: { fontSize: 16, fontWeight: '500', color: T.ink },
  gPct: { fontSize: 13, fontWeight: '500', marginTop: 1 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', padding: 24 },
  infoBox: { backgroundColor: '#fff', borderRadius: 28, padding: 24, maxWidth: 460, width: '100%', alignSelf: 'center' },
  infoTitle: { fontSize: 22, lineHeight: 28, color: T.ink, marginBottom: 8 },
  infoLine: { fontSize: 14.5, lineHeight: 22, color: T.sub },
  infoRule: { height: 1, backgroundColor: T.hair, marginVertical: 12 },
});

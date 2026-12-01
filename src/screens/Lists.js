// To-do (Assigned / Missing / Done, with an "All classes" filter, as in Google Classroom), a week Calendar, and Search.
// On an iPad the lists use the width: To-do puts its groups ("This week", "Next week", "Later") side by side as cards, the Calendar is a
// seven-day grid with each day's work as a chip in its class's colour, and Search stays a centred column.
import React, { useContext, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppCtx } from '../ctx';
import { T, classTone } from '../theme';
import { useLayout } from '../layout';
import { Chip, Dropdown, Empty, FileBadge, GroupHead, IconBtn, MIcon, PAST_BUCKETS, Tabs, Text, WorkRow, isDone, isOpen, isWork, kindOf, niceCourse, pastBucketOf, sameDay, startOfWeek, workState } from '../ui';
import { fmtBytes } from '../lib';

const DAY = 86400000;

/** Classroom's groups for work that is still to do. */
const ASSIGNED = ['No due date', 'This week', 'Next week', 'Later'];
function assignedBucket(i) {
  if (!i.dueAt) return 'No due date';
  const w0 = startOfWeek();
  return i.dueAt < w0 + 7 * DAY ? 'This week' : i.dueAt < w0 + 14 * DAY ? 'Next week' : 'Later';
}

/** Deals the groups into `n` columns, each next one into the shortest column so far (a folded group counts as one line). */
function dealColumns(groups, n, folded) {
  const cols = Array.from({ length: n }, () => ({ h: 0, list: [] }));
  for (const g of groups) {
    const c = cols.reduce((a, b) => (b.h < a.h ? b : a));
    c.list.push(g);
    c.h += folded(g) ? 2 : g[1].length * 1.4 + 2;
  }
  return cols.map((c) => c.list);
}

/* ---------- To-do ---------- */
export function TodoScreen() {
  const e = useContext(AppCtx);
  const { items, openItem, refresh, refreshing, todoSeg, setTodoSeg } = e;
  const lay = useLayout();
  const roomy = lay.cols >= 2;
  const [cls, setCls] = useState('');
  const [fold, setFold] = useState({});
  const work = useMemo(() => items.filter(isWork), [items]);
  const names = useMemo(() => [...new Set(work.map((i) => i.course || 'Other'))].sort(), [work]);
  const scoped = useMemo(() => work.filter((i) => !cls || (i.course || 'Other') === cls), [work, cls]);
  const counts = useMemo(() => ({
    todo: scoped.filter((i) => isOpen(i) && workState(i) !== 'late').length,
    missing: scoped.filter((i) => isOpen(i) && workState(i) === 'late').length,
  }), [scoped]);
  const groups = useMemo(() => {
    const list = scoped;
    const pinFirst = (a, b) => (b.starred ? 1 : 0) - (a.starred ? 1 : 0);
    if (todoSeg === 'missing') {
      const late = list.filter((i) => isOpen(i) && workState(i) === 'late').sort((a, b) => (b.dueAt || 0) - (a.dueAt || 0));
      return PAST_BUCKETS.map((b) => [b, late.filter((i) => pastBucketOf(i) === b)]).filter(([, g]) => g.length);
    }
    if (todoSeg === 'done') {
      const done = list.filter(isDone).sort((a, b) => (b.dueAt || b.posted_at || b.created_at || 0) - (a.dueAt || a.posted_at || a.created_at || 0)).slice(0, 150);
      return PAST_BUCKETS.map((b) => [b, done.filter((i) => pastBucketOf(i) === b)]).filter(([, g]) => g.length);
    }
    const open = list.filter((i) => isOpen(i) && workState(i) !== 'late');
    return ASSIGNED.map((b) => [b, open.filter((i) => assignedBucket(i) === b).sort((a, c) => pinFirst(a, c) || (a.dueAt || 9e15) - (c.dueAt || 9e15))]).filter(([, g]) => g.length);
  }, [scoped, todoSeg]);
  const isFolded = (g) => !!fold[todoSeg + g[0]];
  const columns = useMemo(() => (roomy ? dealColumns(groups, lay.cols, isFolded) : null), [groups, roomy, lay.cols, fold, todoSeg]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (key) => setFold((f) => ({ ...f, [key]: !f[key] }));
  const tabs = roomy
    ? [['todo', 'Assigned', counts.todo], ['missing', 'Missing', counts.missing], ['done', 'Done']]
    : [['todo', 'Assigned'], ['missing', 'Missing'], ['done', 'Done']];
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <Tabs fill={false} center={!roomy && lay.cw < 640} options={tabs} value={todoSeg} onChange={setTodoSeg} />
      <ScrollView contentContainerStyle={[s.page, roomy && { paddingHorizontal: 24 }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={T.faint} />}>
        <View style={roomy ? s.wrapWide : s.wrap}>
          <Dropdown value={cls} onChange={setCls} style={{ width: '100%', maxWidth: 340 }} options={[['', 'All classes'], ...names.map((n) => [n, niceCourse(n)])]} />
          {groups.length === 0 && (
            <Empty icon={todoSeg === 'done' ? 'file-tray-outline' : 'checkmark-done'} title={todoSeg === 'todo' ? 'No work assigned' : todoSeg === 'missing' ? 'Nothing missing' : 'Nothing done yet'}
              text={todoSeg === 'todo' ? 'You’re all caught up.' : todoSeg === 'missing' ? 'Nice — nothing is overdue.' : 'Work you turn in shows up here.'} />
          )}
          {roomy ? (
            <View style={s.cols}>
              {columns.map((col, ci) => (
                <View key={ci} style={s.colView}>
                  {col.map(([title, g]) => {
                    const key = todoSeg + title;
                    return (
                      <View key={key} style={s.gcard}>
                        <GroupHead title={title} count={g.length} size={18} open={!fold[key]} onToggle={() => toggle(key)} style={s.gcardHead} />
                        {!fold[key] && (
                          <View style={s.gcardBody}>
                            {g.map((i, k) => <WorkRow key={i.id} item={i} showCourse={!cls} last={k === g.length - 1} onPress={() => openItem(i.id)} onLongPress={() => e.togglePin(i)} />)}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          ) : groups.map(([title, g]) => {
            const key = todoSeg + title;
            return (
              <View key={key} style={{ marginTop: 12 }}>
                <GroupHead title={title} count={g.length} open={!fold[key]} onToggle={() => toggle(key)} />
                {!fold[key] && g.map((i, k) => <WorkRow key={i.id} item={i} showCourse={!cls} last={k === g.length - 1} onPress={() => openItem(i.id)} onLongPress={() => e.togglePin(i)} />)}
                <View style={s.rule} />
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

/* ---------- Calendar ---------- */
/** One piece of work in a day column of the week grid: a chip in its class's colour with a stripe, the title, the class and the time. */
function DayChip({ item, onPress, onLongPress }) {
  const tone = classTone(item.course), st = workState(item);
  const done = isDone(item), late = st === 'late';
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} delayLongPress={380} accessibilityRole="button"
      style={({ pressed, hovered }) => [s.chipBox, { backgroundColor: tone.bg, borderLeftColor: late ? T.red : tone.solid }, done && { opacity: 0.55 }, (pressed || hovered) && { opacity: 0.8 }]}>
      <Text style={[s.chipTitle, { color: '#1F1F1F' }, done && { textDecorationLine: 'line-through' }]} numberOfLines={3}>{item.title}</Text>
      <Text style={[s.chipSub, { color: tone.fg }]} numberOfLines={1}>{niceCourse(item.course)}</Text>
      <Text style={[s.chipSub, { color: late ? T.red : '#444746' }]} numberOfLines={1}>{late ? 'Missing · ' : ''}{new Date(item.dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
    </Pressable>
  );
}

export function CalendarScreen() {
  const e = useContext(AppCtx);
  const lay = useLayout();
  const { items, openItem, refresh, refreshing } = e;
  const [week, setWeek] = useState(0); // 0 = this week
  const grid = lay.cw >= 700;          // iPad: seven columns side by side
  const start = startOfWeek() + week * 7 * DAY;
  const days = useMemo(() => {
    const work = items.filter((i) => isWork(i) && i.dueAt);
    return Array.from({ length: 7 }, (_, k) => {
      const t = new Date(start); t.setDate(t.getDate() + k);
      return { t: t.getTime(), list: work.filter((i) => sameDay(i.dueAt, t)).sort((a, b) => a.dueAt - b.dueAt) };
    });
  }, [items, start]);
  const total = days.reduce((n, d) => n + d.list.length, 0);
  const label = (ms, o) => new Date(ms).toLocaleDateString([], o);
  const range = `${label(start, { month: 'short', day: 'numeric' })} – ${label(start + 6 * DAY, { month: 'short', day: 'numeric' })}`;
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={s.weekBar}>
        <IconBtn mi="chevron-left" onPress={() => setWeek(week - 1)} color={T.sub} />
        <Pressable onPress={() => setWeek(0)} style={({ pressed }) => [s.weekMid, pressed && { opacity: 0.5 }]}>
          <Text style={s.weekTxt}>{range}</Text>
          <Text style={s.weekSub}>{week === 0 ? 'This week' : week === 1 ? 'Next week' : week === -1 ? 'Last week' : 'Tap for this week'} · {total ? `${total} due` : 'nothing due'}</Text>
        </Pressable>
        <IconBtn mi="chevron-right" onPress={() => setWeek(week + 1)} color={T.sub} />
      </View>
      <ScrollView contentContainerStyle={grid ? s.pageGrid : s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={T.faint} />}>
        {grid ? (
          <View style={s.week}>
            {days.map((d, k) => {
              const today = sameDay(d.t, Date.now());
              return (
                <View key={d.t} style={[s.dcol, k > 0 && s.dcolLine, today && s.dcolToday]}>
                  <View style={s.dHead}>
                    <Text style={[s.dName, today && { color: T.brand }]}>{label(d.t, { weekday: 'short' }).toUpperCase()}</Text>
                    <View style={[s.dNum, today && { backgroundColor: T.brand }]}><Text style={[s.dNumTxt, today && { color: '#fff' }]}>{new Date(d.t).getDate()}</Text></View>
                  </View>
                  <View style={s.dBody}>
                    {d.list.map((i) => <DayChip key={i.id} item={i} onPress={() => openItem(i.id)} onLongPress={() => e.togglePin(i)} />)}
                    {d.list.length === 0 && <Text style={s.dNone}>—</Text>}
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <View style={s.wrap}>
            {days.map((d) => {
              const today = sameDay(d.t, Date.now());
              return (
                <View key={d.t} style={s.day}>
                  <View style={s.dayHead}>
                    <View style={[s.dayNum, today && { backgroundColor: T.brand }]}><Text style={[s.dayNumTxt, today && { color: '#fff' }]}>{new Date(d.t).getDate()}</Text></View>
                    <Text style={[s.dayName, today && { color: T.brand }]}>{label(d.t, { weekday: 'long' })}{today ? ' · Today' : ''}</Text>
                  </View>
                  {d.list.length === 0 ? <Text style={s.dayNone}>Nothing due</Text>
                    : d.list.map((i, k) => <WorkRow key={i.id} item={i} showCourse last={k === d.list.length - 1} onPress={() => openItem(i.id)} onLongPress={() => e.togglePin(i)} />)}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </View>
  );
}

/* ---------- Search ---------- */
const KINDS = ['All', 'Classwork', 'Materials', 'Announcements', 'Files'];
export function FindScreen() {
  const { items, openItem, openPreview } = useContext(AppCtx);
  const [q, setQ] = useState('');
  const [kind, setKind] = useState('All');
  const toks = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = useMemo(() => {
    const hay = (i) => `${i.title} ${i.course} ${i.body} ${i.notes || ''} ${(i.files || []).map((f) => f.name).join(' ')}`.toLowerCase();
    return items.filter((i) => (kind === 'All' || (kind === 'Files' ? (i.files || []).length > 0 : kindOf(i) === kind)) && toks.every((t) => hay(i).includes(t))).slice(0, 200);
  }, [items, q, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  const fileRows = useMemo(() => (kind !== 'Files' ? [] : list.flatMap((i) => (i.files || []).filter((f) => !toks.length || toks.every((t) => (f.name + ' ' + i.title + ' ' + i.course).toLowerCase().includes(t))).map((f) => ({ f, i })))), [list, kind]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={s.findCol}>
        <View style={s.searchWrap}>
          <MIcon n="magnify" s={22} c={T.sub} />
          <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Titles, instructions, file names, your notes" placeholderTextColor={T.faint} style={s.search} autoCorrect={false} autoCapitalize="none" returnKeyType="search" />
          {!!q && <Pressable onPress={() => setQ('')} hitSlop={10}><MIcon n="close" s={20} c={T.sub} /></Pressable>}
        </View>
        <View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips} keyboardShouldPersistTaps="handled">
            {KINDS.map((k) => <Chip key={k} label={k === 'Announcements' ? 'Posts' : k} on={kind === k} onPress={() => setKind(k)} />)}
          </ScrollView>
        </View>
      </View>
      {kind === 'Files' ? (
        <FlatList data={fileRows} keyExtractor={(r) => r.f.id} keyboardShouldPersistTaps="handled" contentContainerStyle={s.listPad}
          ListEmptyComponent={<Empty icon="document-outline" title="No files match" />}
          renderItem={({ item: r }) => (
            <Pressable onPress={() => openPreview(r.f, r.i.files)} style={({ pressed }) => [s.fileRow, pressed && { backgroundColor: T.tonal }]}>
              <FileBadge name={r.f.name} />
              <View style={{ flex: 1 }}>
                <Text style={s.fileName} numberOfLines={2}>{r.f.name}</Text>
                <Text style={s.fileSub} numberOfLines={1}>{niceCourse(r.i.course)} · {r.i.title}</Text>
              </View>
              <Text style={s.fileSub}>{fmtBytes(r.f.size)}</Text>
            </Pressable>
          )} />
      ) : (
        <FlatList data={list} keyExtractor={(i) => i.id} keyboardShouldPersistTaps="handled" contentContainerStyle={s.listPad}
          ListEmptyComponent={<Empty icon="search-outline" title={q ? 'No matches' : 'Nothing here yet'} text={q ? 'Try fewer words.' : ''} />}
          renderItem={({ item }) => <WorkRow item={item} showCourse last onPress={() => openItem(item.id)} />} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 120 },
  pageGrid: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 120 },
  wrap: { width: '100%', maxWidth: 960, alignSelf: 'center' },
  wrapWide: { width: '100%', maxWidth: 1400, alignSelf: 'center' },
  rule: { height: 1, backgroundColor: T.line },
  cols: { flexDirection: 'row', alignItems: 'flex-start', gap: 20, marginTop: 20 },
  colView: { flex: 1, minWidth: 0, gap: 20 },
  gcard: { borderWidth: 1, borderColor: '#DADCE0', borderRadius: 16, paddingBottom: 4, overflow: 'hidden' },
  gcardHead: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 4 },
  gcardBody: { paddingHorizontal: 16 },
  weekBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: T.line },
  weekMid: { flex: 1, alignItems: 'center', paddingVertical: 8 },
  weekTxt: { fontSize: 16, fontWeight: '500', color: T.ink },
  weekSub: { fontSize: 12, color: T.sub, marginTop: 1 },
  day: { marginBottom: 14 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4, paddingVertical: 4 },
  dayNum: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: T.tonal },
  dayNumTxt: { fontSize: 15, fontWeight: '500', color: T.ink },
  dayName: { fontSize: 16, fontWeight: '500', color: T.ink },
  dayNone: { fontSize: 14, color: T.faint, paddingLeft: 44, paddingBottom: 6 },
  week: { flexDirection: 'row', borderWidth: 1, borderColor: '#DADCE0', borderRadius: 16, overflow: 'hidden', minHeight: 520, width: '100%', maxWidth: 1500, alignSelf: 'center' },
  dcol: { flex: 1, minWidth: 0 },
  dcolLine: { borderLeftWidth: 1, borderLeftColor: '#E3E3E3' },
  dcolToday: { backgroundColor: '#F4F8FE' },
  dHead: { alignItems: 'center', gap: 4, paddingTop: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E3E3E3' },
  dName: { fontSize: 11.5, fontWeight: '500', letterSpacing: 0.6, color: T.sub },
  dNum: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  dNumTxt: { fontSize: 18, color: T.ink },
  dBody: { padding: 6, gap: 6 },
  dNone: { textAlign: 'center', color: '#C4C7C5', paddingTop: 10 },
  chipBox: { borderRadius: 8, borderLeftWidth: 4, paddingHorizontal: 8, paddingVertical: 7, gap: 2 },
  chipTitle: { fontSize: 12.5, lineHeight: 16, fontWeight: '500' },
  chipSub: { fontSize: 11, lineHeight: 14 },
  findCol: { width: '100%', maxWidth: 800, alignSelf: 'center' },
  searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 16, marginTop: 8, paddingHorizontal: 16, height: 48, borderRadius: 24, backgroundColor: T.tonal2 },
  search: { flex: 1, fontSize: 16, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none' },
  chips: { paddingHorizontal: 16, paddingVertical: 12, gap: 8 },
  listPad: { width: '100%', maxWidth: 800, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 120 },
  fileRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: T.line },
  fileName: { fontSize: 15, color: T.ink },
  fileSub: { fontSize: 12, color: T.sub, marginTop: 2 },
});

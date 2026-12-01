// Classes — the home of the phone / iPad app: the "Google Classroom" bar (menu, wordmark, your picture, ⋯), the big scan card (scan now,
// Auto-scan, where it runs), then the classes: one column of full-width class banners; a class with work due next has a thin white footer
// with that work's title. That is the layout the user likes, so it stays the layout everywhere (an iPad included).
// On an iPad the ⋯ menu also offers "Show as cards": a grid (2 columns, 3 on a big screen) of richer cards — the banner, what is due in the
// next week (up to three, with when) and the numbers that matter at a glance (missing, new, your average). Off until you turn it on.
// A round "+" at the bottom right.
import React, { useContext, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCtx } from '../ctx';
import { T, classMetaList, classTone } from '../theme';
import { Banner } from '../banner';
import { Bar, BarBtn, BarTitle, MenuBtn, UserBtn, Wordmark } from '../bars';
import { useLayout } from '../layout';
import { load, save } from '../lib';
import { Btn, Card, Empty, MIcon, Text, gradeSummary, isNew, isOpen, niceCourse, teacherOf, workState } from '../ui';
import { byClassroomOrder } from '../classes';
import { connInfo, scanView } from '../conn';
import { ConnChip, ScanCard } from '../scancard';

export { ConnChip, ScanCard } from '../scancard';

const dayStart = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** "Today, 8:00 AM" · "Tomorrow, 8:00 AM" · "Fri, 11:59 PM" · "Dec 7": when something is due, as short as it can be. */
export function dueShort(ms, now = Date.now()) {
  const d = new Date(ms), n = Math.round((dayStart(ms) - dayStart(now)) / 86400000);
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (n === 0) return `Today, ${t}`;
  if (n === 1) return `Tomorrow, ${t}`;
  if (n > 1 && n < 7) return `${d.toLocaleDateString([], { weekday: 'short' })}, ${t}`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
const pctColor = (p) => (p >= 85 ? T.green : p >= 70 ? T.amber : T.red);

/** Phone: the banner, with a thin footer naming the next thing due. */
function ClassCard({ c, onOpen, onMore }) {
  const next = c.next[0];
  return (
    <View style={[s.card, !!next && s.cardFoot]}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${niceCourse(c.name)}${c.teacher ? ', ' + c.teacher : ''}`} style={({ pressed }) => pressed && { opacity: 0.88 }}>
        <Banner name={c.name} teacher={c.teacher} height={134} radius={next ? 11 : 12} />
        {!!next && <View style={s.foot}><Text style={s.footTxt} numberOfLines={1}>{next.title}</Text></View>}
      </Pressable>
      <Pressable onPress={onMore} hitSlop={8} accessibilityRole="button" accessibilityLabel="More options" style={s.dots}><MIcon n="dots-horizontal" s={24} c="#fff" /></Pressable>
    </View>
  );
}

/** iPad: the banner, what is due soon, and the numbers. */
function RichCard({ c, onOpen, onMore }) {
  const tone = classTone(c.name);
  const quiet = !c.late && !c.fresh && c.avg == null;
  return (
    <View style={s.rich}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${niceCourse(c.name)}${c.teacher ? ', ' + c.teacher : ''}`}
        style={({ pressed, hovered }) => [{ flex: 1 }, (pressed || hovered) && { backgroundColor: '#1F1F1F08' }]}>
        <Banner name={c.name} teacher={c.teacher} height={118} radius={0} />
        <View style={s.body}>
          {c.next.length === 0
            ? <View style={s.dueNone}><MIcon n="check-circle-outline" s={18} c={T.faint} /><Text style={s.dueNoneTxt}>Nothing due this week</Text></View>
            : (
              <>
                <Text style={s.cap}>Due soon</Text>
                {c.next.map((i) => (
                  <View key={i.id} style={s.dueRow}>
                    <View style={[s.dueDot, { backgroundColor: tone.solid }]} />
                    <Text style={s.dueTitle} numberOfLines={1}>{i.title}</Text>
                    <Text style={s.dueWhen} numberOfLines={1}>{dueShort(i.dueAt)}</Text>
                  </View>
                ))}
                {c.dueN > c.next.length && <Text style={s.more}>+ {c.dueN - c.next.length} more this week</Text>}
              </>
            )}
        </View>
        <View style={s.stats}>
          {c.late > 0 && <View style={[s.chip, { backgroundColor: T.redSoft }]}><MIcon n="alert-circle-outline" s={15} c={T.red} /><Text style={[s.chipTxt, { color: T.red }]}>{c.late} missing</Text></View>}
          {c.fresh > 0 && <View style={[s.chip, { backgroundColor: T.brandSoft }]}><MIcon n="bell-ring-outline" s={15} c={T.brandOn} /><Text style={[s.chipTxt, { color: T.brandOn }]}>{c.fresh} new</Text></View>}
          {quiet && <View style={s.chipPlain}><MIcon n="check" s={16} c={T.green} /><Text style={[s.chipTxt, { color: T.green }]}>All caught up</Text></View>}
          <View style={{ flex: 1 }} />
          {c.avg != null && <Text style={s.avg}>Average <Text style={{ color: pctColor(c.avg), fontWeight: '600' }}>{c.avg}%</Text></Text>}
        </View>
      </Pressable>
      <Pressable onPress={onMore} hitSlop={8} accessibilityRole="button" accessibilityLabel="More options" style={s.dots}><MIcon n="dots-horizontal" s={24} c="#fff" /></Pressable>
    </View>
  );
}

export function ClassesScreen() {
  const e = useContext(AppCtx);
  const { items, openClass, refresh, refreshing, cfg, remote } = e;
  const insets = useSafeAreaInsets();
  const lay = useLayout();
  const conn = connInfo(e, Date.now());
  const busy = scanView(e).busy;
  const [view, setView] = useState('banners');      // 'banners' (the layout of the phone / iPad app) or, on an iPad, 'cards'
  useEffect(() => { load('homeView', 'banners').then((v) => setView(v === 'cards' ? 'cards' : 'banners')); }, []);
  const toggleView = () => { const n = view === 'cards' ? 'banners' : 'cards'; setView(n); save('homeView', n); };
  const rich = lay.tablet && view === 'cards';      // a grid of richer cards
  const cols = rich ? lay.cols : 1;
  const pad = rich ? 24 : 16, gap = 16;

  const classes = useMemo(() => {
    const m = new Map();
    for (const i of items) {
      const k = i.course || 'Other';
      const c = m.get(k) || { name: k, late: 0, fresh: 0, next: [], all: [] };
      c.all.push(i);
      if (isNew(i)) c.fresh++;
      if (isOpen(i)) { if (workState(i) === 'late') c.late++; else if (i.dueAt && i.dueAt < Date.now() + 7 * 86400000) c.next.push(i); } // the footer names what is due in the coming week
      m.set(k, c);
    }
    for (const mc of classMetaList()) if (!m.has(mc.name)) m.set(mc.name, { name: mc.name, late: 0, fresh: 0, next: [], all: [] }); // a class with no posts yet still has its card
    const out = [...m.values()].sort(byClassroomOrder); // the order Classroom shows them in
    out.forEach((c) => { c.next = c.next.sort((a, b) => a.dueAt - b.dueAt); c.dueN = c.next.length; c.next = c.next.slice(0, 3); c.teacher = teacherOf(c.all); c.avg = gradeSummary(c.all).pct; c.all = null; });
    return out;
  }, [items, remote && remote.classes]); // eslint-disable-line react-hooks/exhaustive-deps

  const moreFor = (c) => () => e.openMenu([
    { label: 'Open class', mi: 'open-in-new', onPress: () => openClass(c.name) },
    { label: 'Classwork', mi: 'clipboard-text-outline', onPress: () => openClass(c.name, 'classwork') },
    { label: 'People', mi: 'account-multiple-outline', onPress: () => openClass(c.name, 'people') },
    { label: 'Your work and grades', mi: 'card-account-details-outline', onPress: () => openClass(c.name, 'work') },
    ...(e.openBuilder ? [{ label: 'Make a review sheet', mi: 'book-open-page-variant-outline', onPress: () => e.openBuilder({ course: c.name }) }] : []),
  ]);
  const barMenu = () => e.openMenu([
    { label: busy ? 'Checking Classroom…' : 'Check Classroom now', mi: 'radar', onPress: () => { if (!busy) e.scanNow(); } },
    { label: 'Connection', mi: 'wifi', onPress: e.openConnection },
    { label: 'Search', mi: 'magnify', onPress: e.openFind },
    ...(lay.tablet ? [{ label: view === 'cards' ? 'Show as banners' : 'Show as cards, with what is due', mi: view === 'cards' ? 'view-agenda-outline' : 'view-grid-outline', onPress: toggleView }] : []),
    { label: 'Settings', mi: 'cog-outline', onPress: () => e.goTab('more') },
  ]);
  const fab = () => e.openMenu([
    ...(e.openBuilder ? [{ label: 'Make a review sheet', mi: 'book-open-page-variant-outline', onPress: () => e.openBuilder({}) }] : []),
    { label: 'Add my own task', mi: 'plus', onPress: e.openAdd },
    { label: busy ? 'Checking Classroom…' : 'Check Classroom now', mi: 'radar', onPress: () => { if (!busy) e.scanNow(); } },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: T.bg }}>
      <Bar left={<MenuBtn />}
        right={<><ConnChip compact quiet /><UserBtn name={cfg.name || 'S'} onPress={() => e.goTab('more')} /><BarBtn mi="dots-horizontal" label="More options" onPress={barMenu} /></>}>
        {lay.wide ? <BarTitle>Classes</BarTitle> : <Wordmark />}
      </Bar>
      <ScrollView contentContainerStyle={[s.page, { paddingHorizontal: pad, paddingBottom: 96 + insets.bottom }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={T.faint} />}>
        <View style={[s.wrap, { maxWidth: rich ? 1480 : 1180 }]}>
          {!cfg.token && !e.canReadCloud ? (
            <Card style={s.note}>
              <Text style={s.noteTitle}>Sign in to get started</Text>
              <Text style={s.noteTxt}>Sign in once on normal Wi-Fi. On the school Wi-Fi, update Classroom Feed in the TestFlight app instead: the newest version works there right away, with nothing to set up.</Text>
              <Btn label="Sign in" onPress={() => e.goTab('more')} />
            </Card>
          ) : (<>
            {conn.stuck ? (
              <Card style={s.note}>
                <Text style={s.noteTitle}>Update Classroom Feed in TestFlight</Text>
                <Text style={s.noteTxt}>This copy of the app can’t use iCloud yet, so nothing can arrive on this Wi-Fi. Open the TestFlight app and tap Update next to Classroom Feed. The new version works here right away, with nothing to set up.</Text>
              </Card>
            ) : <ScanCard />}
            {classes.length === 0 && <Empty icon="school-outline" title="No classes yet" text="They appear after the first check. Pull down to refresh." />}
            {rich ? (
              <View style={[s.grid, { marginHorizontal: -gap / 2 }]}>
                {classes.map((c) => (
                  <View key={c.name} style={{ width: `${100 / cols}%`, padding: gap / 2 }}>
                    <RichCard c={c} onOpen={() => openClass(c.name)} onMore={moreFor(c)} />
                  </View>
                ))}
              </View>
            ) : classes.map((c) => <ClassCard key={c.name} c={c} onOpen={() => openClass(c.name)} onMore={moreFor(c)} />)}
          </>)}
        </View>
      </ScrollView>
      <Pressable onPress={fab} accessibilityRole="button" accessibilityLabel="Add" style={({ pressed }) => [s.fab, { bottom: 20 + insets.bottom }, pressed && { opacity: 0.85 }]}>
        <MIcon n="plus" s={30} c={T.fabOn} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingTop: 2 },
  wrap: { width: '100%', alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 },
  card: { borderRadius: 12, overflow: 'hidden', marginBottom: 8, backgroundColor: T.bg },
  cardFoot: { borderWidth: 1, borderColor: '#DADCE0' },
  dots: { position: 'absolute', top: 6, right: 8, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  foot: { height: 38, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: T.bg },
  footTxt: { fontSize: 12.5, color: T.sub },
  rich: { flex: 1, borderRadius: 16, overflow: 'hidden', backgroundColor: '#fff', borderWidth: 1, borderColor: '#DADCE0' },
  body: { flex: 1, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 6, gap: 2, minHeight: 104 },
  cap: { fontSize: 12, lineHeight: 16, color: T.sub, fontWeight: '500', marginBottom: 2 },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 26 },
  dueDot: { width: 8, height: 8, borderRadius: 4 },
  dueTitle: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 20, color: T.ink },
  dueWhen: { fontSize: 12.5, color: T.sub, maxWidth: 130 },
  more: { fontSize: 12.5, color: T.faint, marginTop: 2, paddingLeft: 18 },
  dueNone: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 6 },
  dueNoneTxt: { fontSize: 14, color: T.faint },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 14, paddingTop: 8, minHeight: 52 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 10, borderRadius: 14 },
  chipPlain: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 28 },
  chipTxt: { fontSize: 13, fontWeight: '500' },
  avg: { fontSize: 13, color: T.sub },
  note: { padding: 20, gap: 10, marginBottom: 12 },
  noteTitle: { fontSize: 18, color: T.ink },
  noteTxt: { fontSize: 14, color: T.sub, lineHeight: 21 },
  fab: { position: 'absolute', right: 16, width: 56, height: 56, borderRadius: 16, backgroundColor: T.fab, alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(60,64,67,0.3), 0 4px 8px 3px rgba(60,64,67,0.15)', elevation: 5 },
});

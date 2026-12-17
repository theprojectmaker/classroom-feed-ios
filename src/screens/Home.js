// Classes — the home of the phone / iPad app: the "Google Classroom" bar (menu, wordmark, your picture, ⋯), the big scan card (scan now,
// Auto-scan, where it runs), then one column of full-width class banners. Each banner shows the teacher's theme picture, the class name,
// its section and the teacher; a class with work due next has a thin white footer with that work's title. A round "+" at the bottom right.
import React, { useContext, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCtx } from '../ctx';
import { T, classMetaList } from '../theme';
import { Banner } from '../banner';
import { Bar, BarBtn, UserBtn, Wordmark } from '../bars';
import { Btn, Card, Empty, MIcon, Text, gradeSummary, isNew, isOpen, niceCourse, teacherOf, workState } from '../ui';
import { byClassroomOrder } from '../classes';
import { connInfo, scanView } from '../conn';
import { ConnChip, ScanCard } from '../scancard';

export { ConnChip, ScanCard } from '../scancard';

function ClassCard({ c, onOpen, onMore }) {
  const next = c.next[0];
  return (
    <View style={[s.card, !!next && s.cardFoot]}>
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${niceCourse(c.name)}${c.teacher ? ', ' + c.teacher : ''}`} style={({ pressed }) => pressed && { opacity: 0.88 }}>
        <Banner name={c.name} teacher={c.teacher} height={134} radius={next ? 13 : 14} />
        {!!next && <View style={s.foot}><Text style={s.footTxt} numberOfLines={1}>{next.title}</Text></View>}
      </Pressable>
      <Pressable onPress={onMore} hitSlop={8} accessibilityRole="button" accessibilityLabel="More options" style={s.dots}><MIcon n="dots-horizontal" s={24} c="#fff" /></Pressable>
    </View>
  );
}

export function ClassesScreen() {
  const e = useContext(AppCtx);
  const { items, openClass, refresh, refreshing, cfg, remote } = e;
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const conn = connInfo(e, Date.now());
  const busy = scanView(e).busy;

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
    out.forEach((c) => { c.next = c.next.sort((a, b) => a.dueAt - b.dueAt).slice(0, 2); c.teacher = teacherOf(c.all); c.avg = gradeSummary(c.all).pct; c.all = null; });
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
    { label: 'Settings', mi: 'cog-outline', onPress: () => e.goTab('more') },
  ]);
  const fab = () => e.openMenu([
    ...(e.openBuilder ? [{ label: 'Make a review sheet', mi: 'book-open-page-variant-outline', onPress: () => e.openBuilder({}) }] : []),
    { label: 'Add my own task', mi: 'plus', onPress: e.openAdd },
    { label: busy ? 'Checking Classroom…' : 'Check Classroom now', mi: 'radar', onPress: () => { if (!busy) e.scanNow(); } },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: T.bg }}>
      <Bar left={<BarBtn mi="menu" label="Open the menu" onPress={e.openDrawer} />}
        right={<><ConnChip compact quiet /><UserBtn name={cfg.name || 'S'} onPress={() => e.goTab('more')} /><BarBtn mi="dots-horizontal" label="More options" onPress={barMenu} /></>}>
        <Wordmark />
      </Bar>
      <ScrollView contentContainerStyle={[s.page, { paddingBottom: 96 + insets.bottom }]} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={T.faint} />}>
        <View style={[s.wrap, width > 900 && { maxWidth: 1180 }]}>
          {!cfg.token && !e.canReadCloud ? (
            <Card style={s.note}>
              <Text style={s.noteTitle}>Sign in to get started</Text>
              <Text style={s.noteTxt}>Sign in once on normal Wi-Fi. On the school Wi-Fi, update this app in the TestFlight app instead: the newest version works there right away, with nothing to set up.</Text>
              <Btn label="Sign in" onPress={() => e.goTab('more')} />
            </Card>
          ) : (<>
            {conn.stuck ? (
              <Card style={s.note}>
                <Text style={s.noteTitle}>Update the app in TestFlight</Text>
                <Text style={s.noteTxt}>This copy of the app can’t use iCloud yet, so nothing can arrive on this Wi-Fi. Open the TestFlight app and tap Update next to it. The new version works here right away, with nothing to set up.</Text>
              </Card>
            ) : cfg.showScan !== false && <ScanCard />}
            {classes.length === 0 && <Empty icon="school-outline" title="No classes yet" text="They appear after the first check. Pull down to refresh." />}
            {classes.map((c) => <ClassCard key={c.name} c={c} onOpen={() => openClass(c.name)} onMore={moreFor(c)} />)}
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
  page: { paddingHorizontal: 16, paddingTop: 2 },
  wrap: { width: '100%', alignSelf: 'center' },
  card: { borderRadius: 14, overflow: 'hidden', marginBottom: 8, backgroundColor: T.bg },
  cardFoot: { borderWidth: 1, borderColor: '#DADCE0' },
  dots: { position: 'absolute', top: 6, right: 8, width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  foot: { height: 38, justifyContent: 'center', paddingHorizontal: 16, backgroundColor: T.bg },
  footTxt: { fontSize: 12.5, color: T.sub },
  note: { padding: 20, gap: 10, marginBottom: 12 },
  noteTitle: { fontSize: 18, color: T.ink },
  noteTxt: { fontSize: 14, color: T.sub, lineHeight: 21 },
  fab: { position: 'absolute', right: 16, width: 56, height: 56, borderRadius: 16, backgroundColor: T.fab, alignItems: 'center', justifyContent: 'center', boxShadow: '0 1px 3px rgba(60,64,67,0.3), 0 4px 8px 3px rgba(60,64,67,0.15)', elevation: 5 },
});

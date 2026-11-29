// Home — laid out like Google Classroom's home page: the Classroom bar, a "Due soon" card, and a big white panel holding the
// class cards. Each card has a coloured header with the class name and teacher, a round teacher avatar, what is due next, and
// a footer. Above them, a big card says when Classroom was last checked, follows a check step by step, lets you scan right now with
// one large button, and checks by itself every few minutes while the app is open (Auto-scan, switched off on the card).
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { AppCtx } from '../ctx';
import { T, classMetaList, classTone } from '../theme';
import { Avatar, Btn, Card, Empty, IconBtn, MIcon, Text, WorkRow, gradeSummary, isNew, isOpen, niceCourse, startOfToday, teacherOf, useLayoutWidth, useNow, workState } from '../ui';
import { byClassroomOrder, classSection } from '../classes';
import { autoScanIn, connInfo, scanView } from '../conn';

/** Small "Live · iCloud" chip. Tapping it opens the connection page. */
export function ConnChip({ compact }) {
  const e = useContext(AppCtx);
  const now = useNow(10000);
  const c = connInfo(e, now);
  const color = c.tone === 'green' ? T.greenFill : c.tone === 'red' ? T.redFill : '#9AA0A6';
  const waiting = e.outbox.filter((o) => o.t !== 'hello').length + e.jobs.length; // the app's own status report is not something "you" are sending
  return (
    <Pressable onPress={e.openConnection} hitSlop={8} style={({ pressed }) => [s.conn, compact && s.connSm, pressed && { opacity: 0.6 }]}>
      <View style={[s.connDot, { backgroundColor: color }]} />
      {compact ? (waiting ? <Text style={s.connTxt}>{waiting}</Text> : null) : <Text style={s.connTxt}>{c.label}{waiting ? ` · ${waiting} sending` : ''}</Text>}
    </Pressable>
  );
}

/** A ring that grows and fades around the scan icon while a check is running (like a radar ping). */
function Ping({ on, color, size }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) { a.setValue(0); return undefined; }
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1700, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [on, a]);
  if (!on) return null;
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color, opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] }) }] }} />;
}

/** A thin bar that keeps sweeping across while a check is running. */
function Sweep({ on, color, track }) {
  const a = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    a.setValue(0);
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [on, a]);
  if (!on) return null;
  return (
    <View onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={[s.sweep, { backgroundColor: track }]}>
      <Animated.View style={[s.sweepBar, { width: w * 0.38, backgroundColor: color, transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.38, w] }) }] }]} />
    </View>
  );
}

const SCAN_TONE = { // a Material "container" colour pair for each state, and the stronger colour of its button
  blue: { bg: T.brandContainer, fg: T.brandContainerOn, accent: T.brand },
  green: { bg: T.greenSoft, fg: '#002109', accent: T.green },
  red: { bg: T.redSoft, fg: '#410E0B', accent: T.red },
  amber: { bg: T.amberSoft, fg: '#2C1600', accent: T.amber },
};
const scanSteps = (c) => ['Request', c.pcShort, 'Classroom']; // the middle step is the machine that checks: "Cloud server" or "Your PC"

/** "in about 3 min" / "in a moment" for the automatic check that is coming. */
const inLabel = (ms) => (ms < 45000 ? 'in a moment' : `in about ${Math.max(1, Math.round(ms / 60000))} min`);

/**
 * The big scan card at the top of Home: asks the PC to look at Google Classroom right now (one large button), follows the check
 * step by step (request -> your PC -> Classroom), says what the last check found, and has the Auto-scan switch: with it on the app
 * asks for a check by itself every few minutes while it is open, so there is normally nothing to press.
 */
export function ScanCard() {
  const e = useContext(AppCtx);
  const peek = scanView(e);
  const now = useNow(peek.busy ? 1000 : 15000);
  const v = scanView(e, now);
  const c = connInfo(e, now);
  const [w, setW] = useState(0);
  const wide = w >= 640;
  const auto = !(e.cfg && e.cfg.autoScan === false);
  const pcOff = c.live && c.pcKnown && !c.pcOnline;
  const kind = v.error ? 'red' : v.busy ? 'blue' : pcOff ? 'amber' : v.fresh ? 'green' : 'blue';
  const tone = SCAN_TONE[kind];
  const title = v.busy ? v.title : v.error ? 'The last check had a problem' : pcOff ? `${c.PcName} looks off` : v.fresh ? (v.found ? `Found ${v.found} new post${v.found === 1 ? '' : 's'}` : 'All caught up') : v.title;
  const icon = v.error ? 'alert-circle' : v.busy ? 'radar' : pcOff ? 'laptop-off' : v.fresh ? 'check-circle' : 'radar';
  const label = v.error ? 'Try again' : v.fresh ? 'Scan again' : 'Scan now';
  const next = autoScanIn(e, now);
  const autoLine = !auto ? 'Off. Tap Scan now whenever you want a check.'
    : v.busy ? 'Scanning now. The next one is set up automatically.'
      : pcOff ? `Waits for ${c.pcName} to come back on, then checks.`
        : `Checks by itself every few minutes while the app is open · next ${inLabel(next)}`;
  const button = (
    <Pressable onPress={() => e.scanNow()} disabled={v.busy} accessibilityRole="button" accessibilityLabel="Scan my PC for new work now"
      style={({ pressed }) => [s.bigBtn, { backgroundColor: tone.accent }, wide && s.bigBtnWide, v.busy && { opacity: 0.35 }, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }]}>
      <MIcon n={v.error ? 'refresh' : 'radar'} s={26} c="#fff" />
      <Text style={s.bigBtnTxt}>{v.busy ? 'Scanning…' : label}</Text>
    </Pressable>
  );
  return (
    <View onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={[s.scanCard, { backgroundColor: tone.bg }]}>
      <View style={s.scanTop}>
        <View style={s.scanIconWrap}>
          <Ping on={v.busy} color={tone.accent} size={64} />
          <View style={s.scanIconBig}>
            <MIcon n={icon} s={34} c={tone.accent} />
          </View>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.scanTitle, { color: tone.fg }]} numberOfLines={2}>{title}</Text>
          <Text style={[s.scanLine, { color: tone.fg }]} numberOfLines={3}>{v.line}</Text>
          <View style={s.scanPcRow}>
            <View style={[s.scanPcDot, { backgroundColor: !c.live ? '#9AA0A6' : c.pcOnline ? T.greenFill : c.pcKnown ? T.redFill : '#9AA0A6' }]} />
            <Text style={[s.scanPc, { color: tone.fg }]} numberOfLines={1}>{c.pcLine}</Text>
          </View>
        </View>
        {wide && button}
      </View>
      {v.busy && (
        <View style={s.stepsBox}>
          <View style={s.steps}>
            {scanSteps(c).map((lab, k) => (
              <View key={lab} style={s.stepCol}>
                <View style={s.stepRow}>
                  <View style={[s.stepHalf, k > 0 && { backgroundColor: k <= v.step ? tone.accent : tone.fg + '33' }]} />
                  <View style={[s.stepDot, k <= v.step ? { backgroundColor: tone.accent } : { borderWidth: 2, borderColor: tone.fg + '66' }]}>
                    {k < v.step ? <MIcon n="check" s={13} c="#fff" /> : null}
                  </View>
                  <View style={[s.stepHalf, k < 2 && { backgroundColor: k < v.step ? tone.accent : tone.fg + '33' }]} />
                </View>
                <Text style={[s.stepTxt, { color: tone.fg }, k <= v.step && { fontWeight: '600' }]} numberOfLines={1}>{lab}</Text>
              </View>
            ))}
          </View>
          <Sweep on color={tone.accent} track={tone.fg + '1F'} />
        </View>
      )}
      {!wide && button}
      <View style={[s.autoRow, { borderTopColor: tone.fg + '26' }]}>
        <MIcon n="autorenew" s={22} c={tone.fg} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[s.autoTitle, { color: tone.fg }]}>Auto-scan</Text>
          <Text style={[s.autoSub, { color: tone.fg }]} numberOfLines={2}>{autoLine}</Text>
        </View>
        <Switch value={auto} onValueChange={e.setAutoScan} trackColor={{ true: tone.accent, false: '#C4C7C5' }} thumbColor="#fff" accessibilityLabel="Auto-scan" />
      </View>
    </View>
  );
}

/** "Due today", "Due tomorrow", "Due Mon, Nov 23" — the small heading above what is due. */
const dueHead = (ms) => {
  const d0 = startOfToday(), days = Math.floor((ms - d0) / 86400000);
  return days <= 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : 'Due ' + new Date(ms).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
};

function ClassCard({ c, onOpen, onGrades, onWork, onMore }) {
  const tone = classTone(c.name);
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [s.card, { flex: 1, minWidth: 0 }, pressed && { opacity: 0.85 }]}>
      <View style={[s.cardHead, { backgroundColor: tone.bg }]}>
        <View style={[s.cardGlow, { backgroundColor: tone.solid }]} />
        <Text style={s.cardTitle} numberOfLines={1}>{niceCourse(c.name)}</Text>
        {!!classSection(c.name) && <Text style={s.cardSec} numberOfLines={1}>{classSection(c.name)}</Text>}
        {!!c.teacher && <Text style={s.cardTeacher} numberOfLines={1}>{c.teacher.toUpperCase()}</Text>}
      </View>
      <View style={s.cardAvatar}><Avatar name={c.teacher || niceCourse(c.name)} size={72} color={tone.solid} /></View>
      <View style={s.cardBody}>
        {c.next.length === 0
          ? <Text style={s.cardNone}>{c.late ? `${c.late} missing` : 'Nothing due soon'}</Text>
          : c.next.map((i) => (
            <View key={i.id} style={{ marginBottom: 10 }}>
              <Text style={s.cardDue}>{dueHead(i.dueAt)}</Text>
              <Text style={s.cardDueTxt} numberOfLines={2}>{new Date(i.dueAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} – {i.title}</Text>
            </View>
          ))}
      </View>
      <View style={s.cardFoot}>
        <View style={{ flex: 1, paddingLeft: 16, flexDirection: 'row', gap: 12 }}>
          {c.late > 0 && <Text style={[s.footTxt, { color: T.red }]}>{c.late} missing</Text>}
          {c.fresh > 0 && <Text style={[s.footTxt, { color: T.brand }]}>{c.fresh} new</Text>}
          {c.avg != null && <Text style={s.footTxt}>{c.avg}%</Text>}
        </View>
        <IconBtn mi="clipboard-account-outline" onPress={onGrades} size={22} />
        <IconBtn mi="folder-outline" onPress={onWork} size={22} />
        <IconBtn mi="dots-vertical" onPress={onMore} size={22} />
      </View>
    </Pressable>
  );
}

export function ClassesScreen() {
  const e = useContext(AppCtx);
  const { items, openItem, openClass, refresh, refreshing, cfg, remote } = e;
  const { width } = useWindowDimensions();
  const [cw, onPageLayout] = useLayoutWidth(width - (e.sideW || 0));
  const [soonOpen, setSoonOpen] = useState(false); // collapsed to begin with, as in Classroom
  const now = useNow(60000);
  const conn = connInfo(e, now);

  const classes = useMemo(() => {
    const m = new Map();
    for (const i of items) {
      const k = i.course || 'Other';
      const c = m.get(k) || { name: k, late: 0, fresh: 0, next: [], all: [] };
      c.all.push(i);
      if (isNew(i)) c.fresh++;
      if (isOpen(i)) { if (workState(i) === 'late') c.late++; else if (i.dueAt) c.next.push(i); }
      m.set(k, c);
    }
    for (const mc of classMetaList()) if (!m.has(mc.name)) m.set(mc.name, { name: mc.name, late: 0, fresh: 0, next: [], all: [] }); // a class with no posts yet still has its card
    const out = [...m.values()].sort(byClassroomOrder); // the order Classroom shows them in
    out.forEach((c) => { c.next = c.next.sort((a, b) => a.dueAt - b.dueAt).slice(0, 2); c.teacher = teacherOf(c.all); c.avg = gradeSummary(c.all).pct; c.all = null; });
    return out;
  }, [items, remote && remote.classes]); // eslint-disable-line react-hooks/exhaustive-deps
  const soon = useMemo(() => items.filter((i) => isOpen(i) && workState(i) !== 'late' && i.dueAt && i.dueAt < now + 7 * 86400000).sort((a, b) => a.dueAt - b.dueAt), [items, now]);
  const pinned = useMemo(() => items.filter((i) => i.starred), [items]);

  const inner = Math.max(280, Math.min(cw, 1240) - 16 - 32);
  const cols = inner >= 960 ? 3 : inner >= 600 ? 2 : 1;
  const cardW = Math.floor((inner - 16 * (cols - 1)) / cols) - 1;
  // Rows of `cols` cards sharing the width equally (a scroll bar or a different screen width can never push one onto its own line).
  const rows = [];
  for (let k = 0; k < classes.length; k += cols) rows.push(classes.slice(k, k + cols));

  return (
    <View style={{ flex: 1, backgroundColor: T.bg }} onLayout={onPageLayout}>
      <ScrollView contentContainerStyle={s.page} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={T.faint} />}>
        <View style={s.wrap}>
          {!cfg.token && !e.canReadCloud ? (
            <Card style={s.note}>
              <Text style={s.noteTitle}>Sign in to get started</Text>
              <Text style={s.noteTxt}>Sign in once on normal Wi-Fi. On the school Wi-Fi, update Classroom Feed in the TestFlight app instead: the newest version works there right away, with nothing to set up.</Text>
              <Btn label="Sign in" onPress={() => e.goTab('more')} />
            </Card>
          ) : (<>
            {conn.stuck && (
              <Card style={s.note}>
                <Text style={s.noteTitle}>Update Classroom Feed in TestFlight</Text>
                <Text style={s.noteTxt}>This copy of the app can’t use iCloud yet, so nothing can arrive on this Wi-Fi. Open the TestFlight app and tap Update next to Classroom Feed. The new version works here right away, with nothing to set up.</Text>
              </Card>
            )}
            <ScanCard />

            <View style={[s.soon, !soonOpen && cols > 1 && { width: cardW + 16, alignSelf: 'flex-start' }]}>
              <Pressable onPress={() => setSoonOpen((o) => !o)} style={s.soonHead}>
                <Text style={s.soonTitle}>Due soon</Text>
                {soon.length > 0 && <Text style={s.soonCount}>{soon.length}</Text>}
                <MIcon n={soonOpen ? 'arrow-collapse' : 'arrow-expand'} s={22} c={T.brandContainerOn} style={s.soonIcon} />
              </Pressable>
              {soonOpen && (soon.length === 0
                ? <Text style={s.soonNone}>Woohoo, no work due soon!</Text>
                : soon.slice(0, 8).map((i, k, arr) => <WorkRow key={i.id} item={i} showCourse last={k === arr.length - 1} onPress={() => openItem(i.id)} onLongPress={() => e.togglePin(i)} />))}
            </View>

            {pinned.length > 0 && (
              <View style={s.panel}>
                <Text style={s.panelTitle}>Pinned</Text>
                {pinned.map((i, k) => <WorkRow key={i.id} item={i} showCourse last={k === pinned.length - 1} onPress={() => openItem(i.id)} onLongPress={() => e.togglePin(i)} />)}
              </View>
            )}

            <View style={s.panel}>
              <View style={s.panelHead}>
                <Text style={s.panelTitle}>Classes</Text>
                <Pressable onPress={e.openAdd} hitSlop={8} style={({ pressed }) => [s.addBtn, pressed && { opacity: 0.5 }]}>
                  <MIcon n="plus" s={20} c={T.brand} /><Text style={s.addTxt}>Add task</Text>
                </Pressable>
              </View>
              {classes.length === 0 && <Empty icon="school-outline" title="No classes yet" text="They appear after the first sync. Pull down to refresh, or tap Scan now." />}
              <View>
                {rows.map((r, ri) => (
                  <View key={ri} style={s.gridRow}>
                    {r.map((c) => (
                      <ClassCard key={c.name} c={c} onOpen={() => openClass(c.name)} onGrades={() => openClass(c.name, 'grades')} onWork={() => openClass(c.name, 'classwork')}
                        onMore={() => e.openMenu([
                          { label: 'Open class', mi: 'open-in-new', onPress: () => openClass(c.name) },
                          { label: 'Classwork', mi: 'folder-outline', onPress: () => openClass(c.name, 'classwork') },
                          { label: 'People', mi: 'account-multiple-outline', onPress: () => openClass(c.name, 'people') },
                          { label: 'Grades', mi: 'clipboard-account-outline', onPress: () => openClass(c.name, 'grades') },
                        ])} />
                    ))}
                    {Array.from({ length: cols - r.length }).map((_, k) => <View key={'pad' + k} style={{ flex: 1 }} />)}
                  </View>
                ))}
              </View>
            </View>
          </>)}
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  page: { paddingHorizontal: 8, paddingBottom: 120, paddingTop: 4 },
  wrap: { width: '100%', maxWidth: 1240, alignSelf: 'center' },
  conn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: T.line },
  connSm: { paddingHorizontal: 10, minWidth: 32, justifyContent: 'center' },
  connDot: { width: 8, height: 8, borderRadius: 4 },
  connTxt: { fontSize: 13, fontWeight: '500', color: T.sub },
  scanCard: { borderRadius: 28, padding: 20, marginTop: 4, marginBottom: 12, gap: 16, overflow: 'hidden' },
  scanTop: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  scanIconWrap: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  scanIconBig: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  scanTitle: { fontSize: 24, lineHeight: 30 },
  scanLine: { fontSize: 14, lineHeight: 20, marginTop: 2, opacity: 0.9 },
  scanPcRow: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 8 },
  scanPcDot: { width: 9, height: 9, borderRadius: 5 },
  scanPc: { flexShrink: 1, fontSize: 13, opacity: 0.85 },
  bigBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 60, borderRadius: 30, paddingHorizontal: 28 },
  bigBtnWide: { minWidth: 220 },
  bigBtnTxt: { fontSize: 19, fontWeight: '600', color: '#fff', letterSpacing: 0.2 },
  stepsBox: { gap: 14 },
  steps: { flexDirection: 'row' },
  stepCol: { flex: 1, alignItems: 'center', gap: 6 },
  stepRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  stepHalf: { flex: 1, height: 3 },
  stepDot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { fontSize: 12 },
  sweep: { height: 4, borderRadius: 2, overflow: 'hidden' },
  sweepBar: { height: 4, borderRadius: 2 },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 14, borderTopWidth: 1 },
  autoTitle: { fontSize: 15, fontWeight: '500' },
  autoSub: { fontSize: 13, lineHeight: 18, marginTop: 1, opacity: 0.85 },
  note: { padding: 20, gap: 10, marginBottom: 12, marginHorizontal: 8 },
  noteTitle: { fontSize: 18, color: T.ink },
  noteTxt: { fontSize: 14, color: T.sub, lineHeight: 21 },
  soon: { backgroundColor: '#fff', borderRadius: 28, marginTop: 4, marginBottom: 8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  soonHead: { flexDirection: 'row', alignItems: 'center', minHeight: 56, gap: 10 },
  soonTitle: { fontSize: 22, color: T.ink },
  soonCount: { fontSize: 14, fontWeight: '500', color: T.brand },
  soonIcon: { marginLeft: 'auto', padding: 12, borderRadius: 24, borderWidth: 2, borderColor: T.brandContainerOn, overflow: 'hidden' },
  soonNone: { fontSize: 14, color: T.sub, paddingBottom: 14 },
  panel: { backgroundColor: '#fff', borderRadius: 28, padding: 16, marginBottom: 8 },
  panelHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  panelTitle: { fontSize: 22, color: T.ink, marginBottom: 4 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, height: 40 },
  addTxt: { fontSize: 14, fontWeight: '500', color: T.brand },
  gridRow: { flexDirection: 'row', gap: 16, marginBottom: 16 },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: T.line, overflow: 'hidden' },
  cardHead: { height: 104, paddingHorizontal: 16, paddingTop: 14, justifyContent: 'flex-start', overflow: 'hidden' },
  cardGlow: { position: 'absolute', right: -50, top: -70, width: 190, height: 190, borderRadius: 95, opacity: 0.16 },
  cardTitle: { fontSize: 22, lineHeight: 27, color: T.ink, paddingRight: 72 },
  cardSec: { fontSize: 14, color: T.ink, marginTop: 4, paddingRight: 84 },
  cardTeacher: { fontSize: 12, color: T.ink, marginTop: 4, paddingRight: 84 },
  cardAvatar: { position: 'absolute', right: 16, top: 68 },
  cardBody: { minHeight: 104, paddingHorizontal: 16, paddingTop: 20, paddingBottom: 6 },
  cardNone: { fontSize: 13, color: T.faint },
  cardDue: { fontSize: 12, fontWeight: '500', color: T.ink },
  cardDueTxt: { fontSize: 12, color: T.ink, marginTop: 1 },
  cardFoot: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: T.line, minHeight: 52, paddingRight: 8 },
  footTxt: { fontSize: 13, fontWeight: '500', color: T.sub },
});

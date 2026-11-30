// The connection chip and the big scan card that sits at the top of Home: one calm card that says what the last check found, has one large
// "Scan now" button, follows a running check in three steps (request -> the computer in charge -> Classroom) and carries the Auto-scan
// switch. Its colour tells the state at a glance: grey = ready, blue = checking, green = all caught up, red = the last check had a
// problem, amber = the computer that checks looks off.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, Switch, View } from 'react-native';
import { AppCtx } from './ctx';
import { T } from './theme';
import { MIcon, Text, useNow } from './ui';
import { autoScanIn, connInfo, scanView } from './conn';

/** Small "Live · iCloud" chip. Tapping it opens the connection page. */
export function ConnChip({ compact, quiet }) {
  const e = useContext(AppCtx);
  const now = useNow(10000);
  const c = connInfo(e, now);
  const color = c.tone === 'green' ? T.greenFill : c.tone === 'red' ? T.redFill : '#9AA0A6';
  const waiting = e.outbox.filter((o) => o.t !== 'hello').length + e.jobs.length; // the app's own status report is not something "you" are sending
  if (quiet && c.tone === 'green' && !waiting) return null; // `quiet`: the chip only appears when something needs saying (offline, or something is on its way out)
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
  return <Animated.View pointerEvents="none" style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: color, opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }), transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }] }} />;
}

/** A thin bar that keeps sweeping across while a check is running. */
export function Sweep({ on, color, track }) {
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

// A soft container colour for each state, the dark text colour on it and the stronger colour of the button.
const SCAN_TONE = {
  idle: { bg: '#EDF1F7', fg: '#1F1F1F', accent: T.brand },
  busy: { bg: '#D3E3FD', fg: '#041E49', accent: T.brand },
  green: { bg: '#DDF3E4', fg: '#0B3D1D', accent: T.green },
  red: { bg: '#FCE8E6', fg: '#410E0B', accent: T.red },
  amber: { bg: '#FFEFD5', fg: '#2C1600', accent: T.amber },
};
const scanSteps = (c) => ['Request', c.pcShort, 'Classroom']; // the middle step is the machine that checks: "Cloud server" or "Your PC"

/** "in about 3 min" / "in a moment" for the automatic check that is coming. */
const inLabel = (ms) => (ms < 45000 ? 'in a moment' : `in about ${Math.max(1, Math.round(ms / 60000))} min`);

/**
 * The scan card: asks the computer in charge to look at Google Classroom right now (one large button), follows the check step by step,
 * says what the last check found and where it runs, and has the Auto-scan switch: with it on, the app asks for a check by itself every
 * few minutes while it is open, so there is normally nothing to press.
 */
export function ScanCard() {
  const e = useContext(AppCtx);
  const peek = scanView(e);
  const now = useNow(peek.busy ? 1000 : 15000);
  const v = scanView(e, now);
  const c = connInfo(e, now);
  const [w, setW] = useState(0);
  const wide = w >= 560;
  const auto = !(e.cfg && e.cfg.autoScan === false);
  const pcOff = c.live && c.pcKnown && !c.pcOnline;
  const kind = v.error ? 'red' : v.busy ? 'busy' : pcOff ? 'amber' : v.fresh ? 'green' : 'idle';
  const tone = SCAN_TONE[kind];
  const soft = tone.fg + 'B3'; // the quieter text colour (70 %)
  const title = v.busy ? v.title : v.error ? 'The last check had a problem' : pcOff ? `${c.PcName} looks off` : v.fresh ? (v.found ? `Found ${v.found} new post${v.found === 1 ? '' : 's'}` : 'All caught up') : v.title;
  const icon = v.error ? 'alert-circle-outline' : v.busy ? 'radar' : pcOff ? 'laptop-off' : v.fresh ? 'check-circle-outline' : 'radar';
  const label = v.busy ? 'Scanning…' : v.error ? 'Try again' : v.fresh ? 'Scan again' : 'Scan now';
  const next = autoScanIn(e, now);
  const autoLine = !auto ? 'Off · tap Scan now when you want a check'
    : v.busy ? 'Scanning now · the next one is set up for you'
      : pcOff ? `Waits for ${c.pcName} to come back on`
        : `Checks by itself while the app is open · next ${inLabel(next)}`;
  const dot = !c.live ? '#9AA0A6' : c.pcOnline ? T.greenFill : c.pcKnown ? T.redFill : '#9AA0A6';
  const button = (
    <Pressable onPress={() => e.scanNow()} disabled={v.busy} accessibilityRole="button" accessibilityLabel="Scan Classroom for new work now"
      style={({ pressed }) => [s.btn, !wide && s.btnFull, { backgroundColor: tone.accent }, v.busy && { opacity: 0.45 }, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }]}>
      <MIcon n={v.error ? 'refresh' : 'radar'} s={24} c="#fff" />
      <Text style={s.btnTxt}>{label}</Text>
    </Pressable>
  );
  return (
    <View onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={[s.card, { backgroundColor: tone.bg }]}>
      <View style={[s.glow, { backgroundColor: tone.accent }]} pointerEvents="none" />
      <View style={s.top}>
        <View style={s.iconWrap}>
          <Ping on={v.busy} color={tone.accent} size={56} />
          <View style={s.icon}><MIcon n={icon} s={30} c={tone.accent} /></View>
        </View>
        <View style={s.texts}>
          <Text style={[s.title, { color: tone.fg }]} numberOfLines={2}>{title}</Text>
          <Text style={[s.line, { color: soft }]} numberOfLines={2}>{v.line}</Text>
          <View style={s.machine}>
            <View style={[s.dot, { backgroundColor: dot }]} />
            <Text style={[s.machineTxt, { color: soft }]} numberOfLines={1}>{c.pcLine}</Text>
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
                  <View style={[s.stepDot, k <= v.step ? { backgroundColor: tone.accent } : { borderWidth: 2, borderColor: tone.fg + '55' }]}>
                    {k < v.step ? <MIcon n="check" s={13} c="#fff" /> : null}
                  </View>
                  <View style={[s.stepHalf, k < 2 && { backgroundColor: k < v.step ? tone.accent : tone.fg + '33' }]} />
                </View>
                <Text style={[s.stepTxt, { color: tone.fg }, k <= v.step && { fontWeight: '600' }]} numberOfLines={1}>{lab}</Text>
              </View>
            ))}
          </View>
          <Sweep on color={tone.accent} track={tone.fg + '1A'} />
        </View>
      )}
      {!wide && button}
      <View style={[s.autoRow, { borderTopColor: tone.fg + '1F' }]}>
        <MIcon n="autorenew" s={20} c={soft} />
        <Text style={[s.autoTxt, { color: soft }]} numberOfLines={2}><Text style={{ fontWeight: '500', color: tone.fg }}>Auto-scan</Text>{'  ·  '}{autoLine}</Text>
        <Switch value={auto} onValueChange={e.setAutoScan} trackColor={{ true: tone.accent, false: '#C4C7C5' }} thumbColor="#fff" accessibilityLabel="Auto-scan" />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  conn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, backgroundColor: '#fff', borderWidth: 1, borderColor: T.line },
  connSm: { paddingHorizontal: 10, minWidth: 32, justifyContent: 'center' },
  connDot: { width: 8, height: 8, borderRadius: 4 },
  connTxt: { fontSize: 13, fontWeight: '500', color: T.sub },
  card: { borderRadius: 16, padding: 16, marginBottom: 12, gap: 14, overflow: 'hidden' },
  glow: { position: 'absolute', right: -70, top: -100, width: 250, height: 250, borderRadius: 125, opacity: 0.07 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  iconWrap: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, minWidth: 0 },
  title: { fontSize: 22, lineHeight: 28 },
  line: { fontSize: 14, lineHeight: 20, marginTop: 2 },
  machine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  machineTxt: { flexShrink: 1, fontSize: 12.5, lineHeight: 17 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, borderRadius: 26, paddingHorizontal: 26, minWidth: 168 },
  btnFull: { alignSelf: 'stretch' },
  btnTxt: { fontSize: 17, fontWeight: '600', color: '#fff', letterSpacing: 0.2 },
  stepsBox: { gap: 12 },
  steps: { flexDirection: 'row' },
  stepCol: { flex: 1, alignItems: 'center', gap: 6 },
  stepRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  stepHalf: { flex: 1, height: 3 },
  stepDot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  stepTxt: { fontSize: 12 },
  sweep: { height: 4, borderRadius: 2, overflow: 'hidden' },
  sweepBar: { height: 4, borderRadius: 2 },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 12, borderTopWidth: 1 },
  autoTxt: { flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: 19 },
});

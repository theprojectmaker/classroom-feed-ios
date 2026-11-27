// Pieces of the Study feature that more than one screen uses: a pop-up shell, sheet text (bullets; each Hebrew line runs right to left),
// the "Review sheet" request pop-up, and the "Study this" strip on a post's page.
import React, { useContext, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppCtx } from './ctx';
import { T, classTone } from './theme';
import { Btn, Chip, Dropdown, MIcon, Text, niceCourse, useNow } from './ui';
import { connInfo, studyView } from './conn';
import { STUDY_KEEP, dirStyle, parseSheet, progOf, sheetStats, studyArrived, useProg } from './study';

/** A small tap on the device for a right or wrong answer (not on the web, and silent wherever haptics are not available). */
export function tick(kind) {
  if (Platform.OS === 'web') return;
  try {
    const H = require('expo-haptics');
    if (kind === 'ok') H.notificationAsync(H.NotificationFeedbackType.Success);
    else if (kind === 'bad') H.notificationAsync(H.NotificationFeedbackType.Warning);
    else H.selectionAsync();
  } catch { /* no haptics here */ }
}

/**
 * Runs `fn` once the little menu that was just pressed has finished closing. On iOS a pop-up, an alert or the share sheet cannot open in the
 * same instant another Modal is still going away (it silently does not appear), so what a menu entry opens waits for that moment.
 */
export const afterMenu = (fn) => setTimeout(fn, 400);

/* ---------- sheet text ---------- */
/** The web lets a text decide its own direction ("dir=auto", by its first strong letter) unless told: say it, so the web preview shows what the iPad shows. */
export const webDir = (d) => (Platform.OS === 'web' ? { dir: d.writingDirection } : null);
/**
 * Text with a direction of its own: a string that is mostly Hebrew runs right to left and is right-aligned, any other stays left to right
 * (see dirStyle). `text` is the string to judge (default: the children); `fallback` decides for text with no letters in it.
 */
export function DText({ text, fallback = false, style, children, ...rest }) {
  const d = dirStyle(text !== undefined ? text : typeof children === 'string' ? children : '', fallback);
  return <Text {...rest} {...webDir(d)} style={[style, d]}>{children}</Text>;
}

const BULLET = /^[•●▪]\s*(.*)$/;
/**
 * Plain sheet text. "\n" starts a new line, a line that starts with "• " is a bullet. Every line has its own direction: a line that is
 * mostly Hebrew runs right to left and is right-aligned, an English line in the same sheet stays left-aligned. `rtl` (the sheet's own
 * flag) only decides for lines that have no letters in them at all.
 */
export function Para({ text, size = 16, color = T.ink, rtl = false, gap = 8, style, weight }) {
  const lines = String(text || '').split('\n');
  const lh = Math.round(size * 1.5);
  return (
    <View style={style}>
      {lines.map((raw, i) => {
        const t = raw.trim();
        if (!t) return <View key={i} style={{ height: 4 }} />;
        const m = t.match(BULLET);
        const body = m ? m[1] : t;
        const d = dirStyle(body, rtl);
        const line = <DText selectable text={body} fallback={rtl} style={[{ fontSize: size, lineHeight: lh, color }, weight && { fontWeight: weight }, m && { flex: 1 }]}>{body}</DText>;
        return m
          ? <View key={i} style={{ flexDirection: d.writingDirection === 'rtl' ? 'row-reverse' : 'row', gap: 10, marginTop: i ? gap / 2 : 0, paddingHorizontal: 2 }}><Text style={{ fontSize: size, lineHeight: lh, color: T.sub }}>•</Text>{line}</View>
          : <View key={i} style={{ marginTop: i ? gap / 2 : 0 }}>{line}</View>;
      })}
    </View>
  );
}

/* ---------- a pop-up ---------- */
/** The white rounded pop-up the app uses (like the "N new" sheet): title, a line under it, content that scrolls, and a row of buttons. */
export function Dialog({ title, sub, onClose, busy, children, actions }) {
  return (
    <Modal visible transparent animationType="fade" onRequestClose={busy ? undefined : onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={d.scrim} onPress={busy ? undefined : onClose}>
          <Pressable style={d.sheet} onPress={() => {}}>
            <Text style={d.title}>{title}</Text>
            {!!sub && <Text style={d.sub}>{sub}</Text>}
            <ScrollView style={d.body} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>{children}</ScrollView>
            {!!actions && <View style={d.actions}>{actions}</View>}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ---------- ask for a sheet ---------- */
const TYPES = [
  { k: 'custom', mi: 'help-circle-outline', title: 'Review questions', sub: 'Questions to test yourself. After each one you see the answer and why.' },
  { k: 'reteach', mi: 'lightbulb-on-outline', title: 'Teach me this', sub: 'Explains the ideas first, then questions to check you got them.' },
  { k: 'teacher', mi: 'calculator-variant-outline', title: 'Practice problems', sub: 'More problems like the ones from class. Best for math.' },
];
const COUNTS = [10, 20, 30, 50];

/**
 * "Review sheet" / "New sheet": which kind of sheet, how many questions and (optionally) what to focus on. Sends the request to the PC
 * (engine.requestStudy). `course` is fixed when it comes from a post; the New sheet button passes `courses` to choose from.
 */
export function RequestSheet({ course: fixed, courses = [], item, onClose }) {
  const e = useContext(AppCtx);
  const now = useNow(15000);
  const c = connInfo(e, now);
  const [course, setCourse] = useState(fixed || courses[0] || '');
  const [kind, setKind] = useState('custom');
  const [n, setN] = useState(20);
  const [note, setNote] = useState('');
  const pick = (k) => { setKind(k); setN(k === 'teacher' ? 10 : 20); }; // practice problems start at 10
  const send = () => {
    const r = e.requestStudy({ course, kind, n, item: item ? item.id : '', note });
    if (r === 'queued') { e.notify('Asked your PC. Your sheet shows up under Study in about a minute.'); onClose(); }
    else if (r === 'duplicate') e.notify('Already asked: your PC is writing that sheet.');
    else e.notify('Choose a class first.');
  };
  return (
    <Dialog title={item ? 'Review sheet' : 'New study sheet'} sub={item ? item.title : 'Your PC writes it from what your class posted.'} onClose={onClose}
      actions={<><Btn kind="ghost" label="Cancel" onPress={onClose} style={d.act} /><Btn mi="book-open-page-variant-outline" label="Make the sheet" disabled={!course} onPress={send} style={d.act} /></>}>
      {!fixed && (<>
        <Text style={d.lbl}>Class</Text>
        <Dropdown value={course} onChange={setCourse} options={courses.map((x) => [x, niceCourse(x)])} />
      </>)}
      {!!fixed && !item && <Text style={d.fine}>{niceCourse(fixed)}</Text>}
      <Text style={d.lbl}>What kind of sheet?</Text>
      <View style={{ gap: 8 }}>
        {TYPES.map((t) => {
          const on = kind === t.k;
          return (
            <Pressable key={t.k} onPress={() => pick(t.k)} accessibilityRole="radio" accessibilityState={{ selected: on }} style={({ pressed }) => [d.type, on && d.typeOn, pressed && { opacity: 0.8 }]}>
              <MIcon n={t.mi} s={24} c={on ? T.brandOn : T.sub} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[d.typeTitle, on && { color: T.brandOn }]}>{t.title}</Text>
                <Text style={d.typeSub}>{t.sub}</Text>
              </View>
              <MIcon n={on ? 'radiobox-marked' : 'radiobox-blank'} s={22} c={on ? T.brand : T.faint} />
            </Pressable>
          );
        })}
      </View>
      <Text style={d.lbl}>How many questions?</Text>
      <View style={d.wrap}>{COUNTS.map((k) => <Chip key={k} label={String(k)} on={n === k} onPress={() => setN(k)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}</View>
      <Text style={d.lbl}>Anything to focus on? (optional)</Text>
      <TextInput value={note} onChangeText={setNote} multiline placeholder="e.g. focus on osmosis" placeholderTextColor={T.faint} style={d.field} maxLength={400} />
      <Text style={d.fine}>Your PC writes it, about a minute. It shows up in the Study tab.</Text>
      {!e.canSend && <Text style={[d.fine, { color: T.amber, fontWeight: '500' }]}>It goes out as soon as you are connected.</Text>}
      {e.canSend && c.pcKnown && !c.pcOnline && <Text style={[d.fine, { color: T.amber, fontWeight: '500' }]}>Your PC looks off: the sheet is made once it is back on.</Text>}
    </Dialog>
  );
}

/* ---------- on a post's page ---------- */
/**
 * "Study this": the Review sheet button for a post (onAsk opens the RequestSheet, which the page itself holds), the sheets already made
 * from it (tap to open) and, while one is being made, how far it is. The post's own page shows it under the attachments.
 */
export function StudyStrip({ item, onAsk }) {
  const e = useContext(AppCtx);
  const prog = useProg();
  const now = useNow(15000);
  const tone = classTone(item.course);
  const sheets = useMemo(() => (e.study || []).filter((s) => {
    if (s.id.endsWith('-' + item.id)) return true;
    const r = parseSheet(s);
    return r.ok && r.sheet.sources.some((x) => x.id === item.id);
  }).slice(0, 3), [e.study, item.id]);
  const waiting = Object.values(e.studyReq || {}).find((q) => q.item === item.id && now - q.at < STUDY_KEEP && !studyArrived(q, e.study || []));
  const view = waiting ? studyView(e, waiting, now) : null;
  const busy = !!waiting && !view.late;
  return (
    <View style={d.strip}>
      <View style={d.stripHead}>
        <View style={[d.stripIcon, { backgroundColor: tone.bg }]}><MIcon n="book-open-page-variant-outline" s={22} c={tone.fg} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={d.stripTitle}>Study this</Text>
          <Text style={d.stripSub}>{view ? view.line : 'Your PC makes a review sheet from this post: questions with answers, and the teaching if you need it.'}</Text>
        </View>
      </View>
      <Btn mi="book-open-page-variant-outline" kind={sheets.length ? 'outline' : 'primary'} label={busy ? 'Making your sheet…' : 'Review sheet'} loading={busy} onPress={onAsk} style={d.big} />
      {sheets.map((s) => {
        const r = parseSheet(s);
        const st = r.ok ? sheetStats(r.sheet, progOf(prog, s)) : null;
        return (
          <Pressable key={s.id} onPress={() => e.openSheet(s.id)} style={({ pressed }) => [d.stripRow, pressed && { backgroundColor: T.tonal2 }]} accessibilityRole="button" accessibilityLabel={`Open ${s.title}`}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={d.stripRowTitle} numberOfLines={2}>{r.ok ? r.sheet.title : s.title}</Text>
              <Text style={d.stripRowSub}>{st ? (st.answered ? `${st.got} of ${st.total} got it` : `${st.total} questions · not started`) : 'This sheet could not be read'}</Text>
            </View>
            <MIcon n="chevron-right" s={22} c={T.faint} />
          </Pressable>
        );
      })}
    </View>
  );
}

const d = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.32)', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: '#fff', borderRadius: 28, padding: 24, maxWidth: 540, width: '100%', alignSelf: 'center', maxHeight: '100%' },
  title: { fontSize: 24, fontWeight: '400', color: T.ink, lineHeight: 32 },
  sub: { fontSize: 14, color: T.sub, marginTop: 4, lineHeight: 20 },
  body: { marginTop: 4, flexGrow: 0 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8, marginTop: 16 },
  act: { height: 44, borderRadius: 22 },
  lbl: { fontSize: 14, fontWeight: '500', color: T.sub, marginTop: 20, marginBottom: 8 },
  fine: { fontSize: 13, color: T.sub, lineHeight: 18, marginTop: 14 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  type: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14, minHeight: 64, borderRadius: 12, borderWidth: 1, borderColor: T.line, backgroundColor: '#fff' },
  typeOn: { backgroundColor: T.brandSoft, borderColor: T.brandSoft },
  typeTitle: { fontSize: 15, fontWeight: '500', color: T.ink },
  typeSub: { fontSize: 12.5, color: T.sub, marginTop: 1, lineHeight: 17 },
  field: { minHeight: 76, maxHeight: 140, borderRadius: 8, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, lineHeight: 22, color: T.ink, fontFamily: 'GoogleSans_400Regular', textAlignVertical: 'top', outlineStyle: 'none' },
  strip: { marginTop: 20, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: T.line, backgroundColor: '#fff', gap: 12 },
  stripHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stripIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  stripTitle: { fontSize: 16, fontWeight: '500', color: T.ink },
  stripSub: { fontSize: 13, color: T.sub, marginTop: 2, lineHeight: 18 },
  big: { height: 48, borderRadius: 24, alignSelf: 'flex-start' },
  stripRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: T.tonal },
  stripRowTitle: { fontSize: 14, fontWeight: '500', color: T.ink, lineHeight: 20 },
  stripRowSub: { fontSize: 12, color: T.sub, marginTop: 1 },
});

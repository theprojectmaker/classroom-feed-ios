// Pieces of the Study feature that more than one screen uses: a pop-up shell, sheet text (bullets; each Hebrew line runs right to left),
// the "Review sheet" request pop-up, and the "Study this" strip on a post's page.
import React, { useContext, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { AppCtx } from './ctx';
import { T, classTone } from './theme';
import { Btn, Chip, Dropdown, MIcon, Text, niceCourse, useNow } from './ui';
import { comicFamily, useComicFont } from './fonts';
import { FigureCard } from './figure';
import { figHasGrid } from './figlayout';
import { connInfo, studyView } from './conn';
import { STUDY_KEEP, dirStyle, parseSheet, progOf, sheetFont, sheetStats, studyArrived, useProg } from './study';

/* ---------- the look of a sheet ---------- */
/**
 * A math sheet looks like the teacher's worksheets: Comic Sans (here Comic Relief, which has the same letter widths) for the questions, the
 * answers and the teaching, on "paper". Every other sheet keeps the app's own Google Sans. The sheet screens put the look in this context and
 * DText / Para (so all the sheet's own text) pick it up; the app's labels and buttons stay Google Sans.
 */
export const LookCtx = React.createContext({ comic: false });
/** { comic } for a sheet: comic once the font is really loaded (until then the sheet is drawn in Google Sans, never in a fallback). */
export function useLook(sheet) {
  const ready = useComicFont();
  const want = sheetFont(sheet) === 'comic';
  return useMemo(() => ({ comic: want && ready, want }), [want, ready]);
}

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
export function DText({ text, fallback = false, style, children, comic, ...rest }) {
  const d = dirStyle(text !== undefined ? text : typeof children === 'string' ? children : '', fallback);
  const look = useContext(LookCtx);
  const hebrew = d.writingDirection === 'rtl'; // Comic Relief has no Hebrew letters: Hebrew text keeps the app's own font
  const useComic = (comic !== undefined ? comic : look.comic) && !hebrew;
  const fam = useComic ? { fontFamily: comicFamily((StyleSheet.flatten(style) || {}).fontWeight) } : null;
  return <Text {...rest} {...webDir(d)} style={[style, d, fam]}>{children}</Text>;
}

/** The "Formulas to know" box: a quick reference of the formulas and rules the sheet uses (sheet.formulas = [{ n: name, f: formula }]). */
export function FormulaBox({ formulas, title = 'Formulas to know', style }) {
  if (!formulas || !formulas.length) return null;
  return (
    <View style={[fb.box, style]}>
      <View style={fb.head}><MIcon n="function-variant" s={22} c={T.brandOn} /><Text style={fb.title}>{title}</Text></View>
      {formulas.map((x, i) => (
        <View key={i} style={[fb.row, i > 0 && fb.rowLine]}>
          {!!x.n && <DText style={fb.name}>{x.n}</DText>}
          {!!x.f && <DText selectable style={fb.formula}>{x.f}</DText>}
        </View>
      ))}
    </View>
  );
}

/** One multiple-choice answer (or True / False): a tall pill that turns green or red once the question is answered. */
export function Choice({ letter, text, state, rtl, onPress, disabled }) {
  const ok = state === 'right', bad = state === 'wrong', picked = state === 'picked';
  const back = ok ? T.greenSoft : bad ? T.redSoft : picked ? T.brandSoft : '#fff';
  const edge = ok ? T.greenFill : bad ? T.red : picked ? T.brand : '#747775';
  const hebrew = dirStyle(text, rtl).writingDirection === 'rtl'; // a Hebrew answer: the letter sits on the right, next to the text
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${letter}. ${text}`} accessibilityState={{ selected: ok || bad || picked, disabled }}
      style={({ pressed }) => [ch.choice, hebrew && { flexDirection: 'row-reverse' }, { backgroundColor: back, borderColor: edge }, (ok || bad || picked) && { borderWidth: 2 }, state === 'dim' && { opacity: 0.5 }, pressed && !disabled && { backgroundColor: T.tonal }]}>
      <View style={[ch.letter, { backgroundColor: ok ? T.greenFill : bad ? T.red : picked ? T.brand : T.tonal2 }]}>
        {ok ? <MIcon n="check" s={18} c="#fff" /> : bad ? <MIcon n="close" s={18} c="#fff" /> : <Text style={[ch.letterTxt, picked && { color: '#fff' }]}>{letter}</Text>}
      </View>
      <DText selectable={false} text={text} fallback={rtl} style={[ch.choiceTxt, { flex: 1 }, ok && { color: T.green, fontWeight: '500' }, bad && { color: T.red }]}>{text}</DText>
    </Pressable>
  );
}

/**
 * A question's figure (or its answer figure) at a sensible size: `width` is the room there is. On a math sheet it sits on graph paper.
 * Nothing is drawn when there is no figure, so every call site can just pass q.fig.
 */
export function QFig({ fig, width, comic, style, max = 400 }) {
  if (!fig) return null;
  const w = Math.max(120, Math.min(Math.round(width), max));
  return <FigureCard fig={fig} width={w} font={comic ? 'comic' : ''} paper={!!comic && !figHasGrid(fig)} style={style} />; // a graph draws its own grid: no paper behind that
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

/* ---------- questions with parts, and extended responses ---------- */
/** The parts of a multi-part question under its stem: (a) text, (b) text … each with its own picture when it has one. */
export function QParts({ parts, rtl = false, size = 17, figW = 300, comic }) {
  if (!parts || !parts.length) return null;
  const lh = Math.round(size * 1.5);
  return (
    <View style={pt.list}>
      {parts.map((p, i) => (
        <View key={i} style={[pt.row, dirStyle(p.q, rtl).writingDirection === 'rtl' && { flexDirection: 'row-reverse' }]}>
          <Text style={[pt.lab, { fontSize: size, lineHeight: lh }]}>({p.l})</Text>
          <View style={{ flex: 1, minWidth: 0 }}>
            <DText selectable fallback={rtl} style={{ fontSize: size, lineHeight: lh, color: T.ink }}>{p.q}</DText>
            {!!p.fig && <View style={{ marginTop: 10 }}><QFig fig={p.fig} width={figW} comic={comic} /></View>}
          </View>
        </View>
      ))}
    </View>
  );
}
/**
 * What the answer reveal of a multi-part or extended-response question holds (the screens put it inside their own answer box). Parts: each part's answer and worked
 * solution, then the result and the approach of the whole question. Extended response: the model answer, then the scoring guide (what a full-mark answer contains).
 */
export function AnswerBody({ q, size = 16, rtl = false, figW = 300, comic }) {
  const small = Math.max(13, size - 2);
  if (q.type === 'extended') {
    return (
      <View>
        <Text style={pt.ansL}>Model answer</Text>
        <Para text={q.a || 'No model answer on this sheet.'} size={size} rtl={rtl} />
        {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={figW} comic={comic} /></View>}
        {!!q.why && (<><Text style={[pt.ansL, { marginTop: 14 }]}>Scoring guide</Text><Para text={q.why} size={small} color={T.sub} rtl={rtl} /></>)}
      </View>
    );
  }
  return (
    <View>
      {(q.parts || []).map((p, i) => (
        <View key={i} style={i ? pt.ansPart : null}>
          <Text style={pt.ansL}>({p.l}) Answer</Text>
          <Para text={p.a || 'No model answer for this part.'} size={size} rtl={rtl} />
          {!!p.afig && <View style={{ marginTop: 10 }}><QFig fig={p.afig} width={figW} comic={comic} /></View>}
          {!!p.why && (<><Text style={[pt.ansL, { marginTop: 10 }]}>Worked solution</Text><Para text={p.why} size={small} color={T.sub} rtl={rtl} /></>)}
        </View>
      ))}
      {(!!q.a || !!q.why) && (
        <View style={pt.ansPart}>
          {!!q.a && (<><Text style={pt.ansL}>Result</Text><Para text={q.a} size={size} rtl={rtl} /></>)}
          {!!q.why && (<><Text style={[pt.ansL, !!q.a && { marginTop: 10 }]}>Approach</Text><Para text={q.why} size={small} color={T.sub} rtl={rtl} /></>)}
        </View>
      )}
      {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={figW} comic={comic} /></View>}
    </View>
  );
}
/** True for the two kinds of question that are never marked for you: the reveal is AnswerBody and you say how it went. */
export const isBigQuestion = (q) => !!q && (q.type === 'parts' || q.type === 'extended');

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
const pt = StyleSheet.create({
  list: { marginTop: 14, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  lab: { fontWeight: '500', color: T.sub, minWidth: 26 },
  ansPart: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#FFFFFF99' },
  ansL: { fontSize: 12, fontWeight: '700', color: T.sub, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4 },
});
const ch = StyleSheet.create({
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 56, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1 },
  letter: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  letterTxt: { fontSize: 14, fontWeight: '500', color: T.sub },
  choiceTxt: { fontSize: 17, lineHeight: 24, color: T.ink },
});
const fb = StyleSheet.create({
  box: { backgroundColor: T.brandSoft, borderRadius: 20, padding: 18, marginTop: 16 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 },
  title: { fontSize: 18, color: T.brandOn },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 12, rowGap: 2, paddingVertical: 9 },
  rowLine: { borderTopWidth: 1, borderTopColor: '#FFFFFF99' },
  name: { fontSize: 15, fontWeight: '700', color: T.brandOn, minWidth: 110 },
  formula: { flex: 1, minWidth: 180, fontSize: 18, lineHeight: 26, color: T.ink },
});

// "Study", right under the files of an assignment page: a row of outlined buttons (Study guide, Worksheet like this, Review questions, Practice problems for
// math, Flashcards when a sheet has key terms), each with where it stands (not made yet / writing, about N minutes / ready: tap to open), the sheets already
// made from this assignment underneath, and a way to pick ONE file as the source. Plain words, hairlines, no tints: the look of the real Classroom app.
import React, { useContext, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { AppCtx } from '../ctx';
import { T } from '../theme';
import { Btn, Chip, IconBtn, Text, useNow } from '../ui';
import { Dialog, afterMenu } from '../studyui';
import { Indeterminate, PillBtn, SectionHead, TextBtn, ThinProgress } from '../cleanui';
import { LEVELS, REQ_WORD, STUDY_KEEP, kindLabel, pdfOf, progOf, sheetStats, sheetsFor, studyArrived, studyEta, studyWait, useProg } from '../study';
import { FlashcardsModal, keyTerms } from './Flashcards';
import { sendFileToQuill } from '../quill';

const MATH = /geometry|algebra|calculus|trigonometry|\bmath/i;
const TOOLS = [
  { k: 'guide', label: 'Study guide', kinds: ['guide'] },
  { k: 'worksheet', label: 'Worksheet like this', kinds: ['worksheet'] },
  { k: 'custom', label: 'Review questions', kinds: ['custom', 'review', 'notes'] },
  { k: 'teacher', label: 'Practice problems', kinds: ['teacher', 'math'], math: true },
  { k: 'cards', label: 'Flashcards', cards: true },
];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** One sheet that was made from this assignment: title, what it is and how far you are, a thin progress line. */
function MadeRow({ m, last, prog }) {
  const e = useContext(AppCtx);
  const st = sheetStats(m.sheet, progOf(prog, m.item));
  const pdf = pdfOf(m.item);
  const done = st.answered > 0 && st.got === st.total;
  const meta = [kindLabel(m.sheet.kind), m.sheet.questions.length ? plural(m.sheet.questions.length, 'question') : '', st.answered ? `${st.got} of ${st.total} right` : m.sheet.questions.length ? 'not started' : ''].filter(Boolean).join(' · ');
  const menu = () => e.openMenu([
    { label: 'Open', mi: 'open-in-new', onPress: () => e.openSheet(m.item.id) },
    ...(pdf ? [{ label: 'Open the PDF', mi: 'file-pdf-box', onPress: () => afterMenu(() => e.openPreview(pdf, m.item.files)) }, { label: 'Send to Quill', mi: 'notebook-edit-outline', onPress: () => afterMenu(() => sendFileToQuill(e, pdf)) }] : []),
  ]);
  return (
    <View style={[s.made, !last && s.hair]}>
      <Pressable onPress={() => e.openSheet(m.item.id)} accessibilityRole="button" accessibilityLabel={`${m.sheet.title}. ${meta}`} style={({ pressed }) => [s.madeMain, pressed && { backgroundColor: '#1F1F1F0A' }]}>
        <Text style={s.madeTitle} numberOfLines={2}>{m.sheet.title}</Text>
        <Text style={s.madeMeta} numberOfLines={1}>{meta}</Text>
        {st.answered > 0 && <ThinProgress value={st.got / st.total} color={done ? T.greenFill : T.brand} style={{ marginTop: 8, maxWidth: 260 }} />}
      </Pressable>
      <IconBtn mi="dots-vertical" size={22} onPress={menu} />
    </View>
  );
}

/** The few choices for a worksheet: how hard, how many problems, and whether the answer key is printed. */
function WorksheetDialog({ source, onClose, onMake }) {
  const [level, setLevel] = useState('same');
  const [n, setN] = useState(15);
  const [key, setKey] = useState(true);
  return (
    <Dialog title="Worksheet like this" sub={`The same sections and kinds of questions as ${source}, with new numbers and wording.`} onClose={onClose}
      actions={<><Btn kind="ghost" label="Cancel" onPress={onClose} style={s.act} /><Btn label="Make the worksheet" onPress={() => onMake({ level, n, answers: key })} style={s.act} /></>}>
      <Text style={s.lbl}>Level</Text>
      <View style={s.chips}>{LEVELS.map((l) => <Chip key={l} label={l.charAt(0).toUpperCase() + l.slice(1)} on={level === l} onPress={() => setLevel(l)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}</View>
      <Text style={s.lbl}>Problems</Text>
      <View style={s.chips}>{[10, 15, 20, 30].map((k) => <Chip key={k} label={String(k)} on={n === k} onPress={() => setN(k)} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}</View>
      <View style={s.switchRow}>
        <View style={{ flex: 1 }}><Text style={s.switchTitle}>Answer key</Text><Text style={s.switchSub}>Printed on its own pages at the end of the PDF.</Text></View>
        <Switch value={key} onValueChange={setKey} trackColor={{ true: T.brand, false: '#C4C7C5' }} thumbColor="#fff" accessibilityLabel="Include the answer key" />
      </View>
    </Dialog>
  );
}

/**
 * item = the assignment, files = its readable attachments, picked = the file chosen as the source (or null = all of them), onPick(id | null).
 */
export function ItemStudy({ item, files, picked, onPick, flush }) {
  const e = useContext(AppCtx);
  const prog = useProg();
  const now = useNow(15000);
  const [wsOpen, setWsOpen] = useState(false);
  const [deck, setDeck] = useState(false);
  const math = MATH.test(item.course || '');
  const made = useMemo(() => sheetsFor(e.study, item), [e.study, item.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const pend = useMemo(() => Object.values(e.studyReq || {}).filter((q) => q.item === item.id && !q.scope && now - q.at < STUDY_KEEP && !studyArrived(q, e.study || [])), [e.studyReq, e.study, item.id, now]);
  const terms = useMemo(() => {
    const out = [], seen = new Set();
    for (const m of made) for (const t of keyTerms(m.sheet)) { const k = t.term.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push({ ...t, from: m.sheet.title }); } }
    return out;
  }, [made]);
  const pf = picked ? files.find((f) => f.id === picked) : null;
  const src = pf ? pf.name : files.length > 1 ? `all ${files.length} files` : files.length === 1 ? files[0].name : 'the instructions';
  const tools = TOOLS.filter((t) => (!t.math || math) && (!t.cards || terms.length >= 3));

  const statusOf = (t) => {
    const q = pend.find((x) => x.kind === t.k);
    if (q) return now - q.at > studyWait(q) ? { s: 'pending', text: 'Still working: check back soon' } : { s: 'pending', text: `Writing · ${studyEta('', 1, q.kind)}` };
    if (t.cards) return { s: 'ready', text: `${terms.length} terms` };
    const m = made.filter((x) => t.kinds.includes(x.sheet.kind));
    if (m.length) return { s: 'ready', text: m.length > 1 ? `${m.length} made · opens the latest` : 'Ready' };
    return { s: 'none', text: 'Not made yet' };
  };
  const ask = (kind, extra = {}) => {
    const r = e.requestStudy({ course: item.course, kind, n: kind === 'teacher' ? 10 : kind === 'guide' ? 10 : 20, item: item.id, files: picked ? [picked] : [], ...extra });
    e.notify(r === 'duplicate' ? 'Already asked: it is being written.' : r === 'queued' ? `Asked for a ${REQ_WORD[kind] || 'sheet'}. It takes ${studyEta('', 1, kind)}.` : 'Could not ask for that.');
  };
  const press = (t) => {
    if (t.cards) { setDeck(true); return; }
    const st = statusOf(t);
    if (st.s === 'ready') { e.openSheet(made.filter((x) => t.kinds.includes(x.sheet.kind))[0].item.id); return; }
    if (st.s === 'pending') { e.notify('Still being written. It shows up here when it is ready.'); return; }
    if (t.k === 'worksheet') { setWsOpen(true); return; }
    ask(t.k);
  };

  return (
    <View>
      <SectionHead title="Study" style={flush ? { marginTop: 4 } : undefined} />
      <Text style={s.from}>
        From {src}.{pf ? <Text style={s.link} onPress={() => onPick(null)} accessibilityRole="link">{'  '}Use all files</Text> : null}
      </Text>
      <View style={s.tools}>
        {tools.map((t) => {
          const st = statusOf(t);
          return (
            <View key={t.k} style={s.tool}>
              <PillBtn label={t.label} a11y={`${t.label}. ${st.text}`} onPress={() => press(t)} />
              <Text style={[s.state, st.s === 'ready' && { color: T.green }]} numberOfLines={2}>{st.text}</Text>
              {st.s === 'pending' && <Indeterminate style={{ marginTop: 6, width: 150 }} />}
            </View>
          );
        })}
      </View>
      <TextBtn label="More options" onPress={() => (e.openBuilder ? e.openBuilder({ course: item.course, items: [item.id] }) : e.notify('Open Study from the menu to choose more options.'))} style={{ alignSelf: 'flex-start', marginLeft: -12, marginTop: 4 }} />

      {made.length > 0 && (
        <View style={{ marginTop: 18 }}>
          <Text style={s.subhead}>Made from this assignment</Text>
          {made.map((m, k) => <MadeRow key={m.item.id} m={m} last={k === made.length - 1} prog={prog} />)}
        </View>
      )}

      {wsOpen && <WorksheetDialog source={src} onClose={() => setWsOpen(false)} onMake={(o) => { setWsOpen(false); ask('worksheet', o); }} />}
      {deck && <FlashcardsModal terms={terms} title="Flashcards" onClose={() => setDeck(false)} />}
    </View>
  );
}

const s = StyleSheet.create({
  from: { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 10 },
  link: { color: T.brand, fontWeight: '500' },
  tools: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 14, marginTop: 14 },
  tool: { alignItems: 'flex-start', maxWidth: 200 },
  state: { fontSize: 12.5, lineHeight: 17, color: T.sub, marginTop: 6, marginLeft: 4 },
  subhead: { fontSize: 14, fontWeight: '500', color: T.sub, marginBottom: 2 },
  made: { flexDirection: 'row', alignItems: 'center' },
  hair: { borderBottomWidth: 1, borderBottomColor: T.line },
  madeMain: { flex: 1, minWidth: 0, paddingVertical: 12, paddingRight: 8 },
  madeTitle: { fontSize: 15, lineHeight: 21, fontWeight: '500', color: T.ink },
  madeMeta: { fontSize: 13, lineHeight: 18, color: T.sub, marginTop: 2 },
  act: { height: 44, borderRadius: 22 },
  lbl: { fontSize: 14, fontWeight: '500', color: T.sub, marginTop: 18, marginBottom: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 22 },
  switchTitle: { fontSize: 15, fontWeight: '500', color: T.ink },
  switchSub: { fontSize: 13, color: T.sub, marginTop: 1 },
});

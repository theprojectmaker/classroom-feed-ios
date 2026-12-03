// "Redo what you missed": every question you got wrong on any of a class's sheets, in one deck. Get one right and it is marked right on its own sheet,
// so it leaves the deck for good; get it wrong and it stays for next time. Multiple choice and True / False are marked for you, the written kinds
// show the answer and you say how it went (as in Practice).
import React, { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T, classTone } from '../theme';
import { Btn, IconBtn, MIcon, Progress, Text, niceCourse } from '../ui';
import { useComicFont } from '../fonts';
import { AnswerBody, Choice, DText, LookCtx, Para, QFig, QParts, isBigQuestion, tick } from '../studyui';
import { TYPE_LABEL, answerOf, parseSheet, progOf, setSheetProg, sheetFont, useProg } from '../study';

const BIG = { height: 48, borderRadius: 24 };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Every question marked wrong (got[n] === 0) on a class's sheets (all classes when `course` is empty), newest sheet first: [{ item, sheet, q }]. */
export function collectMisses(study, prog, course) {
  const out = [];
  for (const item of study || []) {
    if (course && niceCourse(item.course) !== niceCourse(course)) continue;
    const r = parseSheet(item);
    if (!r.ok) continue;
    const p = progOf(prog, item);
    for (const q of r.sheet.questions) if (p.got[q.n] === 0) out.push({ item, sheet: r.sheet, q });
  }
  return out;
}

/** The deck itself. `cards` is a snapshot taken when it was opened, so a question you fix does not vanish from under you mid-round. */
function Deck({ cards, onClose }) {
  const comicReady = useComicFont();
  const [deck, setDeck] = useState(cards);
  const [idx, setIdx] = useState(0);
  const [pick, setPick] = useState(null);       // the choice tapped on a multiple-choice / true-false card
  const [shown, setShown] = useState(false);    // the answer of a written card is up
  const [verdict, setVerdict] = useState(null); // true / false once this card is marked
  const [fixed, setFixed] = useState([]);
  const [still, setStill] = useState([]);
  const [width, setWidth] = useState(600);

  const done = idx >= deck.length;
  const card = done ? null : deck[idx];
  const look = useMemo(() => ({ comic: !!card && sheetFont(card.sheet) === 'comic' && comicReady }), [card, comicReady]);

  const finish = (ok) => {
    const c = deck[idx];
    tick(ok ? 'ok' : 'bad');
    if (ok) { setSheetProg(c.item, (cur) => ({ got: { ...cur.got, [c.q.n]: 1 } })); setFixed((f) => [...f, c]); } else setStill((s2) => [...s2, c]);
    setVerdict(ok);
  };
  const next = () => { setIdx((i) => i + 1); setPick(null); setShown(false); setVerdict(null); };
  const again = () => { setDeck(still); setIdx(0); setFixed([]); setStill([]); setPick(null); setShown(false); setVerdict(null); };

  if (done) {
    return (
      <ScrollView contentContainerStyle={s.page}>
        <View style={s.wrap}>
          <View style={s.score}>
            <Text style={[s.scoreBig, { color: still.length ? T.amber : T.green }]}>{fixed.length} of {deck.length}</Text>
            <Text style={s.scoreSub}>fixed this round</Text>
            <Text style={s.scoreMsg}>{!still.length ? 'Every miss is fixed. Nice work.' : `${plural(still.length, 'question')} still ${still.length === 1 ? 'needs' : 'need'} another go. They stay in your misses for next time.`}</Text>
          </View>
          <View style={s.btnRow}>
            {still.length > 0 && <Btn mi="restart" label={`Redo the ${still.length === 1 ? 'one' : still.length} I still miss`} onPress={again} style={BIG} />}
            <Btn kind={still.length ? 'outline' : 'primary'} label="Done" onPress={onClose} style={BIG} />
          </View>
        </View>
      </ScrollView>
    );
  }

  const { q, sheet, item } = card;
  const ans = answerOf(q), auto = ans && (q.type === 'mc' || q.type === 'tf');
  const rtl = sheet.rtl;
  const tone = classTone(item.course);
  const marked = verdict !== null;
  const stateOf = (value, isRight) => (marked ? (isRight ? 'right' : value === pick ? 'wrong' : 'dim') : 'idle');
  const choose = (value) => { setPick(value); finish(value === (ans.kind === 'mc' ? ans.index : ans.value)); };
  const figW = Math.max(160, Math.min(width - 72, 420));
  return (
    <LookCtx.Provider value={look}>
      <ScrollView contentContainerStyle={s.page} keyboardShouldPersistTaps="handled" onLayout={(ev) => setWidth(ev.nativeEvent.layout.width)}>
        <View style={s.wrap}>
          <View style={s.top}>
            <Text style={s.count}>Question {idx + 1} of {deck.length}</Text>
            <Text style={s.fixedTxt}>{fixed.length} fixed</Text>
          </View>
          <Progress value={idx / deck.length} style={{ marginTop: 8, backgroundColor: T.tonal2 }} />
          <View style={[s.from, { backgroundColor: tone.bg }]}>
            <MIcon n="history" s={18} c={tone.fg} />
            <Text style={[s.fromTxt, { color: tone.fg }]} numberOfLines={2}>{niceCourse(item.course)} · {sheet.title}</Text>
          </View>
          <View style={[s.qCard, look.comic && s.qPaper]}>
            <View style={s.qMeta}>
              <Text style={s.qType}>{TYPE_LABEL[q.type] || 'Question'}</Text>
              {!!q.topic && <DText style={s.qTopic} numberOfLines={1}>{q.topic}</DText>}
            </View>
            <DText selectable fallback={rtl} style={[s.qText, look.comic && { fontSize: 20, lineHeight: 31 }]}>{q.q}</DText>
            {!!q.fig && <View style={{ marginTop: 14 }}><QFig fig={q.fig} width={figW} comic={look.comic} /></View>}
            {q.type === 'parts' && <QParts parts={q.parts} rtl={rtl} size={look.comic ? 18 : 17} figW={figW} comic={look.comic} />}
            {q.type === 'mc' && (
              <View style={{ gap: 10, marginTop: 18 }}>
                {q.choices.map((c, i) => <Choice key={i} letter={String.fromCharCode(65 + i)} text={c} rtl={rtl} state={stateOf(i, !!ans && ans.kind === 'mc' && i === ans.index)} disabled={marked || !auto} onPress={() => choose(i)} />)}
              </View>
            )}
            {q.type === 'tf' && (
              <View style={s.tfRow}>
                {[true, false].map((v) => <View key={String(v)} style={{ flex: 1 }}><Choice letter={v ? 'T' : 'F'} text={v ? 'True' : 'False'} state={stateOf(v, !!ans && ans.kind === 'tf' && ans.value === v)} disabled={marked || !auto} onPress={() => choose(v)} /></View>)}
              </View>
            )}
            {!auto && !shown && <Btn mi="eye-outline" label="Show answer" onPress={() => { tick('tap'); setShown(true); }} style={[BIG, { marginTop: 18 }]} />}
            {(shown || marked) && (
              <View style={[s.ans, marked && auto && (verdict ? s.ansOk : s.ansBad)]}>
                {marked && auto && <View style={s.verdict}><MIcon n={verdict ? 'check-circle' : 'close-circle'} s={22} c={verdict ? T.green : T.red} /><Text style={[s.verdictTxt, { color: verdict ? T.green : T.red }]}>{verdict ? 'Fixed: you know it now' : 'Not yet'}</Text></View>}
                {isBigQuestion(q) ? <AnswerBody q={q} size={17} rtl={rtl} figW={figW} comic={look.comic} /> : (<>
                  <Text style={s.ansL}>Answer</Text>
                  <Para text={q.a || 'No model answer on this sheet.'} size={17} rtl={rtl} />
                  {!!q.afig && <View style={{ marginTop: 12 }}><QFig fig={q.afig} width={figW} comic={look.comic} /></View>}
                  {!!q.why && (<><Text style={[s.ansL, { marginTop: 14 }]}>Why</Text><Para text={q.why} size={15} color={T.sub} /></>)}
                </>)}
              </View>
            )}
          </View>
          {marked && <Btn label={idx + 1 >= deck.length ? 'See how it went' : 'Next question'} iconRight="arrow-forward" onPress={next} style={[BIG, { marginTop: 18 }]} />}
          {shown && !marked && !auto && (
            <View style={s.btnRow}>
              <Btn kind="gray" mi="close" label="Still missed" onPress={() => { finish(false); next(); }} style={[BIG, { flex: 1 }]} />
              <Btn kind="green" mi="check" label="I know it now" onPress={() => { finish(true); next(); }} style={[BIG, { flex: 1 }]} />
            </View>
          )}
        </View>
      </ScrollView>
    </LookCtx.Provider>
  );
}

/** The deck in a full-screen pop-up. The cards are collected once, when it opens. */
export function MissesModal({ study, course, onClose }) {
  const prog = useProg();
  const insets = useSafeAreaInsets();
  const cards = useMemo(() => collectMisses(study, prog, course), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: Math.max(insets.top, Platform.OS === 'ios' ? 12 : 0) }}>
        <View style={s.bar}>
          <IconBtn mi="close" onPress={onClose} color={T.ink} />
          <Text style={s.barTitle}>Redo what you missed</Text>
        </View>
        {cards.length ? <Deck cards={cards} onClose={onClose} /> : (
          <View style={s.empty}><MIcon n="check-circle-outline" s={44} c={T.green} /><Text style={s.emptyTxt}>Nothing missed. Questions you get wrong in Practice show up here.</Text><Btn kind="outline" label="Close" onPress={onClose} style={BIG} /></View>
        )}
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4 },
  barTitle: { fontSize: 18, fontWeight: '500', color: T.ink, marginLeft: 4 },
  page: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 60 },
  wrap: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  count: { fontSize: 14, fontWeight: '500', color: T.ink },
  fixedTxt: { fontSize: 13, color: T.green, fontWeight: '500' },
  from: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 14, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, maxWidth: '100%' },
  fromTxt: { flexShrink: 1, fontSize: 13, fontWeight: '500' },
  qCard: { marginTop: 12, backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: T.line, padding: 20 },
  qPaper: { borderColor: '#BFCBE0', borderWidth: 1.5 },
  qMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  qType: { fontSize: 12, fontWeight: '500', color: T.brandOn, backgroundColor: T.brandSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  qTopic: { flex: 1, fontSize: 13, color: T.sub },
  qText: { fontSize: 21, lineHeight: 30, color: T.ink },
  tfRow: { flexDirection: 'row', gap: 12, marginTop: 18 },
  ans: { marginTop: 18, padding: 16, borderRadius: 14, backgroundColor: T.tonal2 },
  ansOk: { backgroundColor: T.greenSoft },
  ansBad: { backgroundColor: T.redSoft },
  ansL: { fontSize: 12, fontWeight: '700', color: T.sub, letterSpacing: 0.4, textTransform: 'uppercase', marginBottom: 4 },
  verdict: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  verdictTxt: { fontSize: 17, fontWeight: '500' },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 18 },
  score: { alignItems: 'center', backgroundColor: T.tonal2, borderRadius: 24, padding: 28, marginTop: 8, gap: 4 },
  scoreBig: { fontSize: 52, lineHeight: 60 },
  scoreSub: { fontSize: 15, color: T.sub },
  scoreMsg: { fontSize: 16, color: T.ink, textAlign: 'center', marginTop: 10, lineHeight: 23 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, padding: 30 },
  emptyTxt: { fontSize: 16, color: T.sub, textAlign: 'center', lineHeight: 23 },
});

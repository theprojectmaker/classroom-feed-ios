// "Take it as a test": the sheet's questions one after another with NO feedback, then everything is marked at the end. Trying to remember an answer
// without seeing it first is the best way to learn it, and this is what a real test feels like. Multiple choice and True / False are marked for you;
// for the written kinds you compare with the model answer and say how you did. Every mark is saved to the sheet's progress straight away, so the
// questions you missed are ready for "Redo the ones I missed" in Practice (and in the misses deck).
import React, { useContext, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { T } from '../theme';
import { Btn, MIcon, Progress, Text } from '../ui';
import { AnswerBody, Choice, DText, LookCtx, Para, QFig, QParts, isBigQuestion, tick, webDir } from '../studyui';
import { TYPE_LABEL, answerOf, dirStyle, setSheetProg } from '../study';

const BIG = { height: 48, borderRadius: 24 };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const auto = (q) => (q.type === 'mc' || q.type === 'tf') && !!answerOf(q);
/** Was this multiple-choice / true-false answer right? (the choice index, or true / false, that was picked; null = not answered) */
const isRight = (q, pick) => { const a = answerOf(q); return !!a && pick != null && pick === (a.kind === 'mc' ? a.index : a.value); };

export function TestRun({ item, sheet, room, onRedo, onDone }) {
  const look = useContext(LookCtx);
  const qs = sheet.questions, total = qs.length, rtl = sheet.rtl;
  const [phase, setPhase] = useState('intro'); // intro | run | review
  const [idx, setIdx] = useState(0);
  const [ans, setAns] = useState({});          // question n -> { pick, text }
  const [marks, setMarks] = useState({});      // question n -> true | false, for the written kinds you marked yourself
  const figW = Math.max(160, Math.min(room - 42, 420));

  const missedNs = useMemo(() => qs.filter((q) => (auto(q) ? !isRight(q, (ans[q.n] || {}).pick) : marks[q.n] !== true)).map((q) => q.n), [qs, ans, marks]);
  const score = total - missedNs.length;

  const start = () => { setPhase('run'); setIdx(0); };
  const finish = () => {
    const got = {};
    for (const q of qs) if (auto(q)) got[q.n] = isRight(q, (ans[q.n] || {}).pick) ? 1 : 0; // the written ones are marked below, by you
    setSheetProg(item, (cur) => ({ got: { ...cur.got, ...got } }));
    setPhase('review');
  };
  const mark = (q, ok) => { tick(ok ? 'ok' : 'bad'); setMarks((m) => ({ ...m, [q.n]: ok })); setSheetProg(item, (cur) => ({ got: { ...cur.got, [q.n]: ok ? 1 : 0 } })); };

  if (!total) return <View style={s.quiet}><MIcon n="help-circle-outline" s={24} c={T.faint} /><Text style={s.quietTxt}>This sheet has no questions.</Text></View>;

  if (phase === 'intro') {
    return (
      <View style={s.intro}>
        <View style={s.introIcon}><MIcon n="timer-outline" s={34} c={T.brandOn} /></View>
        <Text style={s.introTitle}>Take it as a test</Text>
        <Text style={s.introTxt}>{plural(total, 'question')}, one after another, with no answers until the end. You can go back and change an answer before you finish. Then everything is marked and the ones you miss are ready to redo.</Text>
        <Btn mi="play" label="Start the test" onPress={start} style={[BIG, { alignSelf: 'stretch', marginTop: 8 }]} />
      </View>
    );
  }

  if (phase === 'run') {
    const q = qs[idx], a = ans[q.n] || {};
    const last = idx + 1 >= total;
    const answered = qs.filter((x) => { const y = ans[x.n] || {}; return y.pick != null || (y.text || '').trim(); }).length;
    const put = (patch) => setAns((m) => ({ ...m, [q.n]: { ...(m[q.n] || {}), ...patch } }));
    return (
      <View>
        <View style={s.top}><Text style={s.count}>Question {idx + 1} of {total}</Text><Text style={s.sub}>{answered} answered</Text></View>
        <Progress value={(idx + 1) / total} style={{ marginTop: 8, backgroundColor: T.tonal2 }} />
        <View style={[s.qCard, look.comic && s.qPaper]}>
          <View style={s.qMeta}>
            {look.comic && <View style={s.bubble}><Text style={s.bubbleTxt}>{q.n}</Text></View>}
            <Text style={s.qType}>{TYPE_LABEL[q.type] || 'Question'}</Text>
          </View>
          <DText selectable fallback={rtl} style={[s.qText, look.comic && { fontSize: 20, lineHeight: 31 }]}>{q.q}</DText>
          {!!q.fig && <View style={{ marginTop: 14 }}><QFig fig={q.fig} width={figW} comic={look.comic} /></View>}
          {q.type === 'parts' && <QParts parts={q.parts} rtl={rtl} size={look.comic ? 18 : 17} figW={figW} comic={look.comic} />}
          {q.type === 'mc' && (
            <View style={{ gap: 10, marginTop: 18 }}>
              {q.choices.map((c, i) => <Choice key={i} letter={String.fromCharCode(65 + i)} text={c} rtl={rtl} state={a.pick === i ? 'picked' : 'idle'} onPress={() => { tick('tap'); put({ pick: i }); }} />)}
            </View>
          )}
          {q.type === 'tf' && (
            <View style={s.tfRow}>
              {[true, false].map((v) => <View key={String(v)} style={{ flex: 1 }}><Choice letter={v ? 'T' : 'F'} text={v ? 'True' : 'False'} state={a.pick === v ? 'picked' : 'idle'} onPress={() => { tick('tap'); put({ pick: v }); }} /></View>)}
            </View>
          )}
          {q.type !== 'mc' && q.type !== 'tf' && (
            <TextInput value={a.text || ''} onChangeText={(t) => put({ text: t })} multiline placeholderTextColor={T.faint} textAlignVertical="top"
              placeholder={q.type === 'graph' ? 'Sketch it on paper, then write what you drew (optional)' : q.type === 'solve' ? 'Show your work here (optional), or on paper' : q.type === 'parts' ? 'Work through the parts here (optional), or on paper' : q.type === 'extended' ? 'Write your answer here (optional), or on paper' : 'Type your answer (optional), or just think it through'}
              style={[s.input, q.type === 'extended' && s.inputBig, dirStyle(a.text || '', rtl)]} {...webDir(dirStyle(a.text || '', rtl))} />
          )}
        </View>
        <View style={s.navRow}>
          {idx > 0 && <Btn kind="outline" mi="arrow-left" label="Previous" onPress={() => setIdx(idx - 1)} style={BIG} />}
          <Btn label={last ? 'Finish the test' : 'Next'} iconRight={last ? undefined : 'arrow-forward'} mi={last ? 'flag-checkered' : undefined} onPress={() => (last ? finish() : setIdx(idx + 1))} style={[BIG, { flex: 1 }]} />
        </View>
      </View>
    );
  }

  // review: everything marked
  const tone = score / total >= 0.9 ? T.green : score / total >= 0.7 ? T.amber : T.red;
  const unmarked = qs.filter((q) => !auto(q) && marks[q.n] === undefined).length;
  return (
    <View>
      <View style={s.score}>
        <Text style={[s.scoreBig, { color: tone }]}>{score} of {total}</Text>
        <Text style={s.scoreSub}>{Math.round((score / total) * 100)}%{unmarked ? ` · ${plural(unmarked, 'written answer')} still for you to mark` : ''}</Text>
      </View>
      <View style={s.btns}>
        {missedNs.length > 0 && <Btn mi="restart" label={`Redo the ${missedNs.length === 1 ? 'one' : missedNs.length} I missed`} onPress={() => onRedo(missedNs)} style={BIG} />}
        <Btn kind={missedNs.length ? 'outline' : 'primary'} mi="refresh" label="Take it again" onPress={() => { setAns({}); setMarks({}); setPhase('intro'); }} style={BIG} />
        <Btn kind="outline" label="Done" onPress={onDone} style={BIG} />
      </View>
      {qs.map((q) => {
        const a = ans[q.n] || {}, au = auto(q), ok = au ? isRight(q, a.pick) : marks[q.n];
        const shownPick = q.type === 'mc' && a.pick != null ? q.choices[a.pick] : q.type === 'tf' && a.pick != null ? (a.pick ? 'True' : 'False') : (a.text || '').trim();
        return (
          <View key={q.n} style={[s.rev, ok === true && s.revOk, ok === false && s.revBad]}>
            <View style={s.revHead}>
              <View style={[s.revN, ok === true && { backgroundColor: T.greenFill }, ok === false && { backgroundColor: T.red }]}><Text style={s.revNTxt}>{q.n}</Text></View>
              <Text style={s.revType}>{TYPE_LABEL[q.type] || 'Question'}{q.topic ? ` · ${q.topic}` : ''}</Text>
              {ok === true && <MIcon n="check-circle" s={22} c={T.green} />}
              {ok === false && <MIcon n="close-circle" s={22} c={T.red} />}
            </View>
            <DText selectable fallback={rtl} style={[s.revQ, look.comic && { fontSize: 18, lineHeight: 27 }]}>{q.q}</DText>
            {!!q.fig && <View style={{ marginTop: 10 }}><QFig fig={q.fig} width={Math.min(figW, room - 66)} comic={look.comic} /></View>}
            {q.type === 'parts' && <QParts parts={q.parts} rtl={rtl} size={look.comic ? 17 : 16} figW={Math.min(figW, room - 66)} comic={look.comic} />}
            <Text style={s.lbl}>Your answer</Text>
            <DText selectable fallback={rtl} style={[s.mine, !shownPick && { color: T.faint }]}>{shownPick || 'No answer'}</DText>
            {isBigQuestion(q) ? <View style={{ marginTop: 12 }}><AnswerBody q={q} size={16} rtl={rtl} figW={Math.min(figW, room - 66)} comic={look.comic} /></View> : (<>
              <Text style={s.lbl}>Answer</Text>
              <Para text={q.a || 'No model answer on this sheet.'} size={16} rtl={rtl} />
              {!!q.afig && <View style={{ marginTop: 10 }}><QFig fig={q.afig} width={Math.min(figW, room - 66)} comic={look.comic} /></View>}
              {!!q.why && (<><Text style={s.lbl}>{sheet.v >= 2 && q.type === 'solve' ? 'Worked solution' : 'Why'}</Text><Para text={q.why} size={14.5} color={T.sub} /></>)}
            </>)}
            {!au && (
              <View style={s.markRow}>
                <Btn kind={marks[q.n] === false ? 'danger' : 'gray'} small mi="close" label="Missed it" onPress={() => mark(q, false)} style={{ flex: 1 }} />
                <Btn kind={marks[q.n] === true ? 'green' : 'gray'} small mi="check" label="I got it" onPress={() => mark(q, true)} style={{ flex: 1 }} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  intro: { alignItems: 'center', backgroundColor: T.tonal, borderRadius: 24, padding: 24, marginTop: 8, gap: 8 },
  introIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: T.brandSoft, alignItems: 'center', justifyContent: 'center' },
  introTitle: { fontSize: 24, lineHeight: 31, color: T.ink, textAlign: 'center', marginTop: 4 },
  introTxt: { fontSize: 15, lineHeight: 22, color: T.sub, textAlign: 'center' },
  top: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  count: { fontSize: 14, fontWeight: '500', color: T.ink },
  sub: { fontSize: 13, color: T.sub },
  qCard: { marginTop: 16, backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: T.line, padding: 20 },
  qPaper: { borderColor: '#BFCBE0', borderWidth: 1.5 },
  qMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  bubble: { minWidth: 36, height: 36, borderRadius: 18, paddingHorizontal: 8, backgroundColor: T.brand, alignItems: 'center', justifyContent: 'center' },
  bubbleTxt: { fontSize: 16, fontWeight: '700', color: '#fff' },
  qType: { fontSize: 12, fontWeight: '500', color: T.brandOn, backgroundColor: T.brandSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, overflow: 'hidden' },
  qText: { fontSize: 21, lineHeight: 30, color: T.ink },
  tfRow: { flexDirection: 'row', gap: 12, marginTop: 18 },
  inputBig: { minHeight: 200, maxHeight: 360 }, // an extended response: room to write
  input: { minHeight: 110, maxHeight: 280, marginTop: 18, borderRadius: 12, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, lineHeight: 24, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none' },
  navRow: { flexDirection: 'row', gap: 12, marginTop: 18 },
  score: { alignItems: 'center', backgroundColor: T.tonal2, borderRadius: 24, padding: 24, marginTop: 8, gap: 4 },
  scoreBig: { fontSize: 52, lineHeight: 60 },
  scoreSub: { fontSize: 15, color: T.sub, textAlign: 'center' },
  btns: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 18 },
  rev: { marginTop: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: T.line, backgroundColor: '#fff' },
  revOk: { borderColor: T.greenFill, backgroundColor: '#F4FBF6' },
  revBad: { borderColor: T.red, backgroundColor: '#FEF7F6' },
  revHead: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 },
  revN: { width: 28, height: 28, borderRadius: 14, backgroundColor: T.brand, alignItems: 'center', justifyContent: 'center' },
  revNTxt: { fontSize: 13, fontWeight: '500', color: '#fff' },
  revType: { flex: 1, fontSize: 12.5, color: T.sub },
  revQ: { fontSize: 17, lineHeight: 25, color: T.ink },
  lbl: { fontSize: 12, fontWeight: '700', color: T.sub, letterSpacing: 0.4, textTransform: 'uppercase', marginTop: 12, marginBottom: 3 },
  mine: { fontSize: 15.5, lineHeight: 22, color: T.ink },
  markRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, backgroundColor: T.tonal, marginTop: 16 },
  quietTxt: { flex: 1, fontSize: 15, color: T.sub, lineHeight: 21 },
});

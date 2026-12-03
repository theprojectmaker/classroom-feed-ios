// Flashcards from a sheet's "Key terms" block (its lines read "• term: meaning"): tap a card to flip it, then say whether you knew it. "Again" puts the
// card at the back of the pile, "Got it" takes it out; when the pile is empty you know them all. What you know is remembered on this device (per sheet), so
// the next time you can drill only the ones you are still learning.
import React, { useContext, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { T } from '../theme';
import { Btn, Chip, MIcon, Progress, Text } from '../ui';
import { DText, LookCtx, tick } from '../studyui';
import { keyTerms, progOf, setSheetProg, useProg } from '../study';

export { keyTerms }; // (it lives in study.js now, so the plain-code tests and the search can read it too)

const shuffled = (n) => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const BIG = { height: 48, borderRadius: 24 };
const keyOf = (t) => String(t.term).toLowerCase();

/** `item` = the sheet's library item (where "known" is kept); without it the cards still work, they just forget when closed. */
export function Flashcards({ sheet, item }) {
  const terms = useMemo(() => keyTerms(sheet), [sheet]);
  const look = useContext(LookCtx);
  const prog = useProg();
  const total = terms.length;
  const [local, setLocal] = useState({});
  const knownMap = item ? progOf(prog, item).cards || {} : local;
  const isKnown = (t) => !!knownMap[keyOf(t)];
  const knownCount = terms.filter(isKnown).length;
  const [queue, setQueue] = useState(() => terms.map((_, i) => i));
  const [flip, setFlip] = useState(false);
  const [defFirst, setDefFirst] = useState(false);
  const [only, setOnly] = useState(false); // drill only the cards you do not know yet
  const [again, setAgain] = useState(0);

  if (!total) return <View style={s.quiet}><MIcon n="cards-outline" s={24} c={T.faint} /><Text style={s.quietTxt}>This sheet has no key terms to drill.</Text></View>;
  const pool = (o) => terms.map((t, i) => i).filter((i) => !o || !isKnown(terms[i]));
  const restart = (order) => { setQueue(order); setAgain(0); setFlip(false); };
  const mark = (t, yes) => {
    const k = keyOf(t);
    const put = (m) => { const c = { ...m }; if (yes) c[k] = 1; else delete c[k]; return c; };
    if (item) setSheetProg(item, (cur) => ({ cards: put(cur.cards || {}) })); else setLocal(put);
  };
  const forget = () => { if (item) setSheetProg(item, { cards: {} }); else setLocal({}); setOnly(false); restart(terms.map((_, i) => i)); };
  const done = queue.length === 0;
  if (done) {
    return (
      <View style={s.doneBox}>
        <View style={s.doneIcon}><MIcon n="check-all" s={34} c={T.green} /></View>
        <Text style={s.doneTitle}>You know all {total} terms</Text>
        <Text style={s.doneSub}>{again ? `${again} time${again === 1 ? '' : 's'} you needed another look.` : 'Every one on the first try.'}</Text>
        <View style={s.btnRow}>
          <Btn mi="refresh" label="Go again" onPress={() => restart(terms.map((_, i) => i))} style={BIG} />
          <Btn kind="outline" mi="shuffle-variant" label="Shuffle" onPress={() => restart(shuffled(total))} style={BIG} />
        </View>
        <Btn small kind="ghost" label="Forget what I know" onPress={forget} style={{ marginTop: 4 }} />
      </View>
    );
  }
  const cur = terms[queue[0]];
  const front = defFirst ? cur.meaning : cur.term, back = defFirst ? cur.term : cur.meaning;
  const next = (gotIt) => {
    tick(gotIt ? 'ok' : 'bad');
    mark(cur, gotIt);
    if (gotIt) setQueue((q) => q.slice(1)); else { setAgain((a) => a + 1); setQueue((q) => [...q.slice(1), q[0]]); }
    setFlip(false);
  };
  return (
    <View>
      <View style={s.top}>
        <Text style={s.count}>{queue.length} left · {knownCount} known</Text>
        <View style={s.chips}>
          {knownCount > 0 && knownCount < total && <Chip label="Only still learning" on={only} onPress={() => { const o = !only; setOnly(o); restart(pool(o)); }} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />}
          <Chip label={defFirst ? 'Meaning first' : 'Term first'} on={defFirst} onPress={() => { setDefFirst((v) => !v); setFlip(false); }} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />
          <Chip label="Shuffle" onPress={() => { const p = pool(only); restart(shuffled(p.length).map((i) => p[i])); }} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />
        </View>
      </View>
      <Progress value={knownCount / total} style={{ marginTop: 8, backgroundColor: T.tonal2 }} />
      <Pressable onPress={() => { tick('tap'); setFlip((f) => !f); }} accessibilityRole="button" accessibilityLabel={flip ? `Meaning: ${back}. Tap to see the term again.` : `Term: ${front}. Tap to flip the card.`}
        style={({ pressed }) => [s.card, flip && s.cardBack, pressed && { opacity: 0.92 }]}>
        <Text style={s.side}>{flip ? (defFirst ? 'TERM' : 'MEANING') : (defFirst ? 'MEANING' : 'TERM')}</Text>
        <DText style={[s.cardTxt, flip ? s.backTxt : s.frontTxt, look.comic && { lineHeight: flip ? 32 : 40 }]}>{flip ? back : front}</DText>
        {!flip && <View style={s.hint}><MIcon n="gesture-tap" s={18} c={T.faint} /><Text style={s.hintTxt}>Think of the answer, then tap to flip</Text></View>}
      </Pressable>
      {flip ? (
        <View style={s.btnRow}>
          <Btn kind="gray" mi="refresh" label="Again" onPress={() => next(false)} style={[BIG, { flex: 1 }]} />
          <Btn kind="green" mi="check" label="Got it" onPress={() => next(true)} style={[BIG, { flex: 1 }]} />
        </View>
      ) : (
        <Btn mi="rotate-3d-variant" label="Flip the card" onPress={() => setFlip(true)} style={[BIG, { marginTop: 16 }]} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  count: { fontSize: 14, fontWeight: '500', color: T.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  card: { marginTop: 16, minHeight: 260, borderRadius: 24, padding: 24, backgroundColor: '#fff', borderWidth: 1.5, borderColor: T.line, justifyContent: 'center' },
  cardBack: { backgroundColor: T.brandSoft, borderColor: T.brandSoft },
  side: { position: 'absolute', top: 16, left: 20, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: T.faint },
  cardTxt: { textAlign: 'center', color: T.ink },
  frontTxt: { fontSize: 30, lineHeight: 38 },
  backTxt: { fontSize: 21, lineHeight: 30, color: T.brandOn },
  hint: { position: 'absolute', bottom: 14, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  hintTxt: { fontSize: 13, color: T.faint },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  quiet: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 16, backgroundColor: T.tonal, marginTop: 16 },
  quietTxt: { flex: 1, fontSize: 15, color: T.sub, lineHeight: 21 },
  doneBox: { alignItems: 'center', backgroundColor: T.tonal2, borderRadius: 24, padding: 28, marginTop: 8, gap: 6 },
  doneIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: T.greenSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  doneTitle: { fontSize: 24, lineHeight: 31, color: T.ink, textAlign: 'center' },
  doneSub: { fontSize: 15, color: T.sub, textAlign: 'center' },
});

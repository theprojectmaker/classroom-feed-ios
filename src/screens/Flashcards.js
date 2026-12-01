// Flashcards from the "Key terms" of study sheets (their lines read "• term: meaning"): tap a card to flip it, then say whether you knew it. "Again" puts the
// card at the back of the pile, "Got it" takes it out; when the pile is empty you know them all. Nothing is stored: it is a quick drill.
// One sheet's terms (the Flashcards tab of a sheet), or every term of a class's sheets (the Study tab's Flashcards).
import React, { useContext, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '../theme';
import { Chip, IconBtn, Text, niceCourse } from '../ui';
import { PillBtn, ThinProgress } from '../cleanui';
import { DText, LookCtx, tick } from '../studyui';
import { parseSheet } from '../study';

/** [{ term, meaning }] from the sheet's "Key terms" teaching block (empty when it has none). */
export function keyTerms(sheet) {
  const out = [];
  for (const b of (sheet && sheet.teach) || []) {
    if (!/^key terms?$/i.test(String(b.h || '').trim())) continue;
    for (const raw of String(b.t || '').split('\n')) {
      const m = raw.trim().replace(/^[•●▪\-–]\s*/, '').match(/^(.{1,80}?)\s*[:：]\s+(.+)$/);
      if (m) out.push({ term: m[1].trim(), meaning: m[2].trim() });
    }
  }
  return out;
}

/** Every key term of a class's sheets (all classes when `course` is empty), newest sheet first, each term once: [{ term, meaning, from }]. */
export function collectTerms(study, course) {
  const out = [], seen = new Set();
  for (const item of study || []) {
    if (course && niceCourse(item.course) !== niceCourse(course)) continue;
    const r = parseSheet(item);
    if (!r.ok) continue;
    for (const t of keyTerms(r.sheet)) {
      const k = t.term.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ ...t, from: r.sheet.title });
    }
  }
  return out;
}

const shuffled = (n) => { const a = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** The drill itself, for a list of { term, meaning, from? }. */
export function FlashDeck({ terms }) {
  const look = useContext(LookCtx);
  const total = terms.length;
  const [queue, setQueue] = useState(() => terms.map((_, i) => i));
  const [flip, setFlip] = useState(false);
  const [defFirst, setDefFirst] = useState(false);
  const [known, setKnown] = useState(0);
  const [again, setAgain] = useState(0);

  if (!total) return <View style={s.none}><Text style={s.noneTxt}>No key terms to drill yet.</Text></View>;
  const restart = (order) => { setQueue(order); setKnown(0); setAgain(0); setFlip(false); };
  if (queue.length === 0) {
    return (
      <View style={s.done}>
        <Text style={s.doneTitle}>You know all {total} terms</Text>
        <Text style={s.doneSub}>{again ? `${again} time${again === 1 ? '' : 's'} you needed another look.` : 'Every one on the first try.'}</Text>
        <View style={s.btnRow}>
          <PillBtn on icon="refresh" label="Go again" onPress={() => restart(terms.map((_, i) => i))} />
          <PillBtn icon="shuffle-variant" label="Shuffle" onPress={() => restart(shuffled(total))} />
        </View>
      </View>
    );
  }
  const cur = terms[queue[0]];
  const front = defFirst ? cur.meaning : cur.term, back = defFirst ? cur.term : cur.meaning;
  const next = (gotIt) => {
    tick(gotIt ? 'ok' : 'bad');
    if (gotIt) { setKnown((k) => k + 1); setQueue((q) => q.slice(1)); } else { setAgain((a) => a + 1); setQueue((q) => [...q.slice(1), q[0]]); }
    setFlip(false);
  };
  return (
    <View>
      <View style={s.top}>
        <Text style={s.count}>{queue.length} left · {known} known</Text>
        <View style={s.chips}>
          <Chip label={defFirst ? 'Meaning first' : 'Term first'} on={defFirst} onPress={() => { setDefFirst((v) => !v); setFlip(false); }} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />
          <Chip label="Shuffle" onPress={() => restart(shuffled(total))} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />
        </View>
      </View>
      <ThinProgress value={known / total} style={{ marginTop: 10 }} />
      <Pressable onPress={() => { tick('tap'); setFlip((f) => !f); }} accessibilityRole="button" accessibilityLabel={flip ? `Meaning: ${back}. Tap to see the term again.` : `Term: ${front}. Tap to flip the card.`}
        style={({ pressed }) => [s.card, pressed && { backgroundColor: '#1F1F1F08' }]}>
        <Text style={s.side}>{flip ? (defFirst ? 'Term' : 'Meaning') : (defFirst ? 'Meaning' : 'Term')}</Text>
        <DText style={[s.cardTxt, flip ? s.backTxt : s.frontTxt, look.comic && { lineHeight: flip ? 32 : 40 }]}>{flip ? back : front}</DText>
        <Text style={s.hint}>{flip ? '' : 'Think of the answer, then tap to flip'}{cur.from ? `${flip ? '' : '  ·  '}${cur.from}` : ''}</Text>
      </Pressable>
      {flip ? (
        <View style={s.btnRow}>
          <PillBtn icon="refresh" label="Again" onPress={() => next(false)} style={{ flex: 1 }} />
          <PillBtn on icon="check" label="Got it" onPress={() => next(true)} style={{ flex: 1 }} />
        </View>
      ) : (
        <View style={s.btnRow}><PillBtn label="Flip the card" onPress={() => setFlip(true)} style={{ flex: 1 }} /></View>
      )}
    </View>
  );
}

/** A sheet's Flashcards tab. */
export function Flashcards({ sheet }) {
  const terms = useMemo(() => keyTerms(sheet), [sheet]);
  return <FlashDeck terms={terms} />;
}

/** The deck in a full-screen pop-up (from the Study tab or an assignment page). */
export function FlashcardsModal({ terms, title = 'Flashcards', onClose }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#fff', paddingTop: Math.max(insets.top, Platform.OS === 'ios' ? 12 : 0) }}>
        <View style={s.bar}>
          <IconBtn mi="close" onPress={onClose} color={T.ink} />
          <Text style={s.barTitle}>{title}</Text>
        </View>
        <ScrollView contentContainerStyle={s.page}><View style={s.wrap}><FlashDeck terms={terms} /></View></ScrollView>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 56, paddingHorizontal: 4 },
  barTitle: { fontSize: 18, fontWeight: '400', color: T.ink, marginLeft: 4 },
  page: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 60 },
  wrap: { width: '100%', maxWidth: 640, alignSelf: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' },
  count: { fontSize: 14, color: T.sub },
  chips: { flexDirection: 'row', gap: 8 },
  card: { marginTop: 16, minHeight: 280, borderRadius: 12, padding: 24, backgroundColor: '#fff', borderWidth: 1, borderColor: T.line, justifyContent: 'center' },
  side: { position: 'absolute', top: 14, left: 20, fontSize: 13, color: T.faint },
  cardTxt: { textAlign: 'center', color: T.ink },
  frontTxt: { fontSize: 30, lineHeight: 38 },
  backTxt: { fontSize: 20, lineHeight: 30 },
  hint: { position: 'absolute', bottom: 14, left: 20, right: 20, fontSize: 13, color: T.faint, textAlign: 'center' },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 },
  none: { paddingVertical: 24 },
  noneTxt: { fontSize: 15, color: T.sub },
  done: { alignItems: 'center', paddingVertical: 36, gap: 6 },
  doneTitle: { fontSize: 24, lineHeight: 31, color: T.ink, textAlign: 'center' },
  doneSub: { fontSize: 15, color: T.sub, textAlign: 'center', marginBottom: 10 },
});

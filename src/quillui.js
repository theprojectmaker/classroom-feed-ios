// The screen side of "Send to Quill": the button for one file, and the pop-up that sends many files as one zip — it says what will go in,
// fetches what is not on the device yet (with a progress bar, like the file screens), packs the zip and opens the share sheet.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppCtx } from './ctx';
import { T } from './theme';
import { Btn, MIcon, Progress, Text } from './ui';
import { fmtBytes } from './lib';
import { Dialog } from './studyui';
import { buildZip, quillHinted, quillPlan, quillSummary, sendFileToQuill, setQuillHinted, shareZip } from './quill';

/** "Send to Quill" for one file: gets it onto the device if it is not there, then opens the share sheet. */
export function QuillBtn({ file, label = 'Send to Quill', small, kind = 'soft', style }) {
  const e = useContext(AppCtx);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    try { await sendFileToQuill(e, file); } finally { setBusy(false); }
  };
  return <Btn small={small} kind={kind} mi="notebook-edit-outline" label={busy ? 'Getting it…' : label} loading={busy} onPress={go} style={style} hitSlop={small ? { top: 6, bottom: 6, left: 4, right: 4 } : undefined} />;
}

/**
 * Many files as one zip. scope: 'today' | 'week' | 'class' (then `course`). Shows what is about to go in; "Send to Quill" fetches the missing
 * files, packs one folder per class and opens the share sheet. Files that cannot be fetched are skipped and counted.
 */
export function QuillZip({ scope, course, onClose }) {
  const e = useContext(AppCtx);
  const [plan] = useState(() => quillPlan(e, { scope, course })); // fixed when the pop-up opens, so a sync under it cannot change what goes in
  const [phase, setPhase] = useState('plan');                      // plan -> get -> pack
  const [step, setStep] = useState(null);
  const [first, setFirst] = useState(false);                       // the first time: say "choose Quill in the share sheet"
  const stop = useRef(false), alive = useRef(true);
  useEffect(() => {
    quillHinted().then((v) => { if (alive.current) setFirst(!v); });
    return () => { alive.current = false; stop.current = true; };
  }, []);

  const busy = phase !== 'plan';
  const live = step && step.phase === 'get' ? e.progress[step.id] : null; // the file coming down right now
  const frac = !step ? 0 : step.phase === 'get' ? (step.index + (live && live.total ? Math.min(1, (live.done || 0) / live.total) : 0)) / Math.max(1, step.total) : 1;

  const run = async () => {
    stop.current = false;
    setPhase('get');
    let res;
    try { res = await buildZip(e, plan, { onStep: (s) => { if (alive.current) { setStep(s); setPhase(s.phase); } }, isCancelled: () => stop.current }); }
    catch { e.notify('Could not make the zip. Try again.'); onClose(); return; }
    if (res.cancelled) { onClose(); return; }
    setQuillHinted();
    onClose(); // this pop-up goes first: the share sheet cannot open on top of it
    if (!res.sent) { e.notify(res.skipped.length ? `Nothing could be fetched: ${res.skipped.length} file${res.skipped.length === 1 ? '' : 's'} not available yet.` : plan.none, 6000); return; }
    await new Promise((r) => setTimeout(r, 450));
    try { await shareZip(res); }
    catch (x) { if (x && x.code === 'NO_SHARE') { e.notify('Sharing is not available on this device.'); return; } /* any other end (the sheet was closed) is not an error */ }
    e.notify(quillSummary(res), res.skipped.length || res.left ? 7000 : 4000);
  };
  const cancel = () => { stop.current = true; onClose(); };

  const n = plan.files.length;
  const actions = !n ? <Btn kind="ghost" label="Close" onPress={onClose} style={q.act} />
    : phase === 'plan' ? (<><Btn kind="ghost" label="Cancel" onPress={onClose} style={q.act} /><Btn mi="notebook-edit-outline" label="Send to Quill" onPress={run} style={q.act} /></>)
      : phase === 'get' ? <Btn kind="ghost" label="Cancel" onPress={cancel} style={q.act} /> : null;

  return (
    <Dialog title={plan.title} sub="One zip for Quill: each class becomes a subject, each PDF or picture a note." onClose={onClose} busy={busy} actions={actions}>
      {!n ? (
        <View style={q.none}>
          <MIcon n="file-search-outline" s={32} c={T.faint} />
          <Text style={q.noneTxt}>{plan.none}</Text>
          {plan.other > 0 && <Text style={q.fine}>{plan.other} other file{plan.other === 1 ? '' : 's'} (Word, PowerPoint…) can’t be opened by Quill.</Text>}
        </View>
      ) : !busy ? (<>
        <View style={q.list}>
          {plan.folders.map((f) => (
            <View key={f.name} style={q.row}>
              <MIcon n="folder-outline" s={22} c={T.sub} />
              <Text style={q.name} numberOfLines={1}>{f.name}</Text>
              <Text style={q.count}>{f.n} file{f.n === 1 ? '' : 's'}</Text>
            </View>
          ))}
        </View>
        <Text style={q.fine}>{n} file{n === 1 ? '' : 's'}{plan.size ? ` · about ${fmtBytes(plan.size)}` : ''}</Text>
        {plan.need > 0 && <Text style={q.fine}>{plan.need} still to download first{plan.blocked ? `, ${plan.blocked} of them can’t be fetched right now and will be skipped` : ''}.</Text>}
        {plan.other > 0 && <Text style={q.fine}>{plan.other} Word, PowerPoint or other file{plan.other === 1 ? ' is' : 's are'} left out: Quill can’t open them.</Text>}
        {plan.left > 0 && <Text style={q.fine}>{plan.left} older file{plan.left === 1 ? '' : 's'} left out: they would not fit in one zip.</Text>}
        {first && (
          <View style={q.hint}>
            <MIcon n="information-outline" s={20} c={T.brandOn} />
            <Text style={q.hintTxt}>Choose Quill in the share sheet. If you do not see it, scroll along the row of apps or tap More.</Text>
          </View>
        )}
      </>) : (
        <View style={q.prog}>
          {phase === 'get' ? (<>
            <Text style={q.progTitle}>Getting the files… {Math.min(step ? step.index + 1 : 1, n)} of {n}</Text>
            <Progress value={frac} style={{ marginTop: 10 }} />
            <Text style={q.fine} numberOfLines={1}>{step ? step.name : ''}{live && live.total > 1 ? ` · ${Math.round(((live.done || 0) / live.total) * 100)}%` : ''}</Text>
          </>) : (<>
            <View style={q.packRow}><ActivityIndicator color={T.brand} /><Text style={q.progTitle}>Packing the zip…</Text></View>
          </>)}
          {!!step && step.skipped > 0 && <Text style={[q.fine, { color: T.amber, fontWeight: '500' }]}>{step.skipped} skipped so far: not available.</Text>}
        </View>
      )}
    </Dialog>
  );
}

const q = StyleSheet.create({
  act: { height: 44, borderRadius: 22 },
  list: { marginTop: 14, borderRadius: 12, backgroundColor: T.tonal, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingHorizontal: 14 },
  name: { flex: 1, minWidth: 0, fontSize: 15, color: T.ink },
  count: { fontSize: 13, color: T.sub },
  fine: { fontSize: 13, color: T.sub, lineHeight: 18, marginTop: 12 },
  hint: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', marginTop: 16, padding: 12, borderRadius: 12, backgroundColor: T.brandSoft },
  hintTxt: { flex: 1, fontSize: 13.5, lineHeight: 19, color: T.brandOn },
  none: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  noneTxt: { fontSize: 15, color: T.ink, textAlign: 'center' },
  prog: { paddingVertical: 18 },
  progTitle: { fontSize: 16, fontWeight: '500', color: T.ink },
  packRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
});

// What the three dots on a sheet hold besides opening it: make another like it (two levels easier, two levels harder: the sheet's own difficulty -2 / +2 on the
// 15-level meter), a test date for its class, rename it, delete it (it asks first). The pop-ups are drawn by the screen that calls useSheetActions (it puts
// {dialogs} in its own tree). Renaming, deleting and test dates are kept on this device only (study.js: studyMeta, studyTests); asking for another sheet is the
// ordinary study request.
import React, { useContext, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { AppCtx } from '../ctx';
import { T } from '../theme';
import { Btn, Chip, Text, niceCourse } from '../ui';
import { Dialog, afterMenu } from '../studyui';
import { DIFF_DEFAULT, REQ_WORD, againArgs, dayAt, daysUntil, deleteSheet, diffLabel, friendlyClass, getTests, parseTestDate, renameSheet, setTestDate, studyEta, testWhen } from '../study';

const QUICK = [['Tomorrow', 1], ['In 3 days', 3], ['In a week', 7], ['In 2 weeks', 14]];

function RenameDialog({ item, current, onClose }) {
  const [name, setName] = useState(current);
  const save = () => { if (!name.trim()) return; renameSheet(item, name); onClose(); };
  return (
    <Dialog title="Rename this sheet" onClose={onClose}
      actions={<><Btn kind="ghost" label="Cancel" onPress={onClose} style={s.act} /><Btn label="Save" disabled={!name.trim()} onPress={save} style={s.act} /></>}>
      <TextInput value={name} onChangeText={setName} autoFocus selectTextOnFocus maxLength={120} placeholder="Name" placeholderTextColor={T.faint} style={s.field} onSubmitEditing={save} returnKeyType="done" accessibilityLabel="Name of the sheet" />
      <Text style={s.fine}>Only on this device. The sheet itself, its PDF and its answers stay as they are.</Text>
      {name.trim() !== item.title && <Btn small kind="ghost" label="Use the original name" onPress={() => { renameSheet(item, ''); onClose(); }} style={{ alignSelf: 'flex-start', marginTop: 6 }} />}
    </Dialog>
  );
}

function DeleteDialog({ item, title, onClose, onDone }) {
  return (
    <Dialog title="Delete this sheet?" sub={title} onClose={onClose}
      actions={<><Btn kind="ghost" label="Cancel" onPress={onClose} style={s.act} /><Btn kind="danger" label="Delete" onPress={() => { deleteSheet(item); onClose(); if (onDone) onDone(); }} style={s.act} /></>}>
      <Text style={s.body}>It leaves your Study list on this device, together with the answers you marked on it. If you ask for it again you get a new one.</Text>
    </Dialog>
  );
}

function TestDateDialog({ course, onClose }) {
  const cur = getTests()[course] || 0;
  const [typed, setTyped] = useState('');
  const [pick, setPick] = useState(cur && daysUntil(cur) >= 0 ? daysUntil(cur) : null);
  const typedMs = typed.trim() ? parseTestDate(typed) : 0;
  const ms = typedMs || (pick != null ? dayAt(pick) : 0);
  const save = () => { if (!ms) return; setTestDate(course, ms); onClose(); };
  return (
    <Dialog title={cur ? 'Change the test date' : 'Add a test date'} sub={friendlyClass(course)} onClose={onClose}
      actions={<>
        {!!cur && <Btn kind="ghost" label="Remove" onPress={() => { setTestDate(course, 0); onClose(); }} style={s.act} />}
        <Btn kind="ghost" label="Cancel" onPress={onClose} style={s.act} />
        <Btn label="Save" disabled={!ms} onPress={save} style={s.act} />
      </>}>
      <Text style={s.lbl}>When is the test?</Text>
      <View style={s.chips}>{QUICK.map(([l, d]) => <Chip key={d} label={l} on={!typedMs && pick === d} onPress={() => { setPick(d); setTyped(''); }} hitSlop={{ top: 6, bottom: 6, left: 2, right: 2 }} />)}</View>
      <Text style={s.lbl}>…or type a date like 12/14</Text>
      <TextInput value={typed} onChangeText={setTyped} placeholder="12/14" placeholderTextColor={T.faint} style={s.field} keyboardType="numbers-and-punctuation" onSubmitEditing={save} returnKeyType="done" accessibilityLabel="Test date" />
      {!!typed.trim() && !typedMs && <Text style={[s.fine, { color: T.red }]}>That is not a date yet. Try month and day, like 12/14.</Text>}
      {!!ms && <Text style={s.fine}>{friendlyClass(course)} test {testWhen(daysUntil(ms))}. The Study tab shows how many days are left, with a shortcut to make a review sheet. Only on this device.</Text>}
    </Dialog>
  );
}

/**
 * -> { items(item, sheet, title): the menu entries to add under the ones a screen already has, dialogs: the pop-up to render (or null), openTest(course) }.
 * `onAsked` runs after another sheet was asked for (the sheet screen takes you to the Study list, where "Making your sheet…" shows); `onGone` after a delete.
 */
export function useSheetActions({ onAsked, onGone } = {}) {
  const e = useContext(AppCtx);
  const [ask, setAsk] = useState(null); // { what: 'rename' | 'delete' | 'test', item?, title?, course? }
  const close = () => setAsk(null);
  const again = (item, sheet, delta) => { // delta: 0 = another at the same level, -2 = easier, +2 = harder
    const a = againArgs(item, sheet, { posts: e.items, delta });
    const r = a ? e.requestStudy(a) : 'invalid';
    if (r === 'queued') {
      const eta = studyEta(a.scope || '', a.scope === 'pick' ? (a.items || []).length : 1, a.kind, a.diff);
      e.notify(`Asked for ${delta < 0 ? 'an easier' : delta > 0 ? 'a harder' : 'another'} ${REQ_WORD[a.kind] || 'sheet'}${a.diff ? ` (${diffLabel(a.diff)})` : ''}. It shows up in Study in ${eta}.`);
      if (onAsked) onAsked();
    } else e.notify(r === 'duplicate' ? 'Already asked: that sheet is being written.' : 'Could not ask for that sheet.');
  };
  const items = (item, sheet, title) => {
    const course = niceCourse(item.course);
    const cur = (sheet && sheet.diff) || DIFF_DEFAULT; // a sheet from before the meter counts as Normal
    return [
      ...(sheet ? [{ label: 'Make another like this', mi: 'file-plus-outline', onPress: () => again(item, sheet, 0) }] : []), // (a sheet that cannot be read can only be renamed or deleted)
      // any sheet with questions can go two levels either way (a study guide has none); Baby has no easier, Impossible no harder
      ...(sheet && sheet.kind !== 'guide' && cur > 1 ? [{ label: 'Make it easier', mi: 'arrow-down', onPress: () => again(item, sheet, -2) }] : []),
      ...(sheet && sheet.kind !== 'guide' && cur < 15 ? [{ label: 'Make it harder', mi: 'arrow-up', onPress: () => again(item, sheet, 2) }] : []),
      { label: getTests()[course] ? 'Change the test date' : 'Add a test date', mi: 'calendar-check-outline', onPress: () => afterMenu(() => setAsk({ what: 'test', course })) },
      { label: 'Rename', mi: 'pencil-outline', onPress: () => afterMenu(() => setAsk({ what: 'rename', item, title })) },
      { label: 'Delete', mi: 'delete-outline', onPress: () => afterMenu(() => setAsk({ what: 'delete', item, title })) },
    ];
  };
  const dialogs = !ask ? null
    : ask.what === 'rename' ? <RenameDialog item={ask.item} current={ask.title} onClose={close} />
      : ask.what === 'delete' ? <DeleteDialog item={ask.item} title={ask.title} onClose={close} onDone={onGone} />
        : <TestDateDialog course={ask.course} onClose={close} />;
  return { items, dialogs, openTest: (course) => setAsk({ what: 'test', course: niceCourse(course) }) };
}

const s = StyleSheet.create({
  act: { height: 44, borderRadius: 22 },
  lbl: { fontSize: 14, fontWeight: '500', color: T.sub, marginTop: 18, marginBottom: 8 },
  fine: { fontSize: 13, color: T.sub, lineHeight: 18, marginTop: 12 },
  body: { fontSize: 15, color: T.ink, lineHeight: 22, marginTop: 8 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { minHeight: 52, borderRadius: 12, borderWidth: 1, borderColor: '#747775', backgroundColor: '#fff', paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: T.ink, fontFamily: 'GoogleSans_400Regular', outlineStyle: 'none', marginTop: 12 },
});

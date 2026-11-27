// "Send to Quill". Quill is the notes app the work gets written on. Two ways in:
//  - ONE file (a worksheet, a study sheet's PDF): the iOS share sheet opens for that file and you tap Quill;
//  - MANY files as ONE zip. Quill turns every PDF and picture in a shared zip into a note and every folder in it into a "subject" (a subject
//    of the same name is reused). So the zip holds one folder per class with the files straight inside it (a deeper folder would become
//    the subject when the zip has a single class), stored rather than squeezed (they are PDFs and pictures already), and only what Quill can
//    open: it skips Word and PowerPoint files, so those are left out here.
// Files that are not on the device yet are fetched first with the engine's own getFile (bot or iCloud), the way the file screens do.
import { Alert, Platform } from 'react-native';
import { zipSync } from 'fflate';
import { load, save } from './lib';
import { cleanName, plainName, purgeShareCache, readBytes, shareDir, shareFile, writeBytes } from './files';
import { niceCourse, startOfToday, startOfWeek } from './util';
import { pdfOf, sheetStamp } from './study';

export const MAX_ZIP = 150 * 1024 * 1024; // a zip is built in memory, so one stays under this; the oldest files are left out
export const SCOPES = {
  today: { title: 'Today’s work', file: 'Today', none: 'No PDFs or pictures were posted today.' },
  week: { title: 'This week', file: 'This week', none: 'No PDFs or pictures were posted this week.' },
  class: { title: 'This class', file: '', none: 'This class has no PDFs or pictures yet.' },
};

/* ---------- the one-time hint ---------- */
export const quillHinted = () => load('quillHint', false);
export const setQuillHinted = () => save('quillHint', true);
/** Before the first share sheet: "Choose Quill in the share sheet". Resolves false when the user backs out. Shown once per device. */
export async function quillHint() {
  if (await quillHinted()) return true;
  const go = await new Promise((res) => Alert.alert('Send to Quill', 'Choose Quill in the share sheet. If you do not see it, scroll along the row of apps or tap More.', [
    { text: 'Cancel', style: 'cancel', onPress: () => res(false) },
    { text: 'Continue', onPress: () => res(true) },
  ], { cancelable: true, onDismiss: () => res(false) }));
  if (go) setQuillHinted();
  return go;
}

/* ---------- one file ---------- */
/** One file to Quill: it is made sure to be on the device first (the engine fetches it), then the share sheet opens for it. */
export async function sendFileToQuill(e, file) {
  if (Platform.OS === 'web') { e.notify('Sending to Quill works in the installed app.'); return; }
  if (!(await quillHint())) return;
  let path;
  try { path = await e.getFile(file); }
  catch (x) {
    if (x && x.code === 'NOT_IN_CLOUD') { e.wantFile(file); return; } // not in iCloud yet: asks the PC and says so
    e.notify('Could not get that file. Check the connection and try again.');
    return;
  }
  try { await shareFile(path, { name: file.name, mime: file.mime, title: 'Send to Quill' }); }
  catch (x) { if (x && x.code === 'NO_SHARE') e.notify('Sharing is not available on this device.'); /* any other end (the sheet was closed) is not an error */ }
}

/* ---------- many files, one zip ---------- */
const OK_EXT = /\.(pdf|png|jpe?g|heic|heif)$/i; // what Quill opens
const MIME_EXT = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg', 'image/heic': '.heic', 'image/heif': '.heif' };
/** The name Quill will see for an attachment (always with its extension), or '' when Quill cannot open that kind of file. */
function quillName(f) {
  const name = cleanName(f.name) || 'File';
  if (OK_EXT.test(name)) return name;
  const ext = MIME_EXT[String(f.mime || '').toLowerCase()];
  return ext ? name.replace(/\.[A-Za-z]{2,5}$/, '') + ext : '';
}

/** Can Quill open this attachment? (PDFs and pictures: the button is only offered on those.) */
export const quillCan = (f) => !!quillName(f);

/**
 * What a send would put in the zip, worked out from what the app holds (nothing is fetched yet):
 *   scope 'today' / 'week': what the teachers attached to posts made then (PDFs and pictures), plus the PDFs of study sheets made then;
 *   scope 'class': everything attached in that class (`course`).
 * -> { title, zipName, files: [{ f, name, folder, at }], folders: [{ name, n }], size, need (not on the device yet), blocked (cannot be
 *      fetched right now), other (Word, video… left out), dupes (the same file twice), left (too many for one zip) }
 */
export function quillPlan(e, { scope, course }) {
  const from = scope === 'today' ? startOfToday() : scope === 'week' ? startOfWeek() : 0;
  const want = scope === 'class' ? niceCourse(course) : '';
  const rows = [];
  let other = 0;
  const add = (item, f, at) => {
    const name = quillName(f);
    if (!name) { other++; return; }
    rows.push({ f, name, folder: cleanName(niceCourse(item.course)) || 'Classroom', at });
  };
  for (const i of e.items) {
    const at = i.posted_at || i.created_at || 0;
    if (scope === 'class' ? niceCourse(i.course) !== want : at < from) continue;
    for (const f of i.files || []) if (f.origin !== 'upload') add(i, f, at); // what the teacher attached, not what you handed in
  }
  if (scope !== 'class') for (const s of e.study || []) { const f = pdfOf(s); if (f && sheetStamp(s) >= from) add(s, f, sheetStamp(s)); }

  rows.sort((a, b) => b.at - a.at); // newest first: a size limit then drops the oldest
  const seen = new Map(); // 'folder/name' -> sizes already in
  const files = [];
  let dupes = 0;
  for (const r of rows) {
    const k = `${r.folder}/${r.name}`.toLowerCase(), sz = r.f.size || 0, same = seen.get(k) || [];
    if (sz && same.includes(sz)) { dupes++; continue; }                                                // the very same file, attached twice
    if (same.length) r.name = r.name.replace(/(\.[A-Za-z0-9]+)$/, ` (${same.length + 1})$1`);          // another file with that name
    same.push(sz); seen.set(k, same);
    files.push(r);
  }
  let size = 0, left = 0;
  const kept = [];
  for (const r of files) { const sz = r.f.size || 0; if (kept.length && size + sz > MAX_ZIP) { left++; continue; } size += sz; kept.push(r); }

  const here = (f) => !!(f.local || e.saved[f.id]);
  const reach = (f) => here(f) || (e.net.mode === 'bot' && f.kv !== 0) || !!f.cloud || !!f.p;
  const byFolder = new Map();
  for (const r of kept) byFolder.set(r.folder, (byFolder.get(r.folder) || 0) + 1);
  const label = scope === 'class' ? niceCourse(course) : SCOPES[scope].file;
  return {
    scope, course: want, title: scope === 'class' ? niceCourse(course) : SCOPES[scope].title, none: SCOPES[scope].none,
    zipName: plainName(cleanName(`Classroom Feed - ${label}`)) + '.zip', // (the zip itself is a file on the iPad: plain letters keep every file system happy; names inside it can be anything)
    files: kept, folders: [...byFolder].map(([name, n]) => ({ name, n })).sort((a, b) => a.name.localeCompare(b.name)),
    size, need: kept.filter((r) => !here(r.f)).length, blocked: kept.filter((r) => !reach(r.f)).length, other, dupes, left,
  };
}

/**
 * Fetches what is not on the device yet, reads every file and packs the zip (onStep tells the screen where it is). Files that cannot be
 * fetched are skipped, not fatal. -> { cancelled } | { sent, skipped: [{ name, why }], left, name, dest | bytes (web) }
 */
export async function buildZip(e, plan, { onStep = () => {}, isCancelled = () => false } = {}) {
  const total = plan.files.length;
  const got = [], skipped = [];
  let down = 0; // fetches in a row that failed for want of a connection
  for (let k = 0; k < total; k++) {
    if (isCancelled()) return { cancelled: true };
    const r = plan.files[k];
    onStep({ phase: 'get', index: k, total, id: r.f.id, name: r.name, skipped: skipped.length });
    try { got.push({ r, path: await e.getFile(r.f) }); down = 0; }
    catch (x) {
      const gone = !!x && x.code === 'NOT_IN_CLOUD';
      skipped.push({ name: r.name, why: gone ? 'not in iCloud yet' : 'could not be downloaded' });
      down = gone ? 0 : down + 1;
      if (down >= 3) { for (const rest of plan.files.slice(k + 1)) skipped.push({ name: rest.name, why: 'no connection' }); break; } // the connection is gone: do not wait on every one
    }
  }
  if (!got.length) return { sent: 0, skipped, left: plan.left, name: plan.zipName };

  onStep({ phase: 'pack', total: got.length, skipped: skipped.length });
  const entries = {};
  let bytes = 0, over = 0, n = 0;
  for (const g of got) {
    if (isCancelled()) return { cancelled: true };
    let data;
    try { data = await readBytes(g.path); } catch { skipped.push({ name: g.r.name, why: 'could not be read' }); continue; }
    if (!data.length) { skipped.push({ name: g.r.name, why: 'is empty' }); continue; }
    if (n && bytes + data.length > MAX_ZIP) { over++; continue; }
    entries[`${g.r.folder}/${g.r.name}`] = [data, { level: 0 }]; // folder = the class; the file straight inside it
    bytes += data.length; n++;
  }
  if (!n) return { sent: 0, skipped, left: plan.left + over, name: plan.zipName };
  const zipped = zipSync(entries);
  const done = { sent: n, skipped, left: plan.left + over, name: plan.zipName };
  if (Platform.OS === 'web') return { ...done, bytes: zipped };
  await purgeShareCache();
  const dest = shareDir() + plan.zipName;
  await writeBytes(dest, zipped);
  return { ...done, dest };
}

/** Opens the share sheet for a zip made by buildZip (on the web preview it is downloaded instead). */
export async function shareZip(res) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([res.bytes], { type: 'application/zip' }));
    const a = document.createElement('a');
    a.href = url; a.download = res.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return;
  }
  await shareFile(res.dest, { name: res.name, mime: 'application/zip', title: 'Send to Quill' });
}

/** The line shown when it is over: how many files went in, how many were skipped and why. */
export function quillSummary(res) {
  const bits = [`${res.sent} file${res.sent === 1 ? '' : 's'} in the zip.`];
  if (res.skipped.length) { const why = [...new Set(res.skipped.map((s) => s.why))]; bits.push(`${res.skipped.length} skipped: ${why.length === 1 ? why[0] : 'not available'}.`); }
  if (res.left) bits.push(`${res.left} older file${res.left === 1 ? '' : 's'} did not fit in one zip.`);
  return bits.join(' ');
}

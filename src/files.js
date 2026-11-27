import { Platform, Linking } from 'react-native';
import { base64ToBytes, bytesToBase64 } from './cksign';
import { CHUNK_RAW, canRead, ckLookup } from './cloudcore';

const FS = () => require('expo-file-system/legacy');
const safeName = (name) => String(name || 'file').replace(/[^\w.\- ]+/g, '_');
const safeId = (id) => String(id).replace(/[^\w\-]+/g, '_');

/** iOS changes the app's folder path after an update, so a stored absolute path goes stale.
 *  This re-roots anything under ".../Documents/" onto the current folder (old saved paths heal too). */
export function resolveLocal(p) {
  if (!p || Platform.OS === 'web' || /^(data|blob|https?):/.test(p)) return p;
  const fs = FS();
  const m = String(p).match(/\/Documents\/(.*)$/);
  if (m) return fs.documentDirectory + m[1];
  if (!/^file:|^\//.test(p)) return fs.documentDirectory + p;
  return p;
}

export async function fileExists(p) {
  if (!p || Platform.OS === 'web') return !!p;
  try { return !!(await FS().getInfoAsync(resolveLocal(p))).exists; } catch { return false; }
}

async function attachmentsDir() {
  const fs = FS();
  const dir = fs.documentDirectory + 'attachments/';
  await fs.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  return dir;
}

// File-system access only exists on device; on web we fall back to opening the URL.
export async function downloadFile(url, name, id) {
  if (Platform.OS === 'web') return url;
  const fs = FS();
  const dest = (await attachmentsDir()) + (id ? safeId(id) : Date.now()) + '-' + safeName(name);
  if (id && (await fs.getInfoAsync(dest)).exists) return dest;
  const r = await fs.downloadAsync(url, dest);
  if (r.status !== 200) { await fs.deleteAsync(dest, { idempotent: true }); const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
  return r.uri;
}

/** Copies a picked file into the app's own storage so it still opens (and uploads) later with no connection. */
export async function saveLocal(uri, name) {
  if (Platform.OS === 'web') return uri;
  const dest = (await attachmentsDir()) + Date.now() + '-' + safeName(name);
  await FS().copyAsync({ from: uri, to: dest });
  return dest;
}

/**
 * Downloads one file from its iCloud chunk records straight onto the device.
 * Big files are written piece by piece (never held in memory whole); if the piece-writer is not available, it falls
 * back to building the file in memory, which is fine for ordinary sizes.
 */
export async function saveFromCloud(cfg, file, onProgress) {
  if (!canRead(cfg)) { const e = new Error('This copy of the app can’t open files on this Wi-Fi. Update Classroom Feed in TestFlight.'); e.code = 'NO_KEY'; throw e; }
  const chunks = file.chunks || Math.max(1, Math.ceil((file.size || 0) / CHUNK_RAW));
  const prefix = file.p || `fc-${file.id}`;
  const group = async (i) => {
    const names = [];
    for (let j = i; j < Math.min(chunks, i + 3); j++) names.push(`${prefix}-${j}`);
    const recs = await ckLookup(cfg, names, 60000);
    return names.map((n) => {
      const r = recs.find((x) => x.recordName === n);
      if (!r || !r.fields || !r.fields.data) { const e = new Error('This file is not in iCloud yet'); e.code = 'NOT_IN_CLOUD'; throw e; }
      return r.fields.data.value;
    });
  };
  if (Platform.OS === 'web') {
    const parts = [];
    for (let i = 0; i < chunks; i += 3) { parts.push(...(await group(i))); if (onProgress) onProgress(Math.min(chunks, i + 3), chunks); }
    return `data:${file.mime || 'application/octet-stream'};base64,` + parts.join('');
  }
  const dest = (await attachmentsDir()) + safeId(file.id) + '-' + safeName(file.name);
  // Piece-by-piece writer (the newer expo-file-system File API). Any problem creating it just means "use the simple way".
  let handle = null, fileObj = null;
  if (chunks > 6) {
    try {
      const { File } = require('expo-file-system');
      fileObj = new File(dest);
      if (fileObj.exists) fileObj.delete();
      fileObj.create();
      handle = fileObj.open();
    } catch { handle = null; }
  }
  if (handle) {
    let wrote = true;
    try {
      for (let i = 0; i < chunks; i += 3) {
        const parts = await group(i);
        try { for (const p of parts) handle.writeBytes(base64ToBytes(p)); } catch { wrote = false; break; }
        if (onProgress) onProgress(Math.min(chunks, i + 3), chunks);
      }
    } finally { try { handle.close(); } catch {} }
    if (wrote) {
      const info = await FS().getInfoAsync(dest);
      if (info.exists && (!file.size || info.size === file.size)) return dest;
    }
    await FS().deleteAsync(dest, { idempotent: true }).catch(() => {});
  }
  const parts = [];
  for (let i = 0; i < chunks; i += 3) { parts.push(...(await group(i))); if (onProgress) onProgress(Math.min(chunks, i + 3), chunks); }
  await FS().writeAsStringAsync(dest, parts.join(''), { encoding: 'base64' });
  return dest;
}

/** One slice of a local file as base64 (for uploading it to iCloud in chunks). */
export async function readSliceBase64(uri, position, length) {
  if (Platform.OS === 'web') {
    const buf = new Uint8Array(await (await fetch(uri)).arrayBuffer());
    return bytesToBase64(buf.subarray(position, position + length));
  }
  return FS().readAsStringAsync(resolveLocal(uri), { encoding: 'base64', position, length });
}

/**
 * A whole file as bytes. Goes straight to bytes (the way a big zip is read in ziplib.js: the base64 route makes several huge strings
 * and ran an iPad out of memory) and only falls back to base64 if the byte reader is not available.
 */
export async function readBytes(path) {
  if (Platform.OS === 'web') return new Uint8Array(await (await fetch(path)).arrayBuffer());
  const uri = resolveLocal(path);
  try { const { File } = require('expo-file-system'); return await new File(uri).bytes(); } catch { /* fall back to base64 */ }
  return base64ToBytes(await FS().readAsStringAsync(uri, { encoding: 'base64' }));
}
/** Writes bytes to a new file (replacing one of that name); the folder is made if it is not there. */
export async function writeBytes(path, bytes) {
  const fs = FS();
  await fs.makeDirectoryAsync(path.slice(0, path.lastIndexOf('/') + 1), { intermediates: true }).catch(() => {});
  await fs.deleteAsync(path, { idempotent: true }).catch(() => {});
  try { const { File } = require('expo-file-system'); new File(path).write(bytes); return; } catch { /* fall back to base64 */ }
  await fs.writeAsStringAsync(path, bytesToBase64(bytes), { encoding: 'base64' });
}

export async function fileSize(path) {
  if (Platform.OS === 'web') { try { return (await (await fetch(path)).blob()).size; } catch { return 0; } }
  try { const info = await FS().getInfoAsync(resolveLocal(path)); return info.exists ? info.size || 0 : 0; } catch { return 0; }
}

export async function removeLocal(path) {
  if (Platform.OS === 'web' || !path) return;
  try { await FS().deleteAsync(resolveLocal(path), { idempotent: true }); } catch {}
}

/** Opens the share sheet for a saved file (Save to Files, AirDrop, open in another app…). */
export async function openFile(path) {
  if (Platform.OS === 'web') { Linking.openURL(path); return; }
  const Sharing = require('expo-sharing');
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(resolveLocal(path));
}

// What iOS calls each kind of file; the share sheet uses it to offer the apps that can take that kind (Quill takes PDFs and images).
const UTI = { pdf: 'com.adobe.pdf', png: 'public.png', jpg: 'public.jpeg', jpeg: 'public.jpeg', heic: 'public.heic', gif: 'com.compuserve.gif', txt: 'public.plain-text', rtf: 'public.rtf',
  doc: 'com.microsoft.word.doc', docx: 'org.openxmlformats.wordprocessingml.document', ppt: 'com.microsoft.powerpoint.ppt', pptx: 'org.openxmlformats.presentationml.presentation',
  xls: 'com.microsoft.excel.xls', xlsx: 'org.openxmlformats.spreadsheetml.sheet', zip: 'public.zip-archive' };
/** Where files wait to be handed to another app (cache folder: iOS may clear it when space runs low). */
export const shareDir = () => FS().cacheDirectory + 'share/';
/** A file name that is safe on every file system and never starts with a dot (a dotted name counts as hidden and some apps skip it). */
export const cleanName = (name) => String(name || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_').replace(/^[.\s]+/, '').replace(/[.\s]+$/, '');
/** Takes copies out of the share folder once they are a day old (the other app has had its time to read them). */
export async function purgeShareCache() {
  if (Platform.OS === 'web') return;
  const fs = FS(), dir = shareDir();
  let names = [];
  try { names = await fs.readDirectoryAsync(dir); } catch { return; } // the folder is not there yet: nothing to clean
  for (const n of names) {
    try {
      const info = await fs.getInfoAsync(dir + n);
      if (info.exists && info.modificationTime && Date.now() / 1000 - info.modificationTime > 24 * 3600) await fs.deleteAsync(dir + n, { idempotent: true });
    } catch { /* one odd name must not stop the rest */ }
  }
}
/** The same name in plain letters only (for a file system that refuses accents or Hebrew in a name). */
export const plainName = (name) => String(name || '').replace(/[^\x20-\x7E]+/g, '_');
/**
 * The file under its real name: the copy in the app's storage is called "<id>-<name>", and that prefix would become the title in the other
 * app. If this device will not store that exact name, the plain-letters version is tried, and last of all the file itself is shared.
 */
async function copyWithRealName(path, name) {
  const fs = FS();
  const clean = cleanName(name);
  if (!clean) return resolveLocal(path);
  const m = clean.match(/(\.[A-Za-z0-9]{1,6})$/), ext = m ? m[1] : '';
  const short = clean.length > 100 ? clean.slice(0, 100 - ext.length) + ext : clean;
  const from = resolveLocal(path);
  if (from === shareDir() + short) return from; // already there under that name (a zip that was just made)
  await fs.makeDirectoryAsync(shareDir(), { intermediates: true }).catch(() => {});
  for (const n of [short, plainName(short)]) {
    try {
      const dest = shareDir() + n;
      if (from === dest) return dest;
      await fs.deleteAsync(dest, { idempotent: true });
      await fs.copyAsync({ from, to: dest });
      return dest;
    } catch { /* try the next name */ }
  }
  return from; // could not copy: share the file as it is
}
/**
 * Opens the iOS share sheet for a file that is on the device, ready for one app to take it ("Send to Quill"). Unlike openFile it
 * hands iOS the file's real name and type, so the receiving app shows "Biology review - Nov 19.pdf" and lists the right apps.
 */
export async function shareFile(path, { name, mime, title } = {}) {
  if (Platform.OS === 'web') { Linking.openURL(path); return; }
  const Sharing = require('expo-sharing');
  if (!(await Sharing.isAvailableAsync())) { const e = new Error('Sharing is not available on this device'); e.code = 'NO_SHARE'; throw e; }
  const ext = String(name || path).split('?')[0].split('.').pop().toLowerCase();
  const uri = await copyWithRealName(path, name);
  await Sharing.shareAsync(uri, { mimeType: mime || undefined, UTI: UTI[ext] || 'public.data', dialogTitle: title || undefined });
}

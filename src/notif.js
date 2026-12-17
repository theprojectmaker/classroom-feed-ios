// Notifications as Google Classroom lists them ("New assignment from …", "New material from …", "New grade from …",
// "New private comment from …"). They are BUILT from the posts this app already has (so they work on every Wi-Fi, with nothing extra to fetch), and what
// has been read is kept on this device: everything up to the last "Mark all as read", plus single rows opened since.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { load, save } from './lib';
import { DAY, realName } from './util';
import { fullName } from './banner';

/** The comments of a thread: [{ who, text }]. A "NAME • Dec 9" line starts one, the lines under it are its text. */
export function parseThread(raw) {
  const out = [];
  for (const line of String(raw || '').split('\n')) {
    const m = line.match(/^(.{2,80}?) [•·] (.{2,40})$/);
    if (m && /^(today|yesterday|just now|edited|\d{1,2}:\d\d|[A-Z][a-z]{2} \d{1,2})/i.test(m[2])) out.push({ who: m[1].trim(), text: '' });
    else if (out.length) out[out.length - 1].text += (out[out.length - 1].text ? '\n' : '') + line.trim();
  }
  return out;
}
/** Your own name as Classroom writes it: the one that comments in the most classes (a teacher only writes in their own). */
export function ownName(items) {
  const by = new Map();
  for (const i of items || []) for (const c of parseThread(i && i.comments)) { const k = c.who.toLowerCase(); if (!by.has(k)) by.set(k, new Set()); by.get(k).add(i.course); }
  const top = [...by].sort((a, b) => b[1].size - a[1].size)[0];
  return top && top[1].size >= 2 ? top[0] : '';
}

/** The list, newest first. Each row: { id, at, title, sub, who, course, itemId, kind }. */
export function buildNotifs(items, now = Date.now()) {
  const out = [];
  const since = now - 120 * DAY, me = ownName(items), late = new Map(); // late: day -> older posts that were only added then
  for (const i of items || []) {
    if (!i || i.kind === 'study' || i.kind === 'email') continue;
    const who = realName(i.author) ? String(i.author).trim() : '';
    const from = who ? ` from ${who}` : '';
    const posted = i.posted_at || i.created_at || 0;
    const base = { who, course: i.course, itemId: i.id };
    const added = i.created_at || 0;
    if (posted && added - posted > 2 * DAY) { // it was already old when it arrived: counted, never announced one by one
      const day = new Date(added).toDateString(), g = late.get(day) || { at: 0, n: 0, itemId: i.id };
      g.n++; if (added > g.at) { g.at = added; g.itemId = i.id; } late.set(day, g);
    } else if (posted > since) {
      if (i.kind === 'announcement') out.push({ ...base, id: `${i.id}:post`, kind: 'post', at: posted, title: `New announcements${from}`, sub: `${fullName(i.course)} • See details` });
      else if (i.kind === 'material') out.push({ ...base, id: `${i.id}:post`, kind: 'post', at: posted, title: `New material${from}`, sub: `${i.title} • See details` });
      else out.push({ ...base, id: `${i.id}:post`, kind: 'post', at: posted, title: `New assignment${from}`, sub: `${i.title} • See details` });
    }
    const note = String(i.change_note || i.changeNote || '');
    const changed = i.changed_at || 0;
    if (i.grade && String(i.grade).trim()) {
      // when it was graded: the moment the app noticed it when that is known, else shortly after it was due
      const at = /grade/i.test(note) && changed ? changed : i.dueAt && i.dueAt < now && i.dueAt > posted ? i.dueAt + 3600e3 : posted;
      if (at > since) out.push({ ...base, id: `${i.id}:grade`, kind: 'grade', at, title: `New grade${from}`, sub: `${i.title} • View grade` });
    }
    if (/comment/i.test(note) && changed > since) { // only your teacher's: never one you wrote yourself
      const last = parseThread(i.comments).pop();
      if (last && last.who.toLowerCase() !== me) out.push({ ...base, who: last.who, id: `${i.id}:comment:${changed}`, kind: 'comment', at: changed, title: `New private comment from ${last.who}`, sub: `${i.title} • View comment` });
    }
  }
  for (const [day, g] of late) if (g.at > since) out.push({ id: `late:${day}`, kind: 'late', at: g.at, who: 'Classroom', course: '', itemId: '', title: `${g.n} old assignment${g.n === 1 ? '' : 's'} added to Classroom`, sub: '' });
  return out.sort((a, b) => b.at - a.at);
}

// What has been read: { at: everything at or before this is read, ids: single rows read since (id -> 1) }.
let ST = { at: 0, ids: {} };
let loading = null;
const subs = new Set();
const emit = () => subs.forEach((f) => f());
const subscribe = (f) => { subs.add(f); return () => { subs.delete(f); }; };
const get = () => ST;
let timer = null;
const persist = () => { clearTimeout(timer); timer = setTimeout(() => save('notifRead', ST), 250); };

function loadRead() {
  if (!loading) {
    loading = load('notifRead', null).then((v) => {
      // the first time: only the last three days count as news (the whole history is not "unread")
      ST = v && typeof v.at === 'number' ? { at: v.at, ids: v.ids || {} } : { at: Date.now() - 3 * DAY, ids: {} };
      if (!v) persist();
      emit();
    });
  }
  return loading;
}

export const markAllRead = () => { ST = { at: Date.now(), ids: {} }; emit(); persist(); };
export const markRead = (id) => { if (ST.ids[id]) return; const ids = { ...ST.ids, [id]: 1 }; const keys = Object.keys(ids); if (keys.length > 400) delete ids[keys[0]]; ST = { ...ST, ids }; emit(); persist(); };
export const isUnread = (n, st = ST) => n.at > st.at && !st.ids[n.id];

/** The notifications for these posts, with what is unread (re-renders when something is read). */
export function useNotifs(items) {
  useEffect(() => { loadRead(); }, []);
  const st = useSyncExternalStore(subscribe, get, get);
  const list = useMemo(() => buildNotifs(items), [items]);
  const unread = useMemo(() => list.reduce((n, x) => n + (isUnread(x, st) ? 1 : 0), 0), [list, st]);
  return { list, unread, st };
}

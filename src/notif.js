// Notifications as Google Classroom lists them ("New assignment from …", "New material from …", "New grade from …", "Reminder: Due
// tomorrow"). They are BUILT from the posts this app already has (so they work on every Wi-Fi, with nothing extra to fetch), and what
// has been read is kept on this device: everything up to the last "Mark all as read", plus single rows opened since.
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { load, save } from './lib';
import { DAY, isDone, isWork, realName } from './util';
import { fullName } from './banner';

/** The list, newest first. Each row: { id, at, title, sub, who, course, itemId, kind }. */
export function buildNotifs(items, now = Date.now()) {
  const out = [];
  const since = now - 120 * DAY;
  for (const i of items || []) {
    if (!i || i.kind === 'study' || i.kind === 'email') continue;
    const who = realName(i.author) ? String(i.author).trim() : '';
    const from = who ? ` from ${who}` : '';
    const posted = i.posted_at || i.created_at || 0;
    const base = { who, course: i.course, itemId: i.id };
    if (posted > since) {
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
    if (/comment/i.test(note) && changed > since) out.push({ ...base, id: `${i.id}:comment:${changed}`, kind: 'comment', at: changed, title: 'New private comments', sub: `${i.title} • View comments` });
    if (isWork(i) && !isDone(i) && i.dueAt && i.dueAt > now && i.dueAt - now < 36 * 3600e3) {
      const day = new Date(i.dueAt).toDateString() === new Date(now).toDateString() ? 'today' : 'tomorrow';
      out.push({ ...base, id: `${i.id}:due:${day}`, kind: 'due', at: Math.min(now, Math.max(i.dueAt - 24 * 3600e3, now - 6 * 3600e3)), title: `Reminder: Due ${day}`, sub: `${i.title}${from} • View assignment` });
    }
  }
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
  // the clock moves on: a "Due tomorrow" reminder comes and goes with time, and the iPad's sidebar (which shows the count) is never closed
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => { const t = setInterval(() => setMinute(Math.floor(Date.now() / 60000)), 60000); return () => clearInterval(t); }, []);
  const list = useMemo(() => buildNotifs(items, minute * 60000), [items, minute]);
  const unread = useMemo(() => list.reduce((n, x) => n + (isUnread(x, st) ? 1 : 0), 0), [list, st]);
  return { list, unread, st };
}

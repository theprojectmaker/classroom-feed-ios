// What the engine's raw state means in plain words: connection, the PC, a scan in progress, a turn-in on its way.
import { agoLabel, whenLabel } from './util';
import { reqWord, scopeWaitLine, studyWait } from './study';

const PC_ONLINE_MS = 3 * 60 * 1000;
/** While the app is open it asks the PC to look at Classroom by itself once the PC has not looked for this long. */
export const AUTO_SCAN_MS = 4 * 60 * 1000;
/** ...and four times as long after a check that ended in a problem (signed out of Classroom, say), so a PC that cannot check is not asked again and again. */
export const autoScanGap = (sc) => (sc && sc.err ? 4 * AUTO_SCAN_MS : AUTO_SCAN_MS);

/**
 * Which machine looks at Classroom: the Google cloud server (id "vm") or your PC (id "pc"). The checker machines write who is in charge into
 * iCloud (`cl-lease`) and who waits to take over (`cl-idle`); the engine keeps what it read in `e.who`.
 */
const CLOUD_ID = /^(vm|cloud|gcp|google)/i;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const machineName = (id) => (CLOUD_ID.test(String(id || '')) ? 'the Google cloud server' : 'your PC');
const nameOf = (e) => (e.who && e.who.lease ? machineName(e.who.lease.owner) : 'your PC');

/** For the Settings card "Where it runs": who is in charge, is it alive, and is a backup ready? Each part is { ok, title, sub } for a status row. */
export function whereInfo(e, now = Date.now()) {
  const w = e.who, l = w && w.lease, i = w && w.idle;
  const fresh = (rec, ms) => !!rec && typeof rec.ts === 'number' && rec.ts > 0 && now - rec.ts < ms;
  const c = connInfo(e, now);
  if (!w) return { known: false, ok: null, title: 'Checking where it runs…', sub: '', backup: { ok: null, title: 'Checking for a backup…', sub: '' } };
  let main;
  if (l) {
    const name = machineName(l.owner), alive = fresh(l, 150000);
    main = alive
      ? { ok: true, title: `Running fully on ${name}`, sub: `Checked in ${agoLabel(l.ts, now)}${l.busy ? ' · working on something right now' : ''}` }
      : { ok: false, title: `${cap(name)} has stopped`, sub: `Last seen ${agoLabel(l.ts, now)}. ${fresh(i, 120000) ? `${cap(machineName(i.id))} is about to take over.` : 'Nothing checks Classroom until it is back.'}` };
  } else { // no lease record: the old single-machine setup, or nothing has started yet
    main = c.pcOnline ? { ok: true, title: 'Running fully on your PC', sub: 'This is the only copy: no backup is set up.' }
      : { ok: c.pcKnown ? false : null, title: c.pcKnown ? 'Your PC looks off' : 'Nothing has checked in yet', sub: c.pcLine };
  }
  const backup = fresh(i, 120000)
    ? (i.signedIn === false
      ? { ok: false, title: `Backup: ${machineName(i.id)} is on, but signed out of Classroom`, sub: `It would take over if the one in charge stopped, but could not look at Classroom until you sign in there once${/^pc/i.test(String(i.id)) ? ' (run login.cmd on the PC)' : ''}.` }
      : { ok: true, title: `Backup: ${machineName(i.id)} is ready to take over`, sub: 'If the one in charge stops, it takes over by itself within about 90 seconds, and it steps aside when that one is back.' })
    : { ok: null, title: 'No backup is ready', sub: l && fresh(l, 150000) ? 'The other computer is off, or its watcher is not running.' : 'If this one stops, nothing checks Classroom until it is back.' };
  return { known: true, ...main, backup };
}

export function connInfo(e, now = Date.now()) {
  const mode = e.net.mode;
  const pcName = nameOf(e), PcName = cap(pcName);
  const live = mode === 'bot' || mode === 'icloud';
  const seen = (e.remote && e.remote.pc && e.remote.pc.seen) || 0;
  const pcAge = seen ? now - seen : Infinity;
  // What is known about the PC is only as fresh as this device's own connection: with no connection, say that — never
  // "the PC has not checked in", which would blame the PC for something that is happening on this device.
  const pcOnline = live && pcAge < PC_ONLINE_MS;
  // This copy of the app has no way through a Wi-Fi that only allows Apple (an older copy without iCloud built in).
  const stuck = mode === 'offline' && !e.canReadCloud;
  return {
    mode, live, pcOnline, pcSeen: seen, pcKnown: live && !!seen, stuck, pcName, PcName, pcShort: /^the google/i.test(pcName) ? 'Cloud server' : 'Your PC',
    label: mode === 'bot' ? 'Live' : mode === 'icloud' ? 'Live · iCloud' : mode === 'offline' ? 'Offline' : 'Connecting',
    tone: live ? 'green' : mode === 'offline' ? 'red' : 'gray',
    detail: mode === 'bot' ? 'Connected straight to your bot' : mode === 'icloud' ? 'Connected through iCloud (this Wi-Fi blocks the bot)'
      : mode === 'offline' ? (stuck ? 'This Wi-Fi blocks the bot, and this copy of the app can’t use iCloud yet. Update it in TestFlight.' : 'No connection — showing what is saved on this device')
        : 'Checking the connection…',
    pcLine: !live ? (mode === 'offline' ? `No connection, so ${pcName} can’t be seen from here` : 'Connecting…')
      : !seen ? `${PcName} has not checked in yet`
        : pcOnline ? `${PcName} is on · seen ${agoLabel(seen, now)}` : `${PcName} looks off · last seen ${agoLabel(seen, now)}`,
  };
}

/**
 * The scan card's state: idle | sending | queued | running, with the line to show.
 * `step` (while busy) = which of the three stages is in progress: 0 the request is leaving this device, 1 it waits for the PC to pick it up,
 * 2 the PC is checking Classroom.
 */
export function scanView(e, now = Date.now()) {
  const sc = (e.remote && e.remote.scan) || {};
  const c = connInfo(e, now);
  const op = e.outbox.find((o) => o.t === 'scan');
  const offNote = !c.live || c.pcOnline ? '' : ` ${c.PcName} looks off — it will scan as soon as it is back on.`;
  if (op) {
    const sentSomewhere = !!op.cloud;
    return { phase: 'sending', busy: true, step: sentSomewhere ? 1 : 0, title: sentSomewhere ? 'Request sent' : 'Sending the request…',
      line: !e.canSend || (!c.live && !sentSomewhere) ? 'It will go out as soon as you are connected.' : sentSomewhere ? `Waiting for ${c.pcName} to pick it up.` + offNote : `Reaching ${c.pcName}…` };
  }
  if ((sc.req || 0) > (sc.start || 0)) return { phase: 'queued', busy: true, step: 1, title: `${c.PcName} got the request`, line: 'Starting the check…' + offNote };
  if ((sc.start || 0) > (sc.end || 0) && now - sc.start < 12 * 60 * 1000) {
    const mins = Math.floor((now - sc.start) / 60000);
    // A check you asked for: follow it. One of the PC's own routine checks (every minute on school days): just mention it,
    // and leave the button usable.
    if (sc.by === 'app') return { phase: 'running', busy: true, step: 2, title: 'Checking Google Classroom…', line: (sc.note || 'Looking at your classes') + (mins >= 4 ? ' · taking longer than usual' : '') };
    return { phase: 'auto', busy: false, title: 'Check for new work', line: `${c.PcName} is checking Classroom right now (it does this by itself on school days).` };
  }
  if (sc.end) {
    const what = sc.err ? sc.err : sc.sent ? `${sc.sent} new post${sc.sent === 1 ? '' : 's'} found` : 'Nothing new';
    return { phase: 'idle', busy: false, error: !!sc.err, fresh: now - sc.end < 3 * 60 * 1000 && !sc.err, found: sc.sent || 0, title: 'Check for new work', line: `Last checked ${whenLabel(sc.end)} · ${what}` };
  }
  return { phase: 'idle', busy: false, title: 'Check for new work', line: `Ask ${c.pcName} to look at Google Classroom right now.` };
}

/** When the app's own automatic check is due: milliseconds from now (0 = due), or -1 when it is switched off. */
export function autoScanIn(e, now = Date.now()) {
  if (e.cfg && e.cfg.autoScan === false) return -1;
  const sc = (e.remote && e.remote.scan) || {};
  return Math.max(0, (sc.end || 0) + autoScanGap(sc) - now);
}

/**
 * A study sheet that was asked for and has not arrived: what to show on its "Making your sheet…" card.
 * -> { late, title, line }. `late` = it has taken longer than a normal wait (the card then says "Still working — check back soon").
 */
export function studyView(e, q, now = Date.now()) {
  const c = connInfo(e, now);
  const op = e.outbox.find((o) => o.id === q.op);
  const off = c.live && c.pcKnown && !c.pcOnline ? ` ${c.PcName} looks off: it starts as soon as it is back on.` : '';
  const big = studyWait(q) > 15 * 60 * 1000; // a whole class, picked assignments, a guide or a worksheet: much more to read and write, so the wording and the wait are longer
  if (now - q.at > studyWait(q)) return { late: true, title: 'Still working — check back soon', line: off ? off.trim() : `It can take a while when ${c.pcName} is busy${big ? ' and the sheet is big' : ''}. Pull down to refresh.` };
  const title = `Making your ${reqWord(q)}…`;
  if (op) { // the request has not been handed over yet, or is waiting in iCloud for the PC to take it
    if (!e.canSend) return { late: false, title, line: !e.cfg.token && !e.canWriteCloud ? 'This copy of the app can’t send requests yet. Sign in under Settings, or update Classroom Feed in TestFlight.' : 'Waiting for a connection. It goes out as soon as you are online.' };
    return { late: false, title, line: (op.cloud ? `Sent through iCloud. Waiting for ${c.pcName}.` : 'Sending the request…') + off };
  }
  return { late: false, title, line: (big ? scopeWaitLine(q) : `${c.PcName} is writing it. About a minute.`) + off };
}

/**
 * A turn-in's progress as three steps the user can follow:
 *   sent (the request left this device) -> picked up (the bot + PC have it) -> finished (Classroom says turned in).
 */
export function turninView(e, item) {
  const op = e.outbox.find((o) => o.t === 'turnin' && o.item === item.id && !o.cancel);
  const live = e.remote && e.remote.turn && e.remote.turn[item.id];
  const state = live ? live[0] : item.turnin;
  const note = live ? live[1] : item.turnin_note;
  const at = live ? live[2] : item.turnin_at;
  const who = nameOf(e), R = (o) => ({ ...o, PcName: cap(who) }); // PcName: what the app calls the machine that does it (the cloud server or your PC)
  if (op) return R({ stage: op.cloud || e.net.mode === 'bot' ? 1 : 0, state: 'queued', note: op.cloud ? `Sent through iCloud — waiting for ${who}` : !e.canSend || e.net.mode === 'offline' ? 'Waiting for a connection' : 'Sending…', at: op.ts, pending: true  });
  if (state === 'queued') return R({ stage: 2, state, note: note || `${cap(who)} is handing it in`, at  });
  if (state === 'done') return R({ stage: 3, state, note: note || 'Turned in', at  });
  if (state === 'failed' || state === 'unsupported') return R({ stage: 2, state, note: note || 'It could not be turned in', at, failed: true  });
  return R({ stage: -1, state: ''  });
}

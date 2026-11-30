// The class banner of the phone / iPad app: the teacher's theme picture (the one Classroom shows on the class card) under a soft dark fade,
// the class name in white, its section under it and the teacher's name in capitals at the bottom. Used by the Classes list, the Stream
// and the Study pickers. The picture is read off Classroom by the checker, shrunk, and kept in iCloud (`banner-<class id>`), so it shows
// on a Wi-Fi that reaches Apple only; the app downloads it once and keeps it on the device. Until it is there (or when it cannot be
// loaded) the banner is a gradient in the class's own colour, so a card is never empty.
import React, { useContext, useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { AppCtx } from './ctx';
import { Text } from './fonts';
import { classMeta, classTone } from './theme';
import { classSection } from './classes';
import { canRead, readBanner } from './cloudcore';
import { load, save } from './lib';
import { niceCourse } from './util';

/** A colour a bit darker (amount < 0) or lighter (> 0): '#1A73E8' -> '#1359b5'. */
export function shade(hex, amount) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return hex || '#5F6368';
  const n = parseInt(m[1], 16), ch = (v) => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  return '#' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => ch(v).toString(16).padStart(2, '0')).join('');
}

/** The name as Classroom prints it on the card ("INTRO TO BUSINESS (SM) 2026-27"): the full name it reported, else the short one. */
export const fullName = (name) => { const m = classMeta(name); return (m && m.full) || niceCourse(name); };

const MEM = new Map();   // class id -> { ver, uri } (the pictures already loaded in this run)
const BUSY = new Map();  // class id -> the download that is under way
/**
 * The picture of a class as a data address ('' until it is here). It comes from this device's copy when that is the current version
 * (`imgv` in the class list), else from iCloud once; iCloud is only asked when the class list says a picture exists.
 */
export function useBannerUri(meta) {
  const e = useContext(AppCtx);
  const ck = e && e.ck;
  const [, bump] = useState(0);
  const id = meta && meta.id, ver = meta && meta.imgv;
  useEffect(() => {
    if (!id || !ver) return undefined;
    const hit = MEM.get(id);
    if (hit && hit.ver === ver) return undefined;
    let dead = false;
    (async () => {
      const cached = await load('bn:' + id, null);
      if (cached && cached.ver === ver && cached.uri) MEM.set(id, cached);
      else if (ck && canRead(ck)) {
        if (!BUSY.has(id)) {
          BUSY.set(id, readBanner(ck, id).then((r) => { if (r) { MEM.set(id, r); save('bn:' + id, r); } }).catch(() => {}).finally(() => BUSY.delete(id)));
        }
        await BUSY.get(id);
      }
      if (!dead) bump((n) => n + 1);
    })();
    return () => { dead = true; };
  }, [id, ver, ck && ck.container]); // eslint-disable-line react-hooks/exhaustive-deps
  const hit = id ? MEM.get(id) : null;
  return hit && ver && hit.ver === ver ? hit.uri : '';
}

export function Banner({ name, height = 134, radius = 12, teacher, menu, children, style, showTeacher = true }) {
  const [bad, setBad] = useState(false);
  const meta = classMeta(name), tone = classTone(name);
  const uri = useBannerUri(meta);
  const img = uri && !bad ? uri : '';
  const sec = classSection(name);
  return (
    <View style={[s.box, { height, borderRadius: radius }, style]}>
      {img ? (
        <Image source={{ uri: img }} style={s.img} resizeMode="cover" onError={() => setBad(true)} accessibilityIgnoresInvertColors />
      ) : (
        <>
          <LinearGradient colors={[shade(tone.solid, -0.12), shade(tone.solid, -0.45)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={[s.dotA, { backgroundColor: shade(tone.solid, 0.35) }]} />
          <View style={[s.dotB, { backgroundColor: shade(tone.solid, 0.2) }]} />
        </>
      )}
      <LinearGradient colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0.2)', 'rgba(0,0,0,0)']} locations={[0, 0.45, 0.8]} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.3)']} start={{ x: 0, y: 0.5 }} end={{ x: 0, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={s.text} pointerEvents="none">
        <Text style={s.title} numberOfLines={2}>{fullName(name)}</Text>
        {!!sec && <Text style={s.sec} numberOfLines={1}>{sec}</Text>}
      </View>
      {showTeacher && !!teacher && <Text style={s.teacher} numberOfLines={1} pointerEvents="none">{String(teacher).toUpperCase()}</Text>}
      {menu}
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  box: { overflow: 'hidden', backgroundColor: '#3C4043' },
  img: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  dotA: { position: 'absolute', right: -50, top: -70, width: 250, height: 250, borderRadius: 125, opacity: 0.22 },
  dotB: { position: 'absolute', right: 110, bottom: -110, width: 190, height: 190, borderRadius: 95, opacity: 0.16 },
  text: { position: 'absolute', left: 16, top: 12, right: 56 },
  title: { fontSize: 22, lineHeight: 27, color: '#fff', textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  sec: { fontSize: 12.5, lineHeight: 17, color: '#fff', marginTop: 4, textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
  teacher: { position: 'absolute', left: 16, bottom: 12, right: 16, fontSize: 11.5, letterSpacing: 0.3, color: '#fff', textShadowColor: 'rgba(0,0,0,0.4)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } },
});

// Notifications, laid out like the phone / iPad app: a tinted bar with a close button, the settings cog and a menu; an "All" chip with
// "Mark all as read" on the right; and a centred column of rows, each a round picture, a bold title with the time on the right and a
// second line ("Class or assignment • See details"). Unread rows are bold, read ones fade.
import React, { useContext, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { AppCtx } from '../ctx';
import { T, avatarColor } from '../theme';
import { Bar, BarBtn, BarTitle } from '../bars';
import { MIcon, Text } from '../ui';
import { isUnread, markAllRead, markRead, useNotifs } from '../notif';

const startOfDay = (ms) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** "6:02 PM" for today, "Yesterday", then "Nov 25" (with the year when it is not this one). */
export function notifWhen(ms, now = Date.now()) {
  const days = Math.round((startOfDay(now) - startOfDay(ms)) / 86400000);
  if (days <= 0) return new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 1) return 'Yesterday';
  const sameYear = new Date(ms).getFullYear() === new Date(now).getFullYear();
  return new Date(ms).toLocaleDateString([], sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
const initialOf = (name) => { const t = String(name || '?').trim(); const m = t.match(/[A-Za-zÀ-ɏ֐-׿]/); return (m ? m[0] : t.charAt(0) || '?').toUpperCase(); };

function Row({ n, unread, onPress }) {
  const bold = unread ? '500' : '400';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${n.title}. ${n.sub}`} style={({ pressed, hovered }) => [s.row, (pressed || hovered) && { backgroundColor: '#1F1F1F0D' }]}>
      <View style={[s.av, { backgroundColor: avatarColor(n.who || n.course), opacity: unread ? 1 : 0.7 }]}>
        {n.kind === 'due' ? <MIcon n="clock-alert-outline" s={22} c="#fff" /> : <Text style={s.avTxt}>{initialOf(n.who || n.course)}</Text>}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={s.line}>
          <Text style={[s.title, { fontWeight: bold, color: unread ? T.ink : '#5F6368' }]} numberOfLines={2}>{n.title}</Text>
          <Text style={[s.time, { fontWeight: bold, color: unread ? T.ink : '#747775' }]}>{notifWhen(n.at)}</Text>
        </View>
        <Text style={[s.sub, { fontWeight: bold, color: unread ? T.sub : '#747775' }]} numberOfLines={2}>{n.sub}</Text>
      </View>
    </Pressable>
  );
}

export function NotificationsScreen() {
  const e = useContext(AppCtx);
  const { list, unread, st } = useNotifs(e.items);
  const [only, setOnly] = useState(false);
  const [more, setMore] = useState(1);
  const shown = useMemo(() => (only ? list.filter((n) => isUnread(n, st)) : list), [list, only, st]);
  const page = shown.slice(0, 60 * more);

  const openRow = (n) => { markRead(n.id); e.openItem(n.itemId); };
  const menu = () => e.openMenu([
    { label: 'Mark all as read', mi: 'check-all', onPress: markAllRead },
    { label: only ? 'Show everything' : 'Show unread only', mi: 'filter-variant', onPress: () => setOnly((v) => !v) },
    { label: 'Settings', mi: 'cog-outline', onPress: () => e.goTab('more') },
  ]);

  return (
    <View style={{ flex: 1, backgroundColor: T.bg }}>
      <Bar tint={T.nav} bleed left={<BarBtn mi="close" label="Close" onPress={() => e.goTab('classes')} />}
        right={<><BarBtn mi="cog-outline" label="Notification settings" onPress={() => e.goTab('more')} /><BarBtn mi="dots-horizontal" label="More options" onPress={menu} /></>}>
        <BarTitle>Notifications</BarTitle>
      </Bar>
      <View style={s.filters}>
        <Pressable onPress={() => setOnly(false)} accessibilityRole="button" accessibilityState={{ selected: !only }} style={[s.chip, !only && s.chipOn]}>
          {!only && <MIcon n="check" s={16} c={T.brandOn} />}<Text style={[s.chipTxt, !only && { color: T.brandOn }]}>All</Text>
        </Pressable>
        <Pressable onPress={() => setOnly(true)} accessibilityRole="button" accessibilityState={{ selected: only }} style={[s.chip, only && s.chipOn]}>
          {only && <MIcon n="check" s={16} c={T.brandOn} />}<Text style={[s.chipTxt, only && { color: T.brandOn }]}>Unread{unread ? ` · ${unread > 99 ? '99+' : unread}` : ''}</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={markAllRead} hitSlop={10} accessibilityRole="button"><Text style={[s.link, !unread && { opacity: 0.4 }]}>Mark all as read</Text></Pressable>
      </View>
      <FlatList data={page} keyExtractor={(n) => n.id} contentContainerStyle={s.list} showsVerticalScrollIndicator={false}
        renderItem={({ item: n }) => <View style={s.col}><Row n={n} unread={isUnread(n, st)} onPress={() => openRow(n)} /></View>}
        ListEmptyComponent={<View style={s.empty}><MIcon n="bell-check-outline" s={44} c={T.faint} /><Text style={s.emptyTitle}>{only ? 'Nothing unread' : 'No notifications yet'}</Text><Text style={s.emptyTxt}>New posts, grades and reminders for your classes show up here.</Text></View>}
        ListFooterComponent={shown.length > page.length ? (
          <View style={s.col}><Pressable onPress={() => setMore((m) => m + 1)} style={s.moreBtn} accessibilityRole="button"><Text style={s.link}>Show older</Text></Pressable></View>
        ) : null}
        initialNumToRender={14} windowSize={7} />
    </View>
  );
}

const s = StyleSheet.create({
  filters: { width: '100%', maxWidth: 780, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: '#747775', backgroundColor: T.bg },
  chipOn: { backgroundColor: T.pill, borderColor: T.pill },
  chipTxt: { fontSize: 13.5, fontWeight: '500', color: T.sub },
  link: { fontSize: 13.5, fontWeight: '500', color: T.brand },
  list: { paddingBottom: 120 },
  col: { width: '100%', maxWidth: 780, alignSelf: 'center', paddingHorizontal: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 14, paddingVertical: 14, paddingHorizontal: 8, borderRadius: 12 },
  av: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avTxt: { color: '#fff', fontSize: 18, fontWeight: '500' },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  title: { flex: 1, fontSize: 15, lineHeight: 21, letterSpacing: 0.2 },
  time: { fontSize: 12.5, lineHeight: 21 },
  sub: { fontSize: 12.5, lineHeight: 18, marginTop: 1, letterSpacing: 0.15 },
  empty: { alignItems: 'center', paddingVertical: 80, paddingHorizontal: 30, gap: 8 },
  emptyTitle: { fontSize: 18, color: T.ink, marginTop: 6 },
  emptyTxt: { fontSize: 14, color: T.sub, textAlign: 'center', lineHeight: 20 },
  moreBtn: { alignSelf: 'center', paddingVertical: 16, paddingHorizontal: 20 },
});

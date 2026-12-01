// The top bars of the phone / iPad app: a 64 point row with a round icon button on each side. Home has the "Google Classroom" wordmark, a
// class page has its name (left, centred or none, depending on the tab), Notifications has a tinted bar with a close button. Every bar
// is a plain View, so a screen draws its own (the shell only draws one for the pages that do not).
import React, { useContext } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppCtx } from './ctx';
import { Text } from './fonts';
import { T, avatarColor } from './theme';
import { MIcon } from './ui';

export const BAR_H = 64;

/** A round 48 point button with a 24 point Material icon. */
export function BarBtn({ mi, onPress, label, color = T.ink, size = 24, style }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label || mi} hitSlop={2}
      style={({ pressed, hovered }) => [s.btn, (pressed || hovered) && { backgroundColor: '#1F1F1F14' }, style]}>
      <MIcon n={mi} s={size} c={color} />
    </Pressable>
  );
}

/**
 * The ☰ on the left of a bar. When the sidebar is permanent (an iPad in landscape) the sidebar has its own ☰ at the top, so a bar drops this one
 * (see Bar) and its title lines up with the page instead.
 */
export function MenuBtn({ onPress }) {
  const e = useContext(AppCtx);
  if (e.wide) return null;
  return <BarBtn mi="menu" label="Open the menu" onPress={onPress || e.openDrawer} />;
}

/** The bar itself. `tint` fills it (Notifications); `bleed` lets the tint run up under the status bar too. */
export function Bar({ left, right, children, tint, bleed, style }) {
  const insets = useSafeAreaInsets();
  const e = useContext(AppCtx);
  const up = bleed ? insets.top : 0;
  const lead = e.wide && left && left.type === MenuBtn ? null : left; // a permanent sidebar replaces the bar's own menu button
  return (
    <View style={[s.bar, tint && { backgroundColor: tint }, bleed && { marginTop: -up, paddingTop: up, height: BAR_H + up }, style]}>
      <View style={[s.side, !lead && s.sideNone]}>{lead}</View>
      <View style={s.mid}>{children}</View>
      <View style={[s.side, s.right]}>{right}</View>
    </View>
  );
}

/** "Google Classroom": the coloured "Google" is for the side menu; the bars use plain grey. */
export function Wordmark({ size = 22, colored }) {
  const L = [['G', '#4285F4'], ['o', '#EA4335'], ['o', '#FBBC05'], ['g', '#4285F4'], ['l', '#34A853'], ['e', '#EA4335']];
  return (
    <Text numberOfLines={1} style={{ fontSize: size, lineHeight: size + 6, color: '#444746' }} accessibilityRole="header" accessibilityLabel="Google Classroom">
      {colored ? L.map(([c, col], k) => <Text key={k} style={{ color: col, fontWeight: '500' }}>{c}</Text>) : <Text style={{ fontWeight: '500', color: '#5F6368' }}>Google</Text>}
      <Text style={{ color: '#444746' }}> Classroom</Text>
    </Text>
  );
}

/** The user's round picture (their initial on a colour) in the Home bar: opens Settings. */
export function UserBtn({ name, onPress }) {
  const n = String(name || 'S').trim();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Settings" hitSlop={8} style={s.userHit}>
      <View style={[s.user, { backgroundColor: avatarColor(n) }]}><Text style={s.userTxt}>{n.charAt(0).toUpperCase()}</Text></View>
    </Pressable>
  );
}

/** A title for the middle of a bar: left aligned (default) or centred, with an optional smaller line under it. */
export function BarTitle({ children, sub, center, size = 18 }) {
  return (
    <View style={[s.titleBox, center && { alignItems: 'center' }]}>
      <Text style={{ fontSize: size, lineHeight: size + 6, color: T.ink, textAlign: center ? 'center' : 'left' }} numberOfLines={1}>{children}</Text>
      {!!sub && <Text style={s.sub} numberOfLines={1}>{sub}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { height: BAR_H, flexDirection: 'row', alignItems: 'center', backgroundColor: T.bg, paddingHorizontal: 4 },
  side: { flexDirection: 'row', alignItems: 'center', minWidth: 48 },
  sideNone: { minWidth: 20 },
  right: { justifyContent: 'flex-end', paddingRight: 4 },
  mid: { flex: 1, minWidth: 0, justifyContent: 'center' },
  btn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  userHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  user: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  userTxt: { color: '#fff', fontSize: 15, fontWeight: '500' },
  titleBox: { justifyContent: 'center', paddingHorizontal: 4 },
  sub: { fontSize: 12, lineHeight: 16, color: T.sub },
});

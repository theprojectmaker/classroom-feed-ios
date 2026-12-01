// The plain building blocks of the Study screens and the assignment page: a thin progress line, a thin line that keeps sliding while something is being
// written, a small file-type mark, a heading with a hairline, text buttons and outlined pill buttons. No circles, tints or gradients: white page,
// #1F1F1F text, #DADCE0 hairlines, Google Sans — the look of the real Classroom app.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { T } from './theme';
import { MIcon, Text, fileExt } from './ui';

export const HAIR = T.line;

/** A thin progress line (3 px) on a pale track. value 0..1. */
export function ThinProgress({ value = 0, color = T.brand, track = '#E3E3E3', height = 3, style }) {
  return (
    <View style={[{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }, style]}>
      <View style={{ width: `${Math.max(0, Math.min(100, Math.round((value || 0) * 100)))}%`, height, backgroundColor: color }} />
    </View>
  );
}

/** A thin line with a short stretch that keeps sliding across: "something is being written", with no number to promise. */
export function Indeterminate({ color = T.brand, track = '#E3E3E3', height = 3, style }) {
  const a = useRef(new Animated.Value(0)).current;
  const [w, setW] = useState(0);
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(a, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' }));
    loop.start();
    return () => loop.stop();
  }, [a]);
  return (
    <View onLayout={(ev) => setW(ev.nativeEvent.layout.width)} style={[{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }, style]}>
      <Animated.View style={{ height, width: w * 0.32, backgroundColor: color, transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [-w * 0.32, w] }) }] }} />
    </View>
  );
}

const MARK = { pdf: ['file-pdf-box', '#D93025'], doc: ['file-word-box', '#1A73E8'], docx: ['file-word-box', '#1A73E8'], xls: ['file-excel-box', '#188038'], xlsx: ['file-excel-box', '#188038'], csv: ['file-excel-box', '#188038'],
  ppt: ['file-powerpoint-box', '#E8710A'], pptx: ['file-powerpoint-box', '#E8710A'], png: ['file-image-outline', '#5F6368'], jpg: ['file-image-outline', '#5F6368'], jpeg: ['file-image-outline', '#5F6368'], heic: ['file-image-outline', '#5F6368'],
  gif: ['file-image-outline', '#5F6368'], mp4: ['file-video-outline', '#5F6368'], mov: ['file-video-outline', '#5F6368'], zip: ['folder-zip-outline', '#5F6368'], txt: ['file-document-outline', '#5F6368'] };
/** A small mark for a kind of file (a glyph in the colour Google uses for it): PDF red, Word blue, Excel green, PowerPoint orange. */
export function FileMark({ name, size = 28 }) {
  const [mi, c] = MARK[fileExt(name)] || ['file-outline', '#5F6368'];
  return <MIcon n={mi} s={size} c={c} />;
}

/** A section heading as Classroom prints it: 18 pt, regular, with a hairline under it (a count in grey after it, anything at the right). */
export function SectionHead({ title, count, right, style }) {
  return (
    <View style={[h.wrap, style]}>
      <View style={h.row}>
        <Text style={h.title}>{title}</Text>
        {count != null && count !== '' && <Text style={h.count}>{count}</Text>}
        <View style={{ flex: 1 }} />
        {right}
      </View>
      <View style={h.rule} />
    </View>
  );
}

/** A button that is only text (blue, 14 pt medium): the quiet kind. `icon` puts a small material icon first. */
export function TextBtn({ label, onPress, icon, color = T.brand, disabled, style, hitSlop }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} hitSlop={hitSlop || { top: 4, bottom: 4, left: 2, right: 2 }} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed, hovered }) => [h.textBtn, (pressed || hovered) && { backgroundColor: '#0B57D014' }, disabled && { opacity: 0.4 }, style]}>
      {!!icon && <MIcon n={icon} s={18} c={color} />}
      <Text style={[h.textBtnTxt, { color }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

/** A Material 3 outlined pill (40 high, grey outline, blue text). `on` = filled blue (the one main action of a screen). */
export function PillBtn({ label, onPress, icon, on, disabled, style, a11y }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y || label}
      style={({ pressed, hovered }) => [h.pill, on && h.pillOn, !on && (pressed || hovered) && { backgroundColor: '#0B57D00F' }, on && pressed && { opacity: 0.85 }, disabled && { opacity: 0.4 }, style]}>
      {!!icon && <MIcon n={icon} s={18} c={on ? '#fff' : T.brand} />}
      <Text style={[h.pillTxt, on && { color: '#fff' }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const h = StyleSheet.create({
  wrap: { marginTop: 28 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, minHeight: 36, paddingBottom: 6 }, // a long title leaves the count on a line of its own instead of breaking it
  title: { fontSize: 18, lineHeight: 24, fontWeight: '400', color: T.ink, flexShrink: 1 },
  count: { fontSize: 14, color: T.sub, flexShrink: 0 },
  rule: { height: 1, backgroundColor: T.line },
  textBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 12, borderRadius: 20, justifyContent: 'center' },
  textBtnTxt: { fontSize: 14, fontWeight: '500' },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 40, paddingHorizontal: 20, borderRadius: 20, borderWidth: 1, borderColor: '#747775', backgroundColor: 'transparent' },
  pillOn: { backgroundColor: T.brand, borderColor: T.brand },
  pillTxt: { fontSize: 14, fontWeight: '500', color: T.brand },
});

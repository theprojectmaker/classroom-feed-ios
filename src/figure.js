// Draws a study-sheet figure (a triangle with its angles, parallel lines cut by a line, a graph on a coordinate plane…) with plain React Native
// views only: the installed app has no native SVG module, so lines are thin rotated bars, curves are many short bars, fills are thin strips and
// labels are absolutely placed text. All the geometry is worked out by figlayout.js (plain code, tested with node); this file only turns each op
// into a view. A figure that cannot be drawn simply is not shown: the question text always says everything the figure shows.
import React, { memo, useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Text, comicFamily, useComicFont } from './fonts';
import { T } from './theme';
import { MIcon } from './ui';
import { layoutFig } from './figlayout';

const Op = memo(function Op({ op, comic }) {
  if (op.k === 'seg') {
    return <View pointerEvents="none" style={{ position: 'absolute', left: op.cx - op.len / 2, top: op.cy - op.th / 2, width: op.len, height: op.th, borderRadius: op.th / 2, backgroundColor: op.c, transform: [{ rotate: `${op.ang}rad` }] }} />;
  }
  if (op.k === 'rect') {
    return <View pointerEvents="none" style={{ position: 'absolute', left: op.left, top: op.top, width: op.width, height: op.height, borderWidth: op.bw, borderColor: op.c, backgroundColor: op.fill, borderRadius: op.r }} />;
  }
  if (op.k === 'ring') {
    return <View pointerEvents="none" style={{ position: 'absolute', left: op.left, top: op.top, width: op.size, height: op.size, borderRadius: op.size / 2, borderWidth: op.bw, borderColor: op.c, backgroundColor: op.fill }} />;
  }
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: op.left, top: op.top, width: op.width, height: op.height }}>
      <Text numberOfLines={1} allowFontScaling={false} selectable={false}
        style={[{ fontSize: op.size, lineHeight: op.height, color: op.c, textAlign: op.align }, op.italic && { fontStyle: 'italic' }, comic ? { fontFamily: comicFamily(op.weight) } : { fontWeight: op.weight === 'bold' ? '700' : '400' }]}>{op.s}</Text>
    </View>
  );
});

/**
 * The figure at `width` pixels wide (its height follows). font 'comic' draws its labels in Comic Relief like the rest of a math sheet. Tap = a
 * bigger copy in a pop-up (zoom={false} turns that off). Never throws and shows nothing when there is nothing valid to show.
 */
export function FigureView({ fig, width, font = '', zoom = true, style }) {
  const comicReady = useComicFont();
  const comic = font === 'comic' && comicReady;
  const [big, setBig] = useState(false);
  const lay = useMemo(() => { try { return fig && width > 20 ? layoutFig(fig, width) : null; } catch { return null; } }, [fig, width]);
  if (!lay) return null;
  const label = fig.alt || 'Figure';
  const body = (
    <View style={[{ width: lay.w, height: lay.h }, style]} {...(zoom ? null : { accessible: true, accessibilityRole: 'image', accessibilityLabel: label })}>
      {lay.ops.map((op, i) => <Op key={i} op={op} comic={comic} />)}
    </View>
  );
  if (!zoom) return body;
  return (
    <>
      <Pressable onPress={() => setBig(true)} accessibilityRole="imagebutton" accessibilityLabel={`${label}. Tap to enlarge.`} hitSlop={4}>{body}</Pressable>
      {big && <Zoom fig={fig} font={font} onClose={() => setBig(false)} />}
    </>
  );
}

function Zoom({ fig, font, onClose }) {
  const win = useWindowDimensions();
  const maxW = Math.min(win.width - 48, 960);
  const maxH = Math.max(160, win.height - 220);
  const w = Math.max(160, Math.min(maxW - 32, maxH * (fig.w / fig.h)));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={z.scrim} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close the picture">
        <Pressable style={[z.card, { width: w + 32 }]} onPress={() => {}}>
          <FigureView fig={fig} width={w} font={font} zoom={false} />
          <Pressable onPress={onClose} style={({ pressed }) => [z.close, pressed && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel="Close">
            <MIcon n="close" s={20} c={T.brandOn} /><Text style={z.closeTxt}>Close</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Faint graph paper: the squares behind a figure on a math sheet. */
export function GraphPaper({ width, height, step = 16, color = '#DCE6F3' }) {
  const lines = useMemo(() => {
    const v = [], h = [];
    for (let x = step; x < width; x += step) v.push(x);
    for (let y = step; y < height; y += step) h.push(y);
    return { v, h };
  }, [width, height, step]);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {lines.v.map((x) => <View key={'v' + x} style={{ position: 'absolute', left: x, top: 0, bottom: 0, width: 1, backgroundColor: color }} />)}
      {lines.h.map((y) => <View key={'h' + y} style={{ position: 'absolute', top: y, left: 0, right: 0, height: 1, backgroundColor: color }} />)}
    </View>
  );
}

/** A figure on its own card, `width` pixels wide in all; with `paper` it sits on graph paper (the look of a math worksheet). */
export function FigureCard({ fig, width, font = '', paper, style }) {
  const pad = 8;
  const inner = Math.max(40, Math.round(width - pad * 2 - 2));
  const innerH = Math.round(inner * (fig.h / fig.w));
  const h = innerH + pad * 2 + 2;
  return (
    <View style={[fc.card, { width, height: h }, paper && { backgroundColor: '#FBFCFF' }, style]}>
      {paper && <GraphPaper width={width} height={h} />}
      <View style={{ margin: pad }}><FigureView fig={fig} width={inner} font={font} /></View>
    </View>
  );
}

const fc = StyleSheet.create({
  card: { borderRadius: 12, borderWidth: 1, borderColor: T.line, backgroundColor: '#fff', overflow: 'hidden' },
});
const z = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  card: { backgroundColor: '#fff', borderRadius: 20, padding: 16, alignItems: 'center', maxWidth: '100%' },
  close: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: T.brandSoft, marginTop: 12 },
  closeTxt: { fontSize: 14, fontWeight: '500', color: T.brandOn },
});

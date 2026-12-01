// One place that says how wide the page is and how many columns it can use, so every screen lays itself out the same way on an iPad
// (landscape: a permanent sidebar and two or three columns; portrait: two columns; phone: one) instead of stretching a phone layout.
//   width  the window; side  the permanent sidebar's width (0 when the menu is a pop-over); cw  what is left for the page itself
//   phone < 700 · tablet >= 700 · wide >= 1024 (an iPad in landscape, which is where the sidebar lives)
//   cols   how many equal columns a list / grid can use: 1 below 640 points of page width, 2 from 640, 3 from 1000
//          (an 11" iPad in landscape with the sidebar open has ~906 points of page: 2 columns; with the sidebar shrunk or on a 12.9": 3)
import { useContext } from 'react';
import { useWindowDimensions } from 'react-native';
import { AppCtx } from './ctx';

export const BP = { tablet: 700, wide: 1024, two: 640, three: 1000 };

export function layoutOf(width, height, side = 0) {
  const cw = Math.max(0, width - side);
  return { width, height, side, cw, phone: width < BP.tablet, tablet: width >= BP.tablet, wide: width >= BP.wide, landscape: width > height, cols: cw >= BP.three ? 3 : cw >= BP.two ? 2 : 1 };
}

export function useLayout() {
  const { width, height } = useWindowDimensions();
  const e = useContext(AppCtx);
  return layoutOf(width, height, (e && e.sideW) || 0);
}

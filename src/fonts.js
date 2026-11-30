// Google Classroom's own typeface: Google Sans (it is open source now). Three weights are enough: 400 for text, 500 for
// labels, buttons, tabs and list titles, 700 for the few bold bits. Each weight is imported on its own so only those three
// font files go into the app.
//
// `Text` here is a drop-in for React Native's Text: it turns the usual fontWeight into the right Google Sans file (React Native
// cannot pick a weight out of a custom font by itself) and leaves everything else alone. Until the fonts are loaded — and if
// they ever fail to load — it simply behaves like the normal Text, so the app is never blocked by a font.
import React from 'react';
import { StyleSheet, Text as RNText } from 'react-native';
import * as Font from 'expo-font';
import { useFonts } from 'expo-font';
import { GoogleSans_400Regular } from '@expo-google-fonts/google-sans/400Regular';
import { GoogleSans_500Medium } from '@expo-google-fonts/google-sans/500Medium';
import { GoogleSans_700Bold } from '@expo-google-fonts/google-sans/700Bold';
import { ComicRelief_400Regular } from '@expo-google-fonts/comic-relief/400Regular';
import { ComicRelief_700Bold } from '@expo-google-fonts/comic-relief/700Bold';

const FILES = { GoogleSans_400Regular, GoogleSans_500Medium, GoogleSans_700Bold };
let ready = false;

/* Comic Relief — a free look-alike of Comic Sans (same letter widths), for the math study sheets that mimic the teacher's worksheets.
   Loaded in the background after Google Sans (and on demand by `useComicFont`), so it never holds up the app. A sheet only switches to it
   once it is really loaded; if it never loads, the sheet simply stays in Google Sans. */
const COMIC = { ComicRelief_400Regular, ComicRelief_700Bold };
let comicReady = false, comicLoading = null;
const comicSubs = new Set();
export function loadComic() {
  if (comicReady) return Promise.resolve(true);
  if (!comicLoading) {
    comicLoading = Font.loadAsync(COMIC)
      .then(() => { comicReady = true; comicSubs.forEach((f) => f()); return true; })
      .catch(() => { comicLoading = null; return false; });
  }
  return comicLoading;
}
/** true once Comic Relief is loaded (starts loading it if nothing has yet). */
export function useComicFont() {
  const [ok, setOk] = React.useState(comicReady);
  React.useEffect(() => {
    if (comicReady) { setOk(true); return undefined; }
    const f = () => setOk(true);
    comicSubs.add(f);
    loadComic();
    return () => { comicSubs.delete(f); };
  }, []);
  return ok;
}
/** The Comic Relief file for a font weight ('bold', 600 and up -> bold; anything else regular). */
export const comicFamily = (w) => ((w === 'bold' ? 700 : Number(w) || 400) >= 600 ? 'ComicRelief_700Bold' : 'ComicRelief_400Regular');

/**
 * Loads the fonts. Returns true once they are loaded, have failed, or 3 seconds have passed (the app then carries on with the
 * system font and switches to Google Sans by itself when the fonts do arrive) — so a font can never leave the screen blank.
 */
export function useAppFonts() {
  const [ok, err] = useFonts(FILES);
  const [late, setLate] = React.useState(false);
  React.useEffect(() => { const t = setTimeout(() => setLate(true), 3000); return () => clearTimeout(t); }, []);
  if (ok) ready = true;
  React.useEffect(() => { if (ok) loadComic(); }, [ok]); // the Comic look for the math sheets arrives quietly in the background
  return !!(ok || err || late);
}

const familyFor = (w) => {
  const n = w === 'bold' ? 700 : !w || w === 'normal' ? 400 : Number(w) || 400;
  return n >= 650 ? 'GoogleSans_700Bold' : n >= 450 ? 'GoogleSans_500Medium' : 'GoogleSans_400Regular';
};

export const Text = React.forwardRef(function Text({ style, ...rest }, ref) {
  if (!ready) return <RNText ref={ref} style={style} {...rest} />;
  const flat = StyleSheet.flatten(style) || {};
  const { fontWeight, fontFamily, letterSpacing, ...others } = flat;
  return <RNText ref={ref} {...rest} style={[others, { fontFamily: fontFamily || familyFor(fontWeight), letterSpacing: letterSpacing && letterSpacing > 0 ? letterSpacing : 0 }]} />;
});

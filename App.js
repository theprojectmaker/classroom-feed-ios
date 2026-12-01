import React, { Component, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Updates from 'expo-updates';
import { AppCtx } from './src/ctx';
import { RAIL, SIDEBAR, T, WIDE, setClassMeta } from './src/theme';
import { useEngine } from './src/engine';
import { useAppFonts } from './src/fonts';
import { load, save } from './src/lib';
import { Text, MoreMenu, isOpen, niceCourse, workState } from './src/ui';
import { Bar, BarBtn, BarTitle, MenuBtn } from './src/bars';
import { classLine } from './src/classes';
import { ModalDrawer, Sidebar, useModalDrawer } from './src/nav';
import { ClassesScreen } from './src/screens/Home';
import { ConnChip } from './src/scancard';
import { ClassScreen } from './src/screens/Class';
import { NotificationsScreen } from './src/screens/Notifications';
import { CalendarScreen, FindScreen, TodoScreen } from './src/screens/Lists';
import { SheetScreen, StudyScreen } from './src/screens/Study';
import { StudyBuilder } from './src/screens/StudyBuilder';
import { AttachPicker, ItemScreen, Preview } from './src/screens/Item';
import { ConnectionScreen, MoreScreen, Notice, UpdateStrip, WhatsNew } from './src/screens/More';
import { AddModal } from './src/extra';
import { importZipFile } from './src/ziplib';

/**
 * Over-the-air updates: newer app code is fetched when the app opens AND every time it comes back to the front
 * (iOS keeps apps alive for days, so a launch-only check would almost never run). Right after opening it switches
 * straight to the new version; later on it shows a "tap to restart" strip instead of interrupting.
 */
function useOta() {
  const [st, setSt] = useState({ checking: false, ready: false, note: '', id: (Updates && Updates.updateId) || '' });
  const last = useRef(0), front = useRef(Date.now());
  const check = useCallback(async (manual) => {
    if (__DEV__ || Platform.OS === 'web' || !Updates.isEnabled) { if (manual) setSt((x) => ({ ...x, note: 'Updates only apply to the installed app.' })); return; }
    if (!manual && Date.now() - last.current < 60000) return;
    last.current = Date.now(); setSt((x) => ({ ...x, checking: true, note: '' }));
    try {
      const r = await Updates.checkForUpdateAsync();
      if (r.isAvailable) {
        await Updates.fetchUpdateAsync();
        if (manual || Date.now() - front.current < 8000) { await Updates.reloadAsync(); return; }
        setSt((x) => ({ ...x, checking: false, ready: true }));
      } else setSt((x) => ({ ...x, checking: false, note: manual ? 'You have the newest version.' : '' }));
    } catch { setSt((x) => ({ ...x, checking: false, note: manual ? 'The update server can’t be reached on this Wi-Fi. New versions arrive through TestFlight.' : '' })); }
  }, []);
  useEffect(() => {
    check(false);
    const sub = AppState.addEventListener('change', (a) => { if (a === 'active') { front.current = Date.now(); check(false); } });
    return () => sub.remove();
  }, [check]);
  return useMemo(() => ({ ...st, check: () => check(true), apply: () => Updates.reloadAsync().catch(() => {}) }), [st, check]);
}

const TAB_TITLE = { todo: 'To-do', calendar: 'Calendar', study: 'Study', more: 'Settings' };

function Main() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState('classes');
  const [stack, setStack] = useState([]);
  const [todoSeg, setTodoSeg] = useState('todo');
  const [preview, setPreview] = useState(null);
  const [adding, setAdding] = useState(false);
  const [incoming, setIncoming] = useState(null);
  // An iPad in landscape (window >= 1024 wide) has a permanent sidebar (288 wide, or a 76 wide rail of icons when you press its ☰; remembered).
  // Below that — phone, iPad in portrait, Split View — the menu is a pop-over: slides over a dimmed page, drag it shut, swipe in from the left edge.
  const wide = width >= WIDE;
  const [sideOpen, setSideOpen] = useState(true);
  const sideRef = useRef(true);
  useEffect(() => { load('sideOpen', true).then((v) => { sideRef.current = v !== false; setSideOpen(v !== false); }); }, []);
  const toggleSide = useCallback(() => { const n = !sideRef.current; sideRef.current = n; setSideOpen(n); save('sideOpen', n); }, []);
  const sideW = wide ? (sideOpen ? SIDEBAR : RAIL) : 0;
  const popW = Math.min(310, width - 56);
  const dr = useModalDrawer(popW, !wide);
  const drRef = useRef(dr); drRef.current = dr;
  const wideRef = useRef(wide); wideRef.current = wide;
  useEffect(() => { if (wide) drRef.current.close(); }, [wide]); // turned the iPad to landscape with the pop-over open: it becomes the sidebar
  const [menu, setMenu] = useState(null);                // a row's three-dot menu

  const openItem = useCallback((id) => setStack((x) => [...x.filter((p) => !(p.t === 'item' && p.id === id)), { t: 'item', id }]), []);
  const openSheet = useCallback((id) => setStack((x) => [...x.filter((p) => !(p.t === 'sheet' && p.id === id)), { t: 'sheet', id }]), []); // a study sheet (its own screen, under the Study tab)
  const engine = useEngine({ onOpenItem: (id) => setStack([{ t: String(id).startsWith('study-') ? 'sheet' : 'item', id }]) }); // tapping a notification opens that post (or study sheet)
  const eng = useRef(engine); eng.current = engine;
  const ota = useOta();
  const goTab = useCallback((k, seg) => { setStack([]); setTab(k); drRef.current.close(); if (seg) setTodoSeg(seg); }, []);
  const pop = useCallback(() => setStack((x) => x.slice(0, -1)), []);

  const ctx = useMemo(() => ({
    ...engine, ota, wide, sideW, tab, todoSeg, setTodoSeg, goTab, pop, openItem, openSheet,
    openClass: (name, tab) => { drRef.current.close(); setStack([{ t: 'class', name, tab }]); }, // like a link in Classroom: the class page replaces whatever was open
    openConnection: () => setStack((x) => (x.some((p) => p.t === 'conn') ? x : [...x, { t: 'conn' }])),
    openFind: () => { drRef.current.close(); setStack([{ t: 'find' }]); },
    openPreview: (file, list) => setPreview({ file, list: list && list.length ? list : [file] }),
    openAdd: () => setAdding(true),
    openDrawer: () => (wideRef.current ? toggleSide() : drRef.current.open()), // ☰: opens the pop-over, or shrinks / grows the sidebar
    openMenu: (items) => setMenu(items),
    // "Make a review sheet": pick a class, then the whole class or some assignments (a page of its own, under the Study entry of the menu)
    openBuilder: (init) => { drRef.current.close(); setStack([{ t: 'builder', course: (init && init.course) || '', items: (init && init.items) || [], n: Date.now() }]); },
  }), [engine, ota, wide, sideW, toggleSide, tab, todoSeg, goTab, pop, openItem, openSheet]);

  // A file shared into the app from another app (your notes app, Files…): ask which assignment it is for.
  // (A Homework zip from the older Messages route still opens too, quietly.)
  useEffect(() => {
    const handle = (u) => {
      if (!u || !/^file:/i.test(u)) return;
      let name = u.split('/').pop().split('?')[0];
      try { name = decodeURIComponent(name); } catch { /* keep the raw name */ }
      if (/\.zip$/i.test(name)) {
        importZipFile(u).then((got) => { eng.current.applyIncoming(got, false); eng.current.notify(`Imported ${got.length} item${got.length === 1 ? '' : 's'}.`); })
          .catch(() => eng.current.notify('Could not read that zip.'));
      } else setIncoming({ uri: u, name });
    };
    Linking.getInitialURL().then(handle).catch(() => {});
    const sub = Linking.addEventListener('url', (ev) => handle(ev.url));
    return () => sub.remove();
  }, []);

  const top = stack[stack.length - 1];
  const missing = useMemo(() => engine.items.filter((i) => isOpen(i) && workState(i) === 'late').length, [engine.items]);
  setClassMeta(engine.remote && engine.remote.classes); // Classroom's own class order, sections, badge colours and banner pictures — set before anything below draws
  if (!engine.ready) return <View style={{ flex: 1, backgroundColor: T.bg }} />;

  const screen = top && top.t === 'class' ? <ClassScreen key={top.name + (top.tab || '')} name={top.name} tab={top.tab} />
    : top && top.t === 'item' ? <ItemScreen key={top.id} id={top.id} />
      : top && top.t === 'sheet' ? <SheetScreen key={top.id} id={top.id} />
        : top && top.t === 'builder' ? <StudyBuilder key={top.n} course={top.course} items={top.items} onClose={() => goTab('study')} />
        : top && top.t === 'conn' ? <ConnectionScreen />
          : top && top.t === 'find' ? <FindScreen />
            : tab === 'todo' ? <TodoScreen /> : tab === 'calendar' ? <CalendarScreen /> : tab === 'study' ? <StudyScreen /> : tab === 'more' ? <MoreScreen />
              : tab === 'notifs' ? <NotificationsScreen /> : <ClassesScreen />;

  // The class you are in (a class page, or an assignment of it) stays marked in the menu. A study sheet keeps "Study" marked instead.
  const curClass = top && top.t === 'class' ? top.name : top && top.t === 'item' ? ((engine.items.find((i) => i.id === top.id) || {}).course || 'Other') : '';
  const active = top ? (curClass ? 'class:' + curClass : top.t === 'find' ? 'find' : top.t === 'sheet' || top.t === 'builder' ? 'study' : '') : tab;
  const menuProps = { active, missing, onGo: goTab, onClass: (n) => ctx.openClass(n), onFind: () => ctx.openFind() };

  // Home, a class page and Notifications draw their own bar (they look different from page to page, as in the app); every other page gets
  // one from here: ☰ and a title on the main pages, a back arrow on the pages you opened from somewhere.
  const ownsBar = top ? top.t === 'class' : tab === 'classes' || tab === 'notifs';
  let bar = null;
  if (!ownsBar) {
    const chip = <ConnChip compact quiet />;
    if (top) {
      let title = 'Classroom', sub = '';
      if (top.t === 'item') { title = niceCourse(curClass); sub = classLine(engine.remote, engine.items, curClass); }
      else if (top.t === 'find') title = 'Search';
      else if (top.t === 'conn') title = 'Connection';
      else if (top.t === 'sheet') { const sh = engine.study.find((i) => i.id === top.id); title = sh ? sh.title : 'Study sheet'; sub = sh ? niceCourse(sh.course) : ''; }
      else if (top.t === 'builder') title = 'Make a review sheet';
      bar = <Bar left={<BarBtn mi="arrow-left" label="Back" onPress={pop} />} right={chip}><BarTitle sub={sub} size={17}>{title}</BarTitle></Bar>;
    } else bar = <Bar left={<MenuBtn />} right={chip}><BarTitle>{TAB_TITLE[tab] || ''}</BarTitle></Bar>;
  }

  return (
    <AppCtx.Provider value={ctx}>
      <View style={{ flex: 1, backgroundColor: T.bg, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
        <UpdateStrip />
        <View style={s.shell}>
          {wide && <Sidebar open={sideOpen} onToggle={toggleSide} {...menuProps} />}
          <View style={s.page}>
            {bar}
            <View style={s.body} {...dr.edgeHandlers}>
              <View style={s.content}>{screen}</View>
            </View>
          </View>
        </View>
        <Notice text={engine.notice} bottom={26 + insets.bottom} />
        {!wide && <ModalDrawer drawer={dr} width={popW} {...menuProps} />}
        {engine.fresh.length > 0 && (
          <WhatsNew fresh={engine.fresh} onClose={() => engine.setFresh([])}
            onOpen={(it) => { engine.setFresh([]); setTab('classes'); setStack([{ t: 'class', name: it.course || 'Other' }, { t: 'item', id: it.id }]); }} />
        )}
        {preview && <Preview key={preview.file.id} file={preview.file} list={preview.list} onSwitch={(f) => setPreview({ ...preview, file: f })} onClose={() => setPreview(null)} />}
        {adding && <AddModal classes={[...new Set(engine.items.map((i) => i.course || 'Other'))].sort()} onClose={() => setAdding(false)}
          onSave={(d) => { const it = engine.addItem(d); setAdding(false); setStack([{ t: 'item', id: it.id }]); engine.notify(`Added “${it.title}”`); }} />}
        {incoming && <AttachPicker incoming={incoming} items={engine.items} onClose={() => setIncoming(null)}
          onPick={(it) => { engine.addWork(it, { uri: incoming.uri, name: incoming.name }); setIncoming(null); setStack([{ t: 'item', id: it.id }]); }} />}
        <MoreMenu items={menu} onClose={() => setMenu(null)} />
      </View>
    </AppCtx.Provider>
  );
}

/** If a screen ever fails to draw, show what happened and a way out instead of a blank app. */
class Boundary extends Component {
  constructor(p) { super(p); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <View style={s.crash}>
        <Text style={s.crashTitle}>Something went wrong on this screen</Text>
        <Text selectable style={s.crashTxt}>{String((this.state.err && this.state.err.message) || this.state.err).slice(0, 400)}</Text>
        <Pressable onPress={() => this.setState({ err: null })} style={s.crashBtn}><Text style={s.crashBtnTxt}>Try again</Text></Pressable>
        <Pressable onPress={() => Updates.reloadAsync().catch(() => this.setState({ err: null }))}><Text style={{ color: T.brand, fontWeight: '500', marginTop: 14 }}>Restart the app</Text></Pressable>
      </View>
    );
  }
}

/** Waits (a moment) for the Google Sans fonts; if they fail the app simply carries on with the system font. */
function Root() {
  const ready = useAppFonts();
  if (!ready) return <View style={{ flex: 1, backgroundColor: T.bg }} />;
  return <Boundary><Main /></Boundary>;
}

export default function App() {
  return (<SafeAreaProvider><StatusBar style="dark" /><Root /></SafeAreaProvider>);
}

const s = StyleSheet.create({
  shell: { flex: 1, flexDirection: 'row' },
  page: { flex: 1, minWidth: 0 },
  body: { flex: 1 },
  content: { flex: 1, minWidth: 0 },
  crash: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30, backgroundColor: T.bg },
  crashTitle: { fontSize: 20, color: T.ink, textAlign: 'center' },
  crashTxt: { fontSize: 13, color: T.sub, textAlign: 'center', marginTop: 10 },
  crashBtn: { marginTop: 20, backgroundColor: T.brand, paddingHorizontal: 24, height: 40, borderRadius: 20, justifyContent: 'center' },
  crashBtnTxt: { color: '#fff', fontWeight: '500', fontSize: 14 },
});

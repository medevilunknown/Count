import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { HouseRules, MatchMode } from '@count/engine';
import { Game } from './game/Game';
import { joinOptions, loadMe, loadSettings, saveMe, saveSettings, type Me, type Settings } from './net/identity';
import { OnlineConn } from './net/online';
import { detectOnline, type OnlineMode } from './net/mode';
import { findPublicTable, RoomGuestConn, RoomHostConn } from './net/roomconn';
import { pageRoom } from './net/roomlink';
import { supabaseLobby } from './net/supa';
import { PracticeConn } from './net/practice';
import type { GameConn } from './net/store';
import { HowTo } from './screens/HowTo';
import { Home, JoinScreen, Lobby, PlayMenu, ProfileScreen, SettingsScreen, Waiting } from './screens/Menus';
import { setHaptics, setSound } from './ui/sound';

type Route =
  | { r: 'home' } | { r: 'play' } | { r: 'join'; code?: string } | { r: 'profile'; then?: Route } | { r: 'settings' } | { r: 'howto' }
  | { r: 'table' };

export default function App() {
  const [me, setMe] = useState<Me>(loadMe);
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [conn, setConn] = useState<GameConn | null>(null);
  const [route, setRoute] = useState<Route>(() => {
    const code = new URLSearchParams(location.search).get('room') ?? /^#t-([A-Za-z2-9]{5})$/.exec(location.hash)?.[1];
    return code ? { r: 'join', code: code.toUpperCase() } : { r: 'home' };
  });
  const [onlineMode, setOnlineMode] = useState<OnlineMode | null>(null);
  useEffect(() => { void detectOnline().then(setOnlineMode); }, []);
  const [overlay, setOverlay] = useState<null | 'howto' | 'settings'>(null);

  useEffect(() => { setSound(settings.sound); setHaptics(settings.haptics); saveSettings(settings);
    document.documentElement.dataset.motion = settings.reducedMotion ? 'reduce' : 'full';
    document.documentElement.dataset.text = settings.largeText ? 'large' : 'normal'; }, [settings]);

  // Resume an online seat after a page reload.
  useEffect(() => {
    const t = OnlineConn.resumeToken();
    if (t && route.r !== 'join' && !window.claude) { setConn(new OnlineConn({ kind: 'resume', token: t })); setRoute({ r: 'table' }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // First run: ask for a name before going online.
  const go = (next: Route) => setRoute(next);

  function exitTable() {
    conn?.leave();
    setConn(null);
    history.replaceState(null, '', location.pathname + location.search);
    setRoute({ r: 'home' });
  }
  async function online(intent: 'create' | 'quick' | { code: string }, mode?: MatchMode, rules?: HouseRules) {
    // No name yet? Play as "Mouse"; it can be changed from the lobby.
    const options = { ...joinOptions(me.name ? me : { ...me, name: 'Mouse' }), mode, rules };
    const net = onlineMode ?? await detectOnline();
    if (net === 'room' || net === 'supabase' || (net === 'none' && intent === 'create')) {
      // No game server: your device hosts the table (bots always work); friends reach it over the
      // claude.ai page room or Supabase Realtime.
      const lobby = net === 'supabase' ? () => supabaseLobby() : pageRoom;
      if (intent === 'create') setConn(new RoomHostConn(options, { isPublic: false, mode, rules, lobby }));
      else if (intent === 'quick') { void findPublicTable(lobby).then(code => setConn(code ? new RoomGuestConn(code, options, lobby) : new RoomHostConn(options, { isPublic: true, mode, lobby }))); setConn(null); }
      else setConn(new RoomGuestConn(intent.code, options, lobby));
      setRoute({ r: 'table' });
      return;
    }
    setConn(new OnlineConn(intent === 'create' ? { kind: 'create', options } : intent === 'quick' ? { kind: 'quick', options } : { kind: 'join', code: intent.code, options }));
    setRoute({ r: 'table' });
  }
  function practice(bots: number, mode: MatchMode, difficulty: 'easy' | 'normal', rules: HouseRules) {
    setConn(new PracticeConn({ id: me.id, name: me.name || 'You', character: me.character }, { bots, mode, difficulty, rules }));
    setRoute({ r: 'table' });
  }

  let page: JSX.Element;
  switch (route.r) {
    case 'home': page = <Home me={me} onPlay={() => setRoute({ r: 'play' })} onHowTo={() => setRoute({ r: 'howto' })} onProfile={() => setRoute({ r: 'profile' })} onSettings={() => setRoute({ r: 'settings' })} />; break;
    case 'play': page = <PlayMenu onlineMode={onlineMode} onBack={() => setRoute({ r: 'home' })} onPractice={practice} onCreate={(m, r) => online('create', m, r)} onJoin={() => go({ r: 'join' })} onQuick={() => online('quick')} />; break;
    case 'join': page = <JoinScreen initial={route.code} check={async code => { const m = await detectOnline(); return m === 'server' ? OnlineConn.checkCode(code) : m === 'room' || m === 'supabase' ? 'ok' : 'offline'; }} onBack={() => { history.replaceState(null, '', location.pathname + location.search); setRoute({ r: 'play' }); }} onJoin={code => online({ code })} />; break;
    case 'profile': page = <ProfileScreen me={me} onBack={() => setRoute(route.then ? { r: 'home' } : { r: 'home' })} onSave={m => { setMe(m); saveMe(m); setRoute(route.then && m.name ? route.then : { r: 'home' }); }} />; break;
    case 'settings': page = <SettingsScreen s={settings} onChange={setSettings} onBack={() => setRoute({ r: 'home' })} />; break;
    case 'howto': page = <HowTo back={settings.back} onBack={() => setRoute({ r: 'home' })} />; break;
    case 'table': page = conn ? <TableRoute conn={conn} me={me} settings={settings} onExit={exitTable} onHowTo={() => setOverlay('howto')} onSettings={() => setOverlay('settings')} onEditMouse={() => setRoute({ r: 'profile', then: { r: 'table' } })} roomMode={onlineMode !== 'server'} linkInvites={onlineMode === 'supabase'} /> : <Waiting text="Looking for an open table…" onBack={exitTable} />; break;
  }
  return (
    <>
      {page}
      {overlay === 'howto' && <div className="overlay-page"><HowTo back={settings.back} onBack={() => setOverlay(null)} /></div>}
      {overlay === 'settings' && <div className="overlay-page"><SettingsScreen s={settings} onChange={setSettings} onBack={() => setOverlay(null)} /></div>}
    </>
  );
}

function TableRoute({ conn, me, settings, onExit, onHowTo, onSettings, onEditMouse, roomMode, linkInvites }: {
  conn: GameConn; me: Me; settings: Settings; onExit: () => void; onHowTo: () => void; onSettings: () => void; onEditMouse: () => void; roomMode: boolean; linkInvites: boolean;
}) {
  const snap = useSyncExternalStore(conn.subscribe, conn.get);
  const status = useMemo(() => snap.status, [snap.status]);
  if (status === 'error') return <Waiting text={snap.error ?? 'Something went wrong.'} error onBack={onExit} />;
  if (snap.kind === 'online' && (!snap.lobby || (snap.lobby.status === 'lobby' && !snap.view) || (snap.lobby.status === 'lobby' && snap.view?.phase === 'MATCH_COMPLETE')))
    return status === 'connecting' || (status === 'open' && !snap.lobby) ? <Waiting text="Finding your table…" onBack={onExit} /> : <Lobby conn={conn} me={me} onLeave={onExit} onEditMouse={onEditMouse} roomMode={roomMode && !linkInvites} />;
  return <Game conn={conn} settings={settings} onExit={onExit} onHowTo={onHowTo} onSettings={onSettings} />;
}

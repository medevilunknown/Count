import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Character, HouseRules, MatchMode } from '@count/engine';
import { DEFAULT_RULES } from '@count/engine';
import { NAME_MAX } from '@count/engine';
import { loadMe, loadStats, serverHttp, type Me, type Settings } from '../net/identity';
import { MODE_LABEL, type GameConn } from '../net/store';
import type { OnlineMode } from '../net/mode';
import { ART, Avatar, Btn, Card, Pill, Screen, TopBar } from '../ui/kit';

export const CHARACTERS: { key: Character; name: string; blurb: string }[] = [
  { key: 'scout', name: 'The Scout', blurb: 'Quick-pawed pathfinder in a crimson hood.' },
  { key: 'seer', name: 'The Seer', blurb: 'Star-gazing sage who reads hidden cards.' },
  { key: 'guardian', name: 'The Guardian', blurb: 'Steadfast knight in an engraved silver helm.' },
  { key: 'trickster', name: 'The Trickster', blurb: 'Grinning rogue in a cloak of leaves.' },
];
const MODES: MatchMode[] = ['rounds3', 'rounds5', 'classic100'];

export function Home({ me, onPlay, onHowTo, onProfile, onSettings }: { me: Me; onPlay: () => void; onHowTo: () => void; onProfile: () => void; onSettings: () => void }) {
  return (
    <Screen className="home">
      <TopBar right={<Btn size="sq" frame="btn-parchment" icon="settings" label="Settings" onClick={onSettings} />}
        onBack={undefined} title={undefined} />
      <button className="home__profile" onClick={onProfile} aria-label="Profile and statistics"><Avatar character={me.character} size={48} /></button>
      <img className="home__logo" src={ART.logoLg} alt="COUNT, a card game" />
      <p className="home__tag">Memory · Quick hands · Bluff · 2–8 players</p>
      <div className="home__mice" aria-hidden="true">{CHARACTERS.map(c => <Avatar key={c.key} character={c.key} size={64} />)}</div>
      <nav className="menu">
        <Btn frame="btn-sage" size="lg" onClick={onPlay}>Play</Btn>
        <Btn frame="btn-parchment" icon="help" onClick={onHowTo}>How to Play</Btn>
        <Btn frame="btn-parchment" icon="profile" onClick={onProfile}>Profile</Btn>
      </nav>
    </Screen>
  );
}

export function PlayMenu({ onlineMode, onBack, onPractice, onCreate, onJoin, onQuick }: {
  onlineMode: OnlineMode | null; onBack: () => void; onPractice: (bots: number, mode: MatchMode, difficulty: 'easy' | 'normal', rules: HouseRules) => void;
  onCreate: (mode: MatchMode, rules: HouseRules) => void; onJoin: () => void; onQuick: () => void;
}) {
  const [bots, setBots] = useState(3);
  const [rules, setRules] = useState<HouseRules>(() => loadRules());
  const changeRules = (r: HouseRules) => { setRules(r); saveRules(r); };
  const [mode, setMode] = useState<MatchMode>('rounds3');
  const [diff, setDiff] = useState<'easy' | 'normal'>('normal');
  return (
    <Screen>
      <TopBar onBack={onBack} title="Play" />
      <div className="scroll">
        <section className="card-panel">
          <h2>Practice</h2>
          <p className="muted">Play against forest bots on this device. Works offline.</p>
          <label className="field"><span>Opponents</span>
            <div className="seg seg--many">{[1, 2, 3, 4, 5, 6, 7].map(b => <button key={b} aria-pressed={bots === b} onClick={() => setBots(b)}>{b}</button>)}</div></label>
          <label className="field"><span>Bots</span>
            <div className="seg">{(['easy', 'normal'] as const).map(d => <button key={d} aria-pressed={diff === d} onClick={() => setDiff(d)}>{d === 'easy' ? 'Gentle' : 'Clever'}</button>)}</div></label>
          <ModePicker mode={mode} setMode={setMode} />
          <RulesPicker rules={rules} setRules={changeRules} />
          <Btn frame="btn-sage" icon="ready" onClick={() => onPractice(bots, mode, diff, rules)}>Start practice</Btn>
        </section>
        <section className="card-panel">
          <h2>Play online</h2>
          <p className="muted">
            {onlineMode === null ? 'Checking your connection…'
              : onlineMode === 'none' ? 'Friends can\'t connect right now, but you can still create a table and fill it with bots.'
              : onlineMode === 'room' ? 'Your table lives on this page: friends who open it join with your code. Add bots to fill empty chairs.'
              : onlineMode === 'supabase' ? 'Create a table and send friends the invite link: your device hosts it. Add bots to fill empty chairs.'
              : 'Create a private table and send the invite link, or join with a code. Add bots to fill empty chairs.'}
          </p>
          <div className="row">
            <Btn frame="btn-wood" icon="crown" disabled={onlineMode === null} onClick={() => onCreate(mode, rules)}>Create table</Btn>
            <Btn frame="btn-parchment" icon="link" disabled={onlineMode === 'none' || onlineMode === null} onClick={onJoin}>Join with code</Btn>
          </div>
          <Btn frame="btn-blue" icon="timer" disabled={onlineMode === 'none' || onlineMode === null} onClick={onQuick}>Quick match</Btn>
          <p className="muted small">Quick match joins an open public table, or opens one. If nobody arrives within 20 seconds, bots take the empty chairs.</p>
        </section>
      </div>
    </Screen>
  );
}

const RULES_KEY = 'count.rules';
function loadRules(): HouseRules { try { return { ...DEFAULT_RULES, ...JSON.parse(localStorage.getItem(RULES_KEY) ?? '{}') }; } catch { return { ...DEFAULT_RULES }; } }
function saveRules(r: HouseRules) { try { localStorage.setItem(RULES_KEY, JSON.stringify(r)); } catch { /* storage unavailable */ } }

const RULE_INFO: { key: keyof HouseRules; name: string; help: string }[] = [
  { key: 'peek89', name: '8/9 Peek', help: 'An 8 or 9 can peek at an opponent\'s card instead of the blind swap.' },
  { key: 'superJump', name: 'Super Jump', help: 'Jump with another player\'s card you know, and give them one of yours.' },
  { key: 'grid6', name: '2×3 grid', help: '6 cards each; peek at the bottom 3. Good for 2 players.' },
];
/** CABO variations as on/off switches. */
export function RulesPicker({ rules, setRules, disabled }: { rules: HouseRules; setRules: (r: HouseRules) => void; disabled?: boolean }) {
  return (
    <fieldset className="field rules">
      <legend>Variations</legend>
      {RULE_INFO.map(r => (
        <button key={r.key} type="button" className="rswitch" role="switch" aria-checked={rules[r.key]} disabled={disabled}
          onClick={() => setRules({ ...rules, [r.key]: !rules[r.key] })}>
          <span className="rswitch__track" aria-hidden="true"><span className="rswitch__dot" /></span>
          <span className="rswitch__text"><b>{r.name}</b><small>{r.help}</small></span>
        </button>
      ))}
    </fieldset>
  );
}

export function ModePicker({ mode, setMode, disabled }: { mode: MatchMode; setMode: (m: MatchMode) => void; disabled?: boolean }) {
  return (
    <label className="field"><span>Match length</span>
      <div className="seg">{MODES.map(m => <button key={m} aria-pressed={mode === m} disabled={disabled} onClick={() => setMode(m)}>{MODE_LABEL[m]}</button>)}</div>
    </label>
  );
}

export function JoinScreen({ initial, check, onBack, onJoin }: { initial?: string; check: (code: string) => Promise<'ok' | 'missing' | 'full' | 'started' | 'offline'>; onBack: () => void; onJoin: (code: string) => void }) {
  const [code, setCode] = useState((initial ?? '').toUpperCase());
  const [state, setState] = useState<'idle' | 'checking' | string>('idle');
  const clean = code.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 5);
  async function go(e?: React.FormEvent) {
    e?.preventDefault();
    if (clean.length !== 5) { setState('Codes are 5 letters and numbers.'); return; }
    setState('checking');
    const r = await check(clean);
    if (r === 'ok') onJoin(clean);
    else setState({ missing: 'No table with that code. Check the code or ask for a new invite.', full: 'That table is full.', started: 'That match has already started.', offline: 'You\'re offline right now. Practice still works; try again when you\'re connected.' }[r]);
  }
  useEffect(() => { if (initial && initial.length === 5) void go(); /* eslint-disable-next-line */ }, []);
  return (
    <Screen>
      <TopBar onBack={onBack} title="Join a table" />
      <form className="card-panel join" onSubmit={go}>
        <label htmlFor="code" className="field"><span>Table code</span></label>
        <input id="code" className="input input--code" value={clean} onChange={e => setCode(e.target.value)} autoCapitalize="characters" autoComplete="off" inputMode="text" maxLength={5} placeholder="K7PQX" aria-describedby="code-help" />
        <p id="code-help" className={state !== 'idle' && state !== 'checking' ? 'error' : 'muted'} role={state !== 'idle' && state !== 'checking' ? 'alert' : undefined}>
          {state === 'idle' ? 'Ask the host for the 5-character code, or open their invite link.' : state === 'checking' ? 'Checking…' : state}
        </p>
        <Btn type="submit" frame="btn-sage" icon="link" disabled={state === 'checking'}>Join</Btn>
      </form>
    </Screen>
  );
}

export function Lobby({ conn, me, onLeave, onEditMouse, roomMode }: { conn: GameConn; me: Me; onLeave: () => void; onEditMouse: () => void; roomMode?: boolean }) {
  const snap = useSyncExternalStore(conn.subscribe, conn.get);
  const l = snap.lobby;
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (snap.lastError) setErr(snap.lastError); }, [snap.lastError]);
  useEffect(() => { if (l) { const m = l.members.find(x => x.id === l.youId); if (m && (m.name !== me.name || m.character !== me.character)) conn.send({ t: 'profile', name: me.name, character: me.character }); } /* eslint-disable-next-line */ }, [l?.code, me.name, me.character]);
  useEffect(() => { if (roomMode && l && !l.isPublic) { try { history.replaceState(null, '', `#t-${l.code}`); } catch { /* ignore */ } } }, [roomMode, l?.code, l?.isPublic]);
  if (!l) return <Waiting text={snap.status === 'error' ? snap.error ?? 'Something went wrong.' : 'Opening the table…'} error={snap.status === 'error'} onBack={onLeave} />;
  const isHost = l.hostId === l.youId;
  const mine = l.members.find(m => m.id === l.youId);
  const link = roomMode ? '' : `${serverHttp()}${location.pathname}?room=${l.code}`;
  const humansReady = l.members.filter(m => !m.bot).every(m => m.ready);
  async function share() {
    const text = roomMode ? `Join my COUNT table: open COUNT, tap Play → Join with code, and enter ${l!.code}` : `Join my COUNT table: ${link}`;
    try {
      if (!roomMode && navigator.share) await navigator.share({ title: 'COUNT', text, url: link });
      else { await navigator.clipboard.writeText(roomMode ? text : link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    } catch { setCopied(false); }
  }
  return (
    <Screen>
      <TopBar onBack={onLeave} title={l.isPublic ? 'Quick match' : 'Your table'} />
      <div className="scroll">
        <section className="card-panel lobby">
          {l.isPublic ? (
            <p className="muted" role="status">{l.members.length < 2 ? 'Looking for players… the host can add bots to start sooner.' : `${l.members.length} players at this table.`}</p>
          ) : (
            <>
              <p className="muted">Table code</p>
              <p className="code" aria-label={`Table code ${l.code.split('').join(' ')}`}>{l.code}</p>
              <div className="row"><Btn frame="btn-parchment" icon="link" onClick={share}>{copied ? 'Copied' : roomMode ? 'Copy invite' : 'Invite friends'}</Btn></div>
              {roomMode
                ? <p className="muted small">Share this COUNT page with friends (Share menu). They tap Play → Join with code and enter <b className="selectable">{l.code}</b>. Keep this page open: your device hosts the table.</p>
                : <p className="muted small selectable">{link}</p>}
            </>
          )}
        </section>
        <section className="card-panel">
          <h2>Players · {l.members.length}/{l.maxPlayers}</h2>
          <ul className="members">
            {l.members.map(m => (
              <li key={m.id}>
                <Avatar character={m.character} size={40} />
                <span className="members__name">{m.name}{m.id === l.youId ? ' (you)' : ''}{m.id === l.hostId ? ' 👑' : ''}</span>
                <span className={`members__state ${m.ready ? 'is-ready' : ''}`}>{!m.connected ? 'Reconnecting' : m.bot ? 'Bot' : m.ready ? 'Ready' : 'Not ready'}</span>
                {isHost && m.bot && <Btn size="sq" frame="btn-danger" icon="close" label={`Remove ${m.name}`} onClick={() => conn.send({ t: 'removeBot', id: m.id })} />}
              </li>
            ))}
          </ul>
          {isHost && l.members.length < l.maxPlayers && (
            <div className="row">
              <Btn frame="btn-slate" icon="bot" onClick={() => conn.send({ t: 'addBot' })}>Add a bot</Btn>
              {l.members.length < 4 && <Btn frame="btn-slate" icon="bot" onClick={() => conn.send({ t: 'fillBots' })}>Fill with bots</Btn>}
            </div>
          )}
          {l.members.length >= 6 && <p className="muted small">6 or more players: two decks are shuffled together.</p>}
        </section>
        <section className="card-panel">
          <ModePicker mode={l.mode} setMode={m => conn.send({ t: 'mode', mode: m })} disabled={!isHost} />
          <RulesPicker rules={l.rules ?? DEFAULT_RULES} setRules={r => conn.send({ t: 'rules', rules: r })} disabled={!isHost} />
          {!isHost && <p className="muted small">Only the host can change the match length and variations.</p>}
          <Btn frame="btn-parchment" icon="profile" onClick={onEditMouse}>Change name or mouse</Btn>
        </section>
        {err && <p className="error" role="alert">{err}</p>}
      </div>
      <footer className="dock">
        <Btn frame={mine?.ready ? 'btn-slate' : 'btn-sage'} icon="ready" onClick={() => conn.send({ t: 'ready', ready: !mine?.ready })}>{mine?.ready ? 'Not ready' : 'Ready'}</Btn>
        {isHost && <Btn frame="btn-wood" icon="crown" disabled={l.members.length < 2 || !humansReady} onClick={() => conn.send({ t: 'start' })}>Start game</Btn>}
      </footer>
    </Screen>
  );
}

export function Waiting({ text, error, onBack }: { text: string; error?: boolean; onBack?: () => void }) {
  return (
    <Screen bg="loading@768w" className="waiting">
      <div className="waiting__box" role={error ? 'alert' : 'status'}>
        <img src={ART.logo} alt="COUNT" />
        <p>{text}</p>
        {!error && <span className="dots" aria-hidden="true"><i /><i /><i /></span>}
        {onBack && <Btn frame={error ? 'btn-parchment' : 'btn-slate'} icon="leave" onClick={onBack}>{error ? 'Back to menu' : 'Cancel'}</Btn>}
      </div>
    </Screen>
  );
}

export function ProfileScreen({ me, onSave, onBack }: { me: Me; onSave: (m: Me) => void; onBack: () => void }) {
  const [name, setName] = useState(me.name);
  const [character, setCharacter] = useState<Character>(me.character);
  const [online, setOnline] = useState<null | { games: number; wins: number; rounds: number; countCalls: number; countSuccess: number; bestRound: number | null }>(null);
  const local = loadStats();
  useEffect(() => {
    fetch(`${serverHttp()}/api/profile`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: me.id, secret: me.secret, name: me.name || 'Mouse', character: me.character }) })
      .then(r => (r.ok ? r.json() : null)).then(setOnline).catch(() => setOnline(null));
  }, [me]);
  const stats = [
    ['Practice games', local.games], ['Practice wins', local.wins], ['Rounds played', local.rounds + (online?.rounds ?? 0)],
    ['COUNT calls won', `${local.countSuccess + (online?.countSuccess ?? 0)} / ${local.countCalls + (online?.countCalls ?? 0)}`],
    ['Best round', [local.bestRound, online?.bestRound].filter((x): x is number => x !== null && x !== undefined).reduce((a, b) => Math.min(a, b), Infinity)],
    ['Online games', online ? online.games : '—'], ['Online wins', online ? online.wins : '—'],
  ] as const;
  return (
    <Screen>
      <TopBar onBack={onBack} title="Profile" />
      <div className="scroll">
        <section className="card-panel">
          <label className="field" htmlFor="name"><span>Name</span></label>
          <input id="name" className="input" value={name} maxLength={NAME_MAX} onChange={e => setName(e.target.value)} placeholder="Your name" autoComplete="nickname" />
          <p className="field"><span>Your mouse</span></p>
          <div className="pick" role="radiogroup" aria-label="Choose your mouse">
            {CHARACTERS.map(c => (
              <button key={c.key} role="radio" aria-checked={character === c.key} className="pick__item" onClick={() => setCharacter(c.key)}>
                <img src={ART.portrait(c.key)} alt="" /><b>{c.name}</b><span>{c.blurb}</span>
              </button>
            ))}
          </div>
          <Btn frame="btn-sage" icon="ready" onClick={() => onSave({ ...me, name: name.trim().slice(0, NAME_MAX), character })}>Save</Btn>
        </section>
        <section className="card-panel">
          <h2>Statistics</h2>
          <dl className="stats">{stats.map(([k, val]) => <div key={k}><dt>{k}</dt><dd>{val === Infinity ? '—' : val}</dd></div>)}</dl>
          {!online && <p className="muted small">Online statistics appear when the COUNT server is reachable.</p>}
        </section>
      </div>
    </Screen>
  );
}

export function SettingsScreen({ s, onChange, onBack }: { s: Settings; onChange: (s: Settings) => void; onBack: () => void }) {
  const toggle = (k: keyof Settings, label: string, help: string) => (
    <label className="rswitch">
      <span><b>{label}</b><small>{help}</small></span>
      <input type="checkbox" role="switch" checked={!!s[k]} onChange={e => onChange({ ...s, [k]: e.target.checked })} />
    </label>
  );
  return (
    <Screen>
      <TopBar onBack={onBack} title="Settings" />
      <div className="scroll">
        <section className="card-panel">
          <h2>Sound and feel</h2>
          {toggle('sound', 'Sound effects', 'Card, turn and COUNT sounds.')}
          {toggle('haptics', 'Vibration', 'Short buzzes on your turn and on mistakes (phones only).')}
        </section>
        <section className="card-panel">
          <h2>Accessibility</h2>
          {toggle('reducedMotion', 'Reduce motion', 'Turns off card flips and sliding.')}
          {toggle('largeText', 'Larger text', 'Bigger labels and buttons.')}
        </section>
        <section className="card-panel">
          <h2>Card back</h2>
          <div className="backs" role="radiogroup" aria-label="Card back">
            {(['sage', 'bark', 'dusk'] as const).map(b => (
              <button key={b} role="radio" aria-checked={s.back === b} className="backs__item" onClick={() => onChange({ ...s, back: b })}>
                <Card back={b} width="100%" /><span>{b[0].toUpperCase() + b.slice(1)}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="card-panel">
          <h2>Online safety</h2>
          {import.meta.env.VITE_CF === '1' && <button className="voiceJoin" onClick={async () => {
            if (!confirm('Permanently delete your online statistics?')) return;
            try {
              const r = await fetch(serverHttp()+'/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...loadMe(),remove:true})});
              alert(r.ok ? 'Online statistics deleted.' : 'Leave your table and retry.');
            } catch { alert('Check your connection and retry.'); }
          }}>Delete online statistics</button>}
          <p className="muted">Online play includes player chat. You can mute or report messages from the Chat panel.</p>
          <p className="muted"><a href={`${serverHttp()}/privacy`} target="_blank" rel="noreferrer">Privacy Policy</a> · <a href={`${serverHttp()}/terms`} target="_blank" rel="noreferrer">Terms of Use</a></p>
        </section>
        <p className="muted small center">COUNT · v1.0</p>
      </div>
    </Screen>
  );
}

export { Pill };

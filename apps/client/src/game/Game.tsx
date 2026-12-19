import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { powerOf, REACTIONS, valueOf, type CardFace, type GameEvent, type PlayerView, type Pos } from '@count/engine';
import type { GameConn } from '../net/store';
import { MODE_LABEL } from '../net/store';
import { loadMuted, loadStats, saveMuted, saveStats, type Settings } from '../net/identity';
import { ART, Avatar, Btn, Card, cardName, Dialog, Pill, Sheet, type CardState } from '../ui/kit';
import { sfx } from '../ui/sound';
import { describe, slotName } from './describe';

type Flash = { face?: CardFace; kind: 'reveal' | 'swap' | 'pulse'; until: number };
/** What the targets sheet is for. */
type TargetPick =
  | null
  | { kind: 'swap'; picks: Pos[] }
  | { kind: 'spy' }
  | { kind: 'super'; target?: Pos };

const PLAY_LABEL: Record<string, string> = { peek: 'Discard · Peek', swap: 'Discard · Swap' };

function useNow(active: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (!active) return; const t = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(t); }, [active]);
  return now;
}

export function Game({ conn, settings, onExit, onHowTo, onSettings }: {
  conn: GameConn; settings: Settings; onExit: () => void; onHowTo: () => void; onSettings: () => void;
}) {
  const snap = useSyncExternalStore(conn.subscribe, conn.get);
  const v = snap.view;
  const online = snap.kind === 'online';
  const voice = snap.lobby?.isPublic === false ? conn.voice : undefined;
  useEffect(() => {
    if (v?.phase === 'ROUND_END' || v?.phase === 'MATCH_COMPLETE') voice?.stop();
  }, [voice, v?.phase]);
  useEffect(() => voice?.stop, [voice]);

  const [sel, setSel] = useState<number | null>(null);
  const [pick, setPick] = useState<TargetPick>(null);
  const [ask, setAsk] = useState<null | 'count' | 'leave'>(null);
  const [reveal, setReveal] = useState<null | { title: string; card: CardFace; sub: string }>(null);
  const [openPeek, setOpenPeek] = useState<{ slot: number; card: CardFace }[] | null>(null);
  const [flashes, setFlashes] = useState<Record<string, Flash>>({});
  const [log, setLog] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<null | 'chat' | 'history' | 'menu'>(null);
  const [bubbles, setBubbles] = useState<{ id: number; from: string; emoji?: string; text?: string }[]>([]);
  const [waiting, setWaiting] = useState(false);
  const lastBatch = useRef(0);
  const lastChat = useRef(0);
  const now = useNow(!!snap.deadline || Object.keys(flashes).length > 0);

  const flash = (seat: number, slot: number, f: Omit<Flash, 'until'>, ms: number) =>
    setFlashes(x => ({ ...x, [`${seat}:${slot}`]: { ...f, until: Date.now() + ms } }));

  // --- event processing: transient UI only (no permanent memory hints)
  useEffect(() => {
    const b = snap.eventBatch;
    if (!v || b.id === lastBatch.current) return;
    lastBatch.current = b.id;
    const lines: string[] = [];
    for (const e of b.events) {
      const line = describe(e, v);
      if (line) lines.push(line);
      handle(e);
    }
    if (lines.length) setLog(l => [...l, ...lines].slice(-100));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap.eventBatch]);

  function handle(e: GameEvent) {
    if (!v) return;
    const name = (seat: number) => (seat === v.seat ? 'You' : v.players[seat].name);
    switch (e.type) {
      case 'openingPeek': setOpenPeek(e.slots); sfx.flip(); break;
      case 'roundStart': setReveal(null); setWaiting(false); break;
      case 'turnStart': if (e.seat === v.seat) { sfx.turn(); if (e.final) setToast('Your last turn! COUNT was called.'); } break;
      case 'drawnCard': sfx.draw(); break;
      case 'drew': if (e.seat !== v.seat) sfx.tap(); break;
      case 'replaced': sfx.place(); flash(e.seat, e.slot, { kind: 'pulse' }, 1200); break;
      case 'discarded':
        sfx.tap();
        if (e.power && e.seat !== v.seat) setToast(`${name(e.seat)} played a ${e.card.rank}: ${e.power === 'peek' ? 'Peek' : 'Blind swap'}`);
        break;
      case 'powerUsed': sfx.power(); break;
      case 'peekResult': setReveal({ title: 'Peek', card: e.card, sub: `Your ${slotName(e.slot, v.hands[v.seat].filled.length)} card. Only you can see this.` }); break;
      case 'spyResult': setReveal({ title: 'Peek', card: e.card, sub: `${v.players[e.target].name}'s ${slotName(e.slot, v.hands[e.target].filled.length)} card. Only you can see this.` }); break;
      case 'swapped': [e.a, e.b].forEach(p => flash(p.seat, p.slot, { kind: 'swap' }, 1800)); break;
      case 'jumpOpen': break;
      case 'jumped':
        sfx.place();
        if (e.from) flash(e.from.target, e.from.targetSlot, { kind: 'swap' }, 1600);
        setToast(e.seat === v.seat ? 'Jump! Nice memory.' : `${name(e.seat)} jumped in!`);
        break;
      case 'jumpFoul':
        sfx.fail();
        flash(e.target ?? e.seat, e.slot, { kind: 'reveal', face: e.card }, 2600);
        if (e.penaltySlot !== null) flash(e.seat, e.penaltySlot, { kind: 'pulse' }, 2600);
        setToast(e.seat === v.seat ? `Foul: that was the ${cardName(e.card)}. You take a penalty card.` : `${name(e.seat)} fouled with the ${cardName(e.card)}.`);
        break;
      case 'countCalled': sfx.count(); setToast(e.seat === v.seat ? 'You called COUNT. Everyone else gets one more turn.' : `${v.players[e.seat].name} called COUNT! One more turn each.`); break;
      case 'roundEnd': {
        sfx.flip();
        if (!online) {
          const st = loadStats(); const r = e.result;
          st.rounds++; if (r.caller === v.seat) { st.countCalls++; if (!r.callerFailed) st.countSuccess++; }
          st.bestRound = st.bestRound === null ? r.totals[v.seat] : Math.min(st.bestRound, r.totals[v.seat]);
          saveStats(st);
        }
        break;
      }
      case 'matchEnd': {
        if (e.winners.includes(v.seat)) sfx.win();
        if (!online) { const st = loadStats(); st.games++; if (e.winners.includes(v.seat)) st.wins++; saveStats(st); }
        break;
      }
    }
  }

  // reset interaction state whenever the moment moves on
  useEffect(() => { setSel(null); setPick(null); /* eslint-disable-next-line */ }, [v?.current, v?.stage, v?.round, v?.phase]);
  useEffect(() => { if (v && !v.peekPending) setOpenPeek(null); }, [v?.peekPending]);
  useEffect(() => { if (snap.lastError) { setToast(snap.lastError); sfx.fail(); } }, [snap.lastError]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 3000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { if (!reveal) return; const t = setTimeout(() => setReveal(null), 4000); return () => clearTimeout(t); }, [reveal]);
  useEffect(() => { // expire flashes
    const live = Object.entries(flashes).filter(([, f]) => f.until > now);
    if (live.length !== Object.keys(flashes).length) setFlashes(Object.fromEntries(live));
  }, [now, flashes]);
  useEffect(() => { // chat bubbles over seats
    const m = snap.chat[snap.chat.length - 1];
    if (!m || m.at === lastChat.current || loadMuted().includes(m.from)) return;
    lastChat.current = m.at;
    const id = m.at + Math.random();
    setBubbles(b => [...b, { id, from: m.from, emoji: m.emoji, text: m.text }]);
    setTimeout(() => setBubbles(b => b.filter(x => x.id !== id)), 3500);
  }, [snap.chat]);

  if (!v) return <div className="loading"><img src={ART.logo} alt="COUNT" /><p>Dealing the cards…</p></div>;

  const n = v.players.length;
  const me = v.seat;
  const myTurn = v.phase === 'TURN' && v.current === me;
  const opps = Array.from({ length: n - 1 }, (_, i) => (me + 1 + i) % n);
  const back = settings.back;
  const secs = snap.deadline ? Math.max(0, Math.ceil((snap.deadline - now) / 1000)) : null;
  const held = v.held;
  const heldPower = myTurn && held?.card ? powerOf(held.card) : null;
  const memberById = (id: string) => v.players.findIndex(p => p.id === id);
  const jumpOpen = v.phase === 'JUMP' && !!v.jump;
  const myLen = v.hands[me].filled.length;
  const pp = v.pendingPower;
  const myPower = myTurn && v.stage === 'power' && pp;
  const jumpFrac = jumpOpen && snap.deadline ? Math.max(0, Math.min(1, (snap.deadline - now) / 3000)) : 0;

  const act = (a: Parameters<GameConn['act']>[0]) => { sfx.tap(); conn.act(a); };

  function tapOwn(slot: number) {
    if (!v!.hands[me].filled[slot]) return;
    if (jumpOpen && v!.legal.jump) { act({ type: 'jump', slot }); return; }
    if (myPower && pp!.power === 'peek') { act({ type: 'usePower', slot }); return; }
    if (v!.legal.replace) setSel(s => (s === slot ? null : slot));
  }
  function choosePos(p: Pos) {
    if (!pick) return;
    if (pick.kind === 'spy') { act({ type: 'usePower', target: p.seat, targetSlot: p.slot }); setPick(null); return; }
    if (pick.kind === 'swap') {
      const has = pick.picks.some(x => x.seat === p.seat && x.slot === p.slot);
      const picks = has ? pick.picks.filter(x => !(x.seat === p.seat && x.slot === p.slot)) : [...pick.picks, p];
      if (picks.length === 2) { act({ type: 'usePower', a: picks[0], b: picks[1] }); setPick(null); return; }
      setPick({ kind: 'swap', picks });
      return;
    }
    if (pick.kind === 'super') {
      if (!pick.target) { setPick({ kind: 'super', target: p }); return; }
      act({ type: 'jump', target: pick.target.seat, targetSlot: pick.target.slot, giveSlot: p.slot });
      setPick(null);
    }
  }

  const myFace = (slot: number): CardFace | null => {
    const f = flashes[`${me}:${slot}`];
    if (f?.face) return f.face;
    if (v.hands[me].revealed) return v.hands[me].revealed![slot] ?? null;
    if (v.peekPending && openPeek) return openPeek.find(p => p.slot === slot)?.card ?? null;
    return null;
  };
  const oppFace = (seat: number, slot: number): CardFace | null => flashes[`${seat}:${slot}`]?.face ?? v.hands[seat].revealed?.[slot] ?? null;
  const flashState = (seat: number, slot: number): CardState => {
    const f = flashes[`${seat}:${slot}`];
    return f ? (f.kind === 'reveal' ? 'reveal' : f.kind === 'swap' ? 'glow' : 'pulse') : null;
  };

  // ------- status line
  let status: string;
  if (v.phase === 'PRIVATE_PEEK') status = v.peekPending ? `Memorise your bottom ${v.handSize === 6 ? 'three' : 'two'} cards` : `Waiting for ${v.peekWaiting.map(i => v.players[i].name).join(', ')}`;
  else if (jumpOpen) status = v.legal.jump ? `Jump? Tap your ${v.discardTop ? (v.discardTop.rank === 'JK' ? 'Joker' : v.discardTop.rank) : 'matching card'}` : v.countCaller === me ? 'Your hand is locked: you called COUNT' : 'Jump window';
  else if (v.phase !== 'TURN') status = 'Round over';
  else if (myTurn) {
    if (v.stage === 'await_draw') status = v.finalTurns ? 'Your last turn: draw a card' : 'Your turn: draw a card, or call COUNT';
    else if (v.stage === 'holding') status = sel !== null ? `Swap it in for your ${slotName(sel, myLen)} card?` : 'Tap one of your cards to swap it in, or discard it';
    else status = pp?.power === 'peek' ? 'Peek: tap one of your cards (or skip)' : pp?.spyAllowed ? 'Choose: blind swap two cards, or peek at an opponent\'s card' : 'Blind swap: choose any two cards on the table';
  } else status = v.stage === 'power' ? `${v.players[v.current].name} is using a power` : `${v.players[v.current].name} is playing${v.finalTurns ? ' their last turn' : ''}`;

  const seatClass = `seats seats--${Math.min(opps.length, 7)}`;

  return (
    <div className="table" style={{ backgroundImage: `url(${ART.scene('table-mobile@780w')})` }}>
      <div className="table__shade" />
      <header className="tbar">
        <Btn size="sq" frame="btn-slate" icon="menu" label="Menu" onClick={() => setSheet('menu')} />
        <Pill frame="btn-slate">{v.totalRounds ? `Round ${v.round} / ${v.totalRounds}` : `Round ${v.round} · to 100`}</Pill>
        <div className="tbar__right">
          <Btn size="sq" frame="btn-slate" icon="history" label="Turn history" onClick={() => setSheet('history')} />
          {online && <Btn size="sq" frame="btn-slate" icon="chat" label="Chat and reactions" onClick={() => setSheet('chat')} />}
        </div>
      </header>
      {voice && sheet !== 'chat' && <VoiceControls voice={voice} />}

      {snap.status === 'reconnecting' && <div className="banner banner--warn" role="status">Reconnecting… your seat is held for 60 seconds.</div>}
      {v.finalTurns && (v.phase === 'TURN' || v.phase === 'JUMP') && <div className="banner banner--count" role="status">COUNT called by {v.countCaller === me ? 'you' : v.players[v.countCaller!].name} · last turns</div>}

      <section className={seatClass} aria-label="Opponents">
        {opps.map(seat => {
          const p = v.players[seat];
          const active = (v.phase === 'TURN') && v.current === seat;
          const bubble = bubbles.filter(b => memberById(b.from) === seat).slice(-1)[0];
          const filled = v.hands[seat].filled;
          return (
            <div key={seat} className={`seat ${active ? 'seat--active' : ''}`} aria-label={`${p.name}${active ? ', playing now' : ''}, ${v.scores[seat]} points, ${filled.filter(Boolean).length} cards`}>
              <div className="seat__head">
                <Avatar character={p.character} active={active} size={38} />
                {bubble && <span className="bubble" aria-live="polite">{bubble.emoji ?? bubble.text}</span>}
              </div>
              <span className="tag">{p.name}{v.countCaller === seat ? ' 🔒' : ''}</span>
              <span className="seat__score">{p.bot ? 'Bot · ' : ''}{v.scores[seat]} pts</span>
              <div className="mini" style={{ gridTemplateColumns: `repeat(${Math.ceil(filled.length / 2)}, minmax(0, var(--mini-w)))` }}>
                {filled.map((f, slot) => (
                  <Card key={slot} back={back} empty={!f} face={oppFace(seat, slot)} state={flashState(seat, slot)} />
                ))}
              </div>
              {active && secs !== null && <span className="seat__timer" aria-label={`${secs} seconds left`}>{secs}s</span>}
            </div>
          );
        })}
      </section>

      <section className="center" aria-label="Deck and discard pile">
        <div className="pile">
          <Card back={back} label={`Deck, ${v.deckCount} cards${v.legal.draw ? '. Tap to draw' : ''}`} onClick={v.legal.draw ? () => act({ type: 'draw' }) : undefined}
            state={v.legal.draw ? 'glow' : null} className="pile__card" />
          <span className="pile__label">Deck · {v.deckCount}</span>
        </div>
        <div className={`pile ${jumpOpen ? 'pile--jump' : ''}`}>
          {v.discardTop
            ? <Card back={back} face={v.discardTop} label={`Discard pile: ${cardName(v.discardTop)}`} state={jumpOpen ? 'glow' : null} className="pile__card" />
            : <Card back={back} empty className="pile__card" />}
          <span className="pile__label">{jumpOpen ? 'Jump on it!' : 'Discard'}</span>
        </div>
        {held && (
          <div className={`held ${myTurn ? 'held--mine' : ''}`} aria-live="polite">
            <Card back={back} face={held.card} className="held__card" label={held.card ? `You drew the ${cardName(held.card)}` : `${v.players[v.current].name} is holding a card`} />
            <span className="pile__label">{myTurn ? 'You drew' : 'Holding'}</span>
          </div>
        )}
      </section>

      {/* always present so the hand never moves when a jump window opens or closes */}
      <div className={`jumpbar ${jumpOpen ? '' : 'jumpbar--idle'}`} aria-hidden="true"><span style={{ transform: `scaleX(${jumpFrac})` }} /></div>
      <p className="status" role="status" aria-live="polite">
        {status}{myTurn && !jumpOpen && secs !== null && <span className="status__timer"> · {secs}s</span>}
      </p>

      <section className="mine" aria-label="Your hand">
        <div className="mine__who">
          <Avatar character={v.players[me].character} active={myTurn} size={56} />
          <span className="tag">You · {v.scores[me]}{v.countCaller === me ? ' 🔒' : ''}</span>
        </div>
        <div className="hand" role="group" aria-label={`Your ${v.hands[me].filled.filter(Boolean).length} cards`}
          style={{ gridTemplateColumns: `repeat(${Math.ceil(myLen / 2)}, auto)`, ['--cols' as string]: Math.ceil(myLen / 2) }}>
          {v.hands[me].filled.map((filled, slot) => {
            const tappable = filled && ((jumpOpen && v.legal.jump) || (myPower && pp!.power === 'peek') || v.legal.replace);
            const peeking = v.peekPending && openPeek?.some(p => p.slot === slot);
            const st: CardState = sel === slot ? 'select'
              : flashState(me, slot) ?? (peeking ? 'select' : tappable ? 'glow' : null);
            const f = myFace(slot);
            return (
              <Card key={slot} back={back} empty={!filled} face={f} state={st}
                label={`Your ${slotName(slot, myLen)} card${f ? `: ${cardName(f)}` : ''}${sel === slot ? ', selected' : ''}${jumpOpen && tappable ? '. Tap to jump with it' : ''}`}
                onClick={tappable ? () => tapOwn(slot) : undefined} />
            );
          })}
        </div>
      </section>

      <footer className="actions">
        {v.phase === 'PRIVATE_PEEK' && v.peekPending && (
          <Btn frame="btn-sage" size="lg" icon="ready" onClick={() => { act({ type: 'peekDone' }); setOpenPeek(null); }}>Got it{secs !== null ? ` (${secs})` : ''}</Btn>
        )}
        {jumpOpen && v.legal.jump && (
          <>
            {v.legal.superJump && <Btn frame="btn-wood" size="sm" icon="swap" onClick={() => setPick({ kind: 'super' })}>Their card</Btn>}
            <Btn frame="btn-slate" size="sm" icon="close" disabled={!v.legal.pass} onClick={() => act({ type: 'pass' })}>{v.legal.pass ? 'No jump' : 'Passed'}</Btn>
          </>
        )}
        {myTurn && v.stage === 'await_draw' && (
          <>
            <Btn frame="btn-parchment" size="sm" icon="deck" onClick={() => act({ type: 'draw' })}>Draw</Btn>
            <Btn frame="btn-sage" size="sm" icon="count" disabled={!v.legal.callCount} onClick={() => setAsk('count')}>COUNT</Btn>
          </>
        )}
        {myTurn && v.stage === 'holding' && (
          sel !== null ? (
            <>
              <Btn frame="btn-slate" size="sm" onClick={() => setSel(null)}>Back</Btn>
              <Btn frame="btn-sage" size="sm" icon="ready" onClick={() => { act({ type: 'replace', slot: sel }); setSel(null); }}>Swap in</Btn>
            </>
          ) : (
            <Btn frame="btn-wood" size="sm" icon={heldPower ?? 'copy'} onClick={() => act({ type: 'discardHeld' })}>{heldPower ? PLAY_LABEL[heldPower] : 'Discard'}</Btn>
          )
        )}
        {myPower && pp!.power === 'peek' && <Btn frame="btn-slate" size="sm" disabled={!v.legal.skipPower} onClick={() => act({ type: 'skipPower' })}>Skip</Btn>}
        {myPower && pp!.power === 'swap' && (
          <>
            <Btn frame="btn-sage" size="sm" icon="swap" onClick={() => setPick({ kind: 'swap', picks: [] })}>Blind swap</Btn>
            {pp!.spyAllowed && <Btn frame="btn-wood" size="sm" icon="peek" onClick={() => setPick({ kind: 'spy' })}>Peek at theirs</Btn>}
          </>
        )}
      </footer>

      {toast && <div className="toast" role="alert">{toast}</div>}

      {/* ---------- overlays ---------- */}
      {v.phase === 'PRIVATE_PEEK' && v.peekPending && openPeek && (
        <div className="peekcard" aria-live="polite">
          <h2>Your bottom {v.handSize === 6 ? 'three' : 'two'} cards</h2>
          <p>Only you can see these. Remember them: they turn face-down when you tap Got it.</p>
        </div>
      )}

      {reveal && (
        <div className="revealpop" role="dialog" aria-labelledby="reveal-title" onClick={() => setReveal(null)}>
          <Card back={back} face={reveal.card} width="72px" />
          <div>
            <b id="reveal-title">{reveal.title}: {cardName(reveal.card)} ({valueOf(reveal.card)})</b>
            <p>{reveal.sub}</p>
          </div>
          <Btn size="sm" frame="btn-sage" onClick={() => setReveal(null)}>Done</Btn>
        </div>
      )}

      {ask === 'count' && (
        <Dialog title="Call COUNT?" labelledBy="count-title" onClose={() => setAsk(null)}>
          <div className="dialog__art"><img src={ART.portrait(v.players[me].character)} alt="" /></div>
          <p className="panel__text">That's your whole turn. Everyone else gets one more turn, and your hand is locked. You must have the <b>lowest</b> hand outright (you lose ties), or you score your total <b>+5</b>.</p>
          <div className="row"><Btn frame="btn-wood" onClick={() => setAsk(null)}>Cancel</Btn><Btn frame="btn-sage" icon="count" onClick={() => { act({ type: 'callCount' }); setAsk(null); }}>Call COUNT</Btn></div>
        </Dialog>
      )}

      {ask === 'leave' && (
        <Dialog title="Leave the match?" labelledBy="leave-title" onClose={() => setAsk(null)}>
          <p className="panel__text">{online ? 'A bot will take your seat for the rest of the match.' : 'Your practice match will end.'}</p>
          <div className="row"><Btn frame="btn-parchment" onClick={() => setAsk(null)}>Stay</Btn><Btn frame="btn-danger" icon="leave" onClick={onExit}>Leave</Btn></div>
        </Dialog>
      )}

      {pick && (
        <Sheet
          title={pick.kind === 'spy' ? 'Peek at which card?' : pick.kind === 'swap' ? `Blind swap: pick ${2 - pick.picks.length} card${pick.picks.length === 1 ? '' : 's'}` : pick.target ? 'Which of your cards do you give them?' : 'Jump with whose card?'}
          onClose={() => setPick(null)}>
          <TargetGrid v={v} back={back} pick={pick} onPick={choosePos} />
        </Sheet>
      )}

      {sheet === 'menu' && (
        <Sheet title="Menu" onClose={() => setSheet(null)}>
          <div className="stack">
            <p className="muted">{MODE_LABEL[v.mode]} · {n} players{rulesLabel(v)}{online && snap.lobby ? ` · Table ${snap.lobby.code}` : ''}</p>
            <Btn frame="btn-parchment" icon="help" onClick={() => { setSheet(null); onHowTo(); }}>How to play</Btn>
            <Btn frame="btn-parchment" icon="settings" onClick={() => { setSheet(null); onSettings(); }}>Settings</Btn>
            <Btn frame="btn-danger" icon="leave" onClick={() => { setSheet(null); setAsk('leave'); }}>Leave match</Btn>
          </div>
        </Sheet>
      )}

      {sheet === 'history' && (
        <Sheet title="Turn history" onClose={() => setSheet(null)}>
          <ol className="history">{log.length ? log.slice().reverse().map((l, i) => <li key={i}>{l}</li>) : <li className="muted">Nothing yet.</li>}</ol>
        </Sheet>
      )}

      {sheet === 'chat' && <ChatSheet conn={conn} onClose={() => setSheet(null)} />}

      {(v.phase === 'ROUND_END' || v.phase === 'MATCH_COMPLETE') && v.lastRound && (
        <RoundOver v={v} back={back} online={online} isHost={!online || snap.lobby?.hostId === snap.lobby?.youId} waiting={waiting}
          onContinue={() => { setWaiting(true); conn.send({ t: 'continue' }); }}
          onRematch={() => conn.send({ t: 'rematch' })} onExit={onExit} />
      )}
    </div>
  );
}

export const rulesLabel = (v: Pick<PlayerView, 'rules'>) => {
  const on = [v.rules.peek89 && '8/9 Peek', v.rules.superJump && 'Super Jump', v.rules.grid6 && '2×3 grid'].filter(Boolean);
  return on.length ? ` · ${on.join(', ')}` : '';
};

/** Every player's grid at a tappable size, for swaps, peeks and super jumps. */
function TargetGrid({ v, back, pick, onPick }: { v: PlayerView; back: string; pick: Exclude<TargetPick, null>; onPick: (p: Pos) => void }) {
  const me = v.seat;
  const seats = v.players.map((_, i) => i).sort((a, b) => (a === me ? -1 : b === me ? 1 : 0));
  return (
    <div className="targets">
      {seats.map(seat => {
        const locked = v.countCaller === seat && pick.kind !== 'spy';
        const isMe = seat === me;
        // spy: opponents only. swap: anyone unlocked. super: an opponent's card first, then one of mine.
        const allowed = !locked && (pick.kind === 'spy' ? !isMe : pick.kind === 'swap' ? true : pick.target ? isMe : !isMe);
        if (pick.kind === 'super' && pick.target && !isMe && seat !== pick.target.seat) return null;
        const filled = v.hands[seat].filled;
        return (
          <div key={seat} className={`target ${allowed ? '' : 'target--locked'}`}>
            <div className="target__who">
              <Avatar character={v.players[seat].character} size={36} />
              <b>{isMe ? 'You' : v.players[seat].name}</b>
              {locked && <span className="muted">Locked (called COUNT)</span>}
            </div>
            <div className="target__grid" style={{ gridTemplateColumns: `repeat(${Math.ceil(filled.length / 2)}, minmax(0, 56px))` }}>
              {filled.map((f, slot) => {
                const chosen = (pick.kind === 'swap' && pick.picks.some(p => p.seat === seat && p.slot === slot)) || (pick.kind === 'super' && pick.target?.seat === seat && pick.target.slot === slot);
                return (
                  <Card key={slot} back={back} empty={!f} state={chosen ? 'select' : null}
                    label={`${isMe ? 'Your' : `${v.players[seat].name}'s`} ${slotName(slot, filled.length)} card${chosen ? ', chosen' : ''}`}
                    onClick={allowed && f ? () => onPick({ seat, slot }) : undefined} disabled={!allowed} />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RoundOver({ v, back, online, isHost, waiting, onContinue, onRematch, onExit }: {
  v: PlayerView; back: string; online: boolean; isHost: boolean; waiting: boolean; onContinue: () => void; onRematch: () => void; onExit: () => void;
}) {
  const r = v.lastRound!;
  const done = v.phase === 'MATCH_COMPLETE';
  const [tab, setTab] = useState<'reveal' | 'scores'>(done ? 'scores' : 'reveal');
  const order = useMemo(() => v.players.map((_, i) => i).sort((a, b) => v.scores[a] - v.scores[b]), [v]);
  const winners = v.winners ?? [];
  const iWon = winners.includes(v.seat);
  const who = (i: number) => (i === v.seat ? 'You' : v.players[i].name);
  return (
    <div className="scrim">
      <div className="panel panel--wide roundover" role="dialog" aria-modal="true" aria-labelledby="ro-title">
        {done ? (
          <div className="winner">
            <img src={ART.portrait(v.players[winners[0]].character)} alt="" />
            <h2 className="panel__title" id="ro-title">{iWon ? (winners.length > 1 ? 'You share the win!' : 'You win!') : `${winners.map(w => v.players[w].name).join(' & ')} win${winners.length > 1 ? '' : 's'}!`}</h2>
          </div>
        ) : (
          <h2 className="panel__title" id="ro-title">Round {r.round}{v.totalRounds ? ` of ${v.totalRounds}` : ''}{r.exhausted ? ': deck ran out' : ''}</h2>
        )}
        <p className="muted center">
          {r.emptied !== null ? `${who(r.emptied)} emptied ${r.emptied === v.seat ? 'your' : 'their'} hand and won the round!`
            : `Round won by ${r.winners.map(who).join(' & ')}.`}
        </p>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={tab === 'reveal'} onClick={() => setTab('reveal')}>Hands</button>
          <button role="tab" aria-selected={tab === 'scores'} onClick={() => setTab('scores')}>Scoreboard</button>
        </div>
        {tab === 'reveal' ? (
          <ul className="reveal-list">
            {v.players.map((p, i) => (
              <li key={i} className={r.winners.includes(i) ? 'is-low' : ''}>
                <Avatar character={p.character} size={34} />
                <span className="reveal-list__name">{who(i)}{r.caller === i ? ' · called' : ''}</span>
                <span className="reveal-list__cards">{r.hands[i].map((c, k) => <Card key={k} back={back} face={c} empty={!c} width="24px" />)}</span>
                <span className="reveal-list__pts">{r.totals[i]}{r.caller === i && r.callerFailed ? <em> +5</em> : ''}</span>
              </li>
            ))}
          </ul>
        ) : (
          <table className="scores">
            <thead><tr><th>Player</th><th>Hand</th><th>Round</th><th>Total</th></tr></thead>
            <tbody>
              {order.map(i => (
                <tr key={i} className={i === v.seat ? 'is-me' : ''}>
                  <td><Avatar character={v.players[i].character} size={26} /> {who(i)}{winners.includes(i) ? ' 👑' : ''}</td>
                  <td>{r.totals[i]}</td>
                  <td className={r.points[i] === 0 ? 'is-zero' : ''}>{r.points[i]}{r.caller === i && r.callerFailed ? '*' : ''}</td>
                  <td><b>{v.scores[i]}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {r.callerFailed && <p className="muted">* {who(r.caller!)} called COUNT without the lowest hand outright: +5.</p>}
        <div className="row">
          {done ? (
            <>
              <Btn frame="btn-parchment" icon="leave" onClick={onExit}>Home</Btn>
              {isHost ? <Btn frame="btn-sage" icon="ready" onClick={onRematch}>Rematch</Btn> : <span className="muted">Waiting for the host to rematch…</span>}
            </>
          ) : (
            <Btn frame="btn-sage" icon="ready" disabled={waiting} onClick={onContinue}>{waiting ? (online ? 'Waiting for others…' : 'Dealing…') : 'Next round'}</Btn>
          )}
        </div>
      </div>
    </div>
  );
}

function VoiceControls({ voice, panel = false }: { voice: NonNullable<GameConn['voice']>; panel?: boolean }) {
  const state = useSyncExternalStore(voice.subscribe, voice.get);
  if (state === 'Live' || state === 'Muted') return (
    <div className="voice">
      <strong role="status">{state === 'Live' ? '● Mic live' : 'Mic muted'}</strong>
      <button onClick={voice.toggle}>{state === 'Live' ? 'Mute mic' : 'Unmute mic'}</button>
      <button onClick={voice.stop}>Leave voice</button>
    </div>
  );
  if (!panel) return null;
  if (state === 'Connecting') return <button className="voiceJoin" onClick={voice.stop}>Cancel voice setup</button>;
  return <div>
    <p className="muted small">Joining turns on your mic. Other voice participants at this private table can hear you. Audio is relayed live and never recorded by COUNT.</p>
    {state !== 'Off' && <p role="alert">{state}</p>}
    <button className="voiceJoin" onClick={voice.start}>Join voice chat</button>
  </div>;
}

function ChatSheet({ conn, onClose }: { conn: GameConn; onClose: () => void }) {
  const snap = useSyncExternalStore(conn.subscribe, conn.get);
  const [text, setText] = useState('');
  const [muted, setMuted] = useState<string[]>(loadMuted);
  const [notice, setNotice] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [snap.chat]);
  const youId = snap.lobby?.youId;
  const toggleMute = (id: string) => setMuted(current => {
    const next = current.includes(id) ? current.filter(x => x !== id) : [...current, id];
    saveMuted(next);
    return next;
  });
  const report = (at: number, reportedId: string) => {
    conn.send({ t: 'reportChat', messageAt: at, reportedId });
    setNotice('Reported for review. Thanks for helping keep COUNT friendly.');
  };
  return (
    <Sheet title="Chat" onClose={onClose}>
      <div className="chat">
        {conn.voice && snap.lobby?.isPublic === false && <VoiceControls voice={conn.voice} panel />}
        <div className="chat__actions">{snap.lobby?.members.filter(m => !m.bot && m.id !== youId).map(m =>
          <button key={m.id} className="chat__action" onClick={() => toggleMute(m.id)}>
            {muted.includes(m.id) ? 'Unmute' : 'Mute'} {m.name}
          </button>)}</div>
        <div className="chat__log" aria-live="polite">
          {snap.chat.length === 0 && <p className="muted">Say hello, or send a reaction.</p>}
          {snap.chat.map((m, i) => (
            muted.includes(m.from) ? null : <div key={i} className={`chat__msg ${m.from === youId ? 'is-me' : ''}`}>
              <span className="chat__name">{m.from === youId ? 'You' : m.name}</span>
              <span className="chat__bubble">{m.emoji ?? m.text}</span>
              {m.from !== youId && <span className="chat__actions">
                <button type="button" className="chat__action" onClick={() => report(m.at, m.from)}>Report</button>
              </span>}
            </div>
          ))}
          <div ref={end} />
        </div>
        {notice && <p className="muted" role="status">{notice}</p>}
        <div className="chat__emoji">{REACTIONS.map(e => <button key={e} className="emoji" onClick={() => conn.send({ t: 'react', emoji: e })} aria-label={`Send ${e}`}>{e}</button>)}</div>
        <form className="chat__form" onSubmit={e => { e.preventDefault(); if (text.trim()) { conn.send({ t: 'chat', text }); setText(''); } }}>
          <input id="chat-input" className="input" value={text} maxLength={140} onChange={e => setText(e.target.value)} placeholder="Type a message…" aria-label="Message" />
          <Btn type="submit" size="sq" frame="btn-sage" icon="send" label="Send" />
        </form>
      </div>
    </Sheet>
  );
}

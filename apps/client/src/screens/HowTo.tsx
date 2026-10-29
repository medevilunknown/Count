import { useState } from 'react';
import type { CardFace } from '@count/engine';
import { Btn, Card, Screen, TopBar } from '../ui/kit';

const f = (rank: CardFace['rank'], suit: CardFace['suit'] = 'leaf'): CardFace => ({ rank, suit });

/** Interactive, step-by-step tutorial. Each step has a small hands-on task. */
export function HowTo({ back, onBack }: { back: string; onBack: () => void }) {
  const [step, setStep] = useState(0);
  const [peeked, setPeeked] = useState<number[]>([]);
  const [jumped, setJumped] = useState<null | 'ok' | 'foul'>(null);
  // slots run down each column: 0 top-left, 1 bottom-left, 2 top-right, 3 bottom-right
  const hand: CardFace[] = [f('K', 'berry'), f('4', 'leaf'), f('2', 'acorn'), f('9', 'toadstool')];

  const steps = [
    {
      title: '1. Your four cards',
      body: 'You are dealt four face-down cards in a 2×2 grid: your hand. The goal: finish with the lowest total.',
      demo: <Grid faces={[null, null, null, null]} back={back} />,
    },
    {
      title: '2. Peek at your bottom two',
      body: 'At the start of each round everyone looks at their bottom two cards, once. Tap them.',
      demo: <Grid faces={hand.map((c, i) => (peeked.includes(i) ? c : null))} back={back}
        onTap={i => (i % 2 === 1 ? setPeeked(p => [...new Set([...p, i])]) : undefined)} hint={i => i % 2 === 1 && !peeked.includes(i)} />,
      done: peeked.length === 2,
    },
    {
      title: '3. Remember them',
      body: 'They turn face-down again and you can\'t look again unless a power lets you. Keep them in your head: a 4 and a 9.',
      demo: <Grid faces={[null, null, null, null]} back={back} />,
    },
    {
      title: '4. On your turn',
      body: 'Draw the top card of the deck (only you see it). Then either swap it in for one of your cards, which goes face-up on the pile, or play it straight onto the pile. You can never take the discard pile.',
      demo: <div className="howto__row"><Card back={back} width="22%" /><span className="howto__arrow">→</span><Card back={back} face={f('A', 'berry')} width="22%" state="glow" /><span className="howto__arrow">⇄</span><Card back={back} width="22%" /></div>,
    },
    {
      title: '5. Card values and powers',
      body: 'Powers only work when you play a card you just drew straight onto the pile.',
      demo: (
        <ul className="howto__powers">
          <li><Card back={back} face={f('7')} width="44px" /><span><b>6 and 7: Peek</b> at one of your own cards (optional).</span></li>
          <li><Card back={back} face={f('8', 'berry')} width="44px" /><span><b>8 and 9: Blind swap</b> any two cards on the table, without looking. You must.</span></li>
          <li><Card back={back} face={f('K', 'toadstool')} width="44px" /><span><b>J, Q, K</b> are worth 10. <b>Ace</b> is 1.</span></li>
          <li><Card back={back} face={f('JK', 'joker')} width="44px" /><span><b>Joker</b> is worth 0. The best card in the deck.</span></li>
        </ul>
      ),
    },
    {
      title: '6. Jump!',
      body: 'Whenever a card lands on the pile, anyone can jump in with a card of the same rank, even out of turn. It leaves your hand for good. Pick the wrong card and it\'s a foul: it goes back and you take a penalty card. A 9 was just played. Tap your 9.',
      demo: (
        <>
          <div className="howto__row"><Card back={back} face={f('9', 'acorn')} width="20%" state="glow" /><span className="muted">Jump on it!</span></div>
          <Grid faces={jumped === 'ok' ? [null, null, null, null] : jumped === 'foul' ? [null, null, hand[2], null] : [null, null, null, null]} back={back}
            empty={jumped === 'ok' ? [3] : []} onTap={jumped === null ? i => setJumped(i === 3 ? 'ok' : 'foul') : undefined} />
          {jumped === 'ok' && <p className="good">Jumped! One card fewer. Empty your whole hand this way and you win the round.</p>}
          {jumped === 'foul' && <><p className="error">Foul: that was a 2, not a 9. You'd take a penalty card.</p><Btn frame="btn-slate" size="sm" onClick={() => setJumped(null)}>Try again</Btn></>}
        </>
      ),
      done: jumped === 'ok',
    },
    {
      title: '7. Call COUNT',
      body: 'Sure you\'re lowest? At the start of your turn, call COUNT instead of drawing. Everyone else gets one more turn and your hand is locked. Lowest total wins the round and scores 0; everyone else scores their total. Lose, or tie, and you score your total +5.',
      demo: (
        <table className="scores scores--demo">
          <thead><tr><th>Player</th><th>Hand</th><th>Score</th></tr></thead>
          <tbody><tr><td>You (called)</td><td>6</td><td>11</td></tr><tr><td>Hazel</td><td>11</td><td>11</td></tr><tr><td>Bramble</td><td>6</td><td className="is-zero">0</td></tr></tbody>
        </table>
      ),
    },
    {
      title: '8. Winning, and variations',
      body: 'Play 3 or 5 rounds, or Classic: until someone passes 100. Lowest cumulative score wins. Once you\'re comfortable, switch on 8/9 Peek, Super Jump or the 2×3 grid when you set up a game.',
      demo: <div className="howto__row"><Card back={back} face={f('A', 'berry')} width="22%" /><Card back={back} face={f('2', 'leaf')} width="22%" /><Card back={back} face={f('JK', 'joker')} width="22%" /></div>,
    },
  ];
  const s = steps[step];
  return (
    <Screen>
      <TopBar onBack={onBack} title="How to play" />
      <div className="scroll">
        <section className="card-panel howto" aria-live="polite">
          <p className="muted small">Step {step + 1} of {steps.length}</p>
          <h2>{s.title}</h2>
          <p>{s.body}</p>
          <div className="howto__demo">{s.demo}</div>
        </section>
      </div>
      <footer className="dock">
        <Btn frame="btn-slate" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Btn>
        {step < steps.length - 1
          ? <Btn frame="btn-sage" disabled={s.done === false} onClick={() => setStep(step + 1)}>{s.done === false ? 'Try it first' : 'Next'}</Btn>
          : <Btn frame="btn-sage" icon="ready" onClick={onBack}>Done</Btn>}
      </footer>
    </Screen>
  );
}

function Grid({ faces, back, onTap, hint, sel = [], empty = [] }: { faces: (CardFace | null)[]; back: string; onTap?: (i: number) => void; hint?: (i: number) => boolean; sel?: number[]; empty?: number[] }) {
  return (
    <div className="hand hand--demo">
      {faces.map((c, i) => (
        <Card key={i} back={back} face={c} empty={empty.includes(i)} state={sel.includes(i) ? 'select' : hint?.(i) ? 'glow' : null} onClick={onTap ? () => onTap(i) : undefined}
          label={c ? undefined : `${['Top-left', 'Bottom-left', 'Top-right', 'Bottom-right'][i]} card`} />
      ))}
    </div>
  );
}

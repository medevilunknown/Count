import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { CardFace, Character } from '@count/engine';

const art = (p: string) => `${import.meta.env.BASE_URL}art/${p}`;
export const ART = {
  face: (c: CardFace) => (c.rank === 'JK' ? art('jokers/joker-dusk-0@180w.webp') : art(`cards-phone/${c.rank}-${c.suit}@180w.webp`)),
  back: (b: string) => art(`cards/back-${b}@180w.webp`),
  slot: art('cards/slot@180w.webp'),
  avatar: (c: Character, active = false) => art(`avatars/${c}${active ? '-active' : ''}@96w.webp`),
  portrait: (c: Character) => art(`characters/${c}@240w.webp`),
  icon: (n: string) => art(`icons/${n}.webp`),
  frame: (n: string) => art(`ui/${n}.webp`),
  scene: (n: string) => art(`scenes/${n}.webp`),
  logo: art('ui/logo@320w.webp'),
  logoLg: art('ui/logo.webp'),
};

export const SUIT_NAME: Record<string, string> = { leaf: 'Leaf', acorn: 'Acorn', berry: 'Berry', toadstool: 'Toadstool', joker: 'Joker' };
export const cardName = (c: CardFace) => (c.rank === 'JK' ? 'Joker' : `${({ A: 'Ace', J: 'Jack', Q: 'Queen', K: 'King' } as Record<string, string>)[c.rank] ?? c.rank} of ${SUIT_NAME[c.suit]}`);

export type CardState = 'glow' | 'select' | 'dim' | 'pulse' | 'reveal' | null;

/** A card that can be face-up or face-down; flips with a 3D turn when `face` changes. */
export function Card({ face, back, empty, state, width, label, onClick, disabled, className, style }: {
  face?: CardFace | null; back: string; empty?: boolean; state?: CardState; width?: string; label?: string;
  onClick?: () => void; disabled?: boolean; className?: string; style?: CSSProperties;
}) {
  const up = !!face;
  const inner = empty ? (
    <img className="card__img" src={ART.slot} alt="" draggable={false} />
  ) : (
    <span className={`card__flip ${up ? 'is-up' : ''}`}>
      <img className="card__img card__back" src={ART.back(back)} alt="" draggable={false} />
      <img className="card__img card__front" src={face ? ART.face(face) : ART.back(back)} alt="" draggable={false} />
    </span>
  );
  const cls = `card ${state ? `card--${state}` : ''} ${onClick && !disabled ? 'card--tap' : ''} ${className ?? ''}`;
  const aria = label ?? (empty ? 'Empty slot' : face ? cardName(face) : 'Face-down card');
  if (onClick) return <button type="button" className={cls} style={{ width, ...style }} onClick={onClick} disabled={disabled} aria-label={aria}>{inner}</button>;
  return <span className={cls} style={{ width, ...style }} role="img" aria-label={aria}>{inner}</span>;
}

export type Frame = 'btn-parchment' | 'btn-sage' | 'btn-wood' | 'btn-danger' | 'btn-slate' | 'btn-blue' | 'btn-disabled';
export function Btn({ frame = 'btn-parchment', icon, children, onClick, disabled, size = 'md', light, className, label, type = 'button', style }: {
  frame?: Frame; icon?: string; children?: ReactNode; onClick?: () => void; disabled?: boolean; size?: 'sm' | 'md' | 'lg' | 'sq';
  light?: boolean; className?: string; label?: string; type?: 'button' | 'submit'; style?: CSSProperties;
}) {
  const f = disabled ? 'btn-disabled' : frame;
  const lightText = light ?? ['btn-sage', 'btn-wood', 'btn-danger', 'btn-slate', 'btn-blue'].includes(f);
  return (
    <button type={type} className={`btn btn--${size} ${lightText ? 'btn--light' : ''} ${className ?? ''}`} style={{ borderImageSource: `url(${ART.frame(f)})`, ...style }}
      onClick={onClick} disabled={disabled} aria-label={label}>
      {icon && <img className="btn__icon" src={ART.icon(icon)} alt="" />}
      {children}
    </button>
  );
}

export function Pill({ frame = 'btn-slate', icon, children, className }: { frame?: Frame; icon?: string; children: ReactNode; className?: string }) {
  return (
    <span className={`pill ${className ?? ''}`} style={{ borderImageSource: `url(${ART.frame(frame)})` }}>
      {icon && <img src={ART.icon(icon)} alt="" />}{children}
    </span>
  );
}

export function Avatar({ character, active, size = 52, label }: { character: Character; active?: boolean; size?: number; label?: string }) {
  return <img className={`avatar ${active ? 'avatar--active' : ''}`} src={ART.avatar(character, active)} width={size} height={size} alt={label ?? ''} />;
}

/** Parchment modal. Traps focus loosely: focuses the panel on open, Escape closes when allowed. */
export function Dialog({ title, children, onClose, labelledBy, wide }: { title?: ReactNode; children: ReactNode; onClose?: () => void; labelledBy?: string; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose) onClose(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose ? e => { if (e.target === e.currentTarget) onClose(); } : undefined}>
      <div className={`panel ${wide ? 'panel--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy} tabIndex={-1} ref={ref}>
        {title && <h2 className="panel__title" id={labelledBy}>{title}</h2>}
        {children}
      </div>
    </div>
  );
}

export function Sheet({ children, onClose, title }: { children: ReactNode; onClose?: () => void; title?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && onClose) onClose(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim scrim--sheet" onClick={onClose ? e => { if (e.target === e.currentTarget) onClose(); } : undefined}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        {title && <div className="sheet__head"><h2>{title}</h2>{onClose && <Btn size="sq" frame="btn-slate" icon="close" label="Close" onClick={onClose} />}</div>}
        {children}
      </div>
    </div>
  );
}

export function Screen({ children, bg = 'menu@780w', className }: { children: ReactNode; bg?: string; className?: string }) {
  return (
    <div className={`screen ${className ?? ''}`} style={{ backgroundImage: `linear-gradient(180deg, rgba(16,22,12,.35), rgba(16,22,12,.2) 40%, rgba(16,22,12,.8)), url(${ART.scene(bg)})` }}>
      {children}
    </div>
  );
}

export function TopBar({ onBack, title, right }: { onBack?: () => void; title?: ReactNode; right?: ReactNode }) {
  return (
    <header className="topbar">
      {onBack ? <Btn size="sq" frame="btn-slate" icon="leave" label="Back" onClick={onBack} /> : <span className="topbar__gap" />}
      {title && <h1 className="topbar__title">{title}</h1>}
      {right ?? <span className="topbar__gap" />}
    </header>
  );
}

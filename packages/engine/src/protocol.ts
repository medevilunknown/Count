import type { Action, GameEvent, HouseRules, MatchMode, PlayerInfo } from './types';
import type { PlayerView } from './view';

/** Wire protocol shared by server and client. Everything here is safe to send to the named player. */
export type Character = PlayerInfo['character'];

export interface LobbyMember {
  id: string;
  name: string;
  character: Character;
  ready: boolean;
  bot: boolean;
  connected: boolean;
}

export interface LobbyView {
  code: string;
  isPublic: boolean;
  hostId: string;
  youId: string;
  mode: MatchMode;
  rules: HouseRules;
  status: 'lobby' | 'playing';
  members: LobbyMember[];
  maxPlayers: number;
}

export interface GameUpdate {
  view: PlayerView;
  events: GameEvent[];
  /** Server clock (ms since epoch) when the current deadline expires, or null. */
  deadline: number | null;
  serverNow: number;
}

export interface ChatMessage { from: string; name: string; text?: string; emoji?: string; at: number }

export type ClientMsg =
  | { t: 'profile'; name: string; character: Character }
  | { t: 'ready'; ready: boolean }
  | { t: 'mode'; mode: MatchMode }
  | { t: 'rules'; rules: Partial<HouseRules> }
  | { t: 'addBot' }
  | { t: 'fillBots' }
  | { t: 'removeBot'; id: string }
  | { t: 'start' }
  | { t: 'act'; actionId: string; seq: number; action: Action }
  | { t: 'continue' }
  | { t: 'rematch' }
  | { t: 'chat'; text: string }
  | { t: 'react'; emoji: string }
  /** Reports a message that was actually sent to this table. The server retains
   *  the evidence and never trusts text supplied by the reporting client. */
  | { t: 'reportChat'; messageAt: number; reportedId: string };

export const REACTIONS = ['👍', '😮', '😂', '🍇', '🍂', '🎉'] as const;
export const NAME_MAX = 16;
export const CHAT_MAX = 140;

export interface JoinOptions {
  playerId: string;
  secret: string;
  name: string;
  character: Character;
  mode?: MatchMode;
  rules?: Partial<HouseRules>;
  isPublic?: boolean;
  practice?: boolean;
}

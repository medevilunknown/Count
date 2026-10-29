/**
 * Encrypted, chunked messaging over the claude.ai page "room" (everyone with the page open right now).
 * Everyone in a room receives everything, so every payload is sealed with a key shared only by the
 * host and one guest (ECDH P-256 -> AES-GCM 256). Other guests see ciphertext only.
 */

// --- the subset of the platform room API we use (see the artifact runtime contract) ---
export interface RoomSender { peer: string; by: string | null; isMe: boolean; sameTab: boolean; kind: string; guest: boolean }
export interface RoomPeer extends RoomSender { presence: Readonly<Record<string, unknown>>; updatedAt: number }
export interface RoomMessage extends RoomSender { topic: string; data?: unknown }
export interface PeersChange { peers: readonly RoomPeer[]; joined: readonly RoomPeer[]; left: readonly RoomPeer[]; updated: readonly RoomPeer[] }
type OnError = (e: { code: string; message: string }) => void;
export interface RoomLike {
  emit(topic: string, data?: unknown): Promise<void>;
  on(topic: string, handler: (m: RoomMessage) => void, onError?: OnError): () => void;
  presence(patch: Record<string, unknown>): Promise<void>;
  peers(): readonly RoomPeer[];
  onPeers(handler: (c: PeersChange) => void, onError?: OnError): () => void;
  connected(): boolean;
  onConnection(handler: (c: boolean) => void, onError?: OnError): () => void;
  leave?(): Promise<void>;
}
export interface LobbyRoom extends RoomLike { join(name: string): Promise<RoomLike> }

declare global { interface Window { claude?: { use(name: string): Promise<unknown> } } }

let roomPromise: Promise<LobbyRoom | null> | null = null;
/** The page room, or null outside a claude.ai viewer (or when this viewer can't connect). */
export function pageRoom(): Promise<LobbyRoom | null> {
  roomPromise ??= (async () => {
    try { return (await window.claude?.use('room')) as LobbyRoom | null ?? null; } catch { return null; }
  })();
  return roomPromise;
}

// --- crypto ---
const b64 = (u: Uint8Array) => { let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s: string) => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));

export interface KeyPair { pair: CryptoKeyPair; pub: string }
export async function makeKeys(): Promise<KeyPair> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pair, pub: b64(raw) };
}
export async function sharedKey(mine: KeyPair, theirPub: string): Promise<CryptoKey> {
  const pub = await crypto.subtle.importKey('raw', unb64(theirPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, mine.pair.privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

const hasCompression = typeof CompressionStream !== 'undefined';
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export interface Sealed { iv: string; d: string; z?: 1 }
/** JSON -> deflate -> AES-GCM. `aad` binds the ciphertext to its recipient. */
export async function seal(key: CryptoKey, value: unknown, aad: string): Promise<Sealed> {
  let bytes = new TextEncoder().encode(JSON.stringify(value));
  if (hasCompression) bytes = await pipe(bytes, new CompressionStream('deflate-raw'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) }, key, bytes));
  return { iv: b64(iv), d: b64(ct), ...(hasCompression ? { z: 1 as const } : {}) };
}
export async function open<T>(key: CryptoKey, s: Sealed, aad: string): Promise<T> {
  let bytes = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(s.iv), additionalData: new TextEncoder().encode(aad) }, key, unb64(s.d)));
  if (s.z) bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

// --- chunked host -> guest delivery on topic "m" (each emit is capped at 4 KiB) ---
export const TOPIC = 'm';
const CHUNK = 2800;
export interface Chunk { to: string; i: string; c: number; n: number; iv: string; d: string; z?: 1 }

export function chunks(to: string, id: string, s: Sealed): Chunk[] {
  const parts: string[] = [];
  for (let k = 0; k < s.d.length; k += CHUNK) parts.push(s.d.slice(k, k + CHUNK));
  return parts.map((d, c) => ({ to, i: id, c, n: parts.length, iv: s.iv, d, ...(s.z ? { z: 1 as const } : {}) }));
}

export class Reassembler {
  private parts = new Map<string, { at: number; got: (string | undefined)[] }>();
  /** Returns a complete Sealed once every chunk of a message arrived. */
  add(ch: Chunk): Sealed | null {
    if (!ch || typeof ch.i !== 'string' || !Number.isInteger(ch.c) || !Number.isInteger(ch.n) || ch.n < 1 || ch.n > 64 || ch.c < 0 || ch.c >= ch.n) return null;
    const e = this.parts.get(ch.i) ?? { at: Date.now(), got: new Array(ch.n) };
    e.got[ch.c] = ch.d;
    this.parts.set(ch.i, e);
    for (const [k, v] of this.parts) if (Date.now() - v.at > 30_000) this.parts.delete(k);
    if (e.got.every(x => typeof x === 'string')) { this.parts.delete(ch.i); return { iv: ch.iv, d: e.got.join(''), ...(ch.z ? { z: 1 as const } : {}) }; }
    return null;
  }
}

/** guest -> host: a short queue kept in the guest's own presence (anyone may set presence). */
export interface Outbox { n: number; iv: string; d: string; z?: 1 }
export const OUTBOX_KEEP = 6;

# COUNT architecture

## One rules engine, everywhere

`packages/engine` is a pure TypeScript package with no I/O. The server, the in-browser practice mode, the bots and the tests all call the same two functions:

- `createMatch(players, { mode, seed, rules })` deals round 1 (`rules` = the CABO variations).
- `apply(state, actor, action)` returns either `{ ok: false, error }` or `{ ok: true, state, events }`. It never mutates its input, so every action is atomic: a rejected action changes nothing.

Randomness is a seeded mulberry32 generator stored in the state, so a match is fully reproducible from its seed and action list (tested).

### State machine

| Brief | Engine |
|---|---|
| LOBBY | Server room, before `createMatch` |
| DEALING | Inside `createMatch` / `nextRound` (instant) |
| PRIVATE_PEEK | `phase: 'PRIVATE_PEEK'` until every seat sends `peekDone` (or the server timer does) |
| ACTIVE_TURN | `phase: 'TURN'`, `stage: 'await_draw'` |
| ACTION_RESOLUTION | `phase: 'TURN'`, `stage: 'holding'` (a drawn card awaits replace / play), then `stage: 'power'` for a played 6–9 |
| JUMP WINDOW | `phase: 'JUMP'` after every played card (and the first card of a round); closes when all pass, on the first valid jump, or on the table's 3 s timer |
| FINAL_TURNS | `phase: 'TURN'` with `countCaller` set; `finalRemaining` lists who still plays |
| REVEAL + SCORING | Inside the action that ends the round (instant) |
| NEXT_ROUND | `phase: 'ROUND_END'` until the server sends `nextRound` |
| MATCH_COMPLETE | `phase: 'MATCH_COMPLETE'`; `winners` set |

## Hidden information

The server keeps the full `MatchState` in memory and never serializes it to clients. Each client receives only:

1. `viewFor(state, seat)`: a `PlayerView` with public data, whether each slot is filled, the discard top, and the held card **only** if it's yours. Face values of hands appear only after the round ends. No card ids, deck order or RNG state.
2. The events addressed to that seat. Every event the engine emits carries a recipient: `'all'` or one seat number. Private events (`openingPeek`, `drawnCard`, `peekResult`, `spyResult`); penalty cards and blind-swapped cards are never sent at all are always addressed to exactly one seat (tested in the engine and over the wire).

Colyseus schema state sync is deliberately not used: game state travels only as per-client messages built from the two items above.

Bots run inside the server process but use the same `PlayerView` + their own events, so they can't see hidden cards either.

## Server (`apps/server`)

- `CountRoom` holds the lobby (members, host, readiness, match length, bots) and, once started, the engine state.
- Room ids are 5-character codes from an unambiguous alphabet; private rooms are hidden from quick match (`setPrivate`), public rooms are found with `joinOrCreate`.
- Actions arrive as `{ actionId, seq, action }`. The room checks the seat, rejects stale `seq` (except for the order-independent opening peek), dedupes `actionId` per player (a resend is acked as a duplicate and applied once), then calls `apply`. Node runs message handlers one at a time, so two racing actions can't both apply (tested).
- Timers use the room clock: 30 s turns, 15 s opening peek, 12 s between rounds. Clients get the deadline in server time plus `serverNow` to correct for clock skew.
- Disconnects: the seat is held for 60 s with `allowReconnection`. After that, or on a deliberate leave, a bot takes the seat and every client is told.
- Storage: `MemoryStorage` by default, `PgStorage` with `DATABASE_URL`. Guest profiles are keyed by device id; the secret is stored as a SHA-256 hash and compared in constant time.

## Client (`apps/client`)

- `GameConn` interface with two implementations: `PracticeConn` (engine + bots in the browser, offline-capable) and `OnlineConn` (colyseus.js, automatic reconnect with backoff, resume after reload).
- The UI derives everything from `PlayerView`. Transient effects (peek results, foul reveals, swap highlights, turn sounds) come from the event batch and expire; nothing keeps a permanent record of hidden card values, so players have to remember them.
- Phone-first layout: the table is a single `100dvh` column; the hand grows to fill whatever height remains, so it fits from 640 pt tall phones up. Every control is at least 44×44 (tested). Reduced-motion and larger-text settings, keyboard focus styles, and ARIA labels on every card and control.

## Art (`packages/art`)

Cards, backs, frames, icons and the logo are generated from SVG code and rasterized in headless Chromium, so they stay pixel-consistent and rule-accurate (every card shows its own suit, only 6–9 carry a power icon, and J/Q/K show their value of 10). Characters and backgrounds are painted, made with image generation using the concept art as the style reference, and dropped into `painted/`. `build-mobile.mjs` composes the app icon, Android adaptive layers, splash screens and store graphic.

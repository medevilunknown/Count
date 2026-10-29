# COUNT test report

Run on 2026-10-29 (after the switch to CABO rules) in the build environment (Node 22.23, Linux, Chromium 1243). Every number below is from an actual run.

| Suite | Command | Result |
|---|---|---|
| Rules engine (unit) | `npm test -w @count/engine` | **73 / 73 passed** (49 rules, 16 bot simulations, 8 shared-Table) |
| Server (integration, real WebSocket clients) | `npm test -w @count/server` | **9 / 9 passed** |
| Page-room transport (in-page online, no server) | `npm test -w @count/client` | **5 / 5 passed** (host + guest + eavesdropper over a simulated room: join by code, fill with bots, peek round-trip, bot takeover, ciphertext only on the wire, wrong-secret refusal, quick-match discovery, no-permission host message) |
| End-to-end (Playwright, independent browser contexts, real server serving the built client) | `cd apps/client && npx playwright test` | **16 / 16 passed** (8 tests × iPhone 13 and Pixel 7 profiles: two devices over the server incl. jump windows; jump-or-foul in practice; an 8-player practice with 2×3 grid and Super Jump fitting a phone; 44 px touch targets including the jump window; and 2 tests of online play over a relayed page room with no game server) |
| Typecheck | `tsc --noEmit` in engine, server, client | clean |
| Production client build | `vite build` | ok, ~371 kB JS (~119 kB gzipped) |

## What is covered

**Rules engine (CABO, numbered as in RULES.md)**
- Cards: 54 per deck, two decks for 6–8 players; values A=1, 2–10, J/Q/K=10, Joker 0; powers 6/7 Peek, 8/9 Blind swap, nothing else.
- Dealing for 2–8 players; seeded determinism; dealer rotation; bottom-row opening peek sent only to its owner (2×2 and 2×3).
- The first discard can be jumped after the peek; the player after the jumper begins.
- Draw from the deck only (the discard can't be taken); drawn card visible only to the drawer; replace vs play; powers only for a drawn card played straight to the pile.
- Peek is optional and private; blind swap is mandatory, any two table cards (yours, theirs, two opponents'), reveals nothing; the caller's hand can't be swapped.
- Jumping: anyone (including the player who just played), suit ignored; one jump per card, later attempts refused with no penalty; foul reveals the card to all, returns it, adds a blind penalty card, keeps the window open; window closes on all-pass or the table timer; emptying your hand wins the round at once; 12-position cap; penalty skipped when no card is left.
- COUNT: start of turn only, once, whole turn; one more turn each; caller can't jump.
- Scoring: lowest wins and scores 0, ties share, **caller loses ties**, failed caller +5, emptied hand wins (shared with others on 0 except a caller), empty positions and penalty cards count.
- Deck exhaustion, match lengths, timeouts (power skipped), malformed actions.
- Variations: 8/9 Peek (private, refused when off), Super Jump (success, foul, refused when off), 2×3 grid.
- Full bot matches for every player count 2–8 (15 seeds each) and every variation combination: only legal moves, card conservation every step, scores add up; bots jump and swap often and never foul.
- PlayerView never contains card ids, deck, RNG or face-down values; private events are always single-recipient.

**Shared Table**
- Fill with bots, quick-match auto-fill, a full match finished by bots after the person leaves, hidden cards never delivered.
- Host-only variation switches reach the engine; 8 seats with two decks; the jump window waits 3 s for a person but closes at once when everyone passes; a late jump is refused politely.

**Server**
- Private room codes, join by code, private rooms hidden from quick match, quick match pairs two players, unknown-code endpoint 404.
- Host-only settings / bots / start; start requires everyone ready.
- Joins without identity rejected; impersonation with a wrong secret rejected.
- Over the wire: each client receives exactly its own opening peek; only the drawer receives the drawn card; no ids/deck/RNG anywhere in any message.
- Out-of-turn, stale-sequence, server-only, malformed and id-less actions rejected; duplicate action id applied once; two racing actions, exactly one wins.
- Dropped connection reconnects to the same seat and gets its view back; forged reconnection token refused.
- A human plus two server bots complete a 3-round match with the turn timer covering the idle human; rematch returns to the lobby.

**End to end (two devices)**
- Host creates a table, guest opens the invite link, both ready, host starts.
- Each device shows exactly its own two bottom cards face-up during the opening peek and none of the opponent's; both go face-down after Got it.
- Both devices see the opening jump window and pass.
- Exactly one device has the turn; the drawn card is face-up only on the drawer's device.
- Swapping a card in opens a jump window on both devices, then passes the turn.
- Leaving mid-match: the other device sees a bot take the seat.
- Bad invite link shows a friendly error.
- Practice round through COUNT to the reveal on a phone with no horizontal overflow.
- Every enabled button on the game table is at least 44×44.

## Not covered (see README, Known issues)

Real iOS Safari/WebKit, real devices, Postgres storage, Docker images, native app builds, load testing.

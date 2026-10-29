# COUNT — rule and product decisions

Changes to the original brief, newest first. The rules engine, server, bots and UI must all follow these.

| Date | Decision | Replaces |
|---|---|---|
| 2026-10-28 | Deck is 54 cards: the standard 52 plus 2 Jokers (Dusk and Grove). A Joker is worth **0 points** and has **no power**, whether drawn from the deck or taken from the discard. Matching works by rank, so two Jokers match each other. | Rule 1, "standard 52-card deck without jokers" |
| 2026-10-28 | Ships as iOS and Android store apps: the React + Colyseus client wrapped with Capacitor. Portrait phone is the primary layout. | "Responsive web" as the only platform |
| 2026-10-28 | Default art picks: Phone card face, Sage back, Andika UI font. | — |
| 2026-10-28 | ~~A card taken from the discard pile must be placed in your hand.~~ Superseded 2026-10-29: the discard pile can't be taken at all. | Brief left this open |
| 2026-10-28 | ~~After COUNT, the caller's hand is locked against Swap but can still be spied.~~ Superseded 2026-10-29 by CABO: the caller's hand is immutable (no swaps, no jumps); it can still be peeked at with 8/9 Peek. | Brief left this open |
| 2026-10-28 | Timeouts: 30 s turns (auto draw + discard; held card discarded, power skipped; a taken discard goes into the last filled slot), 15 s opening peek, 60 s reconnect window, then a bot takes the seat. | Brief asked for "inactivity policies" |
| 2026-10-28 | Client styling uses plain CSS with the generated design tokens and CSS animations instead of Tailwind and Motion, to keep the phone bundle small. | Brief named Tailwind and Motion |
| 2026-10-29 | Online play also works on the published claude.ai page without a game server: the creator's page hosts the table (same `Table` code as the server), guests talk to it over the page room, encrypted per guest. The host's device is the referee, which is documented as weaker than the server for strangers. | User asked for online play from the page |
| 2026-10-29 | Bots everywhere: Fill with bots (up to 4 players), quick-match tables auto-fill after 20 s alone, and bots take over dropped seats after 60 s. | User asked for bots in online play |
| 2026-10-29 | **Rules switched to CABO** (*How to Play CABO*, supplied by the user): 6/7 peek own card, 8/9 mandatory blind swap of any two table cards, J/Q/K worth 10, draw from the deck only, real jumping with a foul penalty card, caller loses ties, emptying your hand wins the round. Replaces 7/8 Peek, 9/10 Spy, J/Q Swap, King 13, taking the discard, and 2–4 card matching. See RULES.md. | Brief's locked rules |
| 2026-10-29 | Match lengths kept on top of CABO: 3 rounds, 5 rounds or Classic to 100. Round winners score 0, others their total, a caller who doesn't win scores total +5. | CABO names only a single-game winner |
| 2026-10-29 | Jumping online: a 3-second window after each played card (and after the opening peek, for the first card). Everyone can tap *No jump*; it closes when all have passed. First valid jump wins; later attempts are refused without penalty. The caller can't jump. | CABO's real-time "fastest hand wins" |
| 2026-10-29 | When someone jumps the first card of a round, the player after the jumper begins. | CABO: "the next player begins the game" |
| 2026-10-29 | Grids grow to the right with penalty cards, capped at 12 positions; after that a penalty fills a gap or is skipped. A penalty that can't be drawn is skipped. | CABO leaves growth unbounded |
| 2026-10-29 | Timeouts: a timed-out turn draws if needed and plays the card without its power, or skips a pending power. | 2026-10-28 timeout rule |
| 2026-10-29 | 2–8 players; 6 or more use two decks (108 cards). | 2–5 players, one deck |
| 2026-10-29 | CABO variations as lobby switches, off by default: 8/9 Peek, Super Jump, 2×3 grid. Practice remembers your last choice on the device. | — |
| 2026-10-29 | Practice runs on the same Table as online play (bots, jump window), with no turn clock. | Separate practice loop |
| 2026-10-29 | Supabase Realtime as a third way to connect friends (GitHub Pages hosting, no game server), using the same encrypted host/guest code as the claude.ai page. Order: game server if reachable → claude.ai page room → Supabase → offline. | User supplied a Supabase project |

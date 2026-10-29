# COUNT

A woodland memory card game for 2–8 players, for phones first, played by the rules of **CABO** (see `RULES.md`). Play solo against bots on the device, or online with friends through an authoritative real-time server.

- **Rules:** [RULES.md](RULES.md) (the authoritative rulebook, including every edge case)
- **Decisions that changed the original brief:** [DECISIONS.md](DECISIONS.md)
- **How it's built:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Test results:** [TEST_REPORT.md](TEST_REPORT.md)

## Repository

| Path | What it is |
|---|---|
| `packages/engine` | Pure TypeScript rules engine: state machine, seeded shuffles, per-player views, fair bots, wire protocol. No I/O. |
| `apps/server` | Colyseus + Express server: rooms with 5-letter codes, lobby, authoritative actions, private delivery, timers, reconnects, bots, Postgres or in-memory storage. |
| `apps/client` | React + Vite client, portrait-phone first. Practice mode runs the engine in the browser; online mode talks to the server. Capacitor config for iOS/Android. |
| `packages/art` | Art pipeline: code-drawn cards, frames, icons; painted characters and scenes in `painted/`; app icon and splash. |

## Run it

Requires Node 22.

```bash
npm install
npm test                     # engine (73) + server (9) + page-room transport (5) tests
npm run build                # typecheck engine and server, build the client

# Development: two terminals
npm run dev:server           # ws/http on :2567 (in-memory storage)
npm run dev:client           # http://localhost:5173 (talks to :2567 via VITE_SERVER_URL or same host)

# One process serving everything (what production runs)
CLIENT_DIST=apps/client/dist npm run start -w @count/server   # open http://localhost:2567
```

End-to-end tests (two independent browser contexts against the real server):

```bash
npm run build -w @count/client
cd apps/client && npx playwright test
```

### With Postgres

```bash
psql "$DATABASE_URL" -f apps/server/migrations/001_init.sql
DATABASE_URL=postgres://… CLIENT_DIST=apps/client/dist npm run start -w @count/server
```

Or the whole stack: `docker compose up --build`, then open http://localhost:2567. Migrations run on first start of the database container.

## Ways to play

| | Where it runs | Needs |
|---|---|---|
| **Practice** | Entirely on the device, against bots | Nothing; works offline |
| **Online, game server** | The Colyseus server in `apps/server` referees every table | The server running (Docker image below). Used by the phone apps and self-hosted web builds |
| **Online, on the claude.ai page** | The player who creates the table hosts it in their own page, using the same `Table` code the server runs. Friends join with the 5-letter code over the page's live room; every private message is end-to-end encrypted between the host and each guest (ECDH P-256 → AES-GCM) | Everyone has the published COUNT page open. Joining works at any access level; hosting needs Contributor or Editor access |

Bots play in every mode: the host can **Add a bot** or **Fill with bots** in the lobby, quick-match tables fill with bots after 20 seconds alone, and a bot takes over any seat whose player leaves or drops for 60 seconds.

The app picks the online path by itself (`apps/client/src/net/mode.ts`): the game server if it answers, otherwise the page room inside claude.ai, otherwise offline (online buttons say why they're disabled).

## Deploy

**Free, no server: GitHub Pages + Supabase Realtime.** Push to `main` and `.github/workflows/pages.yml` publishes the app to `https://<user>.github.io/<repo>/` (one-time: repo Settings → Pages → Source: *GitHub Actions*). Online tables are hosted by the creator's device and connect friends over Supabase Realtime (project URL and publishable key in `apps/client/src/net/supa.ts`, or set the `SUPABASE_URL` / `SUPABASE_KEY` repository variables). Messages are end-to-end encrypted between host and guests. Same trade-offs as the claude.ai page: the host's device referees and the table ends when the host leaves.


**Quickest (free): Render.** Push this repo to GitHub, then on render.com choose *New → Blueprint* and pick the repo; `render.yaml` sets everything up. You get a link like `https://count-xxxx.onrender.com`: open it on any phone or computer, create a table, and send friends the invite link. The free plan sleeps after 15 minutes idle (the first visit then takes about a minute to wake) and in-memory tables are lost on sleep.

**Any Docker host:**

1. Build the image: `docker build -t count .` (pass `--build-arg VITE_SERVER_URL=https://your.host` only if the client is hosted separately).
2. Run it behind TLS with `DATABASE_URL` set. One instance holds all rooms in memory; WebSockets need sticky sessions if you put several behind a load balancer (see Known issues).
3. Health check: `GET /health`.

### Phone apps (Capacitor)

The client is wrapped as native iOS and Android apps. This needs Xcode and Android Studio on your machine:

```bash
cd apps/client
VITE_SERVER_URL=https://your.host npm run build
npm i -D @capacitor/cli@6 @capacitor/core@6 @capacitor/ios@6 @capacitor/android@6
npx cap add ios && npx cap add android
npx cap sync
npx cap open ios        # or: npx cap open android
```

Use `packages/art/dist/mobile/` for the store icon (1024), Android adaptive layers, splash screens and the Play Store feature graphic.

## Known issues and gaps

- **Not run here:** Docker images, Postgres storage, and native iOS/Android builds were written but not executed in this environment (no Docker, database or mobile SDKs available). The in-memory storage path is tested.
- **Single process:** rooms live in one server process. Horizontal scaling needs Colyseus' Redis presence/driver and sticky sessions; it is not configured.
- **Guest accounts only:** identity is a device-bound id + secret. There's no sign-in, account recovery or cross-device profile yet.
- **Safari/WebKit untested:** E2E runs in Chromium with iPhone and Pixel device profiles; real iOS Safari was not available.
- **Art:** painted backgrounds come from a 1024px generator and are upscaled ~2× for phones (slightly soft on large screens). Both Jokers use the Dusk art in play, since the engine treats them as identical cards.
- **Matchmaking:** quick match joins any open public table, or opens one that fills with bots after 20 s. There's no skill rating.
- **Page-room tables trust the host's device:** on the claude.ai page there's no server, so the host's page referees and holds the full deck. Guests can't see each other's cards (encryption), but a host who opens the developer tools could. Use the game server for tables between strangers. If the host closes the page, the table ends.
- **Jump fairness on the page:** on claude.ai-hosted tables a guest's jump travels through the page room, so it lands a moment later than the host's. The 3-second window keeps it playable, but the host has a slight edge. The game server has no such gap.
- **Page-room scale:** tables are for friends on one page (up to 5 players each); messages ride the page room's 4 KiB limit with chunking, so very slow connections may see brief lag.
- **Tailwind/Motion:** the brief named Tailwind and Motion. The client uses plain CSS with generated design tokens and CSS animations instead, to keep the bundle small (~110 kB gzipped JS).

## Verdict

**Playable release candidate, not yet production-ready.** The rules engine, server authority, hidden-information protection and the phone UI are implemented and tested end to end. Before a public launch: run it against real Postgres, build and test on real iPhones and Android phones (including Safari), add Redis-backed scaling and monitoring, and decide on account sign-in.

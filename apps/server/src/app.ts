import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { CountRoom } from './room';
import { MemoryStorage, PgStorage, type Storage } from './storage';
import { NAME_MAX } from '@count/engine';

export interface Running { port: number; close: () => Promise<void>; storage: Storage }

export async function startServer(opts: { port?: number; databaseUrl?: string; clientDist?: string } = {}): Promise<Running> {
  const storage: Storage = opts.databaseUrl ? await PgStorage.connect(opts.databaseUrl) : new MemoryStorage();
  CountRoom.storage = storage;

  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(self), geolocation=(), payment=()');
    next();
  });
  app.use(express.json({ limit: '8kb' }));
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    next();
  });
  app.options('*', (_req, res) => res.sendStatus(204));
  app.get('/health', (_req, res) => res.json({ ok: true }));
  app.get('/privacy', (_req, res) => res.type('html').send(policyPage('Privacy Policy', `<p>COUNT is a multiplayer card game. The app stores a device-generated player ID, secret, display name, chosen character, settings and local game statistics on your device.</p><p>When you play online, the game server processes your player ID, display name, game actions, connection status and match results to run the table. Private matches offer optional voice chat. If you join, microphone audio passes through our game server to other voice participants until you mute, leave or background the game. We do not record or store audio. The server does not retain ordinary in-game chat. If a player reports a chat message, the report, message and involved player IDs are retained for safety review.</p><p>COUNT does not use advertising SDKs, sell personal information, or collect precise location, contacts, photos, camera or payment information.</p><p>You can clear local data by clearing the app’s storage or uninstalling the app. To request deletion of server-held profile or report data, contact <a href="mailto:privacy@opyostudio.com">privacy@opyostudio.com</a> with your player ID.</p><p>Last updated: 19 December 2026.</p>`)));
  app.get('/terms', (_req, res) => res.type('html').send(policyPage('Terms of Use', `<p>Be kind. Do not use COUNT to harass others, share illegal content, impersonate people, or disrupt games. Players can mute and report chat messages.</p><p>COUNT is provided as a game service. We may remove access from players who breach these rules or who create a risk to other players or the service.</p><p>For support, contact <a href="mailto:support@opyostudio.com">support@opyostudio.com</a>.</p><p>Last updated: 19 December 2026.</p>`)));

  // Device-bound guest profile: create/update with id + secret, read with the same pair.
  app.post('/api/profile', async (req, res) => {
    const { id, secret, name, character } = req.body ?? {};
    if (typeof id !== 'string' || id.length < 8 || id.length > 64 || typeof secret !== 'string' || secret.length < 16 || secret.length > 128)
      return res.status(400).json({ error: 'Invalid identity' });
    const nm = typeof name === 'string' ? name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX) || 'Mouse' : 'Mouse';
    const ch = ['scout', 'seer', 'guardian', 'trickster'].includes(character) ? character : 'scout';
    const p = await storage.upsertProfile(id, secret, nm, ch);
    if (!p) return res.status(403).json({ error: 'That profile belongs to another device' });
    res.json(p);
  });

  // Invite links check a code before joining, so a bad link gets a friendly screen.
  app.get('/api/rooms/:code', async (req, res) => {
    const code = String(req.params.code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    const rooms = await matchMaker.query({ roomId: code });
    const r = rooms[0];
    if (!r) return res.status(404).json({ error: 'No table with that code' });
    res.json({ code, clients: r.clients, maxClients: r.maxClients, locked: r.locked });
  });

  if (opts.clientDist && fs.existsSync(opts.clientDist)) {
    app.use(express.static(opts.clientDist, { maxAge: '1h', index: 'index.html' }));
    app.get('*', (_req, res) => res.sendFile(path.join(opts.clientDist!, 'index.html')));
  }

  const httpServer = http.createServer(app);
  const gameServer = new Server({ transport: new WebSocketTransport({ server: httpServer }) });
  gameServer.define('count', CountRoom);
  // Server.listen() boots the Colyseus matchmaker and binds its HTTP routes
  // before accepting requests. Calling httpServer.listen() directly skips that
  // boot sequence in Colyseus 0.18, leaving /matchmake unavailable.
  await gameServer.listen(opts.port ?? 2567);
  const port = (httpServer.address() as { port: number }).port;
  return {
    port,
    storage,
    close: async () => { await gameServer.gracefullyShutdown(false).catch(() => undefined); await storage.close(); },
  };
}

function policyPage(title: string, body: string) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · COUNT</title><style>body{max-width:44rem;margin:0 auto;padding:2rem 1.25rem;background:#1c271d;color:#f7f0df;font:17px/1.55 system-ui,sans-serif}a{color:#d5e89f}h1{font-family:Georgia,serif}</style><h1>${title}</h1>${body}`;
}

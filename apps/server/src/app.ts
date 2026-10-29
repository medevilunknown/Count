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
  app.use(express.json({ limit: '8kb' }));
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    next();
  });
  app.options('*', (_req, res) => res.sendStatus(204));
  app.get('/health', (_req, res) => res.json({ ok: true }));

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
  const port = await new Promise<number>(resolve => {
    httpServer.listen(opts.port ?? 2567, () => resolve((httpServer.address() as { port: number }).port));
  });
  return {
    port,
    storage,
    close: async () => { await gameServer.gracefullyShutdown(false).catch(() => undefined); await storage.close(); },
  };
}

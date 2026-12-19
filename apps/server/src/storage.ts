import { createHash, timingSafeEqual } from 'node:crypto';

export interface Profile {
  id: string;
  name: string;
  character: string;
  games: number;
  wins: number;
  rounds: number;
  countCalls: number;
  countSuccess: number;
  bestRound: number | null;
}

export interface MatchRecord {
  roomCode: string;
  mode: string;
  players: { id: string; name: string; bot: boolean; score: number; winner: boolean }[];
  rounds: number;
  finishedAt: Date;
}

export interface RoundStats { playerId: string; called: boolean; callerFailed: boolean; total: number }
export interface ChatReport { reporterId: string; reportedId: string; roomCode: string; text: string; emoji: string | null; messageAt: number }

/** Accounts are device-bound guest identities: an id plus a secret the device keeps. */
export interface Storage {
  upsertProfile(id: string, secret: string, name: string, character: string): Promise<Profile | null>;
  getProfile(id: string, secret: string): Promise<Profile | null>;
  recordRound(stats: RoundStats[]): Promise<void>;
  recordMatch(m: MatchRecord): Promise<void>;
  recordChatReport(report: ChatReport): Promise<void>;
  close(): Promise<void>;
}

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const blank = (id: string, name: string, character: string): Profile => ({ id, name, character, games: 0, wins: 0, rounds: 0, countCalls: 0, countSuccess: 0, bestRound: null });

export class MemoryStorage implements Storage {
  private profiles = new Map<string, { secretHash: string; p: Profile }>();
  matches: MatchRecord[] = [];
  chatReports: ChatReport[] = [];
  async upsertProfile(id: string, secret: string, name: string, character: string) {
    const row = this.profiles.get(id);
    if (row && !same(row.secretHash, hash(secret))) return null;
    const p = row?.p ?? blank(id, name, character);
    p.name = name; p.character = character;
    this.profiles.set(id, { secretHash: hash(secret), p });
    return { ...p };
  }
  async getProfile(id: string, secret: string) {
    const row = this.profiles.get(id);
    return row && same(row.secretHash, hash(secret)) ? { ...row.p } : null;
  }
  async recordRound(stats: RoundStats[]) {
    for (const s of stats) {
      const p = this.profiles.get(s.playerId)?.p;
      if (!p) continue;
      p.rounds++;
      if (s.called) { p.countCalls++; if (!s.callerFailed) p.countSuccess++; }
      p.bestRound = p.bestRound === null ? s.total : Math.min(p.bestRound, s.total);
    }
  }
  async recordMatch(m: MatchRecord) {
    this.matches.push(m);
    for (const pl of m.players) {
      const p = this.profiles.get(pl.id)?.p;
      if (!p) continue;
      p.games++;
      if (pl.winner) p.wins++;
    }
  }
  async recordChatReport(report: ChatReport) { this.chatReports.push({ ...report }); }
  async close() {}
}

export class PgStorage implements Storage {
  // pg is loaded lazily so the server runs without Postgres in development.
  private constructor(private pool: import('pg').Pool) {}
  static async connect(url: string) {
    const { default: pg } = await import('pg');
    // Hosted Postgres (Supabase, Neon, Render…) needs TLS. Their certificates often don't verify against Node's
    // default store, so encryption is on without CA pinning unless DATABASE_SSL=verify.
    const hosted = !/@(localhost|127\.0\.0\.1|postgres|db)(:|\/)/.test(url);
    const ssl = process.env.DATABASE_SSL === 'off' || !hosted ? undefined : { rejectUnauthorized: process.env.DATABASE_SSL === 'verify' };
    const pool = new pg.Pool({ connectionString: url.replace(/[?&]sslmode=[^&]*/, ''), ssl, max: 10 });
    await pool.query('select 1');
    return new PgStorage(pool);
  }
  async upsertProfile(id: string, secret: string, name: string, character: string) {
    const h = hash(secret);
    const r = await this.pool.query(
      `insert into profiles (id, secret_hash, name, character) values ($1,$2,$3,$4)
       on conflict (id) do update set name = excluded.name, character = excluded.character, updated_at = now()
       where profiles.secret_hash = excluded.secret_hash
       returning *`, [id, h, name, character]);
    return r.rows[0] ? row(r.rows[0]) : null;
  }
  async getProfile(id: string, secret: string) {
    const r = await this.pool.query('select * from profiles where id = $1 and secret_hash = $2', [id, hash(secret)]);
    return r.rows[0] ? row(r.rows[0]) : null;
  }
  async recordRound(stats: RoundStats[]) {
    for (const s of stats) await this.pool.query(
      `update profiles set rounds = rounds + 1, count_calls = count_calls + $2, count_success = count_success + $3,
         best_round = least(coalesce(best_round, $4), $4) where id = $1`,
      [s.playerId, s.called ? 1 : 0, s.called && !s.callerFailed ? 1 : 0, s.total]);
  }
  async recordMatch(m: MatchRecord) {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const r = await client.query('insert into matches (room_code, mode, rounds, finished_at) values ($1,$2,$3,$4) returning id', [m.roomCode, m.mode, m.rounds, m.finishedAt]);
      for (const p of m.players) {
        await client.query('insert into match_players (match_id, player_id, name, bot, score, winner) values ($1,$2,$3,$4,$5,$6)', [r.rows[0].id, p.bot ? null : p.id, p.name, p.bot, p.score, p.winner]);
        if (!p.bot) await client.query('update profiles set games = games + 1, wins = wins + $2 where id = $1', [p.id, p.winner ? 1 : 0]);
      }
      await client.query('commit');
    } catch (e) { await client.query('rollback'); throw e; } finally { client.release(); }
  }
  async recordChatReport(report: ChatReport) {
    await this.pool.query(
      `insert into chat_reports (reporter_id, reported_id, room_code, message_text, message_emoji, message_at)
       values ($1,$2,$3,$4,$5,to_timestamp($6 / 1000.0))`,
      [report.reporterId, report.reportedId, report.roomCode, report.text, report.emoji, report.messageAt],
    );
  }
  async close() { await this.pool.end(); }
}

const row = (r: Record<string, unknown>): Profile => ({
  id: r.id as string, name: r.name as string, character: r.character as string, games: r.games as number, wins: r.wins as number,
  rounds: r.rounds as number, countCalls: r.count_calls as number, countSuccess: r.count_success as number, bestRound: (r.best_round as number | null) ?? null,
});

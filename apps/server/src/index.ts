import { startServer } from './app';

const port = Number(process.env.PORT ?? 2567);
const s = await startServer({ port, databaseUrl: process.env.DATABASE_URL, clientDist: process.env.CLIENT_DIST });
console.log(`COUNT server listening on :${s.port}${process.env.DATABASE_URL ? ' (Postgres)' : ' (in-memory storage)'}`);
const stop = async () => { await s.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

import { execFileSync } from 'node:child_process';

const url = URL.parse(process.env.VITE_SERVER_URL ?? '');
if (!url || url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
  throw new Error('VITE_SERVER_URL must be an HTTPS production COUNT server URL before creating an Android release.');
}

const response = await fetch(url.origin + '/health', { redirect: 'error', signal: AbortSignal.timeout(15000) });
if (!response.ok || (await response.json()).ok !== true) throw new Error('COUNT server health check failed.');
if (response.headers.get('X-Count-Transport') === 'edge') process.env.VITE_CF = '1';
const policy = await fetch(url.origin + '/privacy', { redirect: 'error', signal: AbortSignal.timeout(15000) });
if (!policy.ok || !(await policy.text()).includes('Privacy Policy')) throw new Error('COUNT privacy page unavailable.');
process.env.VITE_SERVER_URL = url.origin;

execFileSync('npm', ['run', 'build'], { stdio: 'inherit' });
execFileSync('npx', ['cap', 'sync', 'android'], { stdio: 'inherit' });

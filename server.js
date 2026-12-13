// Zero-dependency local server: static UI + JSON API.
// On Vercel, /api/*.js serverless functions serve the same handlers and
// /public is served statically — no build step either way.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkMint, trendingSamples, isValidMintAddress } from './lib/evidence.js';
import { walletAudit, patrolScan, newPools } from './lib/agent.js';

const PUBLIC = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
               '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const PORT = process.env.PORT || 4173;

const json = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/api/check') {
      const mint = (url.searchParams.get('mint') ?? '').trim();
      if (!isValidMintAddress(mint)) return json(res, 400, { error: 'Paste a valid Solana mint address (base58 public key, 32 bytes).' });
      return json(res, 200, await checkMint(mint));
    }
    if (url.pathname === '/api/trending') {
      return json(res, 200, await trendingSamples());
    }
    if (url.pathname === '/api/wallet') {
      const owner = (url.searchParams.get('owner') ?? '').trim();
      if (!isValidMintAddress(owner)) return json(res, 400, { error: 'Paste a valid Solana wallet address (base58 public key, 32 bytes). Read-only — never paste a seed or private key.' });
      return json(res, 200, await walletAudit(owner));
    }
    if (url.pathname === '/api/patrol') {
      return json(res, 200, await patrolScan());
    }
    if (url.pathname === '/api/newpools') {
      return json(res, 200, await newPools());
    }
    const path = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = normalize(join(PUBLIC, path));
    if (file !== PUBLIC && !file.startsWith(PUBLIC + '/')) return json(res, 403, { error: 'Forbidden' });
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch (e) {
    if (e.code === 'ENOENT') return json(res, 404, { error: 'Not found' });
    console.error(e);
    if (e.status === 429) return json(res, 429, { error: 'Upstream data source is rate-limiting us. The agent abstains — wait a few seconds and retry.' });
    json(res, 502, { error: 'Evidence pull failed upstream. The agent abstains — try again in a minute.' });
  }
}).listen(PORT, () => console.log(`LongTail Receipts → http://localhost:${PORT}`));

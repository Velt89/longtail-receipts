// Evidence assembly: CoinGecko onchain data + Solana RPC.
// Default data mode is the GeckoTerminal public API — CoinGecko's onchain
// API surface, keyless. If COINGECKO_API_KEY is set, the same JSON:API
// endpoints are called on CoinGecko Pro (pro-api.coingecko.com) instead.
// Calls are sequential and cached; rate limits are respected, never burst.

import { judgeAuthenticity } from './xstocks.js';
import { evaluate } from './verdict.js';

const GT_BASE = 'https://api.geckoterminal.com/api/v2';
const CG_PRO_BASE = 'https://pro-api.coingecko.com/api/v3/onchain';
const RPC_ROTATION = [
  process.env.SOLANA_RPC_URL?.trim(),
  'https://api.mainnet-beta.solana.com',
  'https://solana-rpc.publicnode.com',
].filter(Boolean);

const cache = new Map(); // url -> { at, ttl, data }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function cachedJson(url, { ttlMs = 60_000, headers = {}, method = 'GET', body = null } = {}) {
  const key = method + ' ' + url + (body ?? '');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < hit.ttl) {
    if (hit.error) throw hit.error;
    return hit.data;
  }
  const res = await fetch(url, {
    method,
    headers: { Accept: 'application/json', ...headers },
    body,
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const err = new Error(`HTTP ${res.status} from ${new URL(url).hostname}`);
    err.status = res.status;
    // Cache failures briefly so a rate-limited endpoint is not hammered.
    // Stored as a value, never a rejected promise (unhandled rejection).
    cache.set(key, { at: Date.now(), ttl: 30_000, error: err });
    throw err;
  }
  const data = await res.json();
  cache.set(key, { at: Date.now(), ttl: ttlMs, data });
  return data;
}

function onchain(path) {
  const key = process.env.COINGECKO_API_KEY;
  if (key) {
    return {
      url: `${CG_PRO_BASE}${path}`,
      headers: { 'x-cg-pro-api-key': key },
      label: 'CoinGecko API (Pro onchain)',
    };
  }
  return {
    url: `${GT_BASE}${path}`,
    headers: {},
    label: 'CoinGecko onchain data via GeckoTerminal public API',
  };
}

async function rpc(method, params, { ttlMs = 60_000, retries = 0 } = {}) {
  let failures = [];
  for (let attempt = 0; attempt <= retries; attempt++) {
    failures = [];
    for (const endpoint of RPC_ROTATION) {
      try {
        const data = await cachedJson(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // id varies per attempt so a cached failure never poisons a retry.
          body: JSON.stringify({ jsonrpc: '2.0', id: attempt + 1, method, params }),
          ttlMs,
        });
        if (data.error) throw new Error(`${method}: ${data.error.message ?? data.error.code}`);
        return { result: data.result, endpoint };
      } catch (e) {
        // Hostname + reason only — never the endpoint URL (it may carry a key).
        failures.push(`${new URL(endpoint).hostname}: ${e.message}`);
        await sleep(400);
      }
    }
    if (attempt < retries) await sleep(1500 * (attempt + 1));
  }
  const err = new Error(`${method} failed on all RPC endpoints`);
  err.failures = failures;
  throw err;
}

const num = (v) => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

export async function fetchFacts(mint) {
  const fetchedAt = new Date().toISOString();
  const facts = { mint, fetchedAt, symbol: null, name: null, rpc: null, market: null, pools: null, holders: null };

  // 1) Solana RPC mint account (authorities, program, extensions)
  try {
    const { result, endpoint } = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);
    const value = result?.value;
    if (!value || value.data?.parsed?.type !== 'mint') {
      facts.mintNotFound = true;
      facts.rpc = { ok: false };
    } else {
      const info = value.data.parsed.info;
      const extensions = info.extensions ?? [];
      const ext = (name) => extensions.find(e => e.extension === name)?.state;
      facts.rpc = {
        ok: true,
        program: value.owner === 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb' ? 'token-2022'
          : value.owner === 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' ? 'spl-token' : value.owner,
        mintAuthority: info.mintAuthority ?? null,
        freezeAuthority: info.freezeAuthority ?? null,
        supply: info.supply, decimals: info.decimals,
        extensions: extensions.map(e => e.extension),
        permanentDelegate: ext('permanentDelegate')?.delegate ?? null,
        transferHookProgramId: ext('transferHook')?.programId ?? null,
        paused: ext('pausableConfig')?.paused ?? null,
        defaultAccountState: ext('defaultAccountState')?.accountState ?? null,
        metadataUri: ext('tokenMetadata')?.uri ?? null,
        metadataSymbol: ext('tokenMetadata')?.symbol ?? null,
        metadataName: ext('tokenMetadata')?.name ?? null,
        source: `Solana RPC getAccountInfo (${new URL(endpoint).hostname})`,
      };
    }
  } catch {
    facts.rpc = { ok: false };
  }

  // Not a mint: verdict is UNPROVEN regardless — skip downstream pulls
  // (was burning ~17s on market 404s + holder retries for a dead end).
  if (facts.mintNotFound) {
    facts.market = { ok: false };
    facts.holders = { ok: false, source: 'Not a token mint — holder check not applicable' };
    facts.authenticity = judgeAuthenticity({ mint, symbol: '', name: '' });
    return facts;
  }

  // 2) CoinGecko onchain token + pools (sequential)
  const tokenReq = onchain(`/networks/solana/tokens/${mint}`);
  try {
    const data = await cachedJson(tokenReq.url, { headers: tokenReq.headers });
    const a = data.data.attributes;
    facts.symbol = a.symbol; facts.name = a.name;
    facts.market = {
      ok: true,
      priceUsd: num(a.price_usd), fdvUsd: num(a.fdv_usd),
      marketCapUsd: num(a.market_cap_usd),
      totalReserveUsd: num(a.total_reserve_in_usd),
      volume24hUsd: num(a.volume_usd?.h24),
      coingeckoCoinId: a.coingecko_coin_id ?? null,
      imageUrl: a.image_url ?? null,
      source: `${tokenReq.label} · GET /networks/solana/tokens/{mint}`,
    };
  } catch {
    facts.market = { ok: false };
  }

  if (facts.market.ok) {
    await sleep(350);
    const poolsReq = onchain(`/networks/solana/tokens/${mint}/pools?page=1`);
    try {
      const data = await cachedJson(poolsReq.url, { headers: poolsReq.headers });
      facts.pools = (data.data ?? []).map(p => ({
        name: p.attributes.name,
        address: p.attributes.address,
        reserveUsd: num(p.attributes.reserve_in_usd),
        volume24hUsd: num(p.attributes.volume_usd?.h24),
        buys24h: p.attributes.transactions?.h24?.buys ?? null,
        sells24h: p.attributes.transactions?.h24?.sells ?? null,
        priceChange24hPct: num(p.attributes.price_change_percentage?.h24),
        createdAt: p.attributes.pool_created_at ?? null,
        source: `${poolsReq.label} · GET /networks/solana/tokens/{mint}/pools`,
      }));
      if (!facts.pools.length) facts.market.ok = false;
    } catch {
      facts.pools = [];
      facts.poolsError = true; // pool evidence unavailable -> abstain, never assume
    }
  }

  // 3) Holder concentration — best effort; free RPCs often rate-limit this
  //    call, in which case the evidence item abstains (unknown).
  try {
    // Largest-accounts index overloads intermittently on big-holder tokens;
    // retry with backoff, cache success 10 min (concentration moves slowly).
    const { result, endpoint } = await rpc('getTokenLargestAccounts', [mint], { ttlMs: 600_000, retries: 2 });
    const accounts = result?.value ?? [];
    const supply = facts.rpc?.supply ? Number(facts.rpc.supply) : null;
    if (accounts.length && supply > 0) {
      const top10 = accounts.slice(0, 10).reduce((s, a) => s + Number(a.amount), 0);
      facts.holders = {
        ok: true,
        top10SharePct: (top10 / supply) * 100,
        source: `Solana RPC getTokenLargestAccounts (${new URL(endpoint).hostname})`,
      };
    } else {
      facts.holders = { ok: false, source: `Solana RPC getTokenLargestAccounts (${new URL(endpoint).hostname})` };
    }
  } catch (e) {
    const why = e.failures?.length ? ` — ${e.failures.join('; ')}` : '';
    facts.holders = { ok: false, source: `Solana RPC getTokenLargestAccounts${why}` };
  }

  // Symbol/name fallback from on-chain metadata (impersonators often have
  // no market data; the claim still needs judging).
  facts.symbol ??= facts.rpc?.metadataSymbol ?? null;
  facts.name ??= facts.rpc?.metadataName ?? null;

  facts.authenticity = judgeAuthenticity({
    mint,
    symbol: facts.symbol ?? '',
    name: facts.name ?? '',
    program: facts.rpc?.program,
    mintAuthority: facts.rpc?.mintAuthority,
    freezeAuthority: facts.rpc?.freezeAuthority,
    metadataUri: facts.rpc?.metadataUri,
    decimals: facts.rpc?.decimals ?? null,
  });

  return facts;
}

export async function checkMint(mint) {
  const facts = await fetchFacts(mint);
  const result = evaluate(facts);
  return {
    mint,
    symbol: facts.symbol, name: facts.name,
    imageUrl: facts.market?.imageUrl ?? null,
    priceUsd: facts.market?.priceUsd ?? null,
    authenticity: facts.authenticity,
    verdict: result.verdict,
    reason: result.reason,
    coverage: result.coverage,
    counts: result.counts,
    memo: result.memo,
    evidence: result.evidence,
    fetchedAt: facts.fetchedAt,
    expiresAt: new Date(Date.parse(facts.fetchedAt) + 6 * 3600_000).toISOString(),
    dataMode: process.env.COINGECKO_API_KEY ? 'coingecko-pro' : 'geckoterminal-public',
    attribution: 'Data provided by CoinGecko / GeckoTerminal · Solana RPC',
  };
}

export async function trendingSamples() {
  const req = onchain('/networks/solana/trending_pools?page=1');
  const data = await cachedJson(req.url, { headers: req.headers, ttlMs: 120_000 });
  const pools = (data.data ?? []).map(p => ({
    name: p.attributes.name,
    mint: (p.relationships?.base_token?.data?.id ?? '').replace(/^solana_/, ''),
    reserveUsd: num(p.attributes.reserve_in_usd),
    volume24hUsd: num(p.attributes.volume_usd?.h24),
    createdAt: p.attributes.pool_created_at ?? null,
  })).filter(p => p.mint);
  // Live sample picks, by documented rule — never hand-picked numbers:
  // fresh = newest pool; thin = lowest reserve among pools with >$100k volume.
  const fresh = [...pools].sort((a, b) => Date.parse(b.createdAt ?? 0) - Date.parse(a.createdAt ?? 0))[0] ?? null;
  const thin = pools.filter(p => (p.volume24hUsd ?? 0) > 100_000)
    .sort((a, b) => (a.reserveUsd ?? Infinity) - (b.reserveUsd ?? Infinity))[0] ?? null;
  return { fetchedAt: new Date().toISOString(), fresh, thin, pools: pools.slice(0, 10),
           attribution: 'Data provided by CoinGecko / GeckoTerminal' };
}

export const MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** True only if the string is base58 decoding to exactly 32 bytes (a Solana
 *  public key). Rejects 44-char strings that pass the regex but decode to
 *  33 bytes — those used to burn ~13s of upstream calls before abstaining. */
export function isValidMintAddress(s) {
  if (typeof s !== 'string' || !MINT_RE.test(s)) return false;
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  const bytes = [0];
  for (const ch of s) {
    let carry = B58.indexOf(ch);
    if (carry < 0) return false;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  const decoded = zeros + (s.length === zeros ? 0 : bytes.length);
  return decoded === 32;
}

// Shared internals for lib/agent.js (wallet / patrol / new pools).
export { rpc, onchain, cachedJson, sleep, num };

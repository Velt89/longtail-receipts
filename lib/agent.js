// Agent surfaces: Wallet Audit, Agent Patrol, New Pool Guard.
// Same evidence engine, same abstain-never-guess rule. Sequential + cached.
import { checkMint, rpc, onchain, cachedJson, sleep, num } from './evidence.js';
import { mergeHoldings, selectHoldings, summarizeWallet, patrolEntry, shapeNewPool } from './views.js';

const PROGRAMS = [
  ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'spl-token'],
  ['TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb', 'token-2022'],
];
const ATTRIBUTION = 'Data provided by CoinGecko / GeckoTerminal · Solana RPC';
const PRICE_CAP = 150;  // holdings priced per audit, multi-token batches (stated in UI)
const VERDICT_CAP = 10; // holdings that get a full receipt (stated in UI)

export async function walletAudit(owner) {
  const fetchedAt = new Date().toISOString();
  const accounts = [];
  let rpcSource = null;
  for (const [programId, program] of PROGRAMS) {
    const { result, endpoint } = await rpc('getTokenAccountsByOwner',
      [owner, { programId }, { encoding: 'jsonParsed' }], { ttlMs: 120_000 });
    rpcSource = `Solana RPC getTokenAccountsByOwner (${new URL(endpoint).hostname})`;
    for (const v of result?.value ?? []) {
      const info = v.account?.data?.parsed?.info;
      if (!info) continue;
      accounts.push({
        mint: info.mint,
        amount: Number(info.tokenAmount?.uiAmountString ?? info.tokenAmount?.uiAmount ?? 0),
        decimals: info.tokenAmount?.decimals ?? null,
        program,
      });
    }
    await sleep(300);
  }
  const holdings = mergeHoldings(accounts);
  // Price sequentially, capped; largest raw balances first when over cap.
  const toPrice = [...holdings].sort((a, b) => b.amount - a.amount).slice(0, PRICE_CAP);
  const priceByMint = {};
  const symbolByMint = {};
  // Multi-token pricing: 30 mints per call, sequential batches.
  for (let i = 0; i < toPrice.length; i += 30) {
    const batch = toPrice.slice(i, i + 30);
    const req = onchain(`/networks/solana/tokens/multi/${batch.map(h => h.mint).join(',')}`);
    try {
      const data = await cachedJson(req.url, { headers: req.headers });
      for (const t of data.data ?? []) {
        priceByMint[t.attributes.address] = num(t.attributes.price_usd);
        symbolByMint[t.attributes.address] = t.attributes.symbol ?? null;
      }
    } catch { /* batch unpriced — reported as such, never guessed */ }
    await sleep(300);
  }
  const { checked, unchecked, unpriced } = selectHoldings(holdings, priceByMint, { verdictCap: VERDICT_CAP });
  // Verdicts in small concurrent batches (3) — pro limits allow it,
  // cached evidence keeps repeat audits fast.
  for (let i = 0; i < checked.length; i += 3) {
    await Promise.all(checked.slice(i, i + 3).map(async (h) => {
      h.symbol = symbolByMint[h.mint] ?? null;
      try { h.receipt = await checkMint(h.mint); }
      catch { h.receipt = null; } // summary counts only issued receipts
    }));
  }
  for (const h of [...unchecked, ...unpriced]) h.symbol = symbolByMint[h.mint] ?? null;
  return {
    owner, fetchedAt,
    totalHoldings: holdings.length,
    pricedCount: toPrice.length,
    priceCap: PRICE_CAP, verdictCap: VERDICT_CAP,
    summary: summarizeWallet({ checked, unchecked, unpriced }),
    checked, unchecked, unpriced,
    source: rpcSource,
    attribution: ATTRIBUTION,
  };
}

let patrolCache = null; // { at, ttl, data }
let patrolInflight = null;
export async function patrolScan() {
  if (patrolCache && Date.now() - patrolCache.at < patrolCache.ttl) return patrolCache.data;
  if (patrolInflight) return patrolInflight;
  patrolInflight = patrolScanFresh().finally(() => { patrolInflight = null; });
  return patrolInflight;
}
async function patrolScanFresh() {
  const req = onchain('/networks/solana/trending_pools?page=1');
  const data = await cachedJson(req.url, { headers: req.headers, ttlMs: 120_000 });
  const mints = [];
  for (const p of data.data ?? []) {
    const mint = (p.relationships?.base_token?.data?.id ?? '').replace(/^solana_/, '');
    if (mint && !mints.includes(mint)) mints.push(mint);
    if (mints.length >= 8) break;
  }
  const at = new Date().toISOString();
  const entries = [];
  const failures = [];
  for (let i = 0; i < mints.length; i += 3) {
    await Promise.all(mints.slice(i, i + 3).map(async (mint) => {
      try { entries.push(patrolEntry(await checkMint(mint), at)); }
      catch { failures.push(mint); }
    }));
  }
  entries.sort((a, b) => mints.indexOf(a.mint) - mints.indexOf(b.mint));
  const out = {
    patrolledAt: at,
    nextPatrolAt: new Date(Date.parse(at) + 300_000).toISOString(),
    entries,
    partial: failures.length ? `${failures.length} of ${mints.length} trending tokens could not be checked this patrol — shown entries are complete receipts, missing ones are named as missing, not guessed.` : null,
    source: `${req.label} · GET /networks/solana/trending_pools`,
    attribution: ATTRIBUTION,
  };
  patrolCache = { at: Date.now(), ttl: 300_000, data: out };
  return out;
}

export async function newPools() {
  const req = onchain('/networks/solana/new_pools?page=1');
  const data = await cachedJson(req.url, { headers: req.headers, ttlMs: 120_000 });
  const now = Date.now();
  const pools = (data.data ?? []).map(p => shapeNewPool(p, now))
    .filter(p => p.mint && (p.ageMinutes == null || p.ageMinutes < 24 * 60));
  return {
    fetchedAt: new Date(now).toISOString(),
    pools,
    source: `${req.label} · GET /networks/solana/new_pools`,
    attribution: ATTRIBUTION,
  };
}

// Pure shaping logic for Wallet Audit / Patrol / New Pool Guard.
// No network here — unit-tested; lib/agent.js does the fetching.

/** Merge token accounts by mint, drop zero balances. */
export function mergeHoldings(accounts) {
  const byMint = new Map();
  for (const a of accounts ?? []) {
    if (!a?.mint || !(a.amount > 0)) continue;
    const prev = byMint.get(a.mint);
    if (prev) prev.amount += a.amount;
    else byMint.set(a.mint, { mint: a.mint, amount: a.amount, decimals: a.decimals ?? null, program: a.program ?? null });
  }
  return [...byMint.values()];
}

/** Attach USD values, sort desc (unpriced last), split checked/unchecked. */
export function selectHoldings(holdings, priceByMint, { verdictCap = 10 } = {}) {
  const valued = holdings.map(h => {
    const price = priceByMint?.[h.mint];
    const valueUsd = typeof price === 'number' && price >= 0 ? h.amount * price : null;
    return { ...h, priceUsd: price ?? null, valueUsd };
  }).sort((a, b) => (b.valueUsd ?? -1) - (a.valueUsd ?? -1));
  return {
    checked: valued.filter(h => h.valueUsd != null).slice(0, verdictCap),
    unchecked: valued.filter(h => h.valueUsd != null).slice(verdictCap),
    unpriced: valued.filter(h => h.valueUsd == null),
  };
}

export function summarizeWallet({ checked, unchecked, unpriced }) {
  const counts = { CLEAR: 0, CAUTION: 0, FLAGGED: 0, UNPROVEN: 0 };
  for (const h of checked) if (h.receipt?.verdict in counts) counts[h.receipt.verdict]++;
  const sum = (xs) => xs.reduce((s, h) => s + (h.valueUsd ?? 0), 0);
  return {
    counts,
    checkedCount: checked.length,
    uncheckedCount: unchecked.length,
    unpricedCount: unpriced.length,
    checkedValueUsd: sum(checked),
    uncheckedValueUsd: sum(unchecked),
    totalPricedValueUsd: sum(checked) + sum(unchecked),
  };
}

/** One patrol feed entry from a full receipt. */
export function patrolEntry(receipt, at) {
  const headline = receipt.evidence?.find(e => e.status === 'flag')?.display
    ?? receipt.evidence?.find(e => e.status === 'warn')?.display
    ?? receipt.reason;
  return {
    at, mint: receipt.mint, symbol: receipt.symbol, name: receipt.name,
    verdict: receipt.verdict, coverage: receipt.coverage,
    headline, authenticity: receipt.authenticity?.status ?? null,
    priceUsd: receipt.priceUsd ?? null,
  };
}

const finiteOrNull = (v) => { if (v == null || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

/** Quick flags for a new pool. Thresholds documented in README. */
export function newPoolFlags(pool, now = Date.now()) {
  const flags = [];
  const ageMs = pool.createdAt ? now - Date.parse(pool.createdAt) : null;
  if (ageMs != null && ageMs < 3600_000) flags.push('pool <1h old');
  if (pool.reserveUsd == null) flags.push('liquidity unknown');
  else if (pool.reserveUsd < 10_000) flags.push('liquidity <$10k');
  if (ageMs == null) flags.push('age unknown');
  if (pool.fdvUsd != null && pool.reserveUsd > 0 && pool.fdvUsd / pool.reserveUsd > 100) {
    flags.push(`FDV/liquidity ${Math.round(pool.fdvUsd / pool.reserveUsd)}×`);
  }
  return flags;
}

export function shapeNewPool(p, now = Date.now()) {
  const a = p.attributes ?? {};
  const pool = {
    name: a.name ?? null,
    poolAddress: a.address ?? null,
    mint: (p.relationships?.base_token?.data?.id ?? '').replace(/^solana_/, '') || null,
    createdAt: a.pool_created_at ?? null,
    reserveUsd: finiteOrNull(a.reserve_in_usd),
    fdvUsd: finiteOrNull(a.fdv_usd),
    volume24hUsd: finiteOrNull(a.volume_usd?.h24),
    priceUsd: finiteOrNull(a.base_token_price_usd),
  };
  pool.ageMinutes = pool.createdAt ? Math.max(0, Math.round((now - Date.parse(pool.createdAt)) / 60000)) : null;
  pool.flags = newPoolFlags(pool, now);
  return pool;
}

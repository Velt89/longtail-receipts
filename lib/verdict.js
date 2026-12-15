// Deterministic verdict engine. Pure functions, no I/O, no LLM.
// Every number in the memo comes from an evidence item; the engine never
// invents a figure. Missing evidence is an explicit `unknown` item and the
// verdict abstains (UNPROVEN) or caps (CAUTION) instead of guessing.
//
// Evidence item: { id, label, value, display, status, critical, source, fetchedAt, note }
//   status: 'ok' | 'warn' | 'flag' | 'unknown'
// Verdict: 'CLEAR' | 'CAUTION' | 'FLAGGED' | 'UNPROVEN'

export const THRESHOLDS = {
  liquidityOkUsd: 250_000,      // top-pool reserve
  liquidityWarnUsd: 50_000,
  poolAgeOkDays: 90,            // oldest known pool
  poolAgeWarnDays: 7,
  poolAgeFlagHours: 24,
  volLiqWarn: 10,               // 24h volume / total reserve
  volLiqFlag: 50,
  volLiqDead: 0.01,
  flowWarnRatio: 2,             // sells / buys (count, 24h, top pool)
  priceChangeWarnPct: 50,       // |24h %|
  priceChangeFlagPct: 200,
  fdvLiqWarn: 1_000,            // FDV / total reserve
  fdvLiqFlag: 5_000,
  top10WarnPct: 50,             // holder concentration
  top10FlagPct: 80,
  minCoverageForClear: 0.6,
};

const item = (id, label, status, display, opts = {}) => ({
  id, label, status, display,
  value: opts.value ?? null,
  critical: !!opts.critical,
  source: opts.source ?? null,
  fetchedAt: opts.fetchedAt ?? null,
  note: opts.note ?? null,
});

const usd = (n) => n == null || !isFinite(n) ? '—'
  : n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B`
  : n >= 1e6 ? `$${(n / 1e6).toFixed(2)}M`
  : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}k`
  : `$${n.toFixed(2)}`;

/**
 * Build evidence items from raw facts assembled by lib/evidence.js.
 * facts = {
 *   mint, symbol, name, fetchedAt,
 *   rpc: { ok, program, mintAuthority, freezeAuthority, supply, decimals,
 *          extensions: string[], permanentDelegate, transferHookProgramId,
 *          paused, metadataUri, source } | null,
 *   market: { ok, priceUsd, fdvUsd, marketCapUsd, totalReserveUsd,
 *             volume24hUsd, coingeckoCoinId, source } | null,
 *   pools: [{ name, reserveUsd, volume24hUsd, buys24h, sells24h,
 *             priceChange24hPct, createdAt, source }] | null,
 *   holders: { ok, top10SharePct, source } | null,
 *   authenticity: { claimed, status, reasons } | null,
 * }
 */
export function buildEvidence(facts) {
  const T = THRESHOLDS;
  const at = facts.fetchedAt;
  const ev = [];
  const authentic = facts.authenticity?.status === 'authentic';

  // --- Authenticity (only when a tokenized-stock claim exists) ---
  if (facts.authenticity?.claimed) {
    const a = facts.authenticity;
    ev.push(item('authenticity', 'Tokenized-stock authenticity',
      a.status === 'authentic' ? 'ok' : a.status === 'impersonation' ? 'flag' : 'unknown',
      a.status === 'authentic' ? 'Authentic issuer mint'
        : a.status === 'impersonation' ? 'Impersonation pattern'
        : 'Unproven — abstained',
      { critical: true, fetchedAt: at, source: 'Solana RPC mint account + verified issuer allowlist',
        note: a.reasons.join(' ') }));
  }

  // --- Authorities (critical) ---
  if (facts.rpc?.ok) {
    const r = facts.rpc;
    ev.push(item('mint-authority', 'Mint authority',
      r.mintAuthority == null ? 'ok' : authentic ? 'ok' : 'warn',
      r.mintAuthority == null ? 'Revoked — supply cannot inflate'
        : authentic ? 'Live, held by verified issuer'
        : 'Live — supply can be inflated',
      { critical: true, fetchedAt: at, source: r.source, value: r.mintAuthority,
        note: r.mintAuthority && !authentic ? `Authority: ${r.mintAuthority}` : null }));
    ev.push(item('freeze-authority', 'Freeze authority',
      r.freezeAuthority == null ? 'ok' : authentic ? 'ok' : 'warn',
      r.freezeAuthority == null ? 'Revoked — balances cannot be frozen'
        : authentic ? 'Live, held by verified issuer'
        : 'Live — balances can be frozen',
      { critical: true, fetchedAt: at, source: r.source, value: r.freezeAuthority,
        note: r.freezeAuthority && !authentic ? `Authority: ${r.freezeAuthority}` : null }));

    // Token-2022 control extensions
    if (r.paused === true) {
      ev.push(item('paused', 'Transfer state', 'flag', 'Paused by issuer authority',
        { critical: true, fetchedAt: at, source: r.source }));
    }
    if (r.permanentDelegate) {
      ev.push(item('permanent-delegate', 'Permanent delegate',
        authentic ? 'warn' : 'flag',
        authentic ? 'Issuer can move/burn balances (disclosed xStock control)'
                  : 'A delegate can move/burn any balance',
        { critical: !authentic, fetchedAt: at, source: r.source, value: r.permanentDelegate }));
    }
    if (r.transferHookProgramId) {
      ev.push(item('transfer-hook', 'Transfer hook', 'warn',
        'Transfers run a custom program — can block or tax transfers',
        { fetchedAt: at, source: r.source, value: r.transferHookProgramId }));
    }
    if (r.defaultAccountState === 'frozen') {
      ev.push(item('default-frozen', 'Default account state', 'flag',
        'New token accounts start frozen until the issuer thaws them',
        { critical: true, fetchedAt: at, source: r.source }));
    }
    ev.push(item('program', 'Token program', 'ok',
      r.program === 'token-2022' ? 'Token-2022' : r.program === 'spl-token' ? 'SPL Token' : r.program,
      { fetchedAt: at, source: r.source,
        note: r.extensions?.length ? `Extensions: ${r.extensions.join(', ')}` : null }));
  } else {
    const why = facts.mintNotFound
      ? 'Not a token mint on Solana mainnet — abstained'
      : 'RPC unreachable — abstained';
    ev.push(item('mint-authority', 'Mint authority', 'unknown', why,
      { critical: true, fetchedAt: at }));
    ev.push(item('freeze-authority', 'Freeze authority', 'unknown', why,
      { critical: true, fetchedAt: at }));
  }

  // --- Market / liquidity (critical) ---
  const pools = facts.pools ?? [];
  const topPool = pools.length ? [...pools].sort((a, b) => (b.reserveUsd ?? 0) - (a.reserveUsd ?? 0))[0] : null;
  if (facts.market?.ok && topPool) {
    const liq = topPool.reserveUsd;
    ev.push(item('liquidity', 'Top-pool liquidity',
      liq == null || !Number.isFinite(liq) ? 'unknown'
        : liq >= T.liquidityOkUsd ? 'ok' : liq >= T.liquidityWarnUsd ? 'warn' : 'flag',
      `${usd(liq)} in ${topPool.name} · ${usd(Math.max(facts.market.totalReserveUsd ?? 0, pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0)))} across known pools`,
      { critical: true, fetchedAt: at, source: topPool.source, value: liq }));

    const ages = pools.map(p => p.createdAt ? (Date.parse(at) - Date.parse(p.createdAt)) / 864e5 : null)
      .filter(x => x != null && Number.isFinite(x));
    if (ages.length) {
      const oldest = Math.max(...ages);
      ev.push(item('pool-age', 'Oldest known pool',
        oldest >= T.poolAgeOkDays ? 'ok' : oldest >= T.poolAgeWarnDays ? 'warn'
          : oldest * 24 >= T.poolAgeFlagHours ? 'warn' : 'flag',
        oldest >= 2 ? `${Math.floor(oldest)} days old` : oldest >= 1 ? '1 day old' : `${Math.max(1, Math.round(oldest * 24))} hours old`,
        { critical: true, fetchedAt: at, source: topPool.source, value: Math.round(oldest * 10) / 10 }));
    } else {
      ev.push(item('pool-age', 'Oldest known pool', 'unknown', 'Pool creation time unavailable — abstained',
        { critical: true, fetchedAt: at }));
    }

    const reserve = facts.market.totalReserveUsd;
    const vol = facts.market.volume24hUsd;
    if (reserve > 0 && liq > reserve * 10) {
      // Cross-endpoint disagreement (seen live on a lookalike xStock:
      // $4.92M top-pool reserve vs $12.1k token-endpoint reserve).
      ev.push(item('liquidity-consistency', 'Liquidity consistency', 'warn',
        `Top-pool reserve ${usd(liq)} is ${(liq / reserve).toFixed(0)}× the token-endpoint total reserve ${usd(reserve)} — endpoints disagree`,
        { fetchedAt: at, source: facts.market.source, value: Math.round(liq / reserve),
          note: 'Treat headline liquidity with suspicion until the figures reconcile.' }));
    }
    if (reserve > 0 && vol != null && Number.isFinite(vol)) {
      const ratio = vol / reserve;
      ev.push(item('vol-liq', '24h volume / liquidity',
        ratio > T.volLiqFlag ? 'flag' : ratio > T.volLiqWarn || ratio < T.volLiqDead ? 'warn' : 'ok',
        `${ratio.toFixed(2)}× (${usd(vol)} volume vs ${usd(reserve)} reserve)`,
        { fetchedAt: at, source: facts.market.source, value: Math.round(ratio * 100) / 100,
          note: ratio > T.volLiqWarn ? 'Churn far above depth — wash-trading / exit-liquidity pattern' : null }));
    }
    if (facts.market.fdvUsd && reserve > 0) {
      const ratio = facts.market.fdvUsd / reserve;
      ev.push(item('fdv-liq', 'FDV / liquidity',
        ratio > T.fdvLiqFlag ? 'flag' : ratio > T.fdvLiqWarn ? 'warn' : 'ok',
        `${Math.round(ratio).toLocaleString('en-US')}× (FDV ${usd(facts.market.fdvUsd)})`,
        { fetchedAt: at, source: facts.market.source, value: Math.round(ratio) }));
    }
    if (topPool.buys24h != null && topPool.sells24h != null && topPool.buys24h > 0) {
      const ratio = topPool.sells24h / topPool.buys24h;
      ev.push(item('flow', '24h buy/sell flow (top pool)',
        ratio > T.flowWarnRatio ? 'warn' : 'ok',
        `${topPool.buys24h.toLocaleString('en-US')} buys / ${topPool.sells24h.toLocaleString('en-US')} sells`,
        { fetchedAt: at, source: topPool.source, value: Math.round(ratio * 100) / 100,
          note: ratio > T.flowWarnRatio ? 'Sells dominate buys more than 2:1' : null }));
    }
    if (topPool.priceChange24hPct != null && Number.isFinite(topPool.priceChange24hPct)) {
      const pc = topPool.priceChange24hPct;
      ev.push(item('price-change', 'Price change 24h',
        Math.abs(pc) > T.priceChangeFlagPct ? 'flag' : Math.abs(pc) > T.priceChangeWarnPct ? 'warn' : 'ok',
        `${pc >= 0 ? '+' : ''}${pc.toFixed(1)}% · price ${facts.market.priceUsd != null ? '$' + Number(facts.market.priceUsd).toPrecision(4) : '—'}`,
        { fetchedAt: at, source: topPool.source, value: pc }));
    }
    ev.push(item('coingecko-listing', 'CoinGecko listing',
      facts.market.coingeckoCoinId ? 'ok' : 'unknown',
      facts.market.coingeckoCoinId ? `Listed (${facts.market.coingeckoCoinId})` : 'Not listed on CoinGecko — abstained',
      { fetchedAt: at, source: facts.market.source }));
  } else {
    ev.push(item('liquidity', 'Top-pool liquidity', 'unknown',
      'No CoinGecko onchain market data for this mint — abstained',
      { critical: true, fetchedAt: at }));
    ev.push(item('pool-age', 'Oldest known pool', 'unknown', 'No pool data — abstained',
      { critical: true, fetchedAt: at }));
  }

  // --- Holder concentration (critical: abstention caps verdict at CAUTION,
  // never CLEAR — concentration is core rug evidence, not optional color) ---
  if (facts.holders?.ok && facts.holders.top10SharePct != null && Number.isFinite(facts.holders.top10SharePct)) {
    const pct = facts.holders.top10SharePct;
    ev.push(item('holders', 'Top-10 holder concentration',
      pct > T.top10FlagPct ? 'flag' : pct > T.top10WarnPct ? 'warn' : 'ok',
      `Top 10 accounts hold ${pct.toFixed(1)}% of supply`,
      { critical: true, fetchedAt: at, source: facts.holders.source, value: Math.round(pct * 10) / 10,
        note: 'Includes pool/treasury accounts; read with liquidity evidence.' }));
  } else {
    ev.push(item('holders', 'Top-10 holder concentration', 'unknown',
      'Largest-accounts RPC unavailable — abstained, not assumed safe; verdict capped at CAUTION',
      { critical: true, fetchedAt: at, source: facts.holders?.source ?? null }));
  }

  return ev;
}

/** Apply the documented verdict rule table to evidence items. */
export function decideVerdict(evidence, facts = {}) {
  const flags = evidence.filter(e => e.status === 'flag');
  const warns = evidence.filter(e => e.status === 'warn');
  const unknowns = evidence.filter(e => e.status === 'unknown');
  const criticalUnknown = unknowns.filter(e => e.critical);
  const coverage = evidence.length ? (evidence.length - unknowns.length) / evidence.length : 0;

  let verdict, reason;
  if (facts.mintNotFound) {
    verdict = 'UNPROVEN';
    reason = 'Mint account not found on Solana mainnet, or not a token mint. No verdict issued.';
  } else if (flags.length >= 1) {
    // Flag-level on-chain findings (impersonation, permanent delegate,
    // paused/frozen) stand even when market data is missing.
    verdict = 'FLAGGED';
    reason = `${flags.length} flag-level finding${flags.length > 1 ? 's' : ''}: ${flags.map(f => f.label.toLowerCase()).join(', ')}.`;
  } else if ((!facts.market?.ok || !(facts.pools?.length)) && criticalUnknown.length >= 2) {
    verdict = 'UNPROVEN';
    reason = 'No market/pool data and critical liquidity evidence unavailable. The agent abstains rather than guessing.';
  } else if (warns.length >= 1 || criticalUnknown.length >= 1 || coverage < THRESHOLDS.minCoverageForClear) {
    verdict = 'CAUTION';
    reason = warns.length
      ? `${warns.length} caution finding${warns.length > 1 ? 's' : ''}: ${warns.map(w => w.label.toLowerCase()).join(', ')}.`
      : 'Critical evidence could not be verified; verdict capped at CAUTION.';
  } else {
    verdict = 'CLEAR';
    reason = 'All critical evidence verified, no caution or flag findings.';
  }
  return { verdict, reason, coverage: Math.round(coverage * 100) / 100,
           counts: { ok: evidence.length - flags.length - warns.length - unknowns.length,
                     warn: warns.length, flag: flags.length, unknown: unknowns.length } };
}

/** Deterministic memo: sentences assembled only from evidence items. */
export function buildMemo(facts, evidence, decision) {
  const name = facts.symbol ? `${facts.name ?? facts.symbol} (${facts.symbol})` : 'This mint';
  const lines = [`${name} — verdict ${decision.verdict}. ${decision.reason}`];
  for (const e of evidence) {
    if (e.status === 'flag') lines.push(`⛔ ${e.label}: ${e.display}.${e.note ? ' ' + e.note + '.' : ''}`);
  }
  for (const e of evidence) {
    if (e.status === 'warn') lines.push(`⚠ ${e.label}: ${e.display}.${e.note ? ' ' + e.note + '.' : ''}`);
  }
  const abstained = evidence.filter(e => e.status === 'unknown');
  if (abstained.length) {
    lines.push(`Abstained on ${abstained.length} item${abstained.length > 1 ? 's' : ''} (${abstained.map(e => e.label.toLowerCase()).join(', ')}) — missing evidence is reported, never filled in.`);
  }
  lines.push(`Evidence coverage ${Math.round(decision.coverage * 100)}% at ${facts.fetchedAt}. Verdicts expire: re-check before acting on stale evidence.`);
  return lines.join('\n');
}

export function evaluate(facts) {
  const evidence = buildEvidence(facts);
  const decision = decideVerdict(evidence, facts);
  return { evidence, ...decision, memo: buildMemo(facts, evidence, decision) };
}

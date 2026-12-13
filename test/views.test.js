import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeHoldings, selectHoldings, summarizeWallet, patrolEntry, newPoolFlags, shapeNewPool } from '../lib/views.js';

test('mergeHoldings merges by mint and drops zero balances', () => {
  const out = mergeHoldings([
    { mint: 'A', amount: 5 }, { mint: 'A', amount: 2.5 },
    { mint: 'B', amount: 0 }, { mint: 'C', amount: 1 },
  ]);
  assert.equal(out.length, 2);
  assert.equal(out.find(h => h.mint === 'A').amount, 7.5);
});

test('selectHoldings values, sorts desc, caps verdicts, keeps unpriced separate', () => {
  const holdings = [
    { mint: 'A', amount: 10 }, { mint: 'B', amount: 100 },
    { mint: 'C', amount: 3 }, { mint: 'D', amount: 7 },
  ];
  const { checked, unchecked, unpriced } = selectHoldings(
    holdings, { A: 2, B: 0.1, C: 10 }, { verdictCap: 2 });
  assert.deepEqual(checked.map(h => h.mint), ['C', 'A']); // $30, $20
  assert.deepEqual(unchecked.map(h => h.mint), ['B']);    // $10
  assert.deepEqual(unpriced.map(h => h.mint), ['D']);
});

test('summarizeWallet counts verdicts and checked vs unchecked value', () => {
  const s = summarizeWallet({
    checked: [
      { valueUsd: 30, receipt: { verdict: 'CLEAR' } },
      { valueUsd: 20, receipt: { verdict: 'FLAGGED' } },
      { valueUsd: 5, receipt: null },
    ],
    unchecked: [{ valueUsd: 10 }],
    unpriced: [{ valueUsd: null }],
  });
  assert.equal(s.counts.CLEAR, 1);
  assert.equal(s.counts.FLAGGED, 1);
  assert.equal(s.checkedValueUsd, 55);
  assert.equal(s.uncheckedValueUsd, 10);
  assert.equal(s.totalPricedValueUsd, 65);
  assert.equal(s.unpricedCount, 1);
});

test('patrolEntry headline prefers flag evidence over warn over reason', () => {
  const base = { mint: 'M', symbol: 'X', name: 'X', verdict: 'FLAGGED', coverage: 0.9,
    reason: 'r', authenticity: { status: 'impersonation' }, priceUsd: 1 };
  const e = patrolEntry({ ...base, evidence: [
    { status: 'warn', display: 'w' }, { status: 'flag', display: 'f' }] }, 'T');
  assert.equal(e.headline, 'f');
  assert.equal(e.authenticity, 'impersonation');
  const e2 = patrolEntry({ ...base, evidence: [{ status: 'ok', display: 'o' }] }, 'T');
  assert.equal(e2.headline, 'r');
});

test('newPoolFlags: age, thin liquidity, FDV/liquidity', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  assert.deepEqual(newPoolFlags(
    { createdAt: '2026-12-13T11:30:00Z', reserveUsd: 5000, fdvUsd: 2_000_000 }, now),
    ['pool <1h old', 'liquidity <$10k', 'FDV/liquidity 400×']);
  assert.deepEqual(newPoolFlags(
    { createdAt: '2026-12-12T12:00:00Z', reserveUsd: 500_000, fdvUsd: 5_000_000 }, now), []);
});

test('shapeNewPool maps JSON:API pool and computes age', () => {
  const now = Date.parse('2026-12-13T12:00:00Z');
  const p = shapeNewPool({
    attributes: { name: 'ABC / SOL', address: 'POOL', pool_created_at: '2026-12-13T10:00:00Z',
      reserve_in_usd: '12345.6', fdv_usd: '99999', volume_usd: { h24: '500' },
      base_token_price_usd: '0.001' },
    relationships: { base_token: { data: { id: 'solana_MINTABC' } } },
  }, now);
  assert.equal(p.mint, 'MINTABC');
  assert.equal(p.ageMinutes, 120);
  assert.equal(p.reserveUsd, 12345.6);
  assert.deepEqual(p.flags, []);
});

// --- bug-hunt regressions 2026-12-13 ---
import { buildEvidence } from '../lib/verdict.js';

test('new pool with null liquidity is flagged unknown, not clean', () => {
  const flags = newPoolFlags({ createdAt: new Date().toISOString(), reserveUsd: null, fdvUsd: 100 });
  assert.ok(flags.includes('liquidity unknown'));
});
test('shapeNewPool turns non-numeric reserve into null', () => {
  const p = shapeNewPool({ attributes: { name: 'X / SOL', reserve_in_usd: 'abc', pool_created_at: new Date().toISOString() },
    relationships: { base_token: { data: { id: 'solana_ABC' } } } });
  assert.equal(p.reserveUsd, null);
  assert.ok(p.flags.includes('liquidity unknown'));
});
test('NaN evidence abstains instead of ok/flag', () => {
  const ev = buildEvidence({
    fetchedAt: new Date().toISOString(), mintNotFound: false,
    rpc: { ok: true, program: 'spl-token', mintAuthority: null, freezeAuthority: null, extensions: [], source: 't' },
    market: { ok: true, priceUsd: 1, fdvUsd: NaN, totalReserveUsd: 100000, volume24hUsd: NaN, coingeckoCoinId: null, source: 't' },
    pools: [{ name: 'X / SOL', reserveUsd: NaN, buys24h: 1, sells24h: 1, priceChange24hPct: NaN, createdAt: 'not-a-date', source: 't' }],
    holders: { ok: true, top10SharePct: NaN, source: 't' },
    authenticity: { claimed: null, status: 'not-claimed', reasons: [] },
  });
  const byId = Object.fromEntries(ev.map(e => [e.id, e.status]));
  assert.equal(byId['liquidity'], 'unknown');
  assert.equal(byId['pool-age'], 'unknown');
  assert.equal(byId['holders'], 'unknown');
  assert.ok(!('vol-liq' in byId) && !('price-change' in byId));
});

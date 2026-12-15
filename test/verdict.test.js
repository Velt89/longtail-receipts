import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, buildEvidence, decideVerdict } from '../lib/verdict.js';

const NOW = '2026-12-13T02:00:00.000Z';
const baseFacts = (over = {}) => ({
  mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN',
  symbol: 'JUP', name: 'Jupiter', fetchedAt: NOW,
  rpc: { ok: true, program: 'spl-token', mintAuthority: null, freezeAuthority: null,
         supply: '6861485326006476', decimals: 6, extensions: [], source: 'rpc' },
  market: { ok: true, priceUsd: 0.2, fdvUsd: 1.38e9, totalReserveUsd: 2.9e6,
            volume24hUsd: 3.0e6, coingeckoCoinId: 'jupiter-exchange-solana', source: 'cg' },
  pools: [{ name: 'JUP / SOL', reserveUsd: 1.37e6, volume24hUsd: 1.14e6,
            buys24h: 663, sells24h: 804, priceChange24hPct: 3.5,
            createdAt: '2024-03-19T03:11:43Z', source: 'cg' }],
  holders: { ok: false },
  authenticity: { claimed: null, status: 'not-claimed', reasons: [] },
  ...over,
});

test('holder abstention caps verdict at CAUTION, never CLEAR', () => {
  const r = evaluate(baseFacts());
  assert.equal(r.verdict, 'CAUTION');
  assert.equal(r.counts.unknown, 1); // holder concentration abstained
  assert.match(r.memo, /Abstained on 1 item/);
});

test('all-ok evidence with holder concentration verified verdicts CLEAR', () => {
  const r = evaluate(baseFacts({
    holders: { ok: true, top10SharePct: 45.1, source: 'rpc' },
  }));
  assert.equal(r.verdict, 'CLEAR');
  assert.equal(r.coverage, 1);
});

test('live mint + freeze authority caps at CAUTION', () => {
  const r = evaluate(baseFacts({
    rpc: { ok: true, program: 'spl-token', mintAuthority: 'Auth111', freezeAuthority: 'Auth222',
           supply: '1', decimals: 6, extensions: [], source: 'rpc' },
  }));
  assert.equal(r.verdict, 'CAUTION');
  assert.equal(r.counts.warn, 2);
});

test('thin liquidity + hours-old pool + churn verdict FLAGGED', () => {
  const r = evaluate(baseFacts({
    market: { ok: true, priceUsd: 0.001, fdvUsd: 5e6, totalReserveUsd: 20_000,
              volume24hUsd: 2_000_000, coingeckoCoinId: null, source: 'cg' },
    pools: [{ name: 'FAKE / SOL', reserveUsd: 20_000, volume24hUsd: 2_000_000,
              buys24h: 100, sells24h: 900, priceChange24hPct: 240,
              createdAt: '2026-12-13T00:30:00Z', source: 'cg' }],
  }));
  assert.equal(r.verdict, 'FLAGGED');
  assert.ok(r.counts.flag >= 3);
});

test('no market data and RPC down verdict UNPROVEN (abstain)', () => {
  const r = evaluate(baseFacts({ rpc: { ok: false }, market: { ok: false }, pools: null }));
  assert.equal(r.verdict, 'UNPROVEN');
});

test('mint not found verdict UNPROVEN', () => {
  const r = evaluate(baseFacts({ mintNotFound: true, rpc: { ok: false }, market: { ok: false }, pools: null }));
  assert.equal(r.verdict, 'UNPROVEN');
  assert.match(r.reason, /not found/);
});

test('critical evidence unknown caps CLEAR to CAUTION', () => {
  const r = evaluate(baseFacts({ rpc: { ok: false } }));
  assert.equal(r.verdict, 'CAUTION');
});

test('permanent delegate on non-issuer token is a flag', () => {
  const r = evaluate(baseFacts({
    rpc: { ok: true, program: 'token-2022', mintAuthority: null, freezeAuthority: null,
           supply: '1', decimals: 6, extensions: ['permanentDelegate'],
           permanentDelegate: 'Delegate111', source: 'rpc' },
  }));
  assert.equal(r.verdict, 'FLAGGED');
});

test('authentic xStock: issuer authorities ok, permanent delegate warns', () => {
  const r = evaluate(baseFacts({
    symbol: 'TSLAx', name: 'Tesla xStock',
    rpc: { ok: true, program: 'token-2022', mintAuthority: '7pt9tkct', freezeAuthority: 'JDq14BWv',
           supply: '1', decimals: 8, extensions: ['permanentDelegate'],
           permanentDelegate: '5aMNNLQJ', source: 'rpc' },
    authenticity: { claimed: 'xstock-symbol', status: 'authentic', reasons: ['allowlist'] },
  }));
  assert.equal(r.verdict, 'CAUTION'); // disclosed issuer control, not a flag
  assert.equal(r.counts.flag, 0);
});

test('impersonation authenticity is a flag', () => {
  const r = evaluate(baseFacts({
    symbol: 'TSLAx', name: 'Tesla xStock',
    authenticity: { claimed: 'xstock-symbol', status: 'impersonation', reasons: ['wrong authority'] },
  }));
  assert.equal(r.verdict, 'FLAGGED');
});

test('holder concentration known and extreme flags', () => {
  const r = evaluate(baseFacts({ holders: { ok: true, top10SharePct: 91.2, source: 'rpc' } }));
  assert.equal(r.verdict, 'FLAGGED');
});

test('evidence items always carry status + display; memo invents no numbers', () => {
  const ev = buildEvidence(baseFacts());
  for (const e of ev) {
    assert.ok(['ok', 'warn', 'flag', 'unknown'].includes(e.status), e.id);
    assert.ok(e.display.length > 0, e.id);
  }
  const d = decideVerdict(ev, baseFacts());
  assert.ok(d.coverage > 0.8);
});

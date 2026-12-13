import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../lib/verdict.js';
import { judgeAuthenticity, BACKED_XSTOCK } from '../lib/xstocks.js';
import { isValidMintAddress } from '../lib/evidence.js';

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

test('isValidMintAddress: real mints pass, 44-char non-32-byte strings fail', () => {
  assert.equal(isValidMintAddress('JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN'), true);
  assert.equal(isValidMintAddress('XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB'), true);
  assert.equal(isValidMintAddress('11111111111111111111111111111111'), true); // system program, 32 zero bytes
  assert.equal(isValidMintAddress('z'.repeat(44)), false); // regex-shaped but decodes to 33 bytes
  assert.equal(isValidMintAddress('not-a-mint!!'), false);
  assert.equal(isValidMintAddress('abc123'), false);
  assert.equal(isValidMintAddress(''), false);
  assert.equal(isValidMintAddress(null), false);
});

test('non-mint address: authority evidence says not-a-mint, not RPC unreachable', () => {
  const r = evaluate(baseFacts({ mintNotFound: true, rpc: { ok: false }, market: { ok: false }, pools: null }));
  assert.equal(r.verdict, 'UNPROVEN');
  const auth = r.evidence.find(e => e.id === 'mint-authority');
  assert.match(auth.display, /Not a token mint/);
});

test('real mint with no market (NFT-style) abstains UNPROVEN with honest reason', () => {
  const r = evaluate(baseFacts({
    symbol: null, name: null,
    rpc: { ok: true, program: 'spl-token', mintAuthority: 'Auth111', freezeAuthority: 'Auth111',
           supply: '1', decimals: 0, extensions: [], source: 'rpc' },
    market: { ok: false }, pools: null,
  }));
  assert.equal(r.verdict, 'UNPROVEN');
  assert.match(r.reason, /No market\/pool data/);
});

test('market data but pools unavailable abstains instead of capping at CAUTION', () => {
  const r = evaluate(baseFacts({ pools: [], poolsError: true }));
  assert.equal(r.verdict, 'UNPROVEN');
});

test('impersonation flag stands even with no market data', () => {
  const r = evaluate(baseFacts({
    symbol: 'SPYx', name: 'SP500 xStock',
    market: { ok: false }, pools: null,
    authenticity: { claimed: 'xstock-symbol', status: 'impersonation', reasons: ['wrong authority'] },
  }));
  assert.equal(r.verdict, 'FLAGGED');
});

test('Token-2022 default-frozen accounts flag', () => {
  const r = evaluate(baseFacts({
    rpc: { ok: true, program: 'token-2022', mintAuthority: null, freezeAuthority: null,
           supply: '1', decimals: 6, extensions: ['defaultAccountState'],
           defaultAccountState: 'frozen', source: 'rpc' },
  }));
  assert.equal(r.verdict, 'FLAGGED');
  assert.ok(r.evidence.some(e => e.id === 'default-frozen' && e.status === 'flag'));
});

test('SPYx lookalike pattern: copied metadata + wrong decimals named as reasons', () => {
  // Mirrors the live-verified 2026-12-13 lookalike: Token-2022, authorities
  // revoked, decimals 6, metadata URI copied from the genuine issuer.
  const r = judgeAuthenticity({
    mint: 'HZ2fyTPPZYvxz4GaTrdc533DTWEkGaQaBirJg1Z6x9za',
    symbol: 'SPYx', name: 'SP500 xStock', program: 'token-2022',
    mintAuthority: null, freezeAuthority: null, decimals: 6,
    metadataUri: 'https://xstocks-metadata.backed.fi/tokens/Solana/SPYx/metadata.json',
  });
  assert.equal(r.status, 'impersonation');
  assert.ok(r.reasons.some(x => /copied metadata/.test(x)), r.reasons.join(' '));
  assert.ok(r.reasons.some(x => /Decimals are 6/.test(x)), r.reasons.join(' '));
  assert.ok(r.reasons.some(x => /not the Backed issuer authorities/.test(x)));
});

test('genuine-issuer decimals do not add a false reason', () => {
  const r = judgeAuthenticity({
    mint: BACKED_XSTOCK.allowlist ? 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB' : 'x',
    symbol: 'TSLAx', name: 'Tesla xStock', program: 'token-2022',
    mintAuthority: BACKED_XSTOCK.mintAuthority,
    freezeAuthority: BACKED_XSTOCK.freezeAuthority, decimals: 8,
    metadataUri: 'https://xstocks-metadata.backed.fi/tokens/Solana/TSLAx/metadata.json',
  });
  assert.equal(r.status, 'authentic');
});

test('cross-endpoint liquidity disagreement warns', () => {
  const r = evaluate(baseFacts({
    market: { ok: true, priceUsd: 0.01, fdvUsd: 1e7, totalReserveUsd: 12_100,
              volume24hUsd: 0, coingeckoCoinId: null, source: 'cg' },
    pools: [{ name: 'SPYx / USDC', reserveUsd: 4.92e6, volume24hUsd: 0,
              buys24h: 0, sells24h: 0, priceChange24hPct: 0,
              createdAt: '2026-12-08T00:00:00Z', source: 'cg' }],
  }));
  const item = r.evidence.find(e => e.id === 'liquidity-consistency');
  assert.ok(item && item.status === 'warn', JSON.stringify(r.evidence.map(e => e.id)));
});

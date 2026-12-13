import { test } from 'node:test';
import assert from 'node:assert/strict';
import { judgeAuthenticity, claimsTokenizedStock, BACKED_XSTOCK } from '../lib/xstocks.js';

const genuine = {
  mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
  symbol: 'TSLAx', name: 'Tesla xStock', program: 'token-2022',
  mintAuthority: BACKED_XSTOCK.mintAuthority,
  freezeAuthority: BACKED_XSTOCK.freezeAuthority,
  metadataUri: 'https://xstocks-metadata.backed.fi/tokens/Solana/TSLAx/metadata.json',
};

test('allowlisted TSLAx mint is authentic', () => {
  assert.equal(judgeAuthenticity(genuine).status, 'authentic');
});

test('non-allowlisted mint with full issuer match is authentic', () => {
  const r = judgeAuthenticity({ ...genuine, mint: 'XsZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZZ' });
  assert.equal(r.status, 'authentic');
});

test('TSLAx symbol with wrong authorities is impersonation', () => {
  const r = judgeAuthenticity({
    ...genuine,
    mint: 'FakeMint1111111111111111111111111111111111',
    program: 'spl-token', mintAuthority: null, freezeAuthority: null, metadataUri: null,
  });
  assert.equal(r.status, 'impersonation');
  assert.ok(r.reasons.length >= 3);
});

test('ordinary memecoin makes no tokenized-stock claim', () => {
  assert.equal(claimsTokenizedStock({ symbol: 'BONK', name: 'Bonk' }), null);
  assert.equal(judgeAuthenticity({ mint: 'x', symbol: 'BONK', name: 'Bonk' }).status, 'not-claimed');
});

test('unverified issuer claim abstains as unproven', () => {
  const r = judgeAuthenticity({
    mint: 'SomeMint111111111111111111111111111111111',
    symbol: 'AAPL', name: 'Apple bStock tokenized stock',
    program: 'spl-token', mintAuthority: 'Someone', freezeAuthority: null, metadataUri: null,
  });
  assert.equal(r.status, 'unproven');
});

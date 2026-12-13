// Tokenized-stock authenticity checks.
//
// Allowlist policy: only mints verified firsthand. The four mints below were
// cross-checked across multiple independent public sources on 2026-12-13 and
// then verified live on Solana mainnet the same day: each is a Token-2022
// mint, decimals 8, mint authority 7pt9tkct…aCj, freeze authority
// JDq14BWv…Ns, token metadata URI on xstocks-metadata.backed.fi.
// We deliberately do NOT hardcode a long guessed list. Any other claimed
// xStock is judged by issuer-authority matching (same mint + freeze
// authority, Token-2022 program, backed.fi metadata host); if that does not
// match, it is flagged as an impersonation pattern. For claimed tokenized
// stocks from other issuers (bStock, Ondo-style names, …) we abstain:
// authenticity UNPROVEN unless the pattern is an obvious impersonation.

export const BACKED_XSTOCK = {
  issuer: 'Backed Finance (xStocks)',
  mintAuthority: '7pt9tkctJPK7PPNQJ77GKg8ZffSF6QxoMiCFYHxrtaCj',
  freezeAuthority: 'JDq14BWvqCRFNu1krb12bcRpbGtJZ1FLEakMw6FdxJNs',
  metadataHost: 'xstocks-metadata.backed.fi',
  verifiedOn: '2026-12-13',
  allowlist: {
    XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB: 'TSLAx',
    XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp: 'AAPLx',
    Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh: 'NVDAx',
    XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W: 'SPYx',
  },
};

const XSTOCK_SYMBOL = /^[A-Z]{1,6}x$/;
const CLAIM_WORDS = /(xstock|bstock|tokenized stock|tokenised stock|backed stock)/i;

/** Does this token claim to be a tokenized stock? */
export function claimsTokenizedStock({ symbol = '', name = '' } = {}) {
  if (XSTOCK_SYMBOL.test(symbol)) return 'xstock-symbol';
  if (CLAIM_WORDS.test(name) || CLAIM_WORDS.test(symbol)) return 'claim-words';
  return null;
}

/**
 * Judge authenticity from on-chain facts.
 * facts: { mint, symbol, name, program ('spl-token'|'token-2022'|other),
 *          mintAuthority, freezeAuthority, metadataUri }
 * Returns { claimed, status: 'authentic'|'impersonation'|'unproven'|'not-claimed',
 *           reasons: string[] }
 */
export function judgeAuthenticity(facts) {
  const claimed = claimsTokenizedStock(facts);
  if (!claimed) return { claimed: null, status: 'not-claimed', reasons: [] };

  const reasons = [];
  const allowlisted = BACKED_XSTOCK.allowlist[facts.mint];
  if (allowlisted) {
    reasons.push(`Mint is on the verified Backed xStocks allowlist (${allowlisted}, verified ${BACKED_XSTOCK.verifiedOn}).`);
    return { claimed, status: 'authentic', reasons };
  }

  const authorityMatch =
    facts.mintAuthority === BACKED_XSTOCK.mintAuthority &&
    facts.freezeAuthority === BACKED_XSTOCK.freezeAuthority;
  const programMatch = facts.program === 'token-2022';
  let metadataMatch = false;
  try {
    metadataMatch = new URL(facts.metadataUri).hostname === BACKED_XSTOCK.metadataHost;
  } catch { /* no metadata URI */ }

  if (authorityMatch && programMatch && metadataMatch) {
    reasons.push('Mint + freeze authorities match the Backed xStocks issuer authorities, Token-2022 program, metadata hosted on xstocks-metadata.backed.fi.');
    return { claimed, status: 'authentic', reasons };
  }

  if (claimed === 'xstock-symbol') {
    // A ticker like TSLAx that is not issued by Backed is the classic
    // impersonation pattern: sixteen tokens called TSLAx, one is real.
    if (!authorityMatch) reasons.push('Symbol claims to be an xStock but the mint/freeze authorities are not the Backed issuer authorities.');
    if (!programMatch) reasons.push('Genuine xStocks are Token-2022 mints; this token is not.');
    if (!metadataMatch) reasons.push('Token metadata is not hosted on xstocks-metadata.backed.fi.');
    else if (!authorityMatch) reasons.push('Metadata URI points at the genuine issuer host, but this mint was not issued by Backed — copied metadata.');
    if (facts.decimals != null && facts.decimals !== 8) reasons.push(`Decimals are ${facts.decimals}; genuine xStocks use 8.`);
    if (!facts.mint.startsWith('Xs')) reasons.push('Genuine xStock mints use Xs-prefixed vanity addresses; this mint does not.');
    return { claimed, status: 'impersonation', reasons };
  }

  reasons.push('Token claims tokenized-stock status from an issuer we have not verified; authenticity abstained (UNPROVEN), not assumed.');
  return { claimed, status: 'unproven', reasons };
}

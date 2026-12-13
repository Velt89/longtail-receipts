import { checkMint, isValidMintAddress } from '../lib/evidence.js';

export default async function handler(req, res) {
  const mint = String(req.query.mint ?? '').trim();
  if (!isValidMintAddress(mint)) {
    return res.status(400).json({ error: 'Paste a valid Solana mint address (base58 public key, 32 bytes).' });
  }
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(await checkMint(mint));
  } catch (e) {
    console.error(e);
    if (e.status === 429) return res.status(429).json({ error: 'Upstream data source is rate-limiting us. The agent abstains — wait a few seconds and retry.' });
    return res.status(502).json({ error: 'Evidence pull failed upstream. The agent abstains — try again in a minute.' });
  }
}

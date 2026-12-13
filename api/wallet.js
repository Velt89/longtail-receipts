import { walletAudit } from '../lib/agent.js';
import { isValidMintAddress } from '../lib/evidence.js';

export default async function handler(req, res) {
  const owner = String(req.query.owner ?? '').trim();
  if (!isValidMintAddress(owner)) {
    return res.status(400).json({ error: 'Paste a valid Solana wallet address (base58 public key, 32 bytes). Read-only — never paste a seed or private key.' });
  }
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(await walletAudit(owner));
  } catch (e) {
    console.error(e);
    if (e.status === 429) return res.status(429).json({ error: 'Upstream data source is rate-limiting us. The agent abstains — wait a few seconds and retry.' });
    return res.status(502).json({ error: 'Wallet audit failed upstream. The agent abstains — try again in a minute.' });
  }
}

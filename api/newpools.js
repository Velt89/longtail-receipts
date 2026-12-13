import { newPools } from '../lib/agent.js';

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(await newPools());
  } catch (e) {
    console.error(e);
    if (e.status === 429) return res.status(429).json({ error: 'Upstream data source is rate-limiting us. New-pool guard abstains — retry in a few seconds.' });
    return res.status(502).json({ error: 'New-pool pull failed upstream. The agent abstains — try again in a minute.' });
  }
}

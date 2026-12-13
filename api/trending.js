import { trendingSamples } from '../lib/evidence.js';

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json(await trendingSamples());
  } catch (e) {
    console.error(e);
    if (e.status === 429) return res.status(429).json({ error: 'CoinGecko trending is rate-limiting us — wait a few seconds and retry, or paste any mint.' });
    return res.status(502).json({ error: 'Trending pull failed upstream — try again in a minute.' });
  }
}

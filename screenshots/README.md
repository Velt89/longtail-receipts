# Screenshots — capture notes

All shots captured **live on 2026-12-13** from the local app (`node server.js`)
against Solana mainnet + CoinGecko onchain data. Real figures only, no mock
numbers; no API key or personal browser UI visible. Desktop 1280×1400,
phone 390×844. Figures move — re-capture from the deployed app before
submission if the UI changes.

1. `01-wif-clear.png` — $WIF receipt rendered from the live deployment's
   `/api/check` response (CLEAR, coverage 1.0) in the current UI:
   CLEAR stamp, 100% coverage (holder concentration live via Helius RPC),
   authority + liquidity evidence rows with per-figure source + timestamp.
   (Replaces the earlier JUP shot: with holder data live, JUP is CAUTION
   on top-10 concentration ~65% — thresholds unchanged.)
2. `02-tslax-authentic.png` — TSLAx receipt: authenticity item (authentic
   issuer mint), issuer-authority notes, permanent-delegate caution.
3. `03-trending-flagged.png` — thin-liquidity trending live sample (MERKLE
   at capture): FLAGGED on top-pool liquidity.
4. `04-recheck-diff.png` — re-check diff panel, computed by the app from a
   saved MERKLE receipt vs a live re-check ~1–2 minutes later (server cache
   is 60s; the diff shown is the real 24h price-change move between the two
   live pulls, timestamps visible on the receipt).
5. `05-phone.png` — phone-width (390px) receipt (JUP, captured before
   holder data went live); no horizontal overflow
   verified (scrollWidth = 390), paste-mint flow verified at this width.
6. `06-spyx-lookalike.png` — live SPYx lookalike mint
   (`HZ2fyTPPZYvxz4GaTrdc533DTWEkGaQaBirJg1Z6x9za`, verified firsthand
   2026-12-13): FLAGGED impersonation — copied issuer metadata URI, decimals
   6 vs genuine 8, non-issuer authorities, plus a liquidity-consistency
   warning (pool vs token-endpoint reserves disagree >10×).

Rules: real live data only; if a demo token's verdict changes, the receipt
says what the evidence says — re-capture rather than editing numbers.
7. `07-wallet-audit.png` — Wallet Audit of a busy public wallet
   (5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9, 4,245 holdings at
   capture), rendered locally from the live deployment's `/api/wallet`
   response: summary receipt with stated caps, unchecked/unpriced value
   disclosed, receipted holdings with expandable full receipts.
8. `08-patrol.png` — Agent Patrol feed from the live `/api/patrol`
   response (8 verdicts filed, headline evidence, next-patrol countdown).
9. `09-new-pools.png` — New Pool Guard from the live `/api/newpools`
   response (pools <24h, age badges, quick flags).
10. `10-phone-views.png` — phone 390×844 patrol view with bottom nav;
    scrollWidth = 390 verified, no horizontal overflow.

# 🧾 LongTail Receipts

**Proof-or-abstain due diligence for Solana's long tail.**

Paste a Solana mint address. The agent pulls live evidence, applies deterministic rules, and issues a typed verdict — **CLEAR / CAUTION / FLAGGED / UNPROVEN** — as a receipt where every figure carries its source and timestamp. When evidence is missing, the agent **abstains** (UNPROVEN, or a capped CAUTION with the abstained items named) instead of guessing. Receipts expire in 6 hours; re-checking diffs what changed.

Built **13–15 December 2026** for the CoinGecko × Superteam **Long Tail** hackathon (AI Agents track) as a new Solana/CoinGecko product. From Bitcoin to tokenized stocks, the long tail is where impersonators and thin-liquidity traps live — this agent is the receipt you check before you ape.

## Run it (under 2 minutes, zero dependencies)

```bash
node server.js          # Node ≥ 18, nothing to install
# → http://localhost:4173
```

The $WIF demo case (CLEAR at 100% evidence coverage when holder data is live) runs automatically on load. Other live cases: JUP (CAUTION — top-10 holder concentration above the 50% warn threshold; the agent does not rubber-stamp famous tokens), TSLAx (authentic xStock), a live SPYx lookalike (impersonation check — verified firsthand 2026-12-13: copied issuer metadata URI, wrong decimals, non-issuer authorities), a fresh trending pool, and a thin-liquidity trending pool — the last two are picked live from CoinGecko trending data by a documented rule, never hand-picked numbers.

Tests (pure verdict engine + authenticity logic):

```bash
npm test                # 35 tests, node:test, zero deps
```

Deploy: the repo is Vercel-ready as-is (`public/` static + `api/` serverless functions, no build step). Import the repo in Vercel and deploy; optionally set the env vars below.

## Configuration

Copy `.env.example` to `.env` (or set in Vercel). Everything is optional — the app runs keyless by default.

| Variable | Effect |
|---|---|
| `COINGECKO_API_KEY` | Switches onchain data calls to CoinGecko Pro (`pro-api.coingecko.com/api/v3/onchain/...`, `x-cg-pro-api-key` header) for higher limits. Never commit a real key. |
| `SOLANA_RPC_URL` | Your own Solana RPC (e.g. a free Helius endpoint), tried first in rotation. Unlocks holder-concentration evidence that free public RPCs rate-limit. |
| `PORT` | Local server port (default 4173). |

## How CoinGecko API is used

CoinGecko onchain data is the market-evidence core of every verdict:

- `GET /networks/solana/tokens/{mint}` — price, FDV, market cap, total reserve, 24h volume, CoinGecko listing id.
- `GET /networks/solana/tokens/{mint}/pools` — top-pool liquidity, pool creation time, 24h buys/sells, price change.
- `GET /networks/solana/trending_pools` — live demo-case selection (freshest pool; thinnest reserve among >$100k-volume pools) and the Agent Patrol scan.
- `GET /networks/solana/tokens/multi/{mints}` — Wallet Audit valuation (30 mints per call).
- `GET /networks/solana/new_pools` — New Pool Guard feed.

Default mode calls these on the **GeckoTerminal public API** (`api.geckoterminal.com/api/v2`) — CoinGecko's onchain API surface, keyless. With `COINGECKO_API_KEY` set, the identical JSON:API endpoints are called on **CoinGecko Pro** instead. Calls are sequential and cached (60–120s); upstream failures are cached briefly so rate-limited endpoints are never hammered. Attribution ("Data provided by CoinGecko / GeckoTerminal") is shown on every receipt and in the footer.

## How Solana is used

Solana mainnet RPC is the authority-evidence core (rotation: your `SOLANA_RPC_URL` → `api.mainnet-beta.solana.com` → `solana-rpc.publicnode.com`):

- `getAccountInfo` (jsonParsed) — mint/freeze authority, supply, decimals, SPL vs Token-2022 program, and Token-2022 extensions (permanent delegate, transfer hook, pausable state, token metadata URI).
- `getTokenAccountsByOwner` — Wallet Audit holdings (both token programs).
- `getTokenLargestAccounts` — top-10 holder concentration. On the live deployment this is served by a Helius RPC endpoint (`SOLANA_RPC_URL` env), so holder evidence is live and coverage reaches 100%. Free public RPCs frequently rate-limit this call; without your own endpoint the evidence item **abstains** and says so on the receipt rather than assuming safety.

Read-only throughout: no wallet, no signing, no trading. The agent researches, monitors and reports.

## Five views, one agent

- **Check** — paste a mint, get the full receipt (below).
- **Wallet Audit** — paste any Solana wallet (read-only, no keys/signatures): holdings from `getTokenAccountsByOwner` (SPL + Token-2022), valued with CoinGecko onchain multi-token prices (top 150 priced), top 10 by USD value get full verdict receipts. Caps and unchecked/unpriced value are stated on the result — never hidden.
- **Agent Patrol** — the agent scans CoinGecko trending pools on its own (top 8 distinct base tokens, 5-minute cache) and files verdicts to a feed with headline evidence; tap any entry for its full receipt. Partial scans say so.
- **New Pool Guard** — newest Solana pools (<24h) from CoinGecko `new_pools`, quick flags first (pool <1h old, liquidity <$10k, FDV/liquidity >100×); tap for the full verdict.
- **Saved** — expiring receipts with re-check diffs.

Deep links: `?mint=` opens Check with that mint; `?view=wallet|patrol|newpools|saved` opens a view.

## The three modules

1. **Mint verdict** — deterministic rule table (below) over authority + market evidence; memo assembled only from evidence items, so no number is ever invented.
2. **Tokenized-stock authenticity** — tokens claiming to be xStocks are checked against a small allowlist of Backed Finance mints verified firsthand on-chain (TSLAx, AAPLx, NVDAx, SPYx; verified 2026-12-13: Token-2022, shared issuer mint/freeze authorities, metadata on `xstocks-metadata.backed.fi`), plus issuer-authority matching for other genuine xStocks. A `TSLAx` symbol issued by anyone else is flagged as an impersonation pattern. Claims from issuers we have not verified abstain as UNPROVEN — we do not hardcode guessed allowlists.
3. **Verdict expiry + re-check diffs** — receipts are timestamped, expire in 6 hours, and are saved in the browser. Re-checking diffs verdict, evidence statuses and material figure moves (≥5%) against the saved receipt: "what changed" is a first-class output.

## Verdict rule table

Evidence items are `ok / warn / flag / unknown(abstained)`; **critical** items gate the verdict.

| Evidence | OK | CAUTION (warn) | FLAGGED (flag) |
|---|---|---|---|
| Mint authority *(critical)* | Revoked, or live under verified issuer | Live, unknown holder | — |
| Freeze authority *(critical)* | Revoked, or live under verified issuer | Live, unknown holder | — |
| Tokenized-stock authenticity *(critical, when claimed)* | Authentic issuer mint | — | Impersonation pattern |
| Permanent delegate (Token-2022) | Absent | Present on authentic xStock (disclosed issuer control) | Present on any other token |
| Paused transfers | Not paused | — | Paused |
| Default account state (Token-2022) | Initialized | — | Frozen until issuer thaws |
| Liquidity consistency | Endpoints agree | Top-pool reserve >10× token-endpoint total reserve | — |
| Top-pool liquidity *(critical)* | ≥ $250k | $50k–$250k | < $50k |
| Oldest known pool *(critical)* | ≥ 90 days | 1–90 days | < 24 hours |
| 24h volume / liquidity | 0.01×–10× | >10× or <0.01× (dead) | >50× |
| FDV / liquidity | ≤ 1,000× | >1,000× | >5,000× |
| 24h flow (top pool) | Sells ≤ 2× buys | Sells > 2× buys | — |
| Price change 24h | within ±50% | beyond ±50% | beyond ±200% |
| Top-10 holder concentration | ≤ 50% | >50% | >80% |
| CoinGecko listing | Listed | — | — (unlisted = abstained item) |

**Decision:** any flag → **FLAGGED**. Else any warn, any critical item unknown, or evidence coverage <60% → **CAUTION**. Else **CLEAR** (coverage and abstained items always disclosed). Mint not found, or no market data with ≥2 critical items unknown → **UNPROVEN** — the agent abstains.

## Screenshots

All captured live on 2026-12-13 against mainnet data (see `screenshots/README.md` for capture notes; figures move, verdicts are computed at capture time).

| $WIF — CLEAR, 100% coverage | TSLAx authentic xStock — CAUTION |
|---|---|
| ![$WIF CLEAR receipt](screenshots/01-wif-clear.png) | ![TSLAx authenticity receipt](screenshots/02-tslax-authentic.png) |

| Thin-liquidity trending sample — FLAGGED | SPYx lookalike — FLAGGED (impersonation) |
|---|---|
| ![Trending sample FLAGGED receipt](screenshots/03-trending-flagged.png) | ![SPYx lookalike impersonation receipt](screenshots/06-spyx-lookalike.png) |

| Re-check diff — what changed | Phone (390px) receipt |
|---|---|
| ![Re-check diff panel](screenshots/04-recheck-diff.png) | ![Phone-width receipt](screenshots/05-phone.png) |

| Wallet Audit — receipts per holding | Agent Patrol — verdict feed |
|---|---|
| ![Wallet Audit](screenshots/07-wallet-audit.png) | ![Agent Patrol feed](screenshots/08-patrol.png) |

| New Pool Guard — quick flags | Phone multi-view (bottom nav) |
|---|---|
| ![New Pool Guard](screenshots/09-new-pools.png) | ![Phone patrol view](screenshots/10-phone-views.png) |

## Project layout

```
server.js            zero-dep local server (static + API)
api/check.js         Vercel serverless: GET /api/check?mint=
api/trending.js      Vercel serverless: GET /api/trending
api/wallet.js        Vercel serverless: GET /api/wallet?owner=
api/patrol.js        Vercel serverless: GET /api/patrol
api/newpools.js      Vercel serverless: GET /api/newpools
lib/evidence.js      CoinGecko onchain + Solana RPC evidence assembly (cached, sequential)
lib/agent.js         Wallet Audit / Patrol / New Pool Guard orchestration
lib/views.js         pure shaping logic for the agent surfaces (unit-tested)
lib/verdict.js       pure deterministic verdict engine + memo (unit-tested)
lib/xstocks.js       tokenized-stock authenticity (verified allowlist + authority matching)
public/              receipt-style UI (vanilla JS, phone-responsive)
test/                node:test suites (verdict, authenticity, edge cases)
submission-draft.md  Superteam submission text + build-in-public post draft
demo-script.md       2.5–3 minute demo video script
```

## Honest limitations

- Holder concentration abstains on free public RPCs (rate-limited `getTokenLargestAccounts`); the live deployment sets `SOLANA_RPC_URL` (Helius) so it is live there — set your own endpoint to unlock it locally.
- The xStock allowlist is intentionally small (4 mints verified firsthand) plus issuer-authority matching; other issuers abstain.
- Wallet Audit prices the top 150 holdings by raw balance (multi-token batches) and receipts the top 10 by USD value; for wallets with thousands of dust accounts, priced value can miss majors beyond the cap — the result states holdings/priced/receipted counts and unchecked value so the gap is visible, never hidden.
- Liquidity/age thresholds are heuristics for triage, not a safety guarantee. A receipt, not a recommendation. Not financial advice.

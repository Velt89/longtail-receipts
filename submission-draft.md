# Superteam submission draft — LongTail Receipts (Long Tail, AI Agents track)

Deadline: submit Dec 15 daytime WIB (hard close Wed 2026-12-16 06:59 WIB).
Replace every `<placeholder>` before submitting; verify each link logged-out.

## Project title
LongTail Receipts — proof-or-abstain token due diligence for Solana's long tail

## Short description (form-length)
An autonomous due-diligence agent for Solana tokens. Paste a mint address:
the agent pulls live CoinGecko onchain data (pools, liquidity, flow,
valuation) and Solana RPC authority evidence (mint/freeze authority,
Token-2022 controls), applies deterministic rules, and issues a typed
verdict — CLEAR / CAUTION / FLAGGED / UNPROVEN — as a receipt where every
figure carries its source and timestamp. When evidence is missing, the
agent abstains instead of guessing. It verifies tokenized-stock authenticity
against issuer mints verified on-chain (and flags lookalikes), and receipts
expire in 6 hours with re-check diffs showing what changed. Five views:
Check, Wallet Audit (paste a wallet, receipts per holding, caps stated),
Agent Patrol (autonomous trending-pool verdict feed), New Pool Guard
(<24h pools with quick flags), and Saved receipts.

## Track fit — AI Agents
Not a dashboard and not a game: an agent that does real work autonomously.
It gathers evidence across two data planes on its own, grounds every number
in a named endpoint with a fetch timestamp (any judge can replay the check
from the receipt), abstains or caps its verdict when evidence is missing
rather than hallucinating safety, discloses its evidence coverage on every
receipt, and monitors its own past verdicts — receipts expire and re-checks
diff liquidity, authorities, concentration and flow. Research/monitoring/
reporting agent; read-only, no trading, no signing.

## How CoinGecko API is used
CoinGecko onchain data is the market-evidence core of every verdict:
- `GET /networks/solana/tokens/{mint}` — price, FDV, market cap, total
  reserve, 24h volume, CoinGecko listing id.
- `GET /networks/solana/tokens/{mint}/pools` — top-pool liquidity, pool
  creation time (age), 24h buys/sells flow, price change.
- `GET /networks/solana/trending_pools` — live demo-case selection by
  documented rule (freshest pool; thinnest reserve among >$100k-volume
  pools), never hand-picked numbers; also the Agent Patrol scan.
- `GET /networks/solana/tokens/multi/{mints}` — Wallet Audit valuation.
- `GET /networks/solana/new_pools` — New Pool Guard feed.
Default mode calls these on the GeckoTerminal public API — CoinGecko's
onchain API surface, keyless. With `COINGECKO_API_KEY` set (Analyst access
claimed for this hackathon), the identical endpoints are called on CoinGecko
Pro (`pro-api.coingecko.com/api/v3/onchain/...`). Calls are sequential and
cached (60–120s) with rate-limit backoff; attribution ("Data provided by
CoinGecko / GeckoTerminal") appears on every receipt and in the footer.
Cross-endpoint consistency is itself evidence: if pool-level and
token-level reserve figures disagree >10×, the receipt warns.

## How Solana is used
Solana mainnet RPC is the authority-evidence core:
- `getAccountInfo` (jsonParsed) — mint/freeze authority, supply, decimals,
  SPL vs Token-2022 program, Token-2022 extensions (permanent delegate,
  transfer hook, pausable state, default-frozen accounts, token metadata).
- `getTokenAccountsByOwner` — Wallet Audit holdings (SPL + Token-2022).
- `getTokenLargestAccounts` — top-10 holder concentration, live on the
  deployment via a Helius RPC endpoint (`SOLANA_RPC_URL` env), so evidence
  coverage reaches 100% (e.g. $WIF CLEAR; JUP CAUTION at ~65% top-10
  concentration — the agent does not rubber-stamp famous tokens). Without
  your own endpoint, free RPCs rate-limit this call and the item abstains
  on the receipt instead of assuming safety.
Tokenized-stock authenticity is judged from on-chain facts against Backed
xStocks issuer mints verified firsthand on mainnet (TSLAx/AAPLx/NVDAx/SPYx)
plus issuer-authority matching; lookalikes (copied metadata, wrong decimals,
non-issuer authorities) are flagged as impersonation patterns. Read-only
throughout: no wallet, no signing, no trading.

## Built during the hackathon
New product built 13–15 December 2026 for Long Tail. Zero-dependency Node
app; judges can run it from the README in under 2 minutes (`node server.js`,
no install) or use the live demo. 31 unit tests cover the verdict engine, wallet/patrol/new-pool shaping,
authenticity logic and edge cases (malformed mint, non-mint address,
no-market mint, impersonation without market data, default-frozen
Token-2022). Screenshots in the repo were captured live against mainnet.

## Links
- Live demo: https://longtail-receipts-puce.vercel.app
- GitHub repo: https://github.com/Velt89/longtail-receipts
- Demo video (≤3 min): <YouTube/Loom/X URL — anyone with the link>
- Superteam Earn profile: https://superteam.fun/earn/t/velt
- X: https://x.com/AdityaGraha6

## Build-in-public X post draft (post after deploy, attach demo video or 06 screenshot)
> Solana's long tail has a fake for every real token. So I built an agent
> that checks before you ape 🧾
>
> LongTail Receipts: paste a mint → CLEAR / CAUTION / FLAGGED / UNPROVEN,
> every figure sourced + timestamped. Missing evidence? It abstains.
> It even caught a live SPYx lookalike copying the issuer's metadata.
>
> Built for the @coingecko_api × @superteam Long Tail hackathon (AI Agents)
> Live: https://longtail-receipts-puce.vercel.app
> #longtail #coingecko #solana

Alt shorter version:
> Every verdict ships with its receipt 🧾 LongTail Receipts — proof-or-abstain
> due diligence for Solana tokens, powered by @coingecko_api onchain data.
> Paste a mint, get a sourced verdict. Built for @superteam Long Tail.
> https://longtail-receipts-puce.vercel.app #longtail #coingecko #solana

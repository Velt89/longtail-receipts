# Demo video script — LongTail Receipts (2:30–2:55)

Record 1280×720 (or phone portrait). Speak over live clicks; every number on
screen is live CoinGecko onchain + Solana RPC data, computed at click time.
Each evidence pull takes ~5–10s sequentially — narrate through the loading
line, never cut it out: the wait is the agent working. Spoken text below is
~400 words ≈ 2:40 at a natural pace with clicks.

**Differentiation to land (AI Agents track):** this is an autonomous
due-diligence agent, not a dashboard or a game — it gathers evidence on its
own, grounds every figure in a named source with a timestamp (anyone can
replay the check from the receipt), abstains when evidence is missing, and
re-checks expiring verdicts by itself. Verifiability is the product.

## 0:00–0:16 — Hook
- Screen: landing page, $WIF auto-check running, loading line visible.
- Say: "Solana's long tail launches thousands of tokens a day — and a fake
  for every real one. LongTail Receipts is a due-diligence agent with one
  rule: proof, or it abstains. Every verdict ships with its receipt."

## 0:16–0:50 — Case 1: $WIF (CLEAR, 100% coverage)
- $WIF auto-runs on load; click **$WIF · CLEAR case** if it hasn't finished.
  Scroll slowly.
- Point at: CLEAR stamp, 100% coverage meter, "Revoked" authorities,
  liquidity, pool age, top-10 holder concentration — and the source +
  timestamp line under every figure.
- Say: "Authorities revoked, deep liquidity, old pools, holders not
  concentrated — CLEAR, at one hundred percent evidence coverage. Every
  figure names its source and timestamp, so anyone can replay this exact
  check from the receipt."
- Fallback if $WIF isn't CLEAR on record day: narrate the actual caution/
  flag row — "the rules don't care about reputation, only evidence" — and
  use POPCAT as the CLEAR case if it verifies live first.

## 0:50–1:12 — Case 2: JUP (CAUTION — no rubber stamps)
- Click **JUP · concentration caution**. Point at the holder-concentration
  row and the CAUTION stamp.
- Say: "Same rules, famous token: Jupiter's top ten holders sit above our
  fifty-percent warn line, so the agent says CAUTION. It doesn't
  rubber-stamp blue-chips — and if evidence ever goes missing, it abstains
  and prints the gap on the receipt instead of assuming safety."
- Fallback if concentration has dropped under 50%: narrate the live figure
  either way; the threshold and the printed coverage are the point.

## 1:12–1:48 — Case 3: TSLAx authentic vs SPYx lookalike
- Click **TSLAx · authentic xStock**, point at authenticity row, then click
  **SPYx lookalike · impersonation check**.
- Say: "From Bitcoin to tokenized stocks: there are many tokens called
  TSLAx or SPYx and one issuer. We verified the Backed issuer mints
  on-chain — Token-2022, shared issuer authorities, metadata on backed.fi.
  TSLAx matches; issuer controls are disclosed as a caution, not hidden.
  This SPYx copies the genuine metadata URI — but decimals are 6, not 8,
  the authorities aren't the issuer's, and its liquidity figures disagree
  across endpoints. FLAGGED: impersonation pattern, with receipts."
- Fallback if the lookalike's market data has vanished: the authenticity
  flag is on-chain and stands without market data; say exactly that.

## 1:48–2:16 — Case 4: live trending sample
- Click **Thin-liquidity trending · live sample**.
- Say: "This sample is picked live from CoinGecko trending pools by rule,
  not hand-picked. Thin liquidity, a young pool, volume many times the
  reserve — FLAGGED, each figure sourced. Paste any mint and the agent
  runs the same autonomous check."
- Fallback: narrate whatever the live evidence shows, including a CAUTION;
  if trending is rate-limited, the app says so and offers retry — show it,
  that's the abstention behavior working.

## 2:16–2:42 — Expiry + re-check diff
- Scroll to **Your saved receipts**, click **Re-check & diff** on the
  trending token (pre-run it once before recording so a prior receipt
  exists; wait >60s so the re-check pulls fresh data).
- Say: "Receipts expire in six hours because evidence goes stale.
  Re-checking diffs verdict, statuses and material moves — what changed is
  a first-class output. The agent monitors and re-checks on its own; it
  never trades, and it never guesses."

## 2:42–2:55 — Close
- Screen: hero + footer attribution.
- Say: "LongTail Receipts — proof-or-abstain due diligence for Solana's
  long tail, powered by CoinGecko onchain data and Solana RPC. Data
  provided by CoinGecko / GeckoTerminal."

## Recording checklist
- [ ] Clear localStorage, then pre-run $WIF + JUP + TSLAx + thin-trending
      once so saved receipts exist for the diff segment; wait >60s before
      recording the re-check so server cache (60s) has expired.
- [ ] Verify each case's verdict live right before recording ($WIF CLEAR,
      JUP CAUTION on concentration, SPYx lookalike FLAGGED); use fallback
      lines above if data moved — never narrate stale numbers.
- [ ] No API key, env value, or personal browser UI visible anywhere.
- [ ] Export ≤3:00 (target 2:30–2:55), upload public/unlisted,
      anyone-with-the-link, paste URL into submission-draft.md.

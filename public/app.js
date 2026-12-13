// LongTail Receipts UI. All figures come from /api/check evidence items;
// the browser renders, stores receipts, and diffs re-checks. It invents nothing.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STORE_KEY = 'longtail-receipts-v1';
const ICONS = { ok: '✅', warn: '⚠️', flag: '⛔', unknown: '❔' };

const loadSaved = () => { try { return JSON.parse(localStorage.getItem(STORE_KEY)) ?? {}; } catch { return {}; } };
const saveReceipt = (r) => {
  const all = loadSaved();
  all[r.mint] = {
    mint: r.mint, symbol: r.symbol, name: r.name, verdict: r.verdict,
    coverage: r.coverage, fetchedAt: r.fetchedAt, expiresAt: r.expiresAt,
    evidence: r.evidence.map(e => ({ id: e.id, label: e.label, status: e.status, display: e.display, value: e.value })),
  };
  localStorage.setItem(STORE_KEY, JSON.stringify(all));
  renderSaved();
};

function diffReceipts(prev, next) {
  if (!prev) return null;
  const changes = [];
  if (prev.verdict !== next.verdict) changes.push(`Verdict ${prev.verdict} → ${next.verdict}`);
  const prevById = Object.fromEntries(prev.evidence.map(e => [e.id, e]));
  for (const e of next.evidence) {
    const p = prevById[e.id];
    if (!p) { changes.push(`New evidence: ${e.label} — ${e.display}`); continue; }
    if (p.status !== e.status) changes.push(`${e.label}: ${p.status.toUpperCase()} → ${e.status.toUpperCase()} (${e.display})`);
    else if (typeof e.value === 'number' && typeof p.value === 'number' && p.value !== 0) {
      const pct = ((e.value - p.value) / Math.abs(p.value)) * 100;
      if (Math.abs(pct) >= 5) changes.push(`${e.label}: ${p.display} → ${e.display} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`);
    }
  }
  return { since: prev.fetchedAt, changes };
}

function renderReceipt(r, diff, { scroll = true } = {}) {
  const minsLeft = Math.max(0, Math.round((Date.parse(r.expiresAt) - Date.now()) / 60000));
  const rows = r.evidence.map(e => `
    <div class="ev-row">
      <div class="ev-icon">${ICONS[e.status]}</div>
      <div>
        <div class="ev-label">${esc(e.label)}${e.critical ? '<span class="crit">CRITICAL</span>' : ''}</div>
        <div class="ev-display">${esc(e.display)}</div>
        ${e.note ? `<div class="ev-note">${esc(e.note)}</div>` : ''}
        ${e.source ? `<div class="ev-src">Source: ${esc(e.source)} · ${esc(new Date(e.fetchedAt ?? r.fetchedAt).toUTCString())}</div>` : ''}
      </div>
      <span class="chip ${e.status}">${e.status === 'unknown' ? 'ABSTAINED' : e.status.toUpperCase()}</span>
    </div>`).join('');
  const diffHtml = diff ? `
    <div class="diff"><h4>What changed since ${esc(new Date(diff.since).toUTCString())}</h4>
    ${diff.changes.length ? `<ul>${diff.changes.map(c => `<li>${esc(c)}</li>`).join('')}</ul>`
      : '<p>No material change in verdict or evidence since the saved receipt.</p>'}</div>` : '';

  $('#result').innerHTML = `
  <article class="receipt" aria-label="Verdict receipt">
    <div class="r-head">
      <div class="shop">LONGTAIL RECEIPTS</div>
      <div class="sub">proof-or-abstain due diligence · Solana mainnet</div>
    </div>
    <div class="r-token">
      ${r.imageUrl ? `<img src="${esc(r.imageUrl)}" alt="" onerror="this.remove()">` : ''}
      <div>
        <div class="name">${esc(r.name ?? 'Unknown token')}${r.symbol ? ` <span class="dim">(${esc(r.symbol)})</span>` : ''}</div>
        <div class="mint">${esc(r.mint)}</div>
      </div>
    </div>
    <div class="stamp-wrap"><span class="stamp v-${r.verdict}">${r.verdict}</span></div>
    <p class="r-reason">${esc(r.reason)}</p>
    <div class="coverage">Evidence coverage ${Math.round(r.coverage * 100)}%
      (${r.counts.ok} ok · ${r.counts.warn} caution · ${r.counts.flag} flag · ${r.counts.unknown} abstained)
      <div class="bar"><div class="fill" style="width:${Math.round(r.coverage * 100)}%"></div></div>
    </div>
    <div class="evidence">${rows}</div>
    <div class="memo">${esc(r.memo)}</div>
    ${diffHtml}
    <div class="r-foot">
      <span>Issued ${esc(new Date(r.fetchedAt).toUTCString())}</span>
      <span>Expires in ~${minsLeft} min — re-check before acting</span>
    </div>
    <div class="r-foot"><span>${esc(r.attribution)}</span><span>mode: ${esc(r.dataMode)}</span></div>
    <div class="barcode" aria-hidden="true"></div>
  </article>
  <div class="r-actions">
    <button id="recheck-btn">↻ Re-check &amp; diff</button>
    <button id="copy-btn">Copy memo</button>
  </div>`;
  $('#result').hidden = false;
  $('#recheck-btn').onclick = () => runCheck(r.mint, { diffAgainstSaved: true });
  $('#copy-btn').onclick = async (ev) => {
    try {
      await navigator.clipboard.writeText(r.memo);
      ev.target.textContent = 'Copied ✓';
    } catch {
      ev.target.textContent = 'Copy blocked by browser';
    }
    setTimeout(() => ev.target.textContent = 'Copy memo', 1600);
  };
  if (scroll) $('#result').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderSaved() {
  const all = Object.values(loadSaved()).sort((a, b) => Date.parse(b.fetchedAt) - Date.parse(a.fetchedAt));
  $('#saved').hidden = !all.length;
  $('#saved-list').innerHTML = all.map(r => {
    const expired = Date.parse(r.expiresAt) < Date.now();
    return `<div class="saved-item">
      <div><b>${esc(r.symbol ?? r.mint.slice(0, 8) + '…')}</b>
        <span class="v-${r.verdict}" style="font-weight:800"> ${r.verdict}</span>
        <div class="meta">${esc(r.mint)}<br>issued ${esc(new Date(r.fetchedAt).toUTCString())} ·
        ${expired ? '<span class="expired">EXPIRED — re-check</span>' : 'valid until ' + esc(new Date(r.expiresAt).toUTCString())}</div>
      </div>
      <button data-recheck="${esc(r.mint)}">Re-check &amp; diff</button>
    </div>`;
  }).join('');
  document.querySelectorAll('[data-recheck]').forEach(b =>
    b.onclick = () => runCheck(b.dataset.recheck, { diffAgainstSaved: true }));
}

let busy = false;
let lastAttempt = null; // { mint, diffAgainstSaved } for the retry button

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function isValidMintAddress(s) {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return false;
  let zeros = 0;
  while (zeros < s.length && s[zeros] === '1') zeros++;
  const bytes = [0];
  for (const ch of s) {
    let carry = B58.indexOf(ch);
    if (carry < 0) return false;
    for (let i = 0; i < bytes.length; i++) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry) { bytes.push(carry & 0xff); carry >>= 8; }
  }
  return zeros + (s.length === zeros ? 0 : bytes.length) === 32;
}

function setBusy(on) {
  busy = on;
  $('#check-btn').disabled = on;
  $('#check-btn').textContent = on ? 'Pulling evidence…' : 'Run check';
  document.querySelectorAll('.case').forEach(b => b.disabled = on);
}

async function fetchJson(url, timeoutMs = 60_000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctl.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error ?? `HTTP ${res.status} — evidence pull failed. Retry in a few seconds.`);
      err.status = res.status;
      throw err;
    }
    return data;
  } catch (e) {
    if (e.name === 'AbortError') {
      throw new Error('Evidence pull timed out after 60s — upstream is slow or rate-limiting. The agent abstains; retry.');
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

async function runCheck(mint, { diffAgainstSaved = false, scroll = true } = {}) {
  if (busy) return;
  const line = $('#status-line');
  if (!isValidMintAddress(mint)) {
    line.className = 'status-line err';
    line.textContent = 'That is not a valid Solana mint address (base58 public key, 32 bytes) — check for typos and retry.';
    $('#retry-btn').hidden = true;
    return;
  }
  lastAttempt = { mint, diffAgainstSaved };
  setBusy(true);
  $('#retry-btn').hidden = true;
  line.className = 'status-line';
  const t0 = Date.now();
  const stages = [
    'Solana RPC: mint/freeze authorities + Token-2022 controls…',
    'CoinGecko onchain: token + pools…',
    'Holder concentration (best effort on free RPCs)…',
    'Applying deterministic verdict rules…',
  ];
  const tick = () => {
    const secs = Math.floor((Date.now() - t0) / 1000);
    const stage = stages[Math.min(stages.length - 1, Math.floor(secs / 4))];
    line.innerHTML = `<span class="spinner" aria-hidden="true"></span> Pulling evidence sequentially (${secs}s) — ${esc(stage)}`;
  };
  tick();
  const timer = setInterval(tick, 500);
  try {
    const prev = diffAgainstSaved ? loadSaved()[mint] : null;
    const data = await fetchJson(`/api/check?mint=${encodeURIComponent(mint)}`);
    renderReceipt(data, diffReceipts(prev, data), { scroll });
    saveReceipt(data);
    line.textContent = `Receipt issued for ${data.symbol ?? mint.slice(0, 8) + '…'} — verdict ${data.verdict}, coverage ${Math.round(data.coverage * 100)}%.`;
  } catch (e) {
    line.className = 'status-line err';
    line.textContent = e.status === 429
      ? 'Rate-limited upstream — the agent abstains instead of hammering the API. Wait a few seconds, then retry.'
      : e.message;
    $('#retry-btn').hidden = false;
  } finally {
    clearInterval(timer);
    setBusy(false);
  }
}

async function trendingCase(kind) {
  if (busy) return;
  const line = $('#status-line');
  setBusy(true);
  $('#retry-btn').hidden = true;
  line.className = 'status-line';
  line.innerHTML = '<span class="spinner" aria-hidden="true"></span> Pulling live trending pools from CoinGecko onchain data…';
  try {
    const data = await fetchJson('/api/trending', 30_000);
    const pick = kind === 'fresh' ? data.fresh : data.thin;
    if (!pick) throw new Error('No live sample available right now — paste any mint instead.');
    line.textContent = `Live sample: ${pick.name} (pool created ${pick.createdAt ?? 'unknown'}, reserve $${Math.round(pick.reserveUsd ?? 0).toLocaleString('en-US')}). Running check…`;
    $('#mint-input').value = pick.mint;
    setBusy(false);
    await runCheck(pick.mint);
  } catch (e) {
    line.className = 'status-line err';
    line.textContent = e.status === 429
      ? 'CoinGecko trending is rate-limiting us — wait a few seconds and retry, or paste any mint.'
      : e.message;
    setBusy(false);
  }
}

$('#check-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const mint = $('#mint-input').value.trim();
  if (mint) runCheck(mint);
});
document.querySelectorAll('.case[data-mint]').forEach(b =>
  b.onclick = () => { $('#mint-input').value = b.dataset.mint; runCheck(b.dataset.mint); });
$('#retry-btn').onclick = () => {
  if (lastAttempt) runCheck(lastAttempt.mint, { diffAgainstSaved: lastAttempt.diffAgainstSaved });
};
$('#case-fresh').onclick = () => trendingCase('fresh');
$('#case-thin').onclick = () => trendingCase('thin');

renderSaved();
// Instant demo for judges: run the blue-chip case on load (or a ?mint= deep link).
const deepMint = new URLSearchParams(location.search).get('mint');
runCheck(deepMint || 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', { scroll: false });

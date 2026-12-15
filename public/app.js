// LongTail Receipts UI. All figures come from /api/check evidence items;
// the browser renders, stores receipts, and diffs re-checks. It invents nothing.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STORE_KEY = 'longtail-receipts-v1';
const ICONS = { ok: '✅', warn: '⚠️', flag: '⛔', unknown: '❔' };

const loadSaved = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE_KEY));
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
    const clean = {};
    for (const [k, r] of Object.entries(raw)) {
      if (r && typeof r.mint === 'string' && typeof r.verdict === 'string' && Array.isArray(r.evidence)) clean[k] = r;
    }
    return clean;
  } catch { return {}; }
};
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
  const prevById = Object.fromEntries((prev.evidence ?? []).map(e => [e.id, e]));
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

function receiptHtml(r, diff) {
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

  return `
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
  </article>`;
}

function renderReceipt(r, diff, { scroll = true } = {}) {
  $('#result').innerHTML = receiptHtml(r, diff) + `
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
  $('#saved-empty').hidden = !!all.length;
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
  showView('check');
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

// ---- multi-view shell ----
const VIEWS = ['check', 'wallet', 'patrol', 'newpools', 'saved'];
let currentView = 'check';
const loadedViews = new Set();
function showView(name, { push = true } = {}) {
  if (!VIEWS.includes(name)) name = 'check';
  const changed = name !== currentView;
  currentView = name;
  VIEWS.forEach(v => { document.querySelector('#view-' + v).hidden = v !== name; });
  document.querySelectorAll('.viewnav button').forEach(b =>
    b.classList.toggle('active', b.dataset.view === name));
  const url = new URL(location.href);
  if (name === 'check') url.searchParams.delete('view'); else url.searchParams.set('view', name);
  // User navigation pushes history so back/forward switch views; initial
  // load and popstate restores replace instead of stacking duplicates.
  if (push && changed) history.pushState({ view: name }, '', url);
  else history.replaceState({ view: name }, '', url);
  if (name === 'patrol' && !loadedViews.has('patrol')) { loadedViews.add('patrol'); loadPatrol(); }
  if (name === 'newpools' && !loadedViews.has('newpools')) { loadedViews.add('newpools'); loadNewPools(); }
  if (name === 'saved') renderSaved();
}
document.querySelectorAll('.viewnav button').forEach(b =>
  b.onclick = () => showView(b.dataset.view));
window.addEventListener('popstate', () => {
  const view = new URLSearchParams(location.search).get('view');
  showView(view && VIEWS.includes(view) ? view : 'check', { push: false });
});

const usd = (v) => v == null ? '—' : '$' + v.toLocaleString('en-US', { maximumFractionDigits: v < 1 ? 4 : 2 });
const stampMini = (v) => `<span class="stamp-mini v-${v}">${v}</span>`;

// ---- Wallet Audit ----
async function runWallet(owner) {
  const line = $('#wallet-status');
  if (!isValidMintAddress(owner)) {
    line.className = 'status-line err';
    line.textContent = 'That is not a valid Solana wallet address (base58 public key, 32 bytes). Read-only — never paste a seed or private key.';
    return;
  }
  const btn = $('#wallet-btn');
  btn.disabled = true; btn.textContent = 'Auditing…';
  line.className = 'status-line';
  const t0 = Date.now();
  const tick = () => {
    line.innerHTML = `<span class="spinner" aria-hidden="true"></span> Reading token accounts, valuing holdings, issuing receipts sequentially (${Math.floor((Date.now() - t0) / 1000)}s)…`;
  };
  tick(); const timer = setInterval(tick, 500);
  try {
    const d = await fetchJson(`/api/wallet?owner=${encodeURIComponent(owner)}`, 120_000);
    renderWallet(d);
    line.textContent = `Audit issued ${new Date(d.fetchedAt).toUTCString()} — ${d.summary.checkedCount} of ${d.totalHoldings} holdings receipted.`;
  } catch (e) {
    line.className = 'status-line err';
    line.textContent = e.message;
  } finally {
    clearInterval(timer);
    btn.disabled = false; btn.textContent = 'Audit wallet';
  }
}

function renderWallet(d) {
  const s = d.summary;
  const holdingRow = (h) => `
    <div class="feed-item">
      <button class="feed-main" data-mint="${esc(h.mint)}">
        ${h.receipt ? stampMini(h.receipt.verdict) : stampMini('UNPROVEN')}
        <span class="feed-body">
          <b>${esc(h.symbol ?? h.receipt?.symbol ?? h.mint.slice(0, 8) + '…')}</b>
          <span class="meta">${esc(Number(h.amount ?? 0).toLocaleString('en-US', { maximumFractionDigits: 4 }))} tokens · ${usd(h.valueUsd)}${h.receipt ? ` · coverage ${Math.round(h.receipt.coverage * 100)}%` : ' · no receipt issued'}</span>
          <span class="meta mono">${esc(h.mint)}</span>
        </span>
      </button>
      ${h.receipt ? `<details class="holding-receipt"><summary>Full receipt</summary>${receiptHtml(h.receipt, null)}</details>` : ''}
    </div>`;
  const listOr = (xs, empty) => xs.length ? xs.map(holdingRow).join('') : `<p class="view-note">${empty}</p>`;
  $('#wallet-result').innerHTML = `
    <article class="receipt" aria-label="Wallet audit summary">
      <div class="r-head"><div class="shop">WALLET AUDIT</div>
      <div class="sub">${esc(d.owner)}</div></div>
      <div class="audit-grid">
        <div><b>${d.totalHoldings}</b><span>holdings</span></div>
        <div><b>${usd(s.totalPricedValueUsd)}</b><span>priced value</span></div>
        <div><b>${usd(s.checkedValueUsd)}</b><span>receipted value</span></div>
        <div><b>${usd(s.uncheckedValueUsd)}</b><span>unchecked value</span></div>
      </div>
      <p class="r-reason">
        <span class="v-CLEAR"><b>${s.counts.CLEAR} CLEAR</b></span> ·
        <span class="v-CAUTION"><b>${s.counts.CAUTION} CAUTION</b></span> ·
        <span class="v-FLAGGED"><b>${s.counts.FLAGGED} FLAGGED</b></span> ·
        <span class="v-UNPROVEN"><b>${s.counts.UNPROVEN} UNPROVEN</b></span>
      </p>
      <p class="ev-src">Caps, stated honestly: top ${d.priceCap} holdings priced, top ${d.verdictCap} by USD value receipted.
      ${s.unpricedCount} holding(s) had no CoinGecko price — listed below, never valued by guess.
      Source: ${esc(d.source ?? 'Solana RPC')} · ${esc(new Date(d.fetchedAt).toUTCString())}</p>
      <div class="r-foot"><span>${esc(d.attribution)}</span></div>
      <div class="barcode" aria-hidden="true"></div>
    </article>
    ${d.totalHoldings === 0 ? '<p class="view-note">This wallet holds no SPL or Token-2022 tokens right now — honest empty audit, nothing to receipt.</p>' : ''}
    <h3 class="feed-h">Receipted holdings (top ${d.verdictCap} by value)</h3>
    ${listOr(d.checked, 'No priced holdings to receipt.')}
    ${d.unchecked.length ? `<h3 class="feed-h">Priced but beyond the receipt cap</h3>${listOr(d.unchecked, '')}` : ''}
    ${d.unpriced.length ? `<h3 class="feed-h">Unpriced holdings (no CoinGecko price — abstained)</h3>${listOr(d.unpriced, '')}` : ''}`;
  $('#wallet-result').hidden = false;
  document.querySelectorAll('#wallet-result [data-mint]').forEach(b =>
    b.onclick = () => { $('#mint-input').value = b.dataset.mint; runCheck(b.dataset.mint); });
}
$('#wallet-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const owner = $('#wallet-input').value.trim();
  if (owner) runWallet(owner);
});
$('#wallet-demo').onclick = () => {
  $('#wallet-input').value = '43iHxyXNFXGHwQvGTGVPsaTwjZ6PVyobbwsoAG2hnaSu';
  runWallet('43iHxyXNFXGHwQvGTGVPsaTwjZ6PVyobbwsoAG2hnaSu');
};

// ---- Agent Patrol ----
let patrolTimer = null;
async function loadPatrol() {
  const line = $('#patrol-status');
  line.className = 'status-line';
  line.innerHTML = '<span class="spinner" aria-hidden="true"></span> Patrolling trending pools — sequential verdicts, no bursts…';
  try {
    const d = await fetchJson('/api/patrol', 120_000);
    $('#patrol-feed').innerHTML =
      (d.partial ? `<p class="view-note">⚠️ ${esc(d.partial)}</p>` : '') +
      (d.entries ?? []).map(e => `
      <div class="feed-item"><button class="feed-main" data-mint="${esc(e.mint)}">
        ${stampMini(e.verdict)}
        <span class="feed-body">
          <b>${esc(e.symbol ?? e.mint.slice(0, 8) + '…')}</b>${e.authenticity === 'impersonation' ? ' <span class="v-FLAGGED"><b>IMPERSONATION</b></span>' : ''}
          <span class="meta">${esc(e.headline)}</span>
          <span class="meta">coverage ${Math.round(e.coverage * 100)}% · ${usd(e.priceUsd)} · patrolled ${esc(new Date(e.at).toUTCString())}</span>
        </span></button></div>`).join('');
    document.querySelectorAll('#patrol-feed [data-mint]').forEach(b =>
      b.onclick = () => { $('#mint-input').value = b.dataset.mint; runCheck(b.dataset.mint); });
    const tick = () => {
      const secs = Math.max(0, Math.round((Date.parse(d.nextPatrolAt) - Date.now()) / 1000));
      line.textContent = `Last patrol ${new Date(d.patrolledAt).toUTCString()} · ${d.entries.length} verdicts filed · next patrol in ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
      if (secs <= 0 && currentView === 'patrol') { clearInterval(patrolTimer); loadPatrol(); }
    };
    clearInterval(patrolTimer); tick(); patrolTimer = setInterval(tick, 1000);
  } catch (e) {
    line.className = 'status-line err';
    line.textContent = e.message;
  }
}
$('#patrol-refresh').onclick = () => loadPatrol();

// ---- New Pool Guard ----
async function loadNewPools() {
  const line = $('#newpools-status');
  line.className = 'status-line';
  line.innerHTML = '<span class="spinner" aria-hidden="true"></span> Pulling newest Solana pools from CoinGecko onchain data…';
  try {
    const d = await fetchJson('/api/newpools', 60_000);
    $('#newpools-list').innerHTML = d.pools.length ? d.pools.map(p => `
      <div class="feed-item"><button class="feed-main" data-mint="${esc(p.mint)}">
        <span class="age-badge">${p.ageMinutes == null ? 'age ?' : p.ageMinutes < 60 ? p.ageMinutes + 'm' : Math.floor(p.ageMinutes / 60) + 'h ' + (p.ageMinutes % 60) + 'm'}</span>
        <span class="feed-body">
          <b>${esc(p.name ?? p.mint.slice(0, 8) + '…')}</b>
          ${(p.flags ?? []).map(f => `<span class="flag-chip">${esc(f)}</span>`).join(' ')}
          <span class="meta">liquidity ${usd(p.reserveUsd)} · FDV ${usd(p.fdvUsd)} · 24h vol ${usd(p.volume24hUsd)}</span>
          <span class="meta mono">${esc(p.mint)}</span>
        </span></button></div>`).join('')
      : '<p class="view-note">No pools under 24h old in the latest page right now.</p>';
    document.querySelectorAll('#newpools-list [data-mint]').forEach(b =>
      b.onclick = () => { $('#mint-input').value = b.dataset.mint; runCheck(b.dataset.mint); });
    line.textContent = `${d.pools.length} pools under 24h · pulled ${new Date(d.fetchedAt).toUTCString()} · source: ${d.source}`;
  } catch (e) {
    line.className = 'status-line err';
    line.textContent = e.message;
  }
}
$('#newpools-refresh').onclick = () => loadNewPools();

renderSaved();
// Deep links: ?mint= lands on Check; ?view= opens that view.
const params = new URLSearchParams(location.search);
const deepMint = params.get('mint');
const deepView = params.get('view');
if (deepMint) {
  showView('check', { push: false });
  runCheck(deepMint, { scroll: false });
} else if (deepView && VIEWS.includes(deepView) && deepView !== 'check') {
  showView(deepView, { push: false });
} else {
  showView('check', { push: false });
  runCheck('EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm', { scroll: false });
}

(function () {
var $ = function (i) { return document.getElementById(i); };
var st = { tokens: [], candidates: [], tab: "alpha", term: "", limit: 60, loading: false, loaded: false, earlyLoading: false, earlyLoaded: false, earlyErr: "", earlyStale: "", earlyUpdatedAt: null, earlyScanned: 0, err: "", stale: "", updatedAt: null, baselineAt: null, firstRun: false };
var REFRESH_MS = 5 * 60 * 1000;

function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;"); }
function sh(a) { return a.length > 20 ? a.slice(0, 8) + "\u2026" + a.slice(-6) : a; }
function fd(ms) { return new Date(ms).toISOString().slice(0, 16).replace("T", " ") + " UTC"; }
function av(t) {
  var l = esc((t.symbol || t.name || "?").charAt(0).toUpperCase());
  return '<div class="av">' + (t.icon ? '<img src="' + esc(t.icon) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-fb="' + l + '">' : l) + "</div>";
}
function badges(t) { return '<span class="net">' + esc(t.network) + '</span><span class="badge c">ALPHA LISTED</span>' + (t.isNew ? '<span class="badge n">NEW</span>' : ""); }
function added(t) { return t.tracked ? fd(t.firstSeen) : "Already listed when tracking began"; }
function earlyCard(t) {
  return '<article class="card"><div class="row">' + av(t) +
    '<div class="grow"><div class="nm">' + esc(t.name) + '</div><span class="sym">' + esc(t.symbol) + '</span></div></div>' +
    '<div class="chips"><span class="net">BSC</span><span class="badge u">UNVERIFIED SIGNAL</span></div>' +
    '<dl class="meta"><div><dt>Liquidity</dt><dd>

function card(t, i) {
  return '<div class="card c" tabindex="0" role="button" data-id="' + esc(t.id) + '" style="--d:' + Math.min(i, 12) * 40 + 'ms"><div class="row">' + av(t) +
    '<div class="grow"><div class="nm" style="font-size:17px">' + esc(t.name) + '</div><span class="sym">' + esc(t.symbol) + '</span></div></div>' +
    '<div class="chips">' + badges(t) + '</div><dl class="meta"><div><dt>Listing time (API field)</dt><dd class="y">' + (t.listingTime ? fd(t.listingTime) : "Not provided") + '</dd></div>' +
    '<div><dt>First seen by tracker</dt><dd>' + added(t) + '</dd></div></dl>' +
    '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div></div>';
}

function filtered() {
  var q = st.term.toLowerCase();
  return st.tokens.filter(function (t) { return (st.tab !== "new" || t.isNew) && (!q || (t.name + t.symbol + t.contract + t.network).toLowerCase().indexOf(q) > -1); });
}

function draw() {
  var nNew = st.tokens.filter(function (t) { return t.isNew; }).length;
  $("s1").textContent = st.loaded ? st.tokens.length : "\u2026";
  $("s2").textContent = st.loaded ? nNew : "\u2026";
  $("s3").textContent = st.earlyLoaded ? st.candidates.length : "N/A";
  $("n1").textContent = st.loaded ? st.tokens.length + " on Alpha" : "";
  $("n2").textContent = st.loaded ? nNew + " new" : "";
  $("rf").disabled = st.loading; $("rf").textContent = st.loading ? "Loading\u2026" : "Refresh";
  $("upd").textContent = st.loading && !st.loaded ? "Loading from the server\u2026" : st.updatedAt ? "Last updated: " + fd(Date.parse(st.updatedAt)) : "Not loaded yet";
  document.querySelectorAll(".tab").forEach(function (b) { b.classList.toggle("on", b.dataset.t === st.tab); b.setAttribute("aria-selected", b.dataset.t === st.tab); });
  var h = "";
  if (st.tab === "early") {
    h = '<div class="warn"><b>Unverified BSC activity signals.</b> These are DEX Screener profile-listed tokens with recent market activity, not Binance Alpha predictions or confirmed listings. Verify contracts and risks independently.</div>';
    if (st.earlyErr && !st.earlyLoaded) h += '<div class="err">Could not load candidate signals: ' + esc(st.earlyErr) + '<br><button class="btn" data-act="early-refresh">Try again</button></div>';
    else if (!st.earlyLoaded) h += '<div class="list"><div class="skel"></div><div class="skel"></div></div>';
    else {
      if (st.earlyStale) h += '<div class="warn">Showing last successful candidate data. Latest refresh failed: ' + esc(st.earlyStale) + '</div>';
      h += '<p class="note">Source: DEX Screener public API · ' + st.earlyScanned + ' BSC profiles checked · ' + (st.earlyUpdatedAt ? 'Updated ' + fd(Date.parse(st.earlyUpdatedAt)) : 'Not updated') + '. Filters: liquidity ≥ $10k, 24h volume ≥ $5k, ≥30 transactions, pair age ≤30 days.</p>';
      var candidates = st.candidates.filter(function(t) { return !st.term || (t.name + t.symbol + t.contract).toLowerCase().indexOf(st.term.toLowerCase()) > -1; });
      h += candidates.length ? '<div class="list">' + candidates.map(earlyCard).join("") + '</div>' : '<div class="empty">No BSC candidates currently pass these filters.</div>';
    }
  } else if (!st.loaded) {
    h = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) + '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>'
      : '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
  } else {
    if (st.err) h += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
    if (st.stale) h += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
    if (st.tab === "new") h += '<p class="note">Tokens first seen by this tracker after ' + (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") + ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
    else h += '<p class="note">Tokens currently returned by Binance\u2019s Alpha token list.</p>';
    var l = filtered(), shown = l.slice(0, st.limit);
    if (!l.length) h += '<div class="empty">' + (st.tab === "new" ? (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." : "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
    else h += '<div class="list">' + shown.map(card).join("") + "</div>" + (l.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' + (l.length - shown.length) + " left)</button>" : "");
  }
  $("out").innerHTML = h;
}

function load() {
  if (st.loading) return;
  st.loading = true; st.err = ""; draw();
  var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 15000);
  fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
    .then(function (r) { return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; }); })
    .then(function (j) {
      if (!j.tokens) throw new Error(j.error || "Request failed");
      st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt; st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
    })
    .catch(function (e) { st.err = e.name === "AbortError" ? "The request timed out." : e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message; })
    .then(function () { clearTimeout(to); st.loading = false; draw(); });
}

function toast(m) { var e = document.createElement("div"); e.textContent = m; e.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60"; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 1300); }
function copy(t) { try { navigator.clipboard.writeText(t).then(function () { toast("Contract copied"); }, function () { toast("Copy blocked. Select the address instead"); }); } catch (x) { toast("Copy not supported here"); } }

function openT(id) {
  var t = st.tokens.filter(function (x) { return x.id === id; })[0]; if (!t) return;
  $("panel").innerHTML = '<div class="row">' + av(t) + '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) + '</small></div><div class="chips" style="margin-top:6px">' + badges(t) + '</div></div><button class="btn g" data-x="1">Close</button></div>' +
    '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' + esc(t.contract) + '">Copy</button></div>' +
    '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") + '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
    '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' + (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
    '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div><div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
    '<p class="foot" style="margin:0">Data from Binance\u2019s public Alpha API. Not financial advice.</p>';
  $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
}
function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

document.addEventListener("click", function (e) {
  var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card"); if (!c) return;
  if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
  else if (c.dataset.x) closeT();
  else if (c.dataset.t) { st.tab = c.dataset.t; st.limit = 60; history.replaceState(null, "", "#" + st.tab); draw(); if (st.tab === "early") loadEarly(); }
  else if (c.dataset.act === "early-refresh") loadEarly();
  else if (c.dataset.act === "more") { st.limit += 60; draw(); }
  else if (c.dataset.act === "refresh" || c.id === "rf") load();
  else if (c.dataset.id) openT(c.dataset.id);
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeT(); else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click(); });
document.addEventListener("error", function (e) { var i = e.target; if (i && i.tagName === "IMG" && i.dataset.fb) { i.parentNode.textContent = i.dataset.fb; } }, true);
$("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });
var h0 = location.hash.slice(1); if (h0 === "new" || h0 === "early") st.tab = h0;
draw(); load();
if (st.tab === "early") loadEarly();
setInterval(function () { if (!document.hidden) { load(); if (st.tab === "early") loadEarly(); } }, REFRESH_MS);
})();
 + Number(t.liquidityUsd).toLocaleString() + '</dd></div>' +
    '<div><dt>24h volume</dt><dd>

function card(t, i) {
  return '<div class="card c" tabindex="0" role="button" data-id="' + esc(t.id) + '" style="--d:' + Math.min(i, 12) * 40 + 'ms"><div class="row">' + av(t) +
    '<div class="grow"><div class="nm" style="font-size:17px">' + esc(t.name) + '</div><span class="sym">' + esc(t.symbol) + '</span></div></div>' +
    '<div class="chips">' + badges(t) + '</div><dl class="meta"><div><dt>Listing time (API field)</dt><dd class="y">' + (t.listingTime ? fd(t.listingTime) : "Not provided") + '</dd></div>' +
    '<div><dt>First seen by tracker</dt><dd>' + added(t) + '</dd></div></dl>' +
    '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div></div>';
}

function filtered() {
  var q = st.term.toLowerCase();
  return st.tokens.filter(function (t) { return (st.tab !== "new" || t.isNew) && (!q || (t.name + t.symbol + t.contract + t.network).toLowerCase().indexOf(q) > -1); });
}

function draw() {
  var nNew = st.tokens.filter(function (t) { return t.isNew; }).length;
  $("s1").textContent = st.loaded ? st.tokens.length : "\u2026";
  $("s2").textContent = st.loaded ? nNew : "\u2026";
  $("n1").textContent = st.loaded ? st.tokens.length + " on Alpha" : "";
  $("n2").textContent = st.loaded ? nNew + " new" : "";
  $("rf").disabled = st.loading; $("rf").textContent = st.loading ? "Loading\u2026" : "Refresh";
  $("upd").textContent = st.loading && !st.loaded ? "Loading from the server\u2026" : st.updatedAt ? "Last updated: " + fd(Date.parse(st.updatedAt)) : "Not loaded yet";
  document.querySelectorAll(".tab").forEach(function (b) { b.classList.toggle("on", b.dataset.t === st.tab); b.setAttribute("aria-selected", b.dataset.t === st.tab); });
  var h = "";
  if (st.tab === "early") {
    h = '<div class="warn"><b>No early-detection source connected.</b> Binance\u2019s public Alpha API only lists tokens already on Alpha. Pre-listing signals need a separate data source, so nothing is shown here and nothing is invented.</div>';
  } else if (!st.loaded) {
    h = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) + '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>'
      : '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
  } else {
    if (st.err) h += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
    if (st.stale) h += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
    if (st.tab === "new") h += '<p class="note">Tokens first seen by this tracker after ' + (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") + ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
    else h += '<p class="note">Tokens currently returned by Binance\u2019s Alpha token list.</p>';
    var l = filtered(), shown = l.slice(0, st.limit);
    if (!l.length) h += '<div class="empty">' + (st.tab === "new" ? (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." : "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
    else h += '<div class="list">' + shown.map(card).join("") + "</div>" + (l.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' + (l.length - shown.length) + " left)</button>" : "");
  }
  $("out").innerHTML = h;
}

function load() {
  if (st.loading) return;
  st.loading = true; st.err = ""; draw();
  var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 15000);
  fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
    .then(function (r) { return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; }); })
    .then(function (j) {
      if (!j.tokens) throw new Error(j.error || "Request failed");
      st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt; st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
    })
    .catch(function (e) { st.err = e.name === "AbortError" ? "The request timed out." : e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message; })
    .then(function () { clearTimeout(to); st.loading = false; draw(); });
}

function toast(m) { var e = document.createElement("div"); e.textContent = m; e.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60"; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 1300); }
function copy(t) { try { navigator.clipboard.writeText(t).then(function () { toast("Contract copied"); }, function () { toast("Copy blocked. Select the address instead"); }); } catch (x) { toast("Copy not supported here"); } }

function openT(id) {
  var t = st.tokens.filter(function (x) { return x.id === id; })[0]; if (!t) return;
  $("panel").innerHTML = '<div class="row">' + av(t) + '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) + '</small></div><div class="chips" style="margin-top:6px">' + badges(t) + '</div></div><button class="btn g" data-x="1">Close</button></div>' +
    '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' + esc(t.contract) + '">Copy</button></div>' +
    '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") + '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
    '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' + (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
    '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div><div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
    '<p class="foot" style="margin:0">Data from Binance\u2019s public Alpha API. Not financial advice.</p>';
  $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
}
function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

document.addEventListener("click", function (e) {
  var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card"); if (!c) return;
  if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
  else if (c.dataset.x) closeT();
  else if (c.dataset.t) { st.tab = c.dataset.t; st.limit = 60; history.replaceState(null, "", "#" + st.tab); draw(); if (st.tab === "early") loadEarly(); }
  else if (c.dataset.act === "more") { st.limit += 60; draw(); }
  else if (c.dataset.act === "refresh" || c.id === "rf") load();
  else if (c.dataset.id) openT(c.dataset.id);
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeT(); else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click(); });
document.addEventListener("error", function (e) { var i = e.target; if (i && i.tagName === "IMG" && i.dataset.fb) { i.parentNode.textContent = i.dataset.fb; } }, true);
$("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });
var h0 = location.hash.slice(1); if (h0 === "new" || h0 === "early") st.tab = h0;
draw(); load();
if (st.tab === "early") loadEarly();
setInterval(function () { if (!document.hidden) { load(); if (st.tab === "early") loadEarly(); } }, REFRESH_MS);
})();
 + Number(t.volume24h).toLocaleString() + '</dd></div>' +
    '<div><dt>24h transactions</dt><dd>' + Number(t.txns24h).toLocaleString() + '</dd></div>' +
    '<div><dt>Pair age</dt><dd>' + esc(t.ageHours) + ' hours</dd></div></dl>' +
    '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>' +
    (t.pairUrl ? '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a> · ' + esc(t.dex) + '</p>' : '') + '</article>';
}
function loadEarly() {
  if (st.earlyLoading) return;
  st.earlyLoading = true; st.earlyErr = ""; draw();
  fetch("/api/early", { cache: "no-store", headers: { Accept: "application/json" } })
    .then(function (r) { return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; }); })
    .then(function (j) {
      if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
      st.candidates = j.candidates; st.earlyScanned = j.scanned || 0;
      st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : ""; st.earlyLoaded = true;
    })
    .catch(function (e) { st.earlyErr = e.message; })
    .then(function () { st.earlyLoading = false; draw(); });
}


function card(t, i) {
  return '<div class="card c" tabindex="0" role="button" data-id="' + esc(t.id) + '" style="--d:' + Math.min(i, 12) * 40 + 'ms"><div class="row">' + av(t) +
    '<div class="grow"><div class="nm" style="font-size:17px">' + esc(t.name) + '</div><span class="sym">' + esc(t.symbol) + '</span></div></div>' +
    '<div class="chips">' + badges(t) + '</div><dl class="meta"><div><dt>Listing time (API field)</dt><dd class="y">' + (t.listingTime ? fd(t.listingTime) : "Not provided") + '</dd></div>' +
    '<div><dt>First seen by tracker</dt><dd>' + added(t) + '</dd></div></dl>' +
    '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div></div>';
}

function filtered() {
  var q = st.term.toLowerCase();
  return st.tokens.filter(function (t) { return (st.tab !== "new" || t.isNew) && (!q || (t.name + t.symbol + t.contract + t.network).toLowerCase().indexOf(q) > -1); });
}

function draw() {
  var nNew = st.tokens.filter(function (t) { return t.isNew; }).length;
  $("s1").textContent = st.loaded ? st.tokens.length : "\u2026";
  $("s2").textContent = st.loaded ? nNew : "\u2026";
  $("n1").textContent = st.loaded ? st.tokens.length + " on Alpha" : "";
  $("n2").textContent = st.loaded ? nNew + " new" : "";
  $("rf").disabled = st.loading; $("rf").textContent = st.loading ? "Loading\u2026" : "Refresh";
  $("upd").textContent = st.loading && !st.loaded ? "Loading from the server\u2026" : st.updatedAt ? "Last updated: " + fd(Date.parse(st.updatedAt)) : "Not loaded yet";
  document.querySelectorAll(".tab").forEach(function (b) { b.classList.toggle("on", b.dataset.t === st.tab); b.setAttribute("aria-selected", b.dataset.t === st.tab); });
  var h = "";
  if (st.tab === "early") {
    h = '<div class="warn"><b>No early-detection source connected.</b> Binance\u2019s public Alpha API only lists tokens already on Alpha. Pre-listing signals need a separate data source, so nothing is shown here and nothing is invented.</div>';
  } else if (!st.loaded) {
    h = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) + '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>'
      : '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
  } else {
    if (st.err) h += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
    if (st.stale) h += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
    if (st.tab === "new") h += '<p class="note">Tokens first seen by this tracker after ' + (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") + ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
    else h += '<p class="note">Tokens currently returned by Binance\u2019s Alpha token list.</p>';
    var l = filtered(), shown = l.slice(0, st.limit);
    if (!l.length) h += '<div class="empty">' + (st.tab === "new" ? (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." : "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
    else h += '<div class="list">' + shown.map(card).join("") + "</div>" + (l.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' + (l.length - shown.length) + " left)</button>" : "");
  }
  $("out").innerHTML = h;
}

function load() {
  if (st.loading) return;
  st.loading = true; st.err = ""; draw();
  var ctl = new AbortController(), to = setTimeout(function () { ctl.abort(); }, 15000);
  fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
    .then(function (r) { return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; }); })
    .then(function (j) {
      if (!j.tokens) throw new Error(j.error || "Request failed");
      st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt; st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
    })
    .catch(function (e) { st.err = e.name === "AbortError" ? "The request timed out." : e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message; })
    .then(function () { clearTimeout(to); st.loading = false; draw(); });
}

function toast(m) { var e = document.createElement("div"); e.textContent = m; e.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60"; document.body.appendChild(e); setTimeout(function () { e.remove(); }, 1300); }
function copy(t) { try { navigator.clipboard.writeText(t).then(function () { toast("Contract copied"); }, function () { toast("Copy blocked. Select the address instead"); }); } catch (x) { toast("Copy not supported here"); } }

function openT(id) {
  var t = st.tokens.filter(function (x) { return x.id === id; })[0]; if (!t) return;
  $("panel").innerHTML = '<div class="row">' + av(t) + '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) + '</small></div><div class="chips" style="margin-top:6px">' + badges(t) + '</div></div><button class="btn g" data-x="1">Close</button></div>' +
    '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' + esc(t.contract) + '">Copy</button></div>' +
    '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") + '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
    '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' + (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
    '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div><div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
    '<p class="foot" style="margin:0">Data from Binance\u2019s public Alpha API. Not financial advice.</p>';
  $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
}
function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

document.addEventListener("click", function (e) {
  var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card"); if (!c) return;
  if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
  else if (c.dataset.x) closeT();
  else if (c.dataset.t) { st.tab = c.dataset.t; st.limit = 60; history.replaceState(null, "", "#" + st.tab); draw(); }
  else if (c.dataset.act === "more") { st.limit += 60; draw(); }
  else if (c.dataset.act === "refresh" || c.id === "rf") load();
  else if (c.dataset.id) openT(c.dataset.id);
});
document.addEventListener("keydown", function (e) { if (e.key === "Escape") closeT(); else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click(); });
document.addEventListener("error", function (e) { var i = e.target; if (i && i.tagName === "IMG" && i.dataset.fb) { i.parentNode.textContent = i.dataset.fb; } }, true);
$("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });
var h0 = location.hash.slice(1); if (h0 === "new" || h0 === "early") st.tab = h0;
draw(); load();
setInterval(function () { if (!document.hidden) load(); }, REFRESH_MS);
})();

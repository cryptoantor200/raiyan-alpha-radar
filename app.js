(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var st = {
    tokens: [], candidates: [], watchlist: [], walletResults: [], tab: "alpha", term: "", limit: 60,
    loading: false, loaded: false, earlyLoading: false, earlyLoaded: false,
    earlyErr: "", earlyStale: "", earlyUpdatedAt: null, earlyScanned: 0, earlySources: [], earlyDiagnostics: null, walletLoaded: false, walletLoading: false, walletErr: "", walletFrom: 0, walletTo: 0,
    err: "", stale: "", updatedAt: null, baselineAt: null, firstRun: false,
    contractInput: "", contractReview: null, contractReviewLoading: false, contractReviewError: ""
  };
  var REFRESH_MS = 5 * 60 * 1000;

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/"/g, "&quot;")
      .replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#39;");
  }
  function sh(a) { a = String(a || ""); return a.length > 20 ? a.slice(0, 8) + "\u2026" + a.slice(-6) : a; }
  function fd(ms) {
    var d = new Date(ms);
    return isNaN(d.getTime()) ? "Unknown" : d.toISOString().slice(0, 16).replace("T", " ") + " UTC";
  }
  function av(t) {
    var letter = esc((t.symbol || t.name || "?").charAt(0).toUpperCase());
    return '<div class="av">' + (t.icon
      ? '<img src="' + esc(t.icon) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-fb="' + letter + '">'
      : letter) + "</div>";
  }
  function badges(t) {
    return '<span class="net">' + esc(t.network) + '</span><span class="badge c">ALPHA LISTED</span>' +
      (t.isNew ? '<span class="badge n">NEW</span>' : "");
  }
  function added(t) { return t.tracked ? fd(t.firstSeen) : "Already listed when tracking began"; }

  function earlyCard(t, isWatchlist) {
    return '<article class="card"><div class="row">' + av(t) +
      '<div class="grow"><div class="nm">' + esc(t.name) + '</div><span class="sym">' + esc(t.symbol) + '</span></div></div>' +
      '<div class="chips"><span class="net">BSC</span><span class="badge u">' + (isWatchlist ? 'WATCHLIST · LOW LIQUIDITY' : 'UNVERIFIED SIGNAL') + '</span></div>' +
      '<dl class="meta"><div><dt>Liquidity</dt><dd>$' + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>' +
      '<div><dt>24h volume</dt><dd>$' + Number(t.volume24h || 0).toLocaleString() + '</dd></div>' +
      '<div><dt>24h transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div>' +
      '<div><dt>Pair age</dt><dd>' + esc(t.ageHours) + ' hours</dd></div></dl>' +
      '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>' +
      (t.pairUrl ? '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a> · ' + esc(t.dex) + '</p>' : '') +
      '</article>';
  }

  function manualReviewHtml() {
    var html = '<section class="card" style="margin:14px 0"><h3 style="margin:0 0 8px">Manual BSC Contract Review</h3>' +
      '<p class="note">Paste any BSC token contract to check Alpha status, discovery feeds and live DEX pair filters.</p>' +
      '<div class="ca"><input id="manual-contract" aria-label="BSC contract address" placeholder="0x..." value="' + esc(st.contractInput) +
      '" autocomplete="off" spellcheck="false" style="min-width:0;flex:1;width:100%;background:transparent;border:0;outline:0;color:inherit;padding:8px">' +
      '<button class="btn" data-act="contract-review" ' + (st.contractReviewLoading ? "disabled" : "") + '>' +
      (st.contractReviewLoading ? "Checking…" : "Check") + '</button></div>';
    if (st.contractReviewError) html += '<p class="note" style="color:#ff9b8f;margin:10px 0 0">' + esc(st.contractReviewError) + '</p>';
    var r = st.contractReview;
    if (r) {
      html += '<div style="margin-top:12px"><div class="chips"><span class="badge ' + (r.alphaListed ? "c" : "u") + '">' +
        (r.alphaListed ? "ALPHA LISTED" : "NOT ON ALPHA LIST") + '</span><span class="badge ' + (r.eligiblePreAlpha ? "n" : "u") + '">' +
        (r.eligiblePreAlpha ? "PASSES RADAR FILTERS" : "NOT QUALIFIED") + '</span></div>';
      html += '<p class="note" style="margin-top:10px">Discovery source: ' +
        (r.discoverySources.length ? esc(r.discoverySources.join(", ")) : "Not found in current discovery feeds") + '</p>';
      if (r.bestPair) {
        var p = r.bestPair;
        html += '<dl class="meta"><div><dt>Liquidity</dt><dd>$' + Number(p.liquidityUsd).toLocaleString() + '</dd></div>' +
          '<div><dt>24h volume</dt><dd>$' + Number(p.volume24h).toLocaleString() + '</dd></div>' +
          '<div><dt>24h transactions</dt><dd>' + Number(p.txns24h).toLocaleString() + '</dd></div>' +
          '<div><dt>Pair age</dt><dd>' + (p.ageHours === null ? "Unavailable" : esc(p.ageHours) + " hours") + '</dd></div>' +
          '<div><dt>Matching BSC base pairs</dt><dd>' + Number(r.pairCount) + '</dd></div><div><dt>DEX</dt><dd>' + esc(p.dex) + '</dd></div></dl>';
        if (p.pairUrl) html += '<p class="note" style="margin-top:10px"><a class="lk" href="' + esc(p.pairUrl) +
          '" target="_blank" rel="noopener noreferrer">View best DEX pair</a></p>';
      } else html += '<p class="note" style="margin-top:10px">No matching BSC pair was found with this token as the base token.</p>';
      html += '<p class="note" style="margin-top:10px"><b>Review:</b> ' + esc(r.reasons.join("; ")) + '<br>Checked ' + fd(Date.parse(r.checkedAt)) + '</p>';
      html += '<p class="note">Discovery feed checks: ' + r.discoveryFeeds.map(function (f) {
        return esc(f.name) + ": " + (f.status === "error" ? "ERROR" : (f.found ? "FOUND" : "not found"));
      }).join(" · ") + '</p></div>';
    }
    return html + '</section>';
  }

  function reviewContract() {
    st.contractInput = $("manual-contract") ? $("manual-contract").value.trim() : st.contractInput.trim();
    st.contractReviewError = ""; st.contractReview = null;
    if (!/^0x[a-f0-9]{40}$/i.test(st.contractInput)) { st.contractReviewError = "Enter a valid BSC contract address."; draw(); return; }
    st.contractReviewLoading = true; draw();
    fetch("/api/contract-review?address=" + encodeURIComponent(st.contractInput), { cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (response) { return response.json().then(function (data) {
        if (!response.ok || !data.ok) throw new Error(data.error || "Contract review failed"); return data;
      }); })
      .then(function (data) { st.contractReview = data; })
      .catch(function (error) { st.contractReviewError = error.message; })
      .then(function () { st.contractReviewLoading = false; draw(); });
  }

  function card(t, i) {
    return '<div class="card c" tabindex="0" role="button" data-id="' + esc(t.id) +
      '" style="--d:' + Math.min(i, 12) * 40 + 'ms"><div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:17px">' + esc(t.name) + '</div><span class="sym">' + esc(t.symbol) + '</span></div></div>' +
      '<div class="chips">' + badges(t) + '</div><dl class="meta"><div><dt>Listing time (API field)</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided") + '</dd></div>' +
      '<div><dt>First seen by tracker</dt><dd>' + added(t) + '</dd></div></dl>' +
      '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' +
      esc(t.contract) + '">Copy</button></div></div>';
  }

  function filtered() {
    var q = st.term.toLowerCase();
    return st.tokens.filter(function (t) {
      return (st.tab !== "new" || t.isNew) &&
        (!q || (t.name + t.symbol + t.contract + t.network).toLowerCase().indexOf(q) > -1);
    });
  }

  function draw() {
    var nNew = st.tokens.filter(function (t) { return t.isNew; }).length;
    $("s1").textContent = st.loaded ? st.tokens.length : "\u2026";
    $("s2").textContent = st.loaded ? nNew : "\u2026";
    $("s3").textContent = st.earlyLoaded ? st.candidates.length : "N/A";
    $("n1").textContent = st.loaded ? st.tokens.length + " on Alpha" : "";
    $("n2").textContent = st.loaded ? nNew + " new" : "";
    $("rf").disabled = st.loading;
    $("rf").textContent = st.loading ? "Loading\u2026" : "Refresh";
    $("upd").textContent = st.loading && !st.loaded ? "Loading from the server\u2026" :
      st.updatedAt ? "Last updated: " + fd(Date.parse(st.updatedAt)) : "Not loaded yet";
    document.querySelectorAll(".tab").forEach(function (b) {
      b.classList.toggle("on", b.dataset.t === st.tab);
      b.setAttribute("aria-selected", b.dataset.t === st.tab ? "true" : "false");
    });

    var html = "";
    if (st.tab === "early") {
      html = '<div class="warn"><b>Unverified BSC activity signals.</b> These are DEX Screener profile-listed tokens with recent market activity, not Binance Alpha predictions or confirmed listings. Verify contracts and risks independently.</div>';
      html += manualReviewHtml();
      if (st.earlyErr && !st.earlyLoaded) {
        html += '<div class="err">Could not load candidate signals: ' + esc(st.earlyErr) +
          '<br><button class="btn" data-act="early-refresh">Try again</button></div>';
      } else if (!st.earlyLoaded) {
        html += '<div class="list"><div class="skel"></div><div class="skel"></div></div>';
      } else {
        if (st.earlyStale) html += '<div class="warn">Showing last successful candidate data. Latest refresh failed: ' + esc(st.earlyStale) + '</div>';
        var dg = st.earlyDiagnostics;
        html += '<p class="note">Source: DEX Screener + GeckoTerminal public APIs · ' + st.earlyScanned +
          ' unique BSC contracts checked · Active feeds: ' + (st.earlySources.length ? st.earlySources.join(', ') : 'none returned tokens') + ' · ' + (st.earlyUpdatedAt ? 'Updated ' + fd(Date.parse(st.earlyUpdatedAt)) : 'Not updated') +
          '. Filters: liquidity ≥ $10k, 24h volume ≥ $5k, ≥30 transactions, pair age ≤30 days.</p>';
        if (dg) {
          html += '<div class="note">Feed diagnostics: ' + dg.totalProfiles + ' total profiles · ' + dg.bscProfiles +
            ' BSC profiles · ' + dg.validBscContracts + ' valid BSC contracts · ' + dg.excludedAlphaContracts +
            ' already on Alpha · ' + dg.uniqueCandidates + ' unique candidates after exclusion.</div>';
          html += '<div class="note">' + dg.feeds.map(function (f) {
            return '<div>' + esc(f.name) + ': ' + (f.status === 'ok' ? 'OK (' + f.count + ')' : 'ERROR — ' + esc(f.error || 'unknown error')) + '</div>';
          }).join('') + '</div>';
          if (dg.market) {
            var mk = dg.market, rc = mk.rejectionCounts || {};
            html += '<div class="note"><b>Market filter:</b> ' + mk.pairsReturned + ' pairs · ' + mk.matchedBasePairs + ' base matches · ' + mk.passedMarketFilters + ' passed · ' + mk.rejectedContracts + ' rejected.</div>';
            html += '<div class="note">No pair: ' + Number(rc.noMatchingBasePair || 0) + ' · Liquidity low: ' + Number(rc.liquidityBelowMinimum || 0) + ' · Volume low: ' + Number(rc.volumeBelowMinimum || 0) + ' · Transactions low: ' + Number(rc.transactionsBelowMinimum || 0) + ' · Age missing: ' + Number(rc.pairAgeMissing || 0) + ' · Over 30 days: ' + Number(rc.pairOlderThan30Days || 0) + '.</div>';
            if (Array.isArray(mk.reviews)) html += '<div class="note"><b>Contract review:</b>' + mk.reviews.map(function (r) { return '<div>' + esc(sh(r.contract)) + ' — ' + (r.passed ? 'PASSED' : esc((r.reasons || []).join('; '))) + (r.bestPair ? ' · $' + Number(r.bestPair.liquidityUsd).toLocaleString() + ' liquidity · $' + Number(r.bestPair.volume24h).toLocaleString() + ' volume · ' + Number(r.bestPair.txns24h).toLocaleString() + ' txns' : '') + '</div>'; }).join('') + '</div>';
          }
        }
        var candidates = st.candidates.filter(function (t) {
          return !st.term || (t.name + t.symbol + t.contract).toLowerCase().indexOf(st.term.toLowerCase()) > -1;
        });
        html += candidates.length ? '<div class="list">' + candidates.map(function (t) { return earlyCard(t, false); }).join("") + '</div>' :
          '<div class="empty">No BSC candidates currently pass these filters.</div>';
        var watch = st.watchlist.filter(function (t) {
          return !st.term || (t.name + t.symbol + t.contract).toLowerCase().indexOf(st.term.toLowerCase()) > -1;
        });
        if (watch.length) html += '<h3>Watchlist · Liquidity below $10k only</h3><p class="note">These tokens pass volume, transaction and pair-age checks, but fail the liquidity threshold. They are not qualified signals and are excluded from Wallet Activity scans.</p><div class="list">' +
          watch.map(function (t) { return earlyCard(t, true); }).join("") + '</div>';
      }

    } else if (st.tab === "wallet") {
      html = '<div class="warn">Public BSC token transfer logs only. This does not reveal Binance Wallet views or identify users. Unique recipients are counted within the recent scanned block window.</div>';
      if (st.walletErr && !st.walletLoaded) html += '<div class="err">' + esc(st.walletErr) + '</div>';
      else if (!st.walletLoaded) html += '<div class="list"><div class="skel"></div></div>';
      else {
        html += '<p class="note">Scanned BSC blocks ' + st.walletFrom + '–' + st.walletTo +
          '. Radar tokens available: ' + Number(st.walletAvailable || st.walletResults.length) +
          ' · scanned: ' + Number(st.walletScanned || st.walletResults.length) + ' (top 20 by 24h volume).</p>';
        if (st.walletResults.length) {
          html += '<div class="list">' + st.walletResults.map(function(t) {
            var cardHtml = '<article class="card"><div class="nm">' + esc(t.name) + ' <span class="sym">' + esc(t.symbol) + '</span></div>';
            cardHtml += '<div class="chips"><span class="net">BSC</span><span class="badge u">ON-CHAIN SIGNAL</span>' +
              (t.radarStatus === "watchlist" ? '<span class="badge">LOW-LIQUIDITY WATCHLIST</span>' : '<span class="badge n">RADAR QUALIFIED</span>') + '</div>';
            var level = String(t.activityLevel || "low").toUpperCase();
            cardHtml += '<div class="chips"><span class="badge ' + (level === "HIGH" ? "n" : "u") + '">' + level + ' ACTIVITY</span>' +
              '<span class="badge">HEURISTIC SCORE ' + Number(t.activityScore || 0) + '/100</span></div>';
            cardHtml += '<dl class="meta"><div><dt>Transfer events</dt><dd>' + Number(t.transferEvents).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Unique recipients</dt><dd>' + Number(t.uniqueRecipients).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Repeat recipients</dt><dd>' + Number(t.repeatRecipients || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Top recipient share</dt><dd>' + Number(t.topRecipientSharePct || 0).toLocaleString() + '%</dd></div>';
            cardHtml += '<div><dt>Large transfers</dt><dd>' + (t.largeTransferEvents === null ? "N/A" : Number(t.largeTransferEvents || 0).toLocaleString()) + '</dd></div>';
            cardHtml += '<div><dt>24h DEX volume</dt><dd>$' + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>$' + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.volume24h).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>Liquidity</dt><dd>
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})(); + Number(t.liquidityUsd || 0).toLocaleString() + '</dd></div>';
            cardHtml += '<div><dt>24h DEX transactions</dt><dd>' + Number(t.txns24h || 0).toLocaleString() + '</dd></div></dl>';
            cardHtml += '<p class="note">Activity score is a simple on-chain heuristic, not proof of new investors, net accumulation or a Binance Alpha listing.</p>';
            cardHtml += '<div class="ca"><span class="mono">' + esc(sh(t.contract)) + '</span><button class="btn g" data-copy="' + esc(t.contract) + '">Copy</button></div>';
            if (t.contractChecks) {
              var cc = t.contractChecks;
              cardHtml += '<div class="note">Read-only contract checks (not an audit): bytecode ' + (cc.bytecodePresent ? 'present' : 'not confirmed') +
                ' · owner(): ' + esc(cc.ownerStatus) + ' · proxy: ' + (cc.proxyDetected ? 'implementation slot detected' : 'not detected / unknown') +
                (cc.decimals !== null ? ' · decimals: ' + Number(cc.decimals) : '') +
                (cc.totalSupplyRaw ? ' · raw totalSupply: ' + esc(cc.totalSupplyRaw) : '') + '</div>';
              if (cc.ownerAddress) cardHtml += '<div class="note">owner(): <span class="mono">' + esc(cc.ownerAddress) + '</span></div>';
              if (cc.proxyImplementation) cardHtml += '<div class="note">Proxy implementation: <span class="mono">' + esc(cc.proxyImplementation) + '</span></div>';
            }
            if (t.pairUrl) cardHtml += '<p class="note"><a class="lk" href="' + esc(t.pairUrl) + '" target="_blank" rel="noopener noreferrer">View DEX pair</a></p>';
            return cardHtml + '</article>';
          }).join("") + '</div>';
        } else html += '<div class="empty">No transfer activity found in the scanned window.</div>';
      }
    } else if (!st.loaded) {
      html = st.err ? '<div class="err"><b>Could not load Alpha tokens.</b><br>' + esc(st.err) +
        '<br><button class="btn" style="margin-top:10px" data-act="refresh">Try again</button></div>' :
        '<div class="list"><div class="skel"></div><div class="skel"></div><div class="skel"></div></div>';
    } else {
      if (st.err) html += '<div class="err">Refresh failed: ' + esc(st.err) + ' Showing data from the last successful update.</div>';
      if (st.stale) html += '<div class="warn">Binance could not be reached just now (' + esc(st.stale) + '). Showing the last data this server received.</div>';
      if (st.tab === "new") html += '<p class="note">Tokens first seen by this tracker after ' +
        (st.baselineAt ? fd(Date.parse(st.baselineAt)) : "its first check") +
        ', within the last 7 days. This is when this site noticed them, not an official listing date.</p>';
      else html += '<p class="note">Tokens currently returned by Binance’s Alpha token list.</p>';
      var list = filtered(), shown = list.slice(0, st.limit);
      if (!list.length) {
        html += '<div class="empty">' + (st.tab === "new" ?
          (st.firstRun ? "Tracking just started, so every token counts as already listed. New tokens will appear here after a later refresh finds them." :
            "No new tokens have been detected in the last 7 days.") : "No tokens match your search.") + "</div>";
      } else {
        html += '<div class="list">' + shown.map(card).join("") + "</div>" +
          (list.length > shown.length ? '<button class="btn g more" data-act="more">Show more (' +
            (list.length - shown.length) + " left)</button>" : "");
      }
    }
    $("out").innerHTML = html;
  }

  function load() {
    if (st.loading) return;
    st.loading = true; st.err = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/alpha", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable server response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.tokens) throw new Error(j.error || "Request failed");
        st.tokens = j.tokens; st.updatedAt = j.updatedAt; st.baselineAt = j.baselineAt;
        st.firstRun = !!j.firstRun; st.stale = j.stale ? (j.error || "unknown error") : ""; st.loaded = true;
      })
      .catch(function (e) {
        st.err = e.name === "AbortError" ? "The request timed out." :
          e instanceof TypeError ? "Cannot reach /api/alpha. Start the included server.js; opening index.html as a file will not work." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.loading = false; draw(); });
  }

  function loadWallet() {
    if (st.walletLoading) return;
    st.walletLoading = true; st.walletErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 20000);
    fetch("/api/wallet-activity", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { ok: false, error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!j.ok || !Array.isArray(j.results)) throw new Error(j.error || "Wallet activity unavailable");
        st.walletResults = j.results; st.walletFrom = j.fromBlock || 0; st.walletTo = j.toBlock || 0;
        st.walletAvailable = j.radarTokensAvailable || j.results.length;
        st.walletScanned = j.radarTokensScanned || j.scanned || j.results.length;
        st.walletLoaded = true;
      })
      .catch(function (e) {
        st.walletErr = e.name === "AbortError" ? "Transfer scan timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.walletLoading = false; draw(); });
  }

  function loadEarly() {
    if (st.earlyLoading) return;
    st.earlyLoading = true; st.earlyErr = ""; draw();
    var ctl = new AbortController(), timeout = setTimeout(function () { ctl.abort(); }, 15000);
    fetch("/api/early", { signal: ctl.signal, cache: "no-store", headers: { Accept: "application/json" } })
      .then(function (r) {
        return r.json().catch(function () { return { error: "Unreadable response (HTTP " + r.status + ")" }; });
      })
      .then(function (j) {
        if (!Array.isArray(j.candidates)) throw new Error(j.error || "Candidate feed unavailable");
        st.candidates = j.candidates; st.watchlist = Array.isArray(j.watchlist) ? j.watchlist : []; st.earlyScanned = j.scanned || 0; st.earlySources = Array.isArray(j.sources) ? j.sources : []; st.earlyDiagnostics = j.diagnostics || null;
        st.earlyUpdatedAt = j.updatedAt || null; st.earlyStale = j.stale ? (j.error || "unknown error") : "";
        st.earlyLoaded = true;
      })
      .catch(function (e) {
        st.earlyErr = e.name === "AbortError" ? "The candidate request timed out." : e.message;
      })
      .then(function () { clearTimeout(timeout); st.earlyLoading = false; draw(); });
  }

  function toast(message) {
    var el = document.createElement("div");
    el.textContent = message;
    el.style.cssText = "position:fixed;left:50%;bottom:calc(30px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);background:#f0b90b;color:#000;padding:8px 14px;border-radius:99px;font-weight:700;z-index:60";
    document.body.appendChild(el);
    setTimeout(function () { el.remove(); }, 1300);
  }
  function copy(value) {
    try {
      navigator.clipboard.writeText(value).then(function () { toast("Contract copied"); },
        function () { toast("Copy blocked. Select the address instead"); });
    } catch (e) { toast("Copy not supported here"); }
  }

  function openT(id) {
    var t = st.tokens.filter(function (x) { return x.id === id; })[0];
    if (!t) return;
    $("panel").innerHTML = '<div class="row">' + av(t) +
      '<div class="grow"><div class="nm" style="font-size:19px">' + esc(t.name) + ' <small>' + esc(t.symbol) +
      '</small></div><div class="chips" style="margin-top:6px">' + badges(t) +
      '</div></div><button class="btn g" data-x="1">Close</button></div>' +
      '<div class="ca"><span class="mono">' + esc(t.contract) + '</span><button class="btn" data-copy="' +
      esc(t.contract) + '">Copy</button></div>' +
      '<dl class="dl"><div><dt>Network</dt><dd>' + esc(t.network) + (t.chainId ? " (chain ID " + esc(t.chainId) + ")" : "") +
      '</dd></div><div><dt>Alpha ID</dt><dd>' + esc(t.id) + '</dd></div>' +
      '<div><dt>Listing time (API field "listingTime")</dt><dd class="y">' +
      (t.listingTime ? fd(t.listingTime) : "Not provided by the API") + '</dd></div>' +
      '<div><dt>First seen by this tracker</dt><dd>' + added(t) + '</dd></div>' +
      '<div><dt>Announcement link</dt><dd>Not provided by the Alpha API</dd></div></dl>' +
      '<p class="foot" style="margin:0">Data from Binance’s public Alpha API. Not financial advice.</p>';
    $("sheet").hidden = false; document.body.style.overflow = "hidden"; $("panel").scrollTop = 0;
  }
  function closeT() { $("sheet").hidden = true; document.body.style.overflow = ""; }

  document.addEventListener("click", function (e) {
    var c = e.target.closest("[data-copy],[data-x],[data-t],[data-act],#rf,.card");
    if (!c) return;
    if (c.dataset.copy) { e.stopPropagation(); copy(c.dataset.copy); }
    else if (c.dataset.x) closeT();
    else if (c.dataset.t) {
      st.tab = c.dataset.t; st.limit = 60;
      history.replaceState(null, "", "#" + st.tab); draw();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    } else if (c.dataset.act === "contract-review") reviewContract();
    else if (c.dataset.act === "early-refresh") loadEarly();
    else if (c.dataset.act === "more") { st.limit += 60; draw(); }
    else if (c.dataset.act === "refresh" || c.id === "rf") load();
    else if (c.dataset.id) openT(c.dataset.id);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") closeT();
    else if (e.key === "Enter" && e.target.id === "q" && /^0x[a-f0-9]{40}$/i.test(e.target.value.trim())) {
      e.preventDefault();
      st.contractInput = e.target.value.trim();
      st.tab = "early";
      st.contractReview = null;
      st.contractReviewError = "";
      history.replaceState(null, "", "#early");
      draw();
      loadEarly();
      reviewContract();
    }
    else if (e.key === "Enter" && e.target.id === "manual-contract") { e.preventDefault(); reviewContract(); }
    else if (e.key === "Enter" && e.target.classList.contains("card")) e.target.click();
  });
  document.addEventListener("error", function (e) {
    var img = e.target;
    if (img && img.tagName === "IMG" && img.dataset.fb) img.parentNode.textContent = img.dataset.fb;
  }, true);
  $("q").addEventListener("input", function (e) { st.term = e.target.value.trim(); st.limit = 60; draw(); });

  var initialTab = location.hash.slice(1);
  if (initialTab === "new" || initialTab === "early" || initialTab === "wallet") st.tab = initialTab;
  draw();
  load();
  if (st.tab === "early") loadEarly();
  if (st.tab === "wallet") loadWallet();
  setInterval(function () {
    if (!document.hidden) {
      load();
      if (st.tab === "early") loadEarly();
      if (st.tab === "wallet") loadWallet();
    }
  }, REFRESH_MS);
})();
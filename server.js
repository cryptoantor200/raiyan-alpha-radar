// Raiyan Alpha Radar: server-side route for the Binance Alpha token list.
// Run with: node server.js   (Node 18+, no dependencies, no API key needed)
const http = require("http"), fs = require("fs"), path = require("path");
const { scanWalletActivity } = require("./wallet-activity");
const { scanAlphaProxyFlows } = require("./alpha-flow");
const { scanOwnerExchangeFlows } = require("./owner-exchange-flow");
const { scanTokenProxyHistory } = require("./token-proxy-history");
const { createAlphaArrivalMonitor } = require("./alpha-arrival-monitor");
const { createAlphaArrivalStream } = require("./alpha-arrival-stream");
const alphaArrivalMonitor = createAlphaArrivalMonitor();
const alphaArrivalStream = createAlphaArrivalStream({ monitor: alphaArrivalMonitor });
const PORT = process.env.PORT || 3000;
const SRC = "https://www.binance.com/bapi/defi/v1/public/wallet-direct/buw/wallet/cex/alpha/all/token/list";
const TTL = 60 * 1000;
const EARLY_TTL = 5 * 60 * 1000;
const WALLET_TTL = 5 * 60 * 1000;
const WEEK = 7 * 24 * 3600 * 1000;
const DATA_DIR = process.env.RADAR_DATA_DIR || path.join(__dirname, "data");
const SEEN = path.join(DATA_DIR, "seen.json");
const DEX_PROFILES = "https://api.dexscreener.com/token-profiles/latest/v1";
let cache = null, inflight = null, earlyCache = null, earlyInflight = null, walletCache = null, walletInflight = null, alphaFlowCache = null, alphaFlowInflight = null, ownerFlowCache = null, ownerFlowInflight = null, seenState = null;

const loadSeen = () => {
  if (seenState) return seenState;
  try {
    const s = JSON.parse(fs.readFileSync(SEEN, "utf8"));
    if (s && s.tokens && typeof s.tokens === "object" && Number.isFinite(s.baselineAt)) seenState = s;
  } catch (e) {}
  return seenState;
};
const saveSeen = s => {
  try {
    fs.mkdirSync(path.dirname(SEEN), { recursive: true });
    const tmp = SEEN + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(s));
    fs.renameSync(tmp, SEEN);
    seenState = s;
  } catch (e) { console.error("seen.json write failed:", e.message); }
};

async function fetchAlpha() {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
  try {
    const r = await fetch(SRC, { signal: ctl.signal, headers: { Accept: "application/json", "User-Agent": "raiyan-alpha-radar/1.0" } });
    if (!r.ok) throw new Error("Binance responded with HTTP " + r.status + (r.status === 451 || r.status === 403 ? " (this server's region or IP may be blocked)" : ""));
    const j = await r.json();
    if (j.code !== "000000" || !Array.isArray(j.data)) throw new Error("Unexpected Binance response (code " + j.code + ")");
    return j.data;
  } catch (e) {
    throw new Error(e.name === "AbortError" ? "Binance did not respond within 10 seconds" : e.message);
  } finally { clearTimeout(t); }
}

// Keep only documented fields. "New" = first seen by THIS tracker after its baseline, within 7 days.
function normalize(raw, now) {
  let seen = loadSeen(); const firstRun = !seen;
  if (firstRun) seen = { baselineAt: now, tokens: {} };
  const tokens = [];
  for (const t of raw) {
    if (!t || !t.alphaId || !t.contractAddress || t.offline === true) continue;
    const id = String(t.alphaId);
    if (!(id in seen.tokens)) seen.tokens[id] = now;
    const fs_ = seen.tokens[id], tracked = fs_ > seen.baselineAt;
    tokens.push({
      id, name: String(t.name || ""), symbol: String(t.symbol || ""),
      icon: typeof t.iconUrl === "string" && t.iconUrl.startsWith("https://") ? t.iconUrl : null,
      contract: String(t.contractAddress), network: String(t.chainName || "Unknown"), chainId: String(t.chainId || ""),
      listingTime: Number.isFinite(t.listingTime) ? t.listingTime : null,
      firstSeen: fs_, tracked, isNew: tracked && now - fs_ < WEEK
    });
  }
  saveSeen(seen);
  return { tokens, baselineAt: seen.baselineAt, firstRun };
}

// Short-lived upstream cache + request coalescing. This prevents refreshes,
// dashboard polling and manual reviews from multiplying provider requests.
const UPSTREAM_TTL = 90 * 1000;
const upstreamCache = new Map();
const upstreamInflight = new Map();

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
function retryDelay(response, attempt) {
  const header = response && response.headers && response.headers.get("retry-after");
  const seconds = header ? Number(header) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(5000, seconds * 1000);
  return Math.min(2500, 700 * Math.pow(2, attempt));
}
async function fetchJsonUncached(url, timeoutMs) {
  let attempt = 0;
  while (true) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), timeoutMs || 10000);
    try {
      const r = await fetch(url, { signal: ctl.signal, headers: { Accept: "application/json", "User-Agent": "raiyan-alpha-radar/1.0" } });
      if (r.status === 429 && attempt < 1) {
        const delay = retryDelay(r, attempt++);
        clearTimeout(timer);
        await wait(delay);
        continue;
      }
      if (!r.ok) {
        const error = new Error("Upstream HTTP " + r.status);
        error.status = r.status;
        const retryAfter = r.headers && r.headers.get("retry-after");
        if (retryAfter) error.retryAfter = retryAfter;
        throw error;
      }
      return await r.json();
    } catch (e) {
      if (e.name === "AbortError") throw new Error("Data source timed out");
      throw e;
    } finally { clearTimeout(timer); }
  }
}
function fetchJson(url, timeoutMs) {
  const cached = upstreamCache.get(url);
  if (cached && Date.now() - cached.at < UPSTREAM_TTL) return Promise.resolve(cached.payload);
  if (upstreamInflight.has(url)) return upstreamInflight.get(url);
  const request = fetchJsonUncached(url, timeoutMs).then(payload => {
    upstreamCache.set(url, { at: Date.now(), payload });
    // Bound memory for arbitrary contract-review URLs.
    if (upstreamCache.size > 250) {
      const oldest = upstreamCache.keys().next().value;
      upstreamCache.delete(oldest);
    }
    return payload;
  }).finally(() => upstreamInflight.delete(url));
  upstreamInflight.set(url, request);
  return request;
}

// Convert GeckoTerminal BSC pool discovery into the same address-based candidate shape.
function geckoPoolProfiles(payload) {
  if (!payload || !Array.isArray(payload.data)) throw new Error("Unexpected GeckoTerminal response");
  const included = new Map((Array.isArray(payload.included) ? payload.included : [])
    .filter(item => item && item.type === "token" && item.attributes && item.attributes.address)
    .map(item => [String(item.id), item.attributes]));
  return payload.data.map(pool => {
    const rel = pool && pool.relationships && pool.relationships.base_token && pool.relationships.base_token.data;
    const token = rel && included.get(String(rel.id));
    const address = token && token.address ? String(token.address) :
      rel && rel.id ? String(rel.id).replace(/^bsc_/i, "") : "";
    if (!/^0x[a-f0-9]{40}$/i.test(address)) return null;
    const attrs = pool.attributes || {};
    const poolAddress = String(attrs.address || String(pool.id || "").replace(/^bsc_/i, ""));
    return {
      chainId: "bsc", tokenAddress: address,
      description: String(token && token.name || "GeckoTerminal BSC token") +
        (token && token.symbol ? " (" + token.symbol + ")" : ""),
      url: /^0x[a-f0-9]{40}$/i.test(poolAddress)
        ? "https://www.geckoterminal.com/bsc/pools/" + poolAddress : null
    };
  }).filter(Boolean);
}

function discoveryFeeds() {
  return [
    [DEX_PROFILES, "profiles"],
    ["https://api.dexscreener.com/token-boosts/latest/v1", "latest boosts"],
    ["https://api.dexscreener.com/token-boosts/top/v1", "top boosts"],
    ["https://api.dexscreener.com/community-takeovers/latest/v1", "community takeovers"],
    ["https://api.geckoterminal.com/api/v2/networks/bsc/new_pools?include=base_token&page=1", "GeckoTerminal new pools", geckoPoolProfiles],
    ["https://api.geckoterminal.com/api/v2/networks/bsc/trending_pools?include=base_token&page=1&duration=24h", "GeckoTerminal trending pools", geckoPoolProfiles]
  ];
}

// DEX candidates are activity signals only, never predictions of a Binance listing.
async function fetchEarly() {
  // Fail closed: never label a token as a pre-Alpha candidate if the current
  // Binance Alpha list could not be loaded and checked successfully.
  const alphaPayload = await getAlpha();
  if (!alphaPayload || !Array.isArray(alphaPayload.tokens)) throw new Error("Binance Alpha list unavailable; candidate scan paused for safety");
  const alpha = new Set(alphaPayload.tokens.map(t => String(t.contract).toLowerCase()));
  // Combine DEX Screener feeds with GeckoTerminal BSC pool discovery.
  // Every source only discovers addresses; DEX Screener pair data still decides eligibility.
  const feeds = discoveryFeeds();
  // Query providers sequentially: four DEX Screener endpoints in parallel
  // can trigger shared-IP rate limits. Cached/in-flight requests are reused.
  const feedResults = [];
  for (const [url, label, parser] of feeds) {
    try {
      const payload = await fetchJson(url, 10000);
      const data = parser ? parser(payload) : payload;
      if (!Array.isArray(data)) throw new Error("Unexpected response");
      const count = Array.isArray(payload) ? payload.length :
        payload && Array.isArray(payload.data) ? payload.data.length : data.length;
      feedResults.push({ label, ok: true, count, data });
    } catch (error) {
      console.warn("Discovery " + label + " feed unavailable:", error.message);
      feedResults.push({ label, ok: false, count: 0, error: error.message, data: [] });
    }
  }
  if (feedResults.every(feed => !feed.ok)) {
    throw new Error("All discovery feeds failed: " +
      feedResults.map(feed => feed.label + ": " + feed.error).join("; "));
  }
  const discovered = feedResults.flatMap(feed => feed.data);
  const bscProfiles = discovered.filter(p => p && String(p.chainId).toLowerCase() === "bsc");
  const validBsc = bscProfiles.filter(p => typeof p.tokenAddress === "string" && /^0x[a-f0-9]{40}$/i.test(p.tokenAddress));
  const candidates = validBsc.filter(p => !alpha.has(p.tokenAddress.toLowerCase()));
  const unique = Array.from(new Map(candidates.map(p => [p.tokenAddress.toLowerCase(), p])).values()).slice(0, 30);
  const sources = feedResults.filter(feed => feed.ok && feed.count > 0).map(feed => feed.label);
  const diagnostics = {
    feeds: feedResults.map(feed => ({ name: feed.label, status: feed.ok ? "ok" : "error", count: feed.count, error: feed.error || null })),
    totalProfiles: discovered.length,
    bscProfiles: bscProfiles.length,
    validBscContracts: validBsc.length,
    excludedAlphaContracts: validBsc.length - candidates.length,
    uniqueCandidates: unique.length
  };
  if (!unique.length) return { candidates: [], scanned: 0, sources, diagnostics };

  const addresses = unique.map(p => p.tokenAddress).join(",");
  const pairs = await fetchJson("https://api.dexscreener.com/tokens/v1/bsc/" + addresses, 12000);
  if (!Array.isArray(pairs)) throw new Error("Unexpected DEX Screener market response");
  const byAddress = new Map(unique.map(p => [p.tokenAddress.toLowerCase(), p]));
  const now = Date.now(), found = [], watchlist = new Map();
  const reviews = new Map(unique.map(p => [p.tokenAddress.toLowerCase(), {
    contract: p.tokenAddress,
    profile: String(p.description || p.tokenAddress.slice(0, 10)),
    matchingPairs: 0,
    bestPair: null,
    passed: false,
    reasons: []
  }]));
  const rejectionCounts = {
    noMatchingBasePair: 0,
    liquidityBelowMinimum: 0,
    volumeBelowMinimum: 0,
    transactionsBelowMinimum: 0,
    pairAgeMissing: 0,
    pairOlderThan30Days: 0
  };
  let matchedBasePairs = 0;
  for (const pair of pairs) {
    if (!pair || String(pair.chainId).toLowerCase() !== "bsc") continue;
    const base = pair.baseToken || {};
    const baseAddr = String(base.address || "").toLowerCase();
    const addr = byAddress.has(baseAddr) ? baseAddr : "";
    // Only accept a candidate when it is the base token; DEX Screener's
    // priceUsd is the BASE token price, not the quote token price.
    if (!addr || alpha.has(addr)) continue;
    matchedBasePairs++;
    const review = reviews.get(addr);
    review.matchingPairs++;
    const liquidity = Number(pair.liquidity && pair.liquidity.usd || 0);
    const volume = Number(pair.volume && pair.volume.h24 || 0);
    const tx = pair.txns && pair.txns.h24 || {};
    const txns = Number(tx.buys || 0) + Number(tx.sells || 0);
    const created = Number(pair.pairCreatedAt || 0);
    const ageHours = created ? (now - created) / 3600000 : null;
    const reasons = [];
    if (liquidity < 10000) reasons.push("Liquidity below $10k");
    if (volume < 5000) reasons.push("24h volume below $5k");
    if (txns < 30) reasons.push("24h transactions below 30");
    if (ageHours === null || !Number.isFinite(ageHours)) reasons.push("Pair age unavailable");
    else if (ageHours < 0 || ageHours > 30 * 24) reasons.push("Pair older than 30 days");
    const candidate = {
      name: String(base.name || review.profile || "Unknown token"),
      symbol: String(base.symbol || ""),
      contract: byAddress.get(addr).tokenAddress,
      icon: typeof byAddress.get(addr).icon === "string" && byAddress.get(addr).icon.startsWith("https://") ? byAddress.get(addr).icon : null,
      priceUsd: pair.priceUsd ? String(pair.priceUsd) : null,
      liquidityUsd: Math.round(liquidity),
      volume24h: Math.round(volume),
      txns24h: txns,
      ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
      dex: String(pair.dexId || "BSC DEX"),
      pairUrl: typeof pair.url === "string" && pair.url.startsWith("https://") ? pair.url : null,
      profileUrl: typeof byAddress.get(addr).url === "string" && byAddress.get(addr).url.startsWith("https://") ? byAddress.get(addr).url : null
    };
    if (!review.bestPair || candidate.volume24h > review.bestPair.volume24h) {
      review.bestPair = {
        liquidityUsd: candidate.liquidityUsd,
        volume24h: candidate.volume24h,
        txns24h: candidate.txns24h,
        ageHours: candidate.ageHours,
        reasons
      };
    }
    if (reasons.length) {
      // Separate watchlist only when liquidity is the sole failed rule.
      if (reasons.length === 1 && reasons[0] === "Liquidity below $10k") {
        const previousWatch = watchlist.get(addr);
        if (!previousWatch || candidate.volume24h > previousWatch.volume24h) watchlist.set(addr, candidate);
      }
      continue;
    }
    review.passed = true;
    watchlist.delete(addr);
    const previous = found.findIndex(x => x.contract.toLowerCase() === addr);
    if (previous === -1) found.push(candidate);
    else if (candidate.volume24h > found[previous].volume24h) found[previous] = candidate;
  }
  for (const review of reviews.values()) {
    if (!review.matchingPairs) {
      rejectionCounts.noMatchingBasePair++;
      review.reasons = ["No matching BSC pair with this token as the base token"];
      continue;
    }
    if (review.passed) {
      review.reasons = [];
      continue;
    }
    review.reasons = review.bestPair ? review.bestPair.reasons : ["No eligible pair"];
    for (const reason of review.reasons) {
      if (reason === "Liquidity below $10k") rejectionCounts.liquidityBelowMinimum++;
      else if (reason === "24h volume below $5k") rejectionCounts.volumeBelowMinimum++;
      else if (reason === "24h transactions below 30") rejectionCounts.transactionsBelowMinimum++;
      else if (reason === "Pair age unavailable") rejectionCounts.pairAgeMissing++;
      else if (reason === "Pair older than 30 days") rejectionCounts.pairOlderThan30Days++;
    }
  }
  found.sort((a, b) => b.volume24h - a.volume24h);
  diagnostics.market = {
    pairsReturned: pairs.length,
    matchedBasePairs,
    passedMarketFilters: found.length,
    rejectedContracts: Array.from(reviews.values()).filter(r => !r.passed).length,
    rejectionCounts,
    reviews: Array.from(reviews.values()),
    watchlistSignals: Array.from(watchlist.values()).filter(item => {
      const review = reviews.get(item.contract.toLowerCase());
      return review && !review.passed;
    }).length
  };
  const watchlistCandidates = Array.from(watchlist.values())
    .filter(item => !reviews.get(item.contract.toLowerCase()).passed)
    .sort((a, b) => b.volume24h - a.volume24h);
  return { candidates: found.slice(0, 30), watchlist: watchlistCandidates.slice(0, 30), scanned: unique.length, sources, diagnostics };
}


async function reviewBscContract(address) {
  const alphaPayload = await getAlpha();
  if (!alphaPayload || !Array.isArray(alphaPayload.tokens)) {
    throw new Error("Binance Alpha list unavailable; contract review paused so Alpha status is not guessed");
  }
  const lower = address.toLowerCase();
  const alphaListed = alphaPayload.tokens.some(token => String(token.contract).toLowerCase() === lower);
  const feeds = [];
  for (const [url, label, parser] of discoveryFeeds()) {
    try {
      const payload = await fetchJson(url, 10000);
      const data = parser ? parser(payload) : payload;
      if (!Array.isArray(data)) throw new Error("Unexpected response");
      const found = data.some(item => item && String(item.chainId).toLowerCase() === "bsc" &&
        String(item.tokenAddress || "").toLowerCase() === lower);
      feeds.push({ name: label, status: "ok", found });
    } catch (error) {
      feeds.push({ name: label, status: "error", found: false, error: error.message });
    }
  }
  const pairs = await fetchJson("https://api.dexscreener.com/tokens/v1/bsc/" + address, 12000);
  if (!Array.isArray(pairs)) throw new Error("Unexpected DEX Screener market response");
  const now = Date.now();
  const pairReviews = pairs.filter(pair => pair && String(pair.chainId).toLowerCase() === "bsc" &&
    String(pair.baseToken && pair.baseToken.address || "").toLowerCase() === lower).map(pair => {
    const liquidityUsd = Number(pair.liquidity && pair.liquidity.usd || 0);
    const volume24h = Number(pair.volume && pair.volume.h24 || 0);
    const tx = pair.txns && pair.txns.h24 || {};
    const txns24h = Number(tx.buys || 0) + Number(tx.sells || 0);
    const created = Number(pair.pairCreatedAt || 0);
    const ageHours = created ? (now - created) / 3600000 : null;
    const reasons = [];
    if (liquidityUsd < 10000) reasons.push("Liquidity below $10k");
    if (volume24h < 5000) reasons.push("24h volume below $5k");
    if (txns24h < 30) reasons.push("24h transactions below 30");
    if (ageHours === null || !Number.isFinite(ageHours)) reasons.push("Pair age unavailable");
    else if (ageHours < 0 || ageHours > 30 * 24) reasons.push("Pair older than 30 days");
    return {
      name: String(pair.baseToken && pair.baseToken.name || "Unknown token"),
      symbol: String(pair.baseToken && pair.baseToken.symbol || ""),
      liquidityUsd: Math.round(liquidityUsd),
      volume24h: Math.round(volume24h),
      txns24h,
      ageHours: ageHours === null ? null : Math.round(ageHours * 10) / 10,
      dex: String(pair.dexId || "BSC DEX"),
      pairUrl: typeof pair.url === "string" && pair.url.startsWith("https://") ? pair.url : null,
      passed: reasons.length === 0,
      reasons
    };
  });
  pairReviews.sort((a, b) => Number(b.passed) - Number(a.passed) || b.volume24h - a.volume24h);
  const bestPair = pairReviews[0] || null;
  const discoverySources = feeds.filter(feed => feed.status === "ok" && feed.found).map(feed => feed.name);
  const reasons = bestPair ? bestPair.reasons.slice() : ["No matching BSC pair with this token as the base token"];
  if (alphaListed) reasons.unshift("Already listed on Binance Alpha");
  return {
    ok: true,
    contract: address,
    checkedAt: new Date(now).toISOString(),
    alphaListed,
    discoverySources,
    discoveryFeeds: feeds,
    pairCount: pairReviews.length,
    bestPair,
    passedMarketFilters: !!bestPair && bestPair.passed,
    eligiblePreAlpha: !!bestPair && bestPair.passed && !alphaListed,
    reasons
  };
}

function getEarly() {
  if (earlyCache && Date.now() - earlyCache.at < EARLY_TTL) return Promise.resolve(earlyCache.payload);
  if (!earlyInflight) earlyInflight = (async () => {
    try {
      const data = await fetchEarly(), now = Date.now();
      earlyCache = { at: now, payload: { ok: true, source: "DEX Screener + GeckoTerminal public APIs", updatedAt: new Date(now).toISOString(), scanned: data.scanned, sources: data.sources || [], diagnostics: data.diagnostics || null, count: data.candidates.length, candidates: data.candidates, watchlist: data.watchlist || [] } };
      return earlyCache.payload;
    } finally { earlyInflight = null; }
  })();
  return earlyInflight;
}

function getWalletActivity() {
  if (walletCache && Date.now() - walletCache.at < WALLET_TTL) return Promise.resolve(walletCache.payload);
  if (!walletInflight) walletInflight = (async () => {
    try {
      const early = await getEarly();
      if (!early || !Array.isArray(early.candidates)) throw new Error("Early Detection candidates unavailable");
      // Scan both qualified signals and the separate low-liquidity watchlist.
      // Keep the scan bounded and prioritize higher-volume tokens.
      const combined = early.candidates.map(item => ({ ...item, radarStatus: "qualified" }))
        .concat((Array.isArray(early.watchlist) ? early.watchlist : [])
          .map(item => ({ ...item, radarStatus: "watchlist" })));
      const unique = Array.from(new Map(combined.map(item => [String(item.contract || "").toLowerCase(), item])).values())
        .sort((a, b) => Number(b.volume24h || 0) - Number(a.volume24h || 0))
        .slice(0, 20);
      const data = await scanWalletActivity(unique, { maxTokens: 20 });
      data.radarTokensAvailable = combined.length;
      data.radarTokensScanned = unique.length;
      walletCache = { at: Date.now(), payload: data };
      return data;
    } finally { walletInflight = null; }
  })();
  return walletInflight;
}

function getAlphaFlows() {
  if (alphaFlowCache && Date.now() - alphaFlowCache.at < 60 * 1000) return Promise.resolve(alphaFlowCache.payload);
  if (!alphaFlowInflight) alphaFlowInflight = (async () => {
    try {
      const data = await scanAlphaProxyFlows({ windowBlocks: 1200 });
      let alphaListAvailable = false;
      try {
        const alpha = await getAlpha();
        if (alpha && Array.isArray(alpha.tokens)) {
          alphaListAvailable = true;
          const bscTokens = new Map(alpha.tokens
            .filter(token => /bsc|bnb smart chain/i.test(String(token.network || "")) || String(token.chainId) === "56")
            .map(token => [String(token.contract || "").toLowerCase(), token]));
          data.flows = data.flows.map(flow => {
            const match = bscTokens.get(flow.contract.toLowerCase());
            return {
              ...flow,
              name: match ? match.name : null,
              alphaListed: !!match,
              alphaId: match ? match.id : null
            };
          });
        }
      } catch (error) {
        console.warn("Alpha list matching unavailable for proxy flows:", error.message);
      }
      data.alphaListAvailable = alphaListAvailable;
      alphaFlowCache = { at: Date.now(), payload: data };
      return data;
    } finally { alphaFlowInflight = null; }
  })();
  return alphaFlowInflight;
}

function getOwnerExchangeFlows() {
  if (ownerFlowCache && Date.now() - ownerFlowCache.at < 2 * 60 * 1000) return Promise.resolve(ownerFlowCache.payload);
  if (!ownerFlowInflight) ownerFlowInflight = (async () => {
    try {
      const [earlyResult, alphaResult] = await Promise.allSettled([getEarly(), getAlpha()]);
      const early = earlyResult.status === "fulfilled" ? earlyResult.value : null;
      const alpha = alphaResult.status === "fulfilled" ? alphaResult.value : null;
      const earlyTokens = early && Array.isArray(early.candidates) ? early.candidates.map(item => ({ ...item, radarStatus: "qualified", radarSource: "Early Detection", alphaListed: false })) : [];
      const watchTokens = early && Array.isArray(early.watchlist) ? early.watchlist.map(item => ({ ...item, radarStatus: "watchlist", radarSource: "Low-liquidity watchlist", alphaListed: false })) : [];
      const listedTokens = alpha && Array.isArray(alpha.tokens) ? alpha.tokens
        .filter(item => (/bsc|bnb smart chain/i.test(String(item.network || "")) || String(item.chainId) === "56") && /^0x[a-f0-9]{40}$/i.test(String(item.contract || "")))
        .map(item => ({ ...item, radarStatus: "alpha-listed", radarSource: "Binance Alpha token list", alphaListed: true, volume24h: 0 }))
        .sort((a, b) => Number(b.listingTime || 0) - Number(a.listingTime || 0)) : [];
      const earlyUnique = Array.from(new Map(earlyTokens.concat(watchTokens).map(item => [String(item.contract || "").toLowerCase(), item])).values())
        .sort((a, b) => Number(b.volume24h || 0) - Number(a.volume24h || 0)).slice(0, 5);
      const alphaUnique = Array.from(new Map(listedTokens.map(item => [String(item.contract || "").toLowerCase(), item])).values()).slice(0, 15);
      const unique = Array.from(new Map(alphaUnique.concat(earlyUnique).map(item => [String(item.contract || "").toLowerCase(), item])).values()).slice(0, 20);
      if (!unique.length) throw new Error("No BSC Alpha-listed tokens or Early Detection candidates are currently available to scan");
      const data = await scanOwnerExchangeFlows(unique, { maxTokens: 20, windowBlocks: 10000 });
      data.radarTokensAvailable = earlyTokens.length + watchTokens.length;
      data.alphaListedTokensAvailable = listedTokens.length;
      data.alphaListedTokensScanned = unique.filter(item => item.alphaListed).length;
      data.earlyTokensScanned = unique.filter(item => !item.alphaListed).length;
      data.alphaListAvailable = !!alpha;
      data.results = data.results.map(result => {
        const match = unique.find(item => String(item.contract).toLowerCase() === result.contract.toLowerCase());
        return { ...result, radarStatus: match ? match.radarStatus : null, radarSource: match ? match.radarSource : null,
          alphaListed: !!(match && match.alphaListed), listingTime: match ? match.listingTime || null : null,
          radarName: match ? match.name : result.name };
      });
      ownerFlowCache = { at: Date.now(), payload: data };
      return data;
    } finally { ownerFlowInflight = null; }
  })();
  return ownerFlowInflight;
}

function getAlpha() {
  if (cache && Date.now() - cache.at < TTL) return Promise.resolve(cache.payload);
  if (!inflight) inflight = (async () => {
    try {
      const now = Date.now(), n = normalize(await fetchAlpha(), now);
      cache = { at: now, payload: { ok: true, source: "Binance Alpha token list (public API)", updatedAt: new Date(now).toISOString(), count: n.tokens.length, baselineAt: n.baselineAt, firstRun: n.firstRun, tokens: n.tokens } };
      return cache.payload;
    } finally { inflight = null; }
  })();
  return inflight;
}

const FILES = { "/": ["index.html", "text/html; charset=utf-8"], "/style.css": ["style.css", "text/css; charset=utf-8"], "/app.js": ["app.js", "application/javascript; charset=utf-8"] };
const SEC = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "default-src 'self'; img-src 'self' https: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'" };

http.createServer(async (req, res) => {
  const url = req.url.split("?")[0];
  if (req.method !== "GET") { res.writeHead(405, SEC); return res.end(); }
  if (url === "/api/early") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    try { const payload = await getEarly(); res.writeHead(200, h); res.end(JSON.stringify(payload)); }
    catch (e) {
      if (earlyCache) { res.writeHead(200, h); res.end(JSON.stringify({ ...earlyCache.payload, stale: true, error: e.message })); }
      else { res.writeHead(502, h); res.end(JSON.stringify({ ok: false, error: e.message })); }
    }
    return;
  }
  if (url === "/api/contract-review") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    const address = new URL(req.url, "http://localhost").searchParams.get("address") || "";
    if (!/^0x[a-f0-9]{40}$/i.test(address)) {
      res.writeHead(400, h); res.end(JSON.stringify({ ok: false, error: "Enter a valid 42-character BSC contract address" }));
      return;
    }
    try { const payload = await reviewBscContract(address); res.writeHead(200, h); res.end(JSON.stringify(payload)); }
    catch (e) { res.writeHead(502, h); res.end(JSON.stringify({ ok: false, error: e.message })); }
    return;
  }
  if (url === "/api/wallet-activity") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    try { const payload = await getWalletActivity(); res.writeHead(200, h); res.end(JSON.stringify(payload)); }
    catch (e) {
      if (walletCache) { res.writeHead(200, h); res.end(JSON.stringify({ ...walletCache.payload, stale: true, error: e.message })); }
      else { res.writeHead(503, h); res.end(JSON.stringify({ ok: false, error: e.message })); }
    }
    return;
  }
  if (url === "/api/owner-exchange-flows") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    try { const payload = await getOwnerExchangeFlows(); res.writeHead(200, h); res.end(JSON.stringify(payload)); }
    catch (e) {
      if (ownerFlowCache) { res.writeHead(200, h); res.end(JSON.stringify({ ...ownerFlowCache.payload, stale: true, error: e.message })); }
      else { res.writeHead(503, h); res.end(JSON.stringify({ ok: false, error: e.message })); }
    }
    return;
  }
  if (url === "/api/alpha-arrivals") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    res.writeHead(200, h);
    res.end(JSON.stringify({ ok: true, ...alphaArrivalMonitor.getState(), stream: alphaArrivalStream.getStatus() }));
    return;
  }
  if (url === "/api/token-proxy-history") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    const params = new URL(req.url, "http://localhost").searchParams;
    const contract = params.get("contract") || "";
    const fromBlockRaw = params.get("fromBlock");
    const fromBlock = fromBlockRaw === null || fromBlockRaw === "" ? undefined : Number(fromBlockRaw);
    if (!/^0x[a-f0-9]{40}$/i.test(contract)) {
      res.writeHead(400, h); res.end(JSON.stringify({ ok: false, error: "Enter a valid BSC token contract address" }));
      return;
    }
    if (fromBlock !== undefined && (!Number.isSafeInteger(fromBlock) || fromBlock < 0)) {
      res.writeHead(400, h); res.end(JSON.stringify({ ok: false, error: "From block must be a non-negative whole number" }));
      return;
    }
    try {
      const payload = await scanTokenProxyHistory(contract, { fromBlock, maxBlocks: 50000 });
      res.writeHead(200, h); res.end(JSON.stringify(payload));
    } catch (e) {
      res.writeHead(502, h); res.end(JSON.stringify({ ok: false, error: e.message }));
    }
    return;
  }
  if (url === "/api/alpha-flows") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    try { const payload = await getAlphaFlows(); res.writeHead(200, h); res.end(JSON.stringify(payload)); }
    catch (e) {
      if (alphaFlowCache) { res.writeHead(200, h); res.end(JSON.stringify({ ...alphaFlowCache.payload, stale: true, error: e.message })); }
      else { res.writeHead(503, h); res.end(JSON.stringify({ ok: false, error: e.message })); }
    }
    return;
  }
  if (url === "/api/alpha") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    try { const payload = await getAlpha(); res.writeHead(200, h); res.end(JSON.stringify(payload)); }
    catch (e) {
      if (cache) { res.writeHead(200, h); res.end(JSON.stringify({ ...cache.payload, stale: true, error: e.message })); }
      else { res.writeHead(502, h); res.end(JSON.stringify({ ok: false, error: e.message })); }
    }
    return;
  }
  const f = FILES[url];
  if (!f) { res.writeHead(404, SEC); return res.end("Not found"); }
  fs.readFile(path.join(__dirname, f[0]), (e, b) => {
    if (e) { res.writeHead(500, SEC); return res.end("Server error"); }
    res.writeHead(200, { ...SEC, "Content-Type": f[1] }); res.end(b);
  });
}).listen(PORT, () => {
  console.log("Raiyan Alpha Radar on http://localhost:" + PORT);
  alphaArrivalStream.start();
});

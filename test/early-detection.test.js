const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const alphaAddress = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const candidateAddress = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const quoteCandidate = "0xcccccccccccccccccccccccccccccccccccccccc";
const boostedCandidate = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const lowLiquidityCandidate = "0xffffffffffffffffffffffffffffffffffffffff";
const geckoCandidate = "0x9999999999999999999999999999999999999999";
const wbnbAddress = "0xdddddddddddddddddddddddddddddddddddddddd";
const upstreamCalls = new Map();
const dataDir = path.join("/tmp", "raiyan-radar-test-" + process.pid);
process.env.RADAR_DATA_DIR = dataDir;
process.env.PORT = "4174";

const json = value => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

global.fetch = async url => {
  url = String(url);
  upstreamCalls.set(url, (upstreamCalls.get(url) || 0) + 1);
  if (url.includes("/token-boosts/latest/v1") && upstreamCalls.get(url) === 1) {
    return new Response("rate limited", { status: 429, headers: { "retry-after": "0" } });
  }
  if (url.includes("/alpha/all/token/list")) {
    return json({ code: "000000", data: [{
      alphaId: "alpha-1", name: "Already Alpha", symbol: "ALPHA",
      contractAddress: alphaAddress, chainName: "BSC", chainId: "56"
    }] });
  }
  if (url.includes("/token-profiles/latest/v1")) {
    return json([
      { chainId: "bsc", tokenAddress: candidateAddress, description: "Candidate", url: "https://dexscreener.com/bsc/candidate" },
      { chainId: "bsc", tokenAddress: alphaAddress, description: "Already listed" },
      { chainId: "bsc", tokenAddress: quoteCandidate, description: "Quote-side token" },
      { chainId: "bsc", tokenAddress: lowLiquidityCandidate, description: "Low liquidity watchlist" }
    ]);
  }
  if (url.includes("/token-boosts/latest/v1")) {
    return json([{ chainId: "bsc", tokenAddress: boostedCandidate, description: "Boosted candidate", url: "https://dexscreener.com/bsc/boosted" }]);
  }
  if (url.includes("/networks/bsc/new_pools")) return json({
    data: [
      { id: "bsc_0x1111111111111111111111111111111111111111", attributes: { address: "0x1111111111111111111111111111111111111111" }, relationships: { base_token: { data: { id: "bsc_" + geckoCandidate } } } },
      { id: "bsc_0x2222222222222222222222222222222222222222", attributes: { address: "0x2222222222222222222222222222222222222222" }, relationships: { base_token: { data: { id: "bsc_" + candidateAddress } } } }
    ],
    included: [
      { id: "bsc_" + geckoCandidate, type: "token", attributes: { address: geckoCandidate, name: "Gecko Candidate", symbol: "GECKO" } },
      { id: "bsc_" + candidateAddress, type: "token", attributes: { address: candidateAddress, name: "Duplicate Candidate", symbol: "DUP" } }
    ]
  });
  if (url.includes("/networks/bsc/trending_pools")) return json({
    data: [{ id: "bsc_0x3333333333333333333333333333333333333333", attributes: { address: "0x3333333333333333333333333333333333333333" }, relationships: { base_token: { data: { id: "bsc_" + geckoCandidate } } } }],
    included: [{ id: "bsc_" + geckoCandidate, type: "token", attributes: { address: geckoCandidate, name: "Gecko Candidate", symbol: "GECKO" } }]
  });
  if (url.includes("/token-boosts/top/v1") || url.includes("/community-takeovers/latest/v1")) return json([]);
  if (url.includes("/tokens/v1/bsc/")) {
    const recent = Date.now() - 60 * 60 * 1000;
    return json([
      {
        chainId: "bsc", baseToken: { address: candidateAddress, name: "Candidate", symbol: "CAND" },
        quoteToken: { address: wbnbAddress }, priceUsd: "0.25",
        liquidity: { usd: 20000 }, volume: { h24: 12000 }, txns: { h24: { buys: 40, sells: 35 } },
        pairCreatedAt: recent, dexId: "pancakeswap", url: "https://dexscreener.com/bsc/pair1"
      },
      {
        chainId: "bsc", baseToken: { address: candidateAddress, name: "Candidate", symbol: "CAND" },
        quoteToken: { address: wbnbAddress }, priceUsd: "0.20",
        liquidity: { usd: 18000 }, volume: { h24: 8000 }, txns: { h24: { buys: 35, sells: 30 } },
        pairCreatedAt: recent, dexId: "pancakeswap", url: "https://dexscreener.com/bsc/pair2"
      },
      {
        chainId: "bsc", baseToken: { address: boostedCandidate, name: "Boosted Candidate", symbol: "BOOST" },
        quoteToken: { address: wbnbAddress }, priceUsd: "0.10",
        liquidity: { usd: 15000 }, volume: { h24: 7000 }, txns: { h24: { buys: 20, sells: 15 } },
        pairCreatedAt: recent, dexId: "pancakeswap", url: "https://dexscreener.com/bsc/boosted-pair"
      },
      {
        chainId: "bsc", baseToken: { address: lowLiquidityCandidate, name: "Low Liquidity", symbol: "LOW" },
        quoteToken: { address: wbnbAddress }, priceUsd: "0.05",
        liquidity: { usd: 5307 }, volume: { h24: 116867 }, txns: { h24: { buys: 1200, sells: 1288 } },
        pairCreatedAt: recent, dexId: "pancakeswap", url: "https://dexscreener.com/bsc/low-liquidity"
      },
      {
        chainId: "bsc", baseToken: { address: geckoCandidate, name: "Gecko Candidate", symbol: "GECKO" },
        quoteToken: { address: wbnbAddress }, priceUsd: "0.03",
        liquidity: { usd: 13000 }, volume: { h24: 9000 }, txns: { h24: { buys: 30, sells: 25 } },
        pairCreatedAt: recent, dexId: "pancakeswap", url: "https://dexscreener.com/bsc/gecko-pair"
      },
      {
        chainId: "bsc", baseToken: { address: wbnbAddress, name: "Wrapped BNB", symbol: "WBNB" },
        quoteToken: { address: quoteCandidate }, priceUsd: "600",
        liquidity: { usd: 50000 }, volume: { h24: 50000 }, txns: { h24: { buys: 100, sells: 100 } },
        pairCreatedAt: recent, dexId: "pancakeswap", url: "https://dexscreener.com/bsc/pair3"
      }
    ]);
  }
  throw new Error("Unexpected upstream request: " + url);
};

require("../server.js");

function request(pathname) {
  return new Promise((resolve, reject) => {
    const req = http.get("http://127.0.0.1:4174" + pathname, res => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", chunk => body += chunk);
      res.on("end", () => resolve({ status: res.statusCode, body }));
    });
    req.on("error", reject);
  });
}

(async () => {
  let response;
  for (let i = 0; i < 30; i++) {
    try { response = await request("/api/early"); break; }
    catch (error) { if (i === 29) throw error; await new Promise(r => setTimeout(r, 200)); }
  }
  assert.equal(response.status, 200, response.body);
  const result = JSON.parse(response.body);
  assert.equal(result.ok, true);
  assert.equal(result.count, 3);
  assert.equal(result.scanned, 5);
  assert.equal(result.watchlist.length, 1);
  assert.equal(result.watchlist[0].contract, lowLiquidityCandidate);
  assert.equal(result.watchlist[0].liquidityUsd, 5307);
  assert.equal(result.watchlist[0].volume24h, 116867);
  assert.equal(result.diagnostics.market.watchlistSignals, 1);
  assert.ok(result.sources.includes("latest boosts"));
  assert.ok(result.sources.includes("GeckoTerminal new pools"));
  assert.ok(result.sources.includes("GeckoTerminal trending pools"));
  assert.equal(result.diagnostics.totalProfiles, 8);
  assert.equal(result.diagnostics.bscProfiles, 8);
  assert.equal(result.diagnostics.validBscContracts, 8);
  assert.equal(result.diagnostics.excludedAlphaContracts, 1);
  assert.equal(result.diagnostics.uniqueCandidates, 5);
  assert.deepEqual(result.diagnostics.feeds.map(x => x.status), ["ok", "ok", "ok", "ok", "ok", "ok"]);
  assert.equal(result.diagnostics.feeds[4].count, 2);
  assert.equal(result.diagnostics.feeds[5].count, 1);
  assert.equal(result.diagnostics.market.pairsReturned, 6);
  assert.equal(result.diagnostics.market.matchedBasePairs, 5);
  assert.equal(result.diagnostics.market.passedMarketFilters, 3);
  assert.equal(result.diagnostics.market.rejectedContracts, 2);
  assert.equal(result.diagnostics.market.rejectionCounts.liquidityBelowMinimum, 1);
  assert.equal(result.diagnostics.market.rejectionCounts.noMatchingBasePair, 1);
  assert.equal(result.diagnostics.market.reviews.find(x => x.contract === quoteCandidate).reasons[0], "No matching BSC pair with this token as the base token");
  assert.equal(result.candidates[0].contract, candidateAddress);
  assert.equal(result.candidates[0].priceUsd, "0.25");
  assert.equal(result.candidates[0].volume24h, 12000);
  assert.equal(result.candidates[0].dex, "pancakeswap");
  assert.ok(!result.candidates.some(x => x.contract === alphaAddress));
  assert.ok(!result.candidates.some(x => x.contract === quoteCandidate));
  assert.ok(result.candidates.some(x => x.contract === boostedCandidate));
  assert.ok(result.candidates.some(x => x.contract === geckoCandidate));
  assert.equal(result.candidates.find(x => x.contract === geckoCandidate).name, "Gecko Candidate");

  const manual = await request("/api/contract-review?address=" + candidateAddress);
  assert.equal(manual.status, 200, manual.body);
  const manualResult = JSON.parse(manual.body);
  assert.equal(manualResult.ok, true);
  assert.equal(manualResult.alphaListed, false);
  assert.equal(manualResult.passedMarketFilters, true);
  assert.equal(manualResult.eligiblePreAlpha, true);
  assert.equal(manualResult.pairCount, 2);
  assert.equal(manualResult.bestPair.volume24h, 12000);
  assert.ok(manualResult.discoverySources.includes("profiles"));
  assert.ok(manualResult.discoverySources.includes("GeckoTerminal new pools"));

  // Discovery feed calls are cached across Early Detection and manual review.
  // The latest-boosts provider is deliberately rate-limited once to verify retry.
  const callsFor = fragment => Array.from(upstreamCalls.entries()).find(([url]) => url.includes(fragment))?.[1] || 0;
  assert.equal(callsFor("/token-profiles/latest/v1"), 1);
  assert.equal(callsFor("/token-boosts/latest/v1"), 2);
  assert.equal(callsFor("/token-boosts/top/v1"), 1);
  assert.equal(callsFor("/community-takeovers/latest/v1"), 1);
  assert.equal(callsFor("/networks/bsc/new_pools"), 1);
  assert.equal(callsFor("/networks/bsc/trending_pools"), 1);

  const quoteOnly = await request("/api/contract-review?address=" + quoteCandidate);
  assert.equal(quoteOnly.status, 200, quoteOnly.body);
  const quoteReview = JSON.parse(quoteOnly.body);
  assert.equal(quoteReview.pairCount, 0);
  assert.equal(quoteReview.passedMarketFilters, false);
  assert.ok(quoteReview.reasons.includes("No matching BSC pair with this token as the base token"));

  const invalid = await request("/api/contract-review?address=not-a-contract");
  assert.equal(invalid.status, 400);
  console.log("Early Detection integration checks passed: discovery feeds, thresholds, pair selection, and manual contract review.");

  fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit(0);
})().catch(error => {
  console.error(error);
  fs.rmSync(dataDir, { recursive: true, force: true });
  process.exit(1);
});

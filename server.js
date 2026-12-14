// Raiyan Alpha Radar: server-side route for the Binance Alpha token list.
// Run with: node server.js   (Node 18+, no dependencies, no API key needed)
const http = require("http"), fs = require("fs"), path = require("path");
const PORT = process.env.PORT || 3000;
const SRC = "https://www.binance.com/bapi/defi/v1/public/wallet-direct/buw/wallet/cex/alpha/all/token/list";
const TTL = 60 * 1000;            // server cache: at most one Binance request per minute
const WEEK = 7 * 24 * 3600 * 1000;
const SEEN = path.join(__dirname, "data", "seen.json");
let cache = null, inflight = null;

const loadSeen = () => { try { return JSON.parse(fs.readFileSync(SEEN, "utf8")); } catch (e) { return null; } };
const saveSeen = s => { try { fs.mkdirSync(path.dirname(SEEN), { recursive: true }); fs.writeFileSync(SEEN, JSON.stringify(s)); } catch (e) { console.error("seen.json write failed:", e.message); } };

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
  if (url === "/api/alpha") {
    const h = { ...SEC, "Content-Type": "application/json", "Cache-Control": "no-store" };
    try { res.writeHead(200, h); res.end(JSON.stringify(await getAlpha())); }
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
}).listen(PORT, () => console.log("Raiyan Alpha Radar on http://localhost:" + PORT));

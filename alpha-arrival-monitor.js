"use strict";

const fs = require("fs");
const path = require("path");

const PROXY = "0x73d8bd54f7cf5fab43fe4ef40a62d390644946db";
const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const DEFAULT_RPC = "https://bsc-rpc.publicnode.com";
const pad = address => "0x" + address.slice(2).toLowerCase().padStart(64, "0");

function decodeText(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]*$/i.test(value) || value.length < 66) return null;
  const body = value.slice(2);
  try {
    const offset = Number(BigInt("0x" + body.slice(0, 64)));
    if (Number.isSafeInteger(offset) && offset >= 0 && offset * 2 + 128 <= body.length) {
      const length = Number(BigInt("0x" + body.slice(offset * 2, offset * 2 + 64)));
      const start = offset * 2 + 64, end = start + length * 2;
      if (Number.isSafeInteger(length) && length > 0 && end <= body.length)
        return Buffer.from(body.slice(start, end), "hex").toString("utf8").replace(/\u0000/g, "").trim() || null;
    }
  } catch (e) {}
  return Buffer.from(body.slice(0, 64), "hex").toString("utf8").replace(/\u0000.*$/s, "").trim() || null;
}

function formatUnits(raw, decimals) {
  const base = 10n ** BigInt(decimals), whole = raw / base;
  const fraction = (raw % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return whole.toString() + (fraction ? "." + fraction : "");
}

function createAlphaArrivalMonitor(options) {
  const opts = options || {};
  const fetchFn = opts.fetch || fetch;
  // A configured endpoint may reject address-less eth_getLogs queries. Keep
  // public BSC endpoints as automatic fallbacks so unknown token contracts
  // can still be discovered without adding a contract-address filter.
  const configuredRpc = opts.rpcUrl || process.env.BSC_LOGS_RPC_URL;
  const rpcUrls = Array.from(new Set([
    configuredRpc
  ].concat(Array.isArray(opts.rpcFallbackUrls) ? opts.rpcFallbackUrls : [], [
    DEFAULT_RPC,
    "https://bsc-dataseed.binance.org"
  ]).filter(Boolean)));
  let activeRpcIndex = 0;
  const stateFile = opts.stateFile || path.join(process.env.RADAR_DATA_DIR || path.join(__dirname, "data"), "alpha-arrivals.json");
  const intervalMs = Math.max(30000, Number(opts.intervalMs) || 120000);
  const chunkBlocks = Math.max(10, Math.min(Number(opts.chunkBlocks) || 200, 500));
  const maxTokens = Math.max(20, Math.min(Number(opts.maxTokens) || 500, 1000));
  let state = null, inflight = null, timer = null;

  function load() {
    if (state) return state;
    try {
      const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8"));
      if (parsed && Array.isArray(parsed.tokens) && Number.isSafeInteger(parsed.lastScannedBlock)) state = parsed;
    } catch (e) {}
    if (!state) state = {
      network: "BSC", proxyAddress: PROXY, lastScannedBlock: null,
      initializedAt: null, lastScanAt: null, lastError: null, tokens: []
    };
    return state;
  }

  function save() {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    const tmp = stateFile + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, stateFile);
  }

  async function rpc(method, params) {
    let lastError;
    // Start with the last known working endpoint; rotate automatically when a
    // provider blocks broad log queries (for example, requiring an address).
    for (let offset = 0; offset < rpcUrls.length; offset++) {
      const index = (activeRpcIndex + offset) % rpcUrls.length;
      const controller = new AbortController();
      const timerId = setTimeout(() => controller.abort(), Number(opts.timeoutMs) || 15000);
      try {
        const response = await fetchFn(rpcUrls[index], {
          method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: controller.signal
        });
        if (!response.ok) throw new Error("BSC RPC HTTP " + response.status);
        const payload = await response.json();
        if (payload.error) throw new Error("BSC RPC " + payload.error.code + ": " + payload.error.message);
        if (!Object.prototype.hasOwnProperty.call(payload, "result")) throw new Error("Invalid BSC RPC response");
        activeRpcIndex = index;
        return payload.result;
      } catch (error) {
        lastError = error.name === "AbortError" ? new Error("BSC RPC timed out") : error;
        const retryableProviderError = /BSC RPC -32701|BSC RPC -32005|limit exceeded|too many results|response size exceeded|address in your request|remove restrictions|BSC RPC HTTP (429|5\d\d)|BSC RPC timed out/i.test(lastError.message || "");
        if (!retryableProviderError) throw lastError;
      } finally { clearTimeout(timerId); }
    }
    throw lastError || new Error("No BSC RPC endpoint is configured");
  }

  async function metadata(contract) {
    const [nameRaw, symbolRaw, decimalsRaw] = await Promise.all([
      rpc("eth_call", [{ to: contract, data: "0x06fdde03" }, "latest"]).catch(() => null),
      rpc("eth_call", [{ to: contract, data: "0x95d89b41" }, "latest"]).catch(() => null),
      rpc("eth_call", [{ to: contract, data: "0x313ce567" }, "latest"]).catch(() => null)
    ]);
    const decimalsValue = typeof decimalsRaw === "string" && /^0x[0-9a-f]+$/i.test(decimalsRaw) ? Number.parseInt(decimalsRaw, 16) : null;
    return {
      name: decodeText(nameRaw), symbol: decodeText(symbolRaw),
      decimals: Number.isInteger(decimalsValue) && decimalsValue >= 0 && decimalsValue <= 36 ? decimalsValue : null
    };
  }

  async function ingestLogs(logs) {
    load();
    if (!Array.isArray(logs)) throw new Error("Invalid WebSocket Transfer logs");
    let found = 0;
    for (const log of logs) {
      if (!log || !Array.isArray(log.topics) || log.topics.length < 3 ||
          String(log.topics[0]).toLowerCase() !== TRANSFER_TOPIC ||
          !/^0x[a-f0-9]{40}$/i.test(log.address || "")) continue;
      const contract = log.address.toLowerCase();
      const from = "0x" + String(log.topics[1]).slice(-40).toLowerCase();
      const to = "0x" + String(log.topics[2]).slice(-40).toLowerCase();
      if (to !== PROXY) continue;
      let raw;
      try { raw = BigInt(log.data); } catch (e) { continue; }
      if (raw <= 0n) continue;
      const txHash = typeof log.transactionHash === "string" ? log.transactionHash : "";
      const logIndex = Number.parseInt(log.logIndex || "0x0", 16) || 0;
      const key = txHash + ":" + logIndex;
      let token = state.tokens.find(item => item.contract === contract);
      if (!token) {
        const meta = await metadata(contract);
        token = {
          contract, name: meta.name || "Unknown token", symbol: meta.symbol || "",
          decimals: meta.decimals, firstDetectedAt: new Date().toISOString(),
          firstDetectedBlock: Number.parseInt(log.blockNumber || "0x0", 16) || 0,
          inboundCount: 0, totalInboundRaw: "0", events: []
        };
        state.tokens.unshift(token);
      }
      if (token.events.some(event => event.key === key)) continue;
      token.inboundCount++;
      token.totalInboundRaw = (BigInt(token.totalInboundRaw) + raw).toString();
      token.events.unshift({
        key, from, to, rawAmount: raw.toString(),
        amount: token.decimals === null ? null : formatUnits(raw, token.decimals),
        blockNumber: Number.parseInt(log.blockNumber || "0x0", 16) || 0,
        txHash: txHash || null, logIndex
      });
      if (token.events.length > 100) token.events.length = 100;
      found++;
    }
    state.tokens = state.tokens.slice(0, maxTokens);
    if (found) {
      state.lastScanAt = new Date().toISOString();
      state.lastError = null;
      save();
    }
    return { detected: found, tokens: state.tokens.length };
  }

  async function poll() {
    if (inflight) return inflight;
    inflight = (async () => {
      load();
      const head = Number.parseInt(await rpc("eth_blockNumber", []), 16);
      if (!Number.isSafeInteger(head) || head <= 0) throw new Error("BSC RPC returned invalid block height");
      if (state.lastScannedBlock === null) {
        state.initializedAt = new Date().toISOString();
        state.lastScannedBlock = head - 1;
      }
      let start = state.lastScannedBlock + 1;
      let found = 0;
      let pausedForRpcHead = false;
      while (start <= head) {
        let end = Math.min(head, start + chunkBlocks - 1);
        let logs;
        let waitingForRpcHead = false;
        // Providers may cap the number of logs returned even for a valid range.
        // On -32005, bisect the range and retry without narrowing token addresses.
        while (true) {
          try {
            logs = await rpc("eth_getLogs", [{
              fromBlock: "0x" + start.toString(16), toBlock: "0x" + end.toString(16),
              topics: [TRANSFER_TOPIC, null, pad(PROXY)]
            }]);
            break;
          } catch (error) {
            const message = error.message || "";
            const limitExceeded = /BSC RPC -32005|limit exceeded|too many results|response size exceeded/i.test(message);
            if (limitExceeded) {
              if (end <= start) throw error;
              end = start + Math.floor((end - start) / 2);
              continue;
            }
            const match = /head\s+(\d+)/i.exec(message);
            if (!match) throw error;
            const rpcHead = Number(match[1]);
            if (!Number.isSafeInteger(rpcHead) || rpcHead < start) {
              waitingForRpcHead = true;
              break;
            }
            end = Math.min(end, rpcHead);
          }
        }
        if (waitingForRpcHead) { pausedForRpcHead = true; break; }
        if (!Array.isArray(logs)) throw new Error("BSC RPC returned invalid Transfer logs");
        const ingested = await ingestLogs(logs);
        found += ingested.detected;
        state.lastScannedBlock = end;
        state.lastScanAt = new Date().toISOString();
        state.lastError = null;
        save();
        start = end + 1;
      }
      if (!pausedForRpcHead) state.lastScannedBlock = Math.max(state.lastScannedBlock, head);
      state.lastScanAt = new Date().toISOString();
      state.lastError = null;
      state.tokens = state.tokens.slice(0, maxTokens);
      save();
      return { ...state, detectedThisScan: found, headBlock: head, scanIntervalMs: intervalMs };
    })().catch(error => {
      load();
      state.lastError = error.message;
      try { save(); } catch (e) {}
      throw error;
    }).finally(() => { inflight = null; });
    return inflight;
  }

  function getState() {
    const current = load();
    return { ...current, tokens: current.tokens.map(token => ({ ...token, events: token.events.slice(0, 100) })), scanIntervalMs: intervalMs };
  }

  function start() {
    if (timer) return;
    poll().catch(error => console.error("Alpha arrival monitor:", error.message));
    timer = setInterval(() => poll().catch(error => console.error("Alpha arrival monitor:", error.message)), intervalMs);
    if (timer.unref) timer.unref();
  }

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
  }

  return { poll, ingestLogs, getState, start, stop };
}

module.exports = { createAlphaArrivalMonitor, PROXY, TRANSFER_TOPIC };

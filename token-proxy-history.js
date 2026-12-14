"use strict";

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

async function scanTokenProxyHistory(contract, options) {
  const opts = options || {}, fetchFn = opts.fetch || fetch;
  const rpcUrl = opts.rpcUrl || process.env.BSC_LOGS_RPC_URL || DEFAULT_RPC;
  const timeoutMs = Number(opts.timeoutMs) || 15000;
  const maxBlocks = Math.max(1000, Math.min(Number(opts.maxBlocks) || 50000, 200000));
  const chunkBlocks = Math.max(100, Math.min(Number(opts.chunkBlocks) || 2000, 2000));
  if (!/^0x[a-f0-9]{40}$/i.test(String(contract || ""))) throw new Error("Enter a valid BSC token contract address");
  contract = contract.toLowerCase();

  async function rpc(method, params) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(rpcUrl, {
        method: "POST", headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: controller.signal
      });
      if (!response.ok) throw new Error("BSC RPC HTTP " + response.status);
      const payload = await response.json();
      if (payload.error) throw new Error("BSC RPC " + payload.error.code + ": " + payload.error.message);
      if (!Object.prototype.hasOwnProperty.call(payload, "result")) throw new Error("Invalid BSC RPC response");
      return payload.result;
    } catch (error) {
      if (error.name === "AbortError") throw new Error("BSC RPC timed out");
      throw error;
    } finally { clearTimeout(timer); }
  }

  const head = Number.parseInt(await rpc("eth_blockNumber", []), 16);
  if (!Number.isSafeInteger(head) || head <= 0) throw new Error("BSC RPC returned invalid block height");
  const requestedFrom = Number.isSafeInteger(Number(opts.fromBlock)) && Number(opts.fromBlock) >= 0 ? Number(opts.fromBlock) : Math.max(0, head - maxBlocks + 1);
  const fromBlock = Math.max(0, Math.min(requestedFrom, head));
  const toBlock = Math.min(head, fromBlock + maxBlocks - 1);
  const [nameRaw, symbolRaw, decimalsRaw] = await Promise.all([
    rpc("eth_call", [{ to: contract, data: "0x06fdde03" }, "latest"]).catch(() => null),
    rpc("eth_call", [{ to: contract, data: "0x95d89b41" }, "latest"]).catch(() => null),
    rpc("eth_call", [{ to: contract, data: "0x313ce567" }, "latest"]).catch(() => null)
  ]);
  const name = decodeText(nameRaw), symbol = decodeText(symbolRaw);
  const decimalsValue = typeof decimalsRaw === "string" && /^0x[0-9a-f]+$/i.test(decimalsRaw) ? Number.parseInt(decimalsRaw, 16) : null;
  const decimals = Number.isInteger(decimalsValue) && decimalsValue >= 0 && decimalsValue <= 36 ? decimalsValue : null;

  const events = [], seen = new Set();
  let chunksScanned = 0;
  for (let start = fromBlock; start <= toBlock; start += chunkBlocks) {
    const end = Math.min(toBlock, start + chunkBlocks - 1);
    const [incoming, outgoing] = await Promise.all([
      rpc("eth_getLogs", [{ address: contract, fromBlock: "0x" + start.toString(16), toBlock: "0x" + end.toString(16), topics: [TRANSFER_TOPIC, null, pad(PROXY)] }]),
      rpc("eth_getLogs", [{ address: contract, fromBlock: "0x" + start.toString(16), toBlock: "0x" + end.toString(16), topics: [TRANSFER_TOPIC, pad(PROXY)] }])
    ]);
    if (!Array.isArray(incoming) || !Array.isArray(outgoing)) throw new Error("RPC returned invalid Transfer logs");
    for (const log of incoming.concat(outgoing)) {
      const key = String(log.transactionHash || "") + ":" + String(log.logIndex || "");
      if (seen.has(key) || !Array.isArray(log.topics) || log.topics.length < 3) continue;
      seen.add(key);
      const from = "0x" + String(log.topics[1]).slice(-40).toLowerCase();
      const to = "0x" + String(log.topics[2]).slice(-40).toLowerCase();
      let raw;
      try { raw = BigInt(log.data); } catch (e) { continue; }
      if (raw <= 0n) continue;
      const blockNumber = Number.parseInt(log.blockNumber || "0x0", 16) || 0;
      events.push({
        direction: to === PROXY ? "INTO_ALPHA_PROXY" : "OUT_OF_ALPHA_PROXY",
        from, to, rawAmount: raw.toString(),
        amount: decimals === null ? null : formatUnits(raw, decimals),
        blockNumber, txHash: typeof log.transactionHash === "string" ? log.transactionHash : null,
        logIndex: Number.parseInt(log.logIndex || "0x0", 16) || 0
      });
    }
    chunksScanned++;
  }
  events.sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex);
  const inbound = events.filter(event => event.direction === "INTO_ALPHA_PROXY");
  const outbound = events.filter(event => event.direction === "OUT_OF_ALPHA_PROXY");
  return {
    ok: true, network: "BSC", contract, name, symbol, decimals,
    proxyAddress: PROXY, fromBlock, toBlock, headBlock: head, maxBlocks, chunkBlocks, chunksScanned,
    inboundCount: inbound.length, outboundCount: outbound.length,
    totalInRaw: inbound.reduce((sum, event) => sum + BigInt(event.rawAmount), 0n).toString(),
    totalOutRaw: outbound.reduce((sum, event) => sum + BigInt(event.rawAmount), 0n).toString(),
    firstInboundBlock: inbound.length ? Math.min(...inbound.map(event => event.blockNumber)) : null,
    lastInboundBlock: inbound.length ? Math.max(...inbound.map(event => event.blockNumber)) : null,
    historyLabel: fromBlock === 0 ? "GENESIS_RANGE" : "SCANNED_RANGE_ONLY",
    events: events.slice(0, 100),
    note: "Only transfers directly to/from this public BSC Alpha proxy are included. No result means no matching event in the scanned block range, not proof that the token never entered Binance Wallet. This does not cover private Binance Wallet addresses or other chains."
  };
}

module.exports = { scanTokenProxyHistory, PROXY, TRANSFER_TOPIC, decodeText, formatUnits };

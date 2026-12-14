"use strict";

const ALPHA_PROXY = "0x73d8bd54f7cf5fab43fe4ef40a62d390644946db";
// BscScan transaction receipts show this proxy-emitted event alongside the
// ERC-20 transfer into the Alpha proxy. Its data contains amount + token address.
const ALPHA_PROXY_FLOW_TOPIC = "0x4dab889cfc8f95ccdff2db01dddd5ada5dc94b9dc5c5ac049258c40945b7bf12";
const DEFAULT_RPC = "https://bsc-rpc.publicnode.com";

function decodeAbiString(value) {
  if (typeof value !== "string" || !/^0x[0-9a-f]*$/i.test(value) || value.length < 66) return null;
  const body = value.slice(2);
  try {
    const offset = Number(BigInt("0x" + body.slice(0, 64)));
    if (Number.isSafeInteger(offset) && offset >= 0 && (offset * 2 + 128) <= body.length) {
      const length = Number(BigInt("0x" + body.slice(offset * 2, offset * 2 + 64)));
      const start = offset * 2 + 64;
      const end = start + length * 2;
      if (Number.isSafeInteger(length) && length > 0 && end <= body.length) {
        return Buffer.from(body.slice(start, end), "hex").toString("utf8").replace(/\u0000/g, "").trim() || null;
      }
    }
  } catch (e) {}
  const bytes32 = Buffer.from(body.slice(0, 64), "hex").toString("utf8").replace(/\u0000.*$/s, "").trim();
  return bytes32 || null;
}

function formatUnits(raw, decimals) {
  const negative = raw < 0n;
  const value = negative ? -raw : raw;
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base).toString().padStart(decimals, "0").replace(/0+$/, "");
  return (negative ? "-" : "") + whole.toString() + (fraction ? "." + fraction : "");
}

async function scanAlphaProxyFlows(options) {
  const opts = options || {};
  const rpcUrl = opts.rpcUrl || process.env.BSC_LOGS_RPC_URL || DEFAULT_RPC;
  const fetchFn = opts.fetch || fetch;
  const windowBlocks = Math.max(100, Math.min(Number(opts.windowBlocks) || 1200, 2000));
  const timeoutMs = Number(opts.timeoutMs) || 12000;

  async function rpc(method, params) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchFn(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: controller.signal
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

  const headHex = await rpc("eth_blockNumber", []);
  const head = Number.parseInt(headHex, 16);
  if (!Number.isSafeInteger(head) || head <= 0) throw new Error("BSC RPC returned an invalid block height");
  const fromBlock = Math.max(0, head - windowBlocks + 1);
  const logs = await rpc("eth_getLogs", [{
    address: ALPHA_PROXY,
    fromBlock: "0x" + fromBlock.toString(16),
    toBlock: "0x" + head.toString(16),
    topics: [ALPHA_PROXY_FLOW_TOPIC]
  }]);
  if (!Array.isArray(logs)) throw new Error("BSC RPC returned invalid Alpha proxy events");

  const grouped = new Map();
  for (const log of logs) {
    if (!log || !Array.isArray(log.topics) || log.topics.length < 3 ||
        String(log.address || "").toLowerCase() !== ALPHA_PROXY ||
        !/^0x[0-9a-f]{128}$/i.test(String(log.data || ""))) continue;
    const wallet = "0x" + String(log.topics[2]).slice(-40).toLowerCase();
    const body = log.data.slice(2);
    let amount;
    try { amount = BigInt("0x" + body.slice(0, 64)); } catch (e) { continue; }
    const contract = "0x" + body.slice(64 + 24, 128).toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(contract) || amount <= 0n) continue;
    if (!grouped.has(contract)) grouped.set(contract, {
      contract, depositCount: 0, depositRaw: 0n, wallets: new Set(),
      firstBlock: Number.MAX_SAFE_INTEGER, lastBlock: 0, events: []
    });
    const item = grouped.get(contract);
    const block = Number.parseInt(log.blockNumber || "0x0", 16) || 0;
    item.depositCount++;
    item.depositRaw += amount;
    item.wallets.add(wallet);
    item.firstBlock = Math.min(item.firstBlock, block);
    item.lastBlock = Math.max(item.lastBlock, block);
    item.events.push({
      wallet, amountRaw: amount.toString(), blockNumber: block,
      txHash: typeof log.transactionHash === "string" ? log.transactionHash : null,
      logIndex: Number.parseInt(log.logIndex || "0x0", 16) || 0
    });
  }

  const groups = Array.from(grouped.values()).sort((a, b) => b.depositCount - a.depositCount);
  let cursor = 0;
  async function metadataWorker() {
    while (cursor < groups.length && cursor < 30) {
      const item = groups[cursor++];
      const [symbolRaw, decimalsRaw] = await Promise.all([
        rpc("eth_call", [{ to: item.contract, data: "0x95d89b41" }, "latest"]).catch(() => null),
        rpc("eth_call", [{ to: item.contract, data: "0x313ce567" }, "latest"]).catch(() => null)
      ]);
      item.symbol = decodeAbiString(symbolRaw);
      const decimals = typeof decimalsRaw === "string" && /^0x[0-9a-f]+$/i.test(decimalsRaw)
        ? Number.parseInt(decimalsRaw, 16) : null;
      item.decimals = Number.isInteger(decimals) && decimals >= 0 && decimals <= 36 ? decimals : null;
    }
  }
  await Promise.all(Array.from({ length: Math.min(3, groups.length, 30) }, metadataWorker));

  const flows = groups.slice(0, 30).map(item => ({
    contract: item.contract, symbol: item.symbol, decimals: item.decimals,
    depositCount: item.depositCount, uniqueWallets: item.wallets.size,
    depositRaw: item.depositRaw.toString(),
    depositAmount: item.decimals === null ? null : formatUnits(item.depositRaw, item.decimals),
    firstBlock: item.firstBlock === Number.MAX_SAFE_INTEGER ? null : item.firstBlock,
    lastBlock: item.lastBlock,
    events: item.events.sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex).slice(0, 20)
  }));

  return {
    ok: true, network: "BSC",
    source: "BSC logs emitted by the publicly labelled Binance Alpha 2.0 Router Proxy",
    proxyAddress: ALPHA_PROXY,
    updatedAt: new Date().toISOString(),
    fromBlock, toBlock: head, scanWindowBlocks: windowBlocks,
    proxyEvents: logs.length, scannedContracts: grouped.size, flows
  };
}

module.exports = { scanAlphaProxyFlows, ALPHA_PROXY, ALPHA_PROXY_FLOW_TOPIC, decodeAbiString, formatUnits };

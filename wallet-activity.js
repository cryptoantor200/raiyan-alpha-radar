"use strict";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const ZERO = "0x0000000000000000000000000000000000000000";
const BURN = "0x000000000000000000000000000000000000dead";
const DEFAULT_RPC = "https://bsc-rpc.publicnode.com";

// Scan a bounded recent window only. This is transfer activity, not wallet views
// or a complete holder count. A third-party RPC with eth_getLogs support is required.
async function scanWalletActivity(candidates, options) {
  const opts = options || {};
  const rpcUrl = opts.rpcUrl || process.env.BSC_LOGS_RPC_URL || DEFAULT_RPC;
  const fetchFn = opts.fetch || fetch;
  const windowBlocks = Math.max(100, Math.min(Number(opts.windowBlocks) || 2500, 10000));
  const maxTokens = Math.max(1, Math.min(Number(opts.maxTokens) || 20, 20));
  const timeoutMs = Number(opts.timeoutMs) || 10000;
  const selected = (Array.isArray(candidates) ? candidates : []).slice(0, maxTokens);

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
  const fromHex = "0x" + fromBlock.toString(16), toHex = "0x" + head.toString(16);
  const results = [];
  let cursor = 0, firstError = null;
  async function worker() {
    while (cursor < selected.length) {
      const candidate = selected[cursor++];
      if (!candidate || !/^0x[a-f0-9]{40}$/i.test(String(candidate.contract || ""))) continue;
      try {
        const logs = await rpc("eth_getLogs", [{
          address: candidate.contract,
          fromBlock: fromHex,
          toBlock: toHex,
          topics: [TRANSFER_TOPIC]
        }]);
        if (!Array.isArray(logs)) throw new Error("BSC RPC returned invalid transfer logs");
        const recipientCounts = new Map();
        const transferAmounts = [];
        for (const log of logs) {
          const topics = log && log.topics;
          if (!Array.isArray(topics) || topics.length < 3 || typeof topics[2] !== "string") continue;
          const to = "0x" + topics[2].slice(-40).toLowerCase();
          if (/^0x[a-f0-9]{40}$/.test(to) && to !== ZERO && to !== BURN) {
            recipientCounts.set(to, (recipientCounts.get(to) || 0) + 1);
          }
          if (typeof log.data === "string" && /^0x[0-9a-f]+$/i.test(log.data)) {
            try { transferAmounts.push(BigInt(log.data)); } catch (e) {}
          }
        }
        // Read-only contract checks. These are indicators, not a security audit.
        const contractCall = async data => {
          try { return await rpc("eth_call", [{ to: candidate.contract, data }, "latest"]); }
          catch (e) { return null; }
        };
        const [bytecode, ownerRaw, supplyRaw, decimalsRaw, implementationRaw] = await Promise.all([
          rpc("eth_getCode", [candidate.contract, "latest"]).catch(() => null),
          contractCall("0x8da5cb5b"),
          contractCall("0x18160ddd"),
          contractCall("0x313ce567"),
          rpc("eth_getStorageAt", [candidate.contract, "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc", "latest"]).catch(() => null)
        ]);
        const ownerAddress = typeof ownerRaw === "string" && /^0x[0-9a-f]{64}$/i.test(ownerRaw)
          ? "0x" + ownerRaw.slice(-40).toLowerCase() : null;
        const zeroOwner = ownerAddress === ZERO;
        const supply = typeof supplyRaw === "string" && /^0x[0-9a-f]+$/i.test(supplyRaw) ? BigInt(supplyRaw).toString() : null;
        const decimals = typeof decimalsRaw === "string" && /^0x[0-9a-f]+$/i.test(decimalsRaw)
          ? Number.parseInt(decimalsRaw, 16) : null;
        const implementation = typeof implementationRaw === "string" && /^0x[0-9a-f]{64}$/i.test(implementationRaw)
          ? "0x" + implementationRaw.slice(-40).toLowerCase() : null;
        const proxyDetected = !!implementation && implementation !== ZERO;
        const uniqueRecipients = recipientCounts.size;
        const repeatRecipients = Array.from(recipientCounts.values()).filter(count => count > 1).length;
        let topRecipientEvents = 0;
        for (const count of recipientCounts.values()) topRecipientEvents = Math.max(topRecipientEvents, count);
        const topRecipientSharePct = logs.length ? Math.round(topRecipientEvents / logs.length * 1000) / 10 : 0;
        const supplyBig = supply ? BigInt(supply) : null;
        const largeTransferThreshold = supplyBig && supplyBig > 0n ? (supplyBig / 1000n || 1n) : null;
        const largeTransferEvents = largeTransferThreshold === null ? null :
          transferAmounts.filter(amount => amount >= largeTransferThreshold && amount > 0n).length;
        // Transparent heuristic: activity breadth, repeat recipients and large transfers.
        // It is not a wallet identity, holder-growth or investment signal.
        let activityScore = 0;
        if (uniqueRecipients >= 1) activityScore += 10;
        if (uniqueRecipients >= 5) activityScore += 15;
        if (uniqueRecipients >= 20) activityScore += 15;
        if (logs.length >= 10) activityScore += 10;
        if (logs.length >= 50) activityScore += 10;
        if (repeatRecipients >= 1) activityScore += 15;
        if (repeatRecipients >= 5) activityScore += 10;
        if (largeTransferEvents !== null && largeTransferEvents >= 1) activityScore += 15;
        if (largeTransferEvents !== null && largeTransferEvents >= 5) activityScore += 10;
        // The raw weights can total 110; keep the public score within its 0–100 scale.
        activityScore = Math.min(100, Math.max(0, activityScore));
        const activityLevel = activityScore >= 65 ? "high" : activityScore >= 35 ? "medium" : "low";
        results.push({
          name: String(candidate.name || "Unknown token"),
          symbol: String(candidate.symbol || ""),
          contract: candidate.contract,
          volume24h: Number(candidate.volume24h || 0),
          liquidityUsd: Number(candidate.liquidityUsd || 0),
          txns24h: Number(candidate.txns24h || 0),
          ageHours: candidate.ageHours === undefined ? null : candidate.ageHours,
          radarStatus: candidate.radarStatus || "qualified",
          transferEvents: logs.length,
          uniqueRecipients,
          repeatRecipients,
          topRecipientSharePct,
          largeTransferEvents,
          activityScore,
          activityLevel,
          scanFromBlock: fromBlock,
          scanToBlock: head,
          pairUrl: candidate.pairUrl || null,
          contractChecks: {
            bytecodePresent: typeof bytecode === "string" && bytecode !== "0x" && bytecode !== "0x0",
            ownerStatus: ownerAddress ? (zeroOwner ? "zero-address owner response" : "owner address exposed") : "not exposed / unavailable",
            ownerAddress: ownerAddress && !zeroOwner ? ownerAddress : null,
            totalSupplyRaw: supply,
            decimals,
            proxyDetected,
            proxyImplementation: proxyDetected ? implementation : null
          }
        });
      } catch (error) {
        if (!firstError) firstError = error;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(2, selected.length) }, worker));
  if (firstError) throw new Error("Transfer log scan unavailable: " + firstError.message +
    ". Set BSC_LOGS_RPC_URL to a provider that supports eth_getLogs.");
  results.sort((a, b) => b.uniqueRecipients - a.uniqueRecipients || b.transferEvents - a.transferEvents);
  return {
    ok: true,
    source: "BSC public on-chain Transfer logs via configured RPC",
    updatedAt: new Date().toISOString(),
    scanWindowBlocks: windowBlocks,
    fromBlock,
    toBlock: head,
    scanned: results.length,
    results
  };
}

module.exports = { scanWalletActivity, TRANSFER_TOPIC };

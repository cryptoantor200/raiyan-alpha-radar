const assert = require("node:assert/strict");
const { scanWalletActivity, TRANSFER_TOPIC } = require("../wallet-activity");
const contract = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const walletA = "0x" + "1".repeat(64);
const walletB = "0x" + "2".repeat(64);
const pad = address => "0x" + address.slice(2).padStart(64, "0");
const calls = [];
let highActivity = false;
const mockFetch = async (url, options) => {
  const body = JSON.parse(options.body);
  calls.push(body.method);
  if (body.method === "eth_blockNumber") return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:"0x1000" }));
  if (body.method === "eth_getLogs") {
    assert.equal(body.params[0].address, contract);
    assert.equal(body.params[0].topics[0], TRANSFER_TOPIC);
    const logs = highActivity
      ? Array.from({ length:50 }, (_, i) => ({
          topics:[TRANSFER_TOPIC, pad("0x" + "3".repeat(40)), pad("0x" + ((i % 20) + 1).toString(16).padStart(40, "0"))],
          data:"0x3e8"
        }))
      : [
          { topics:[TRANSFER_TOPIC, pad("0x" + "3".repeat(40)), walletA], data:"0x3e8" },
          { topics:[TRANSFER_TOPIC, pad("0x" + "4".repeat(40)), walletB], data:"0x1" },
          { topics:[TRANSFER_TOPIC, pad("0x" + "5".repeat(40)), walletA], data:"0x1" },
          { topics:[TRANSFER_TOPIC, pad("0x" + "6".repeat(40)), pad("0x0000000000000000000000000000000000000000")] }
        ];
    return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:logs }));
  }
  if (body.method === "eth_getCode") return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:"0x6001600055" }));
  if (body.method === "eth_getStorageAt") return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:"0x" + "0".repeat(64) }));
  if (body.method === "eth_call") {
    const selector = body.params[0].data;
    const values = {
      "0x8da5cb5b": "0x" + "0".repeat(64),
      "0x18160ddd": "0x" + BigInt(1000000).toString(16).padStart(64, "0"),
      "0x313ce567": "0x" + BigInt(18).toString(16).padStart(64, "0")
    };
    return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:values[selector] }));
  }
  throw new Error("Unexpected method " + body.method);
};
(async () => {
  const result = await scanWalletActivity([{ name:"Test", symbol:"TST", contract, volume24h:12345 }], { fetch:mockFetch, windowBlocks:500 });
  assert.equal(result.ok, true);
  assert.equal(result.scanned, 1);
  assert.equal(result.results[0].transferEvents, 4);
  assert.equal(result.results[0].uniqueRecipients, 2);
  assert.equal(result.results[0].repeatRecipients, 1);
  assert.equal(result.results[0].topRecipientSharePct, 50);
  assert.equal(result.results[0].largeTransferEvents, 1);
  assert.equal(result.results[0].activityScore, 40);
  assert.equal(result.results[0].activityLevel, "medium");
  assert.equal(result.results[0].contractChecks.bytecodePresent, true);
  assert.equal(result.results[0].contractChecks.ownerStatus, "zero-address owner response");
  assert.equal(result.results[0].contractChecks.decimals, 18);
  assert.equal(result.results[0].contractChecks.totalSupplyRaw, "1000000");
  assert.equal(result.results[0].contractChecks.proxyDetected, false);
  assert.equal(result.scanWindowBlocks, 500);
  highActivity = true;
  const high = await scanWalletActivity([{ name:"High", symbol:"HIGH", contract }], { fetch:mockFetch, windowBlocks:500 });
  assert.equal(high.results[0].uniqueRecipients, 20);
  assert.equal(high.results[0].repeatRecipients, 20);
  assert.equal(high.results[0].largeTransferEvents, 50);
  assert.equal(high.results[0].activityScore, 100);
  assert.equal(high.results[0].activityLevel, "high");
  assert.ok(high.results[0].activityScore <= 100, "activity score must never exceed 100");
  console.log("Wallet Activity tests passed: transfer metrics, normal score, and 110-point raw case capped at 100.");
})().catch(error => { console.error(error); process.exit(1); });

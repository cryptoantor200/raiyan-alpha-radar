"use strict";

const assert = require("node:assert/strict");
const { scanAlphaProxyFlows, ALPHA_PROXY, ALPHA_PROXY_FLOW_TOPIC, decodeAbiString, formatUnits } = require("../alpha-flow");
const token = "0x" + "a".repeat(40);
const wallet = "0x" + "b".repeat(40);
const encodeString = value => {
  const bytes = Buffer.from(value, "utf8").toString("hex");
  const length = (bytes.length / 2).toString(16).padStart(64, "0");
  return "0x" + "20".padStart(64, "0") + length + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, "0");
};
const eventLog = (amount, block, tx) => ({
  address: ALPHA_PROXY,
  topics: [ALPHA_PROXY_FLOW_TOPIC, "0x" + "0".repeat(64), "0x" + wallet.slice(2).padStart(64, "0")],
  data: "0x" + BigInt(amount).toString(16).padStart(64, "0") + "0".repeat(24) + token.slice(2),
  blockNumber: "0x" + block.toString(16), transactionHash: "0x" + tx.repeat(64), logIndex: "0x1"
});
const mockFetch = async (_url, options) => {
  const body = JSON.parse(options.body);
  if (body.method === "eth_blockNumber") return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:"0x2000" }));
  if (body.method === "eth_getLogs") {
    assert.equal(body.params[0].address, ALPHA_PROXY);
    assert.equal(body.params[0].topics[0], ALPHA_PROXY_FLOW_TOPIC);
    return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:[
      eventLog(2500000000, 0x1ff0, "1"), eventLog(500000000, 0x1ff1, "2")
    ] }));
  }
  if (body.method === "eth_call") {
    const selector = body.params[0].data;
    const result = selector === "0x95d89b41" ? encodeString("TST") :
      "0x" + BigInt(8).toString(16).padStart(64, "0");
    return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result }));
  }
  throw new Error("Unexpected RPC method " + body.method);
};
(async () => {
  assert.equal(decodeAbiString(encodeString("TST")), "TST");
  assert.equal(formatUnits(2500000000n, 8), "25");
  const result = await scanAlphaProxyFlows({ fetch:mockFetch, windowBlocks:500 });
  assert.equal(result.ok, true);
  assert.equal(result.proxyAddress, ALPHA_PROXY);
  assert.equal(result.proxyEvents, 2);
  assert.equal(result.scannedContracts, 1);
  assert.equal(result.flows[0].symbol, "TST");
  assert.equal(result.flows[0].depositCount, 2);
  assert.equal(result.flows[0].uniqueWallets, 1);
  assert.equal(result.flows[0].depositAmount, "30");
  assert.equal(result.flows[0].events.length, 2);
  console.log("Alpha proxy flow tests passed: proxy event filtering, wallet aggregation, metadata and exact token amounts.");
})().catch(error => { console.error(error); process.exit(1); });

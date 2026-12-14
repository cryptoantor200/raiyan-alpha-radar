"use strict";

const assert = require("node:assert/strict");
const { scanAlphaProxyFlows, ALPHA_PROXY, TRANSFER_TOPIC, decodeAbiString, formatUnits } = require("../alpha-flow");
const token = "0x" + "a".repeat(40);
const wallet = "0x" + "b".repeat(40);
const topic = address => "0x" + address.slice(2).padStart(64, "0");
const calls = [];
const encodeString = value => {
  const bytes = Buffer.from(value, "utf8").toString("hex");
  const length = (bytes.length / 2).toString(16).padStart(64, "0");
  return "0x" + "20".padStart(64, "0") + length + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, "0");
};
const mockFetch = async (_url, options) => {
  const body = JSON.parse(options.body);
  calls.push(body);
  if (body.method === "eth_blockNumber") return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:"0x2000" }));
  if (body.method === "eth_getLogs") {
    const filter = body.params[0];
    if (filter.topics.length === 3) return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:[{
      address:token, topics:[TRANSFER_TOPIC, topic(wallet), topic(ALPHA_PROXY)],
      data:"0x" + BigInt(2500000000).toString(16), blockNumber:"0x1ff0",
      transactionHash:"0x" + "1".repeat(64), logIndex:"0x1"
    }] }));
    return new Response(JSON.stringify({ jsonrpc:"2.0", id:1, result:[{
      address:token, topics:[TRANSFER_TOPIC, topic(ALPHA_PROXY), topic(wallet)],
      data:"0x" + BigInt(500000000).toString(16), blockNumber:"0x1ff1",
      transactionHash:"0x" + "2".repeat(64), logIndex:"0x2"
    }] }));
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
  const result = await scanAlphaProxyFlows([], { fetch:mockFetch, windowBlocks:500 });
  assert.equal(result.ok, true);
  assert.equal(result.proxyAddress, ALPHA_PROXY);
  assert.equal(result.incomingEvents, 1);
  assert.equal(result.outgoingEvents, 1);
  assert.equal(result.scannedContracts, 1);
  assert.equal(result.flows[0].symbol, "TST");
  assert.equal(result.flows[0].depositCount, 1);
  assert.equal(result.flows[0].withdrawalCount, 1);
  assert.equal(result.flows[0].depositAmount, "25");
  assert.equal(result.flows[0].withdrawalAmount, "5");
  assert.equal(result.flows[0].netAmount, "20");
  assert.equal(calls.filter(call => call.method === "eth_getLogs").length, 2);
  console.log("Alpha proxy flow tests passed: incoming/outgoing filtering, metadata and exact token amounts.");
})().catch(error => { console.error(error); process.exit(1); });

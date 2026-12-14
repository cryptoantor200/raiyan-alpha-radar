"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { scanTokenProxyHistory, PROXY, TRANSFER_TOPIC } = require("../token-proxy-history");

const TOKEN = "0x1111111111111111111111111111111111111111";
const FROM = "0x2222222222222222222222222222222222222222";
const TO = "0x3333333333333333333333333333333333333333";
const topic = address => "0x" + address.slice(2).toLowerCase().padStart(64, "0");
const log = (from, to, amount, block, hash) => ({
  address: TOKEN,
  topics: [TRANSFER_TOPIC, topic(from), topic(to)],
  data: "0x" + BigInt(amount).toString(16).padStart(64, "0"),
  blockNumber: "0x" + block.toString(16),
  transactionHash: "0x" + hash.repeat(64).slice(0, 64),
  logIndex: "0x0"
});

test("scans inbound and outbound transfers to the Alpha proxy with token amounts", async () => {
  const incoming = log(FROM, PROXY, 2500000000000000000n, 900, "a");
  const outgoing = log(PROXY, TO, 1000000000000000000n, 950, "b");
  const fetchMock = async (_url, init) => {
    const request = JSON.parse(init.body);
    let result;
    if (request.method === "eth_blockNumber") result = "0x3e8";
    else if (request.method === "eth_call") {
      result = request.params[0].data === "0x313ce567" ? "0x12" : null;
    } else if (request.method === "eth_getLogs") {
      const topics = request.params[0].topics;
      result = topics[2] ? [incoming] : [outgoing];
    } else throw new Error("Unexpected RPC method " + request.method);
    return { ok: true, json: async () => ({ result }) };
  };
  const result = await scanTokenProxyHistory(TOKEN, { fetch: fetchMock, maxBlocks: 1000, chunkBlocks: 1000 });
  assert.equal(result.inboundCount, 1);
  assert.equal(result.outboundCount, 1);
  assert.equal(result.events[0].direction, "OUT_OF_ALPHA_PROXY");
  assert.equal(result.events[1].direction, "INTO_ALPHA_PROXY");
  assert.equal(result.events[1].amount, "2.5");
  assert.equal(result.firstInboundBlock, 900);
  assert.equal(result.toBlock, 1000);
});

test("rejects invalid contract addresses", async () => {
  await assert.rejects(() => scanTokenProxyHistory("not-a-contract", { fetch: async () => { throw new Error("should not fetch"); } }), /valid BSC token contract/);
});

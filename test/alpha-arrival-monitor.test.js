"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { createAlphaArrivalMonitor, PROXY, TRANSFER_TOPIC } = require("../alpha-arrival-monitor");

const TOKEN = "0x1111111111111111111111111111111111111111";
const FROM = "0x2222222222222222222222222222222222222222";
const topic = address => "0x" + address.slice(2).toLowerCase().padStart(64, "0");
const log = {
  address: TOKEN, topics: [TRANSFER_TOPIC, topic(FROM), topic(PROXY)],
  data: "0x" + (2500000000000000000n).toString(16).padStart(64, "0"),
  blockNumber: "0x64", transactionHash: "0x" + "a".repeat(64), logIndex: "0x0"
};

test("auto monitor records incoming token transfers and persists them without duplicates", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha-arrival-"));
  const stateFile = path.join(dir, "state.json");
  let head = 100, includeLog = true;
  const fetchMock = async (_url, init) => {
    const req = JSON.parse(init.body);
    let result;
    if (req.method === "eth_blockNumber") result = "0x" + head.toString(16);
    else if (req.method === "eth_getLogs") result = includeLog ? [log, log] : [];
    else if (req.method === "eth_call") result = req.params[0].data === "0x313ce567" ? "0x12" : null;
    else throw new Error("Unexpected method " + req.method);
    return { ok: true, json: async () => ({ result }) };
  };
  try {
    const monitor = createAlphaArrivalMonitor({ fetch: fetchMock, stateFile, intervalMs: 120000 });
    const first = await monitor.poll();
    assert.equal(first.detectedThisScan, 1);
    assert.equal(first.tokens.length, 1);
    assert.equal(first.tokens[0].contract, TOKEN);
    assert.equal(first.tokens[0].inboundCount, 1);
    assert.equal(first.tokens[0].events[0].amount, "2.5");
    assert.equal(first.lastScannedBlock, 100);

    head = 105; includeLog = false;
    const second = await monitor.poll();
    assert.equal(second.detectedThisScan, 0);
    assert.equal(second.tokens.length, 1);
    assert.equal(second.tokens[0].inboundCount, 1);

    const restarted = createAlphaArrivalMonitor({ fetch: fetchMock, stateFile });
    assert.equal(restarted.getState().tokens.length, 1);
    assert.equal(restarted.getState().tokens[0].contract, TOKEN);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("auto monitor waits and retries when an RPC node lags behind its reported head", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha-arrival-lag-"));
  const stateFile = path.join(dir, "state.json");
  fs.writeFileSync(stateFile, JSON.stringify({
    network: "BSC", proxyAddress: PROXY, lastScannedBlock: 100,
    initializedAt: new Date().toISOString(), lastScanAt: null, lastError: null, tokens: []
  }));
  let head = 101;
  let lagOnce = true;
  const fetchMock = async (_url, init) => {
    const req = JSON.parse(init.body);
    if (req.method === "eth_blockNumber") return { ok: true, json: async () => ({ result: "0x" + head.toString(16) }) };
    if (req.method === "eth_getLogs") {
      if (lagOnce) {
        lagOnce = false;
        return { ok: true, json: async () => ({ error: { code: -32602, message: "block range extends beyond current head block: requested 101, head 100" } }) };
      }
      return { ok: true, json: async () => ({ result: [] }) };
    }
    throw new Error("Unexpected method " + req.method);
  };
  try {
    const monitor = createAlphaArrivalMonitor({ fetch: fetchMock, stateFile });
    const first = await monitor.poll();
    assert.equal(first.lastScannedBlock, 100);
    assert.equal(first.lastError, null);

    head = 102;
    const second = await monitor.poll();
    assert.equal(second.lastScannedBlock, 102);
    assert.equal(second.lastError, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test("auto monitor fails over when configured RPC rejects address-less Transfer log scans", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha-arrival-failover-"));
  const stateFile = path.join(dir, "state.json");
  const urls = [];
  const fetchMock = async (url, init) => {
    urls.push(url);
    const req = JSON.parse(init.body);
    if (url === "https://bad-rpc.example") {
      if (req.method === "eth_blockNumber") return { ok: true, json: async () => ({ result: "0x64" }) };
      if (req.method === "eth_getLogs") return { ok: true, json: async () => ({
        error: { code: -32701, message: "Please specify an address in your request or remove restrictions" }
      }) };
    }
    if (url === "https://good-rpc.example") {
      if (req.method === "eth_blockNumber") return { ok: true, json: async () => ({ result: "0x64" }) };
      if (req.method === "eth_getLogs") return { ok: true, json: async () => ({ result: [log] }) };
      if (req.method === "eth_call") return { ok: true, json: async () => ({
        result: req.params[0].data === "0x313ce567" ? "0x12" : null
      }) };
    }
    throw new Error("Unexpected RPC request: " + url + " " + req.method);
  };
  try {
    const monitor = createAlphaArrivalMonitor({
      fetch: fetchMock, stateFile, rpcUrl: "https://bad-rpc.example",
      rpcFallbackUrls: ["https://good-rpc.example"]
    });
    const result = await monitor.poll();
    assert.equal(result.tokens.length, 1);
    assert.equal(result.tokens[0].contract, TOKEN);
    assert.equal(result.lastError, null);
    assert.ok(urls.includes("https://bad-rpc.example"));
    assert.ok(urls.includes("https://good-rpc.example"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});


test("auto monitor splits log ranges when RPC returns -32005 limit exceeded", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alpha-arrival-limit-"));
  const stateFile = path.join(dir, "state.json");
  fs.writeFileSync(stateFile, JSON.stringify({
    network: "BSC", proxyAddress: PROXY, lastScannedBlock: 0,
    initializedAt: new Date().toISOString(), lastScanAt: null, lastError: null, tokens: []
  }));
  const ranges = [];
  const fetchMock = async (_url, init) => {
    const req = JSON.parse(init.body);
    if (req.method === "eth_blockNumber") return { ok: true, json: async () => ({ result: "0x70" }) };
    if (req.method === "eth_getLogs") {
      const from = Number.parseInt(req.params[0].fromBlock, 16);
      const to = Number.parseInt(req.params[0].toBlock, 16);
      ranges.push([from, to]);
      if (to - from + 1 > 50) return { ok: true, json: async () => ({
        error: { code: -32005, message: "limit exceeded" }
      }) };
      return { ok: true, json: async () => ({ result: from <= 100 && to >= 100 ? [log] : [] }) };
    }
    if (req.method === "eth_call") return { ok: true, json: async () => ({
      result: req.params[0].data === "0x313ce567" ? "0x12" : null
    }) };
    throw new Error("Unexpected method " + req.method);
  };
  try {
    const monitor = createAlphaArrivalMonitor({ fetch: fetchMock, stateFile, chunkBlocks: 200 });
    const result = await monitor.poll();
    assert.equal(result.lastError, null);
    assert.equal(result.lastScannedBlock, 112);
    assert.equal(result.tokens.length, 1);
    assert.ok(ranges.some(([from, to]) => to - from + 1 > 50));
    assert.ok(ranges.some(([from, to]) => to - from + 1 <= 50));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

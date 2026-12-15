"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createAlphaArrivalStream } = require("../alpha-arrival-stream");
const { PROXY, TRANSFER_TOPIC } = require("../alpha-arrival-monitor");

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

class FakeWebSocket {
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.listeners = {};
    this.sent = [];
    FakeWebSocket.instances.push(this);
  }
  addEventListener(name, callback) {
    (this.listeners[name] ||= []).push(callback);
  }
  emit(name, event = {}) {
    for (const callback of this.listeners[name] || []) callback(event);
  }
  send(data) { this.sent.push(JSON.parse(data)); }
  open() { this.readyState = 1; this.emit("open"); }
  message(data) { this.emit("message", { data: JSON.stringify(data) }); }
  close() { this.readyState = 3; this.emit("close"); }
}

test("Alpha arrival stream subscribes to inbound proxy Transfer events and catches up on notifications", async () => {
  FakeWebSocket.instances.length = 0;
  let polls = 0;
  const received = [];
  const monitor = { poll: async () => { polls++; return {}; }, ingestLogs: async logs => { received.push(...logs); } };
  const stream = createAlphaArrivalStream({
    monitor, WebSocket: FakeWebSocket, url: "wss://bsc.example",
    debounceMs: 1, reconnectMinMs: 10000
  });
  try {
    stream.start();
    await pause(0);
    assert.equal(polls, 1);
    assert.equal(FakeWebSocket.instances.length, 1);

    const ws = FakeWebSocket.instances[0];
    ws.open();
    assert.equal(ws.sent.length, 1);
    assert.equal(ws.sent[0].method, "eth_subscribe");
    assert.equal(ws.sent[0].params[0], "logs");
    assert.equal(ws.sent[0].params[1].topics[0], TRANSFER_TOPIC);
    assert.equal(ws.sent[0].params[1].topics[2], "0x" + PROXY.slice(2).toLowerCase().padStart(64, "0"));

    ws.message({ jsonrpc: "2.0", id: ws.sent[0].id, result: "subscription-1" });
    await pause(0);
    assert.equal(polls, 2);
    assert.equal(stream.getStatus().subscribed, true);

    ws.message({
      jsonrpc: "2.0", method: "eth_subscription",
      params: { subscription: "subscription-1", result: { transactionHash: "0xabc" } }
    });
    await pause(10);
    assert.equal(polls, 2);
    assert.equal(received.length, 1);
    assert.equal(received[0].transactionHash, "0xabc");
  } finally {
    stream.stop();
  }
});

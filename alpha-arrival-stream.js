"use strict";

// Subscribe to only inbound BEP-20 Transfer logs for the Binance Alpha proxy.
// The existing monitor performs a one-time baseline and incremental catch-up
// only after a matching event or after a WebSocket reconnect.
const { PROXY, TRANSFER_TOPIC } = require("./alpha-arrival-monitor");

const pad = address => "0x" + address.slice(2).toLowerCase().padStart(64, "0");

function createAlphaArrivalStream(options) {
  const opts = options || {};
  const monitor = opts.monitor;
  const WebSocketImpl = opts.WebSocket || globalThis.WebSocket;
  const url = opts.url || process.env.BSC_LOGS_WS_URL || "wss://bsc-rpc.publicnode.com";
  const reconnectMinMs = Math.max(1000, Number(opts.reconnectMinMs) || 5000);
  const reconnectMaxMs = Math.max(reconnectMinMs, Number(opts.reconnectMaxMs) || 60000);
  let socket = null, reconnectTimer = null;
  let stopped = true, reconnectDelay = reconnectMinMs, subscriptionId = null;
  let requestId = 0;

  if (!monitor || typeof monitor.poll !== "function") {
    throw new Error("Alpha arrival monitor is required");
  }

  function scheduleReconnect() {
    if (stopped || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, reconnectDelay);
    reconnectDelay = Math.min(reconnectMaxMs, reconnectDelay * 2);
    if (reconnectTimer.unref) reconnectTimer.unref();
  }

  function catchUp(reason) {
    Promise.resolve().then(() => monitor.poll()).catch(error => {
      console.error("Alpha arrival " + reason + " catch-up failed:", error.message);
    });
  }

  function scheduleEventCatchUp() {
    if (eventTimer) return;
    eventTimer = setTimeout(() => {
        catchUp("event");
    }, debounceMs);
    if (eventTimer.unref) eventTimer.unref();
  }

  function connect() {
    if (stopped || socket) return;
    if (typeof WebSocketImpl !== "function") {
      console.error("Alpha arrival stream requires Node.js with global WebSocket support (Node 22+)");
      scheduleReconnect();
      return;
    }

    let ws;
    try {
      ws = new WebSocketImpl(url);
    } catch (error) {
      console.error("Alpha arrival WebSocket connection failed:", error.message);
      scheduleReconnect();
      return;
    }
    socket = ws;
    subscriptionId = null;

    ws.addEventListener("open", () => {
      if (stopped || socket !== ws) return;
      requestId += 1;
      ws.send(JSON.stringify({
        jsonrpc: "2.0",
        id: requestId,
        method: "eth_subscribe",
        params: ["logs", { topics: [TRANSFER_TOPIC, null, pad(PROXY)] }]
      }));
    });

    ws.addEventListener("message", event => {
      if (stopped || socket !== ws) return;
      let payload;
      try {
        payload = JSON.parse(typeof event.data === "string" ? event.data : String(event.data));
      } catch (error) {
        return;
      }

      if (payload.id === requestId) {
        if (payload.error || !payload.result) {
          console.error("Alpha arrival subscription rejected:", payload.error && payload.error.message || "empty subscription id");
          try { ws.close(); } catch (error) {}
          return;
        }
        subscriptionId = payload.result;
        reconnectDelay = reconnectMinMs;
        // Catch any transfers between the last saved block and subscription activation.
        catchUp("reconnect");
        return;
      }

      if (payload.method === "eth_subscription" && payload.params &&
          payload.params.subscription === subscriptionId && payload.params.result) {
        Promise.resolve().then(() => monitor.ingestLogs([payload.params.result])).catch(error => {
          console.error("Alpha arrival WebSocket event processing failed:", error.message);
        });
      }
    });

    ws.addEventListener("error", () => {
      if (socket === ws) {
        try { ws.close(); } catch (error) {}
      }
    });

    ws.addEventListener("close", () => {
      if (socket !== ws) return;
      socket = null;
      subscriptionId = null;
      scheduleReconnect();
    });
  }

  function start() {
    if (!stopped) return;
    stopped = false;
    // Establish a baseline before subscribing on first run. On later runs this
    // catches up any blocks missed while the process was offline.
    Promise.resolve().then(() => monitor.poll()).catch(error => {
      console.error("Alpha arrival startup catch-up failed:", error.message);
    }).finally(connect);
  }

  function stop() {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    eventTimer = null;
    const ws = socket;
    socket = null;
    subscriptionId = null;
    if (ws) {
      try { ws.close(); } catch (error) {}
    }
  }

  function getStatus() {
    return {
      connected: !!socket && socket.readyState === 1 && !!subscriptionId,
      subscribed: !!subscriptionId,
      websocketUrl: url
    };
  }

  return { start, stop, getStatus };
}

module.exports = { createAlphaArrivalStream };

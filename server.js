const http = require('http');
const path = require('path');
const zlib = require('zlib');
const express = require('express');
const { WebSocketServer, WebSocket } = require('ws');
const signalR = require('@microsoft/signalr');

// SignalR requires a global WebSocket implementation in Node.js
global.WebSocket = WebSocket;

const PORT = Number(process.env.PORT) || 3000;
const SOURCE_BASE = 'https://hbjodhpur.com';
const SIGNALR_URL = 'https://hbjodhpur.com:1001/bullion?user=Pride&auth=1&type=web';
const PRJ_USER = 'Pride';
const MAX_HISTORY_POINTS = 60;

const app = express();
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

/**
 * In-memory live market store fed directly by the hbjodhpur.com SignalR stream and REST APIs.
 */
const store = {
  products: [],
  refProduct: [],
  refDetails: [],
  coins: [],
  contact: null,
  alerts: [],
  bankDetails: [],
  updates: [],
  history: {},
  meta: {
    sourceUrl: 'https://hbjodhpur.com/liverate',
    connectionStatus: 'connecting',
    lastTickAt: null,
    lastCoinTickAt: null,
    tickCount: 0,
    startedAt: new Date().toISOString(),
  },
};

function decodePayload(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;

  try {
    const buf = Buffer.from(raw, 'base64');
    const jsonStr = zlib.gunzipSync(buf).toString('utf8');
    return JSON.parse(jsonStr);
  } catch {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
}

function toNumber(val) {
  if (val == null || val === '--') return null;
  const n = Number(String(val).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function recordHistory(key, bidVal, askVal) {
  const ask = toNumber(askVal);
  const bid = toNumber(bidVal);
  const val = ask ?? bid;
  if (val === null) return;

  if (!store.history[key]) {
    store.history[key] = [];
  }
  const arr = store.history[key];
  const now = Date.now();
  const last = arr[arr.length - 1];

  // Record if value changed or at least 2.5s elapsed since last sample
  if (!last || last.v !== val || now - last.t >= 2500) {
    arr.push({ t: now, v: val, bid, ask });
    if (arr.length > MAX_HISTORY_POINTS) {
      arr.shift();
    }
  }
}

function broadcast(type, payload) {
  if (wss.clients.size === 0) return;
  const msg = JSON.stringify({
    type,
    data: payload,
    meta: store.meta,
  });
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

function buildSnapshot() {
  return {
    products: store.products,
    refProduct: store.refProduct,
    refDetails: store.refDetails,
    coins: store.coins,
    contact: store.contact,
    alerts: store.alerts,
    bankDetails: store.bankDetails,
    updates: store.updates,
    history: store.history,
    meta: store.meta,
  };
}

function formatDateDMY(date) {
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

async function fetchJsonSafe(url) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function refreshRestData() {
  try {
    const bankRes = await fetchJsonSafe(`${SOURCE_BASE}/api/bullion/bankDetails?user=${PRJ_USER}`);
    if (Array.isArray(bankRes?.data)) {
      store.bankDetails = bankRes.data;
    }
  } catch (err) {
    console.warn('[REST] bankDetails fetch failed:', err.message);
  }

  try {
    const today = new Date();
    const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
    const fromDate = formatDateDMY(weekAgo);
    const toDate = formatDateDMY(today);
    const updRes = await fetchJsonSafe(
      `${SOURCE_BASE}/api/bullion/updateDetails?user=${PRJ_USER}&fromDate=${fromDate}&toDate=${toDate}`
    );
    if (Array.isArray(updRes?.data)) {
      store.updates = updRes.data.slice().reverse();
    }
  } catch (err) {
    console.warn('[REST] updateDetails fetch failed:', err.message);
  }
}

let hubConnection = null;
let lastPublishMs = 0;

function setStatus(status) {
  if (store.meta.connectionStatus !== status) {
    store.meta.connectionStatus = status;
    broadcast('status', { connectionStatus: status });
  }
}

async function startSignalRBridge() {
  if (hubConnection) {
    try {
      await hubConnection.stop();
    } catch {
      // ignore stop errors
    }
  }

  hubConnection = new signalR.HubConnectionBuilder()
    .withUrl(SIGNALR_URL, {
      skipNegotiation: true,
      transport: signalR.HttpTransportType.WebSockets,
    })
    .withAutomaticReconnect({
      nextRetryDelayInMilliseconds: (ctx) => Math.min(1000 * 2 ** ctx.previousRetryCount, 15000),
    })
    .configureLogging(signalR.LogLevel.Warning)
    .build();

  hubConnection.on('workerPublish', (raw) => {
    const parsed = decodePayload(raw);
    if (!parsed) return;

    const products = Array.isArray(parsed.products) ? parsed.products : [];
    const refProduct = Array.isArray(parsed.refProduct) ? parsed.refProduct : [];
    const refDetails = Array.isArray(parsed.refDetails) ? parsed.refDetails : [];

    store.products = products;
    store.refProduct = refProduct;
    store.refDetails = refDetails;

    for (const ref of refProduct) {
      if (ref?.symbol) {
        recordHistory(`ref:${ref.symbol}`, ref.Bid, ref.Ask);
      }
    }
    for (const prod of products) {
      if (prod?.id != null) {
        recordHistory(`prod:${prod.id}`, prod.bid, prod.ask);
      }
    }

    lastPublishMs = Date.now();
    store.meta.lastTickAt = new Date().toISOString();
    store.meta.tickCount += 1;
    store.meta.connectionStatus = 'connected';

    broadcast('rates', {
      products,
      refProduct,
      refDetails,
      history: store.history,
    });
  });

  hubConnection.on('workerPublishCoin', (raw) => {
    const parsed = decodePayload(raw);
    if (!parsed) return;
    const coins = Array.isArray(parsed.products) ? parsed.products : [];
    store.coins = coins;
    store.meta.lastCoinTickAt = new Date().toISOString();
    broadcast('coins', { coins });
  });

  hubConnection.on('contactDetails', (raw) => {
    const parsed = decodePayload(raw);
    if (!parsed) return;
    const contact = Array.isArray(parsed) ? parsed[0] || null : parsed;
    store.contact = contact;
    broadcast('contact', { contact });
  });

  hubConnection.on('alertDetails', (raw) => {
    const parsed = decodePayload(raw);
    if (!parsed) return;
    const alerts = Array.isArray(parsed) ? parsed : [];
    store.alerts = alerts;
    broadcast('alerts', { alerts });
  });

  hubConnection.onreconnecting(() => {
    setStatus('reconnecting');
  });

  hubConnection.onreconnected(async () => {
    setStatus('connected');
    try {
      await hubConnection.invoke('client', PRJ_USER);
    } catch (err) {
      console.warn('[SignalR] re-register failed:', err.message);
    }
  });

  hubConnection.onclose(() => {
    setStatus('disconnected');
    setTimeout(connectLoop, 3000);
  });

  await connectLoop();
}

async function connectLoop() {
  if (!hubConnection) return;
  if (hubConnection.state === signalR.HubConnectionState.Connected) return;

  try {
    setStatus('connecting');
    await hubConnection.start();
    await hubConnection.invoke('client', PRJ_USER);
    lastPublishMs = Date.now();
    setStatus('connected');
    console.log(`[SignalR] Connected to live bullion feed as "${PRJ_USER}"`);
  } catch (err) {
    console.warn('[SignalR] Connection failed, retrying in 3s:', err.message);
    setStatus('reconnecting');
    setTimeout(connectLoop, 3000);
  }
}

// Watchdog: if connected but silent for 25s, re-invoke client or restart
setInterval(async () => {
  if (!hubConnection) return;
  if (
    hubConnection.state === signalR.HubConnectionState.Connected &&
    lastPublishMs > 0 &&
    Date.now() - lastPublishMs > 25000
  ) {
    try {
      await hubConnection.invoke('client', PRJ_USER);
    } catch {
      try {
        await hubConnection.stop();
      } catch {
        // ignore
      }
      connectLoop();
    }
  }
}, 10000);

// API Routes
app.get('/api/snapshot', (_req, res) => {
  res.json(buildSnapshot());
});

app.get('/api/updates', async (req, res) => {
  const { fromDate, toDate } = req.query;
  if (!fromDate || !toDate) {
    return res.json({ data: store.updates });
  }
  try {
    const data = await fetchJsonSafe(
      `${SOURCE_BASE}/api/bullion/updateDetails?user=${PRJ_USER}&fromDate=${encodeURIComponent(
        fromDate
      )}&toDate=${encodeURIComponent(toDate)}`
    );
    res.json(data);
  } catch (err) {
    res.status(502).json({ code: 502, message: err.message, data: [] });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    connectionStatus: store.meta.connectionStatus,
    productsCount: store.products.length,
    coinsCount: store.coins.length,
    tickCount: store.meta.tickCount,
    lastTickAt: store.meta.lastTickAt,
  });
});

// Send full snapshot upon local WebSocket connection
wss.on('connection', (ws) => {
  ws.send(JSON.stringify({ type: 'snapshot', data: buildSnapshot(), meta: store.meta }));
});

// Fallback route to SPA
app.get('/{*splat}', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

server.listen(PORT, () => {
  console.log(`\n  Hemant Bullion Pulse running at http://localhost:${PORT}\n`);
  startSignalRBridge();
  refreshRestData();
  setInterval(refreshRestData, 5 * 60 * 1000);
});

process.on('SIGINT', async () => {
  if (hubConnection) {
    try {
      await hubConnection.stop();
    } catch {
      // ignore
    }
  }
  server.close(() => process.exit(0));
});


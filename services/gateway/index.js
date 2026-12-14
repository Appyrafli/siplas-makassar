// API Gateway: menyajikan frontend & meneruskan /api/<layanan>/* ke microservice terkait.
// Produksi: Google Cloud API Gateway + SSO Lontara+ / Firebase Auth di depan layanan ini.
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import express from 'express';
import { createService } from '../../lib/service.js';
import { url, ROOT, EVENT_BUS, PORTS } from '../../lib/config.js';

const app = createService('gateway');
const SERVICES = ['setoran', 'poin', 'iuran', 'ai', 'analitik', 'notifikasi'];

// Proxy streaming (mendukung SSE) tanpa dependensi tambahan
function proxy(target, req, res) {
  const u = new URL(target);
  const body = req.body && Object.keys(req.body).length ? JSON.stringify(req.body) : null;
  const headers = { accept: req.headers.accept || '*/*' };
  if (body) { headers['content-type'] = 'application/json'; headers['content-length'] = Buffer.byteLength(body); }
  const lib = u.protocol === 'https:' ? https : http;
  const up = lib.request(u, { method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode, { 'content-type': r.headers['content-type'] || 'application/json', 'cache-control': 'no-cache' });
    r.pipe(res);
  });
  up.on('error', () => {
    if (!res.headersSent) res.status(503).json({ error: 'Layanan sedang tidak tersedia, coba lagi sebentar.' });
  });
  res.on('close', () => up.destroy());
  if (body) up.write(body);
  up.end();
}

app.use('/api/:svc', (req, res, next) => {
  if (!SERVICES.includes(req.params.svc)) return next();
  proxy(`${url(req.params.svc)}${req.url}`, req, res);
});

app.get('/api/system/health', async (_req, res) => {
  const names = EVENT_BUS === 'local' ? [...SERVICES, 'broker'] : SERVICES;
  const results = await Promise.all(names.map(async (n) => {
    try {
      const r = await fetch(`${url(n)}/health`, { signal: AbortSignal.timeout(1500) });
      return { service: n, status: r.ok ? 'ok' : 'error' };
    } catch { return { service: n, status: 'down' }; }
  }));
  res.json({ eventBus: EVENT_BUS === 'pubsub' ? 'Google Cloud Pub/Sub' : 'Broker lokal (emulasi Pub/Sub)', services: results });
});

app.get('/api/system/events', async (_req, res) => {
  if (EVENT_BUS !== 'local') return res.json({ log: [], pending: [], deadLetters: [], info: 'Lihat Cloud Console > Pub/Sub' });
  try {
    const r = await fetch(`${url('broker')}/stats`, { signal: AbortSignal.timeout(1500) });
    res.json(await r.json());
  } catch { res.status(503).json({ error: 'Broker tidak tersedia' }); }
});

app.post('/api/system/dead-letters/replay', (req, res) => proxy(`${url('broker')}/dead-letters/replay`, req, res));

app.use(express.static(path.join(ROOT, 'public'), { extensions: ['html'] }));

app.start();
console.log(`[gateway] buka http://localhost:${process.env.PORT || PORTS.gateway}`);

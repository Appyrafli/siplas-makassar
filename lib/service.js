import express from 'express';
import { port } from './config.js';

export function createService(name) {
  const app = express();
  app.use(express.json({ limit: '8mb' }));
  app.get('/health', (_req, res) => res.json({ service: name, status: 'ok', time: new Date().toISOString() }));
  app.start = () => {
    const p = port(name);
    app.listen(p, () => console.log(`[${name}] berjalan di port ${p}`));
  };
  return app;
}

export const asyncRoute = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error(err);
    res.status(err.status || 500).json({ error: err.message });
  });

export function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

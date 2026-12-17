import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Load .env tanpa dependensi tambahan
const envFile = path.join(ROOT, '.env');
if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

const env = process.env;

export const PORTS = {
  gateway: 8080,
  setoran: 8081,
  poin: 8082,
  iuran: 8083,
  ai: 8084,
  analitik: 8085,
  notifikasi: 8086,
  broker: 8090,
};

// Di Cloud Run, setiap URL layanan diisi lewat env (mis. SETORAN_URL=https://setoran-xxx.a.run.app)
export const url = (svc) => env[`${svc.toUpperCase()}_URL`] || `http://localhost:${PORTS[svc]}`;

export const port = (svc) => Number(env.PORT || PORTS[svc]);

export const EVENT_BUS = env.EVENT_BUS || 'local'; // 'local' | 'pubsub'
export const GCP_PROJECT = env.GOOGLE_CLOUD_PROJECT || '';
export const GEMINI_API_KEY = env.GEMINI_API_KEY || '';
export const GEMINI_MODEL = env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
export const DATA_DIR = env.DATA_DIR || path.join(ROOT, 'data');

// Topologi event: topic -> layanan pelanggan (dipakai broker lokal & skrip setup Pub/Sub)
export const SUBSCRIPTIONS = {
  'pickup.requested': ['notifikasi', 'analitik'],
  'waste.classified': ['analitik'],
  'waste.deposited': ['poin', 'analitik', 'notifikasi'],
  'points.credited': ['notifikasi', 'analitik'],
  'points.redeemed': ['notifikasi', 'analitik'],
  'dues.paid': ['notifikasi', 'analitik'],
};

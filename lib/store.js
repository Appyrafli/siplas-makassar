import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';

// Database-per-service sederhana berbasis file JSON (MVP).
// Produksi: ganti dengan Firestore / Cloud SQL sesuai slide arsitektur.
export function createStore(name, seed = {}) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const file = path.join(DATA_DIR, `${name}.json`);
  let data = structuredClone(seed);
  if (fs.existsSync(file)) {
    try { data = { ...data, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; } catch { /* file rusak: mulai dari seed */ }
  }
  let timer = null;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => fs.writeFileSync(file, JSON.stringify(data, null, 2)), 50);
  };
  return { data, save };
}

export const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

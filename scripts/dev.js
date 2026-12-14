// Menjalankan seluruh microservice secara lokal dalam satu perintah: `npm start`.
// Ketik "stop poin" / "start poin" lalu Enter untuk mendemokan ketahanan (event di-retry otomatis).
import { spawn } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline';
import { ROOT, EVENT_BUS } from '../lib/config.js';

const ORDER = [...(EVENT_BUS === 'local' ? ['broker'] : []), 'setoran', 'poin', 'iuran', 'ai', 'analitik', 'notifikasi', 'gateway'];
const COLORS = [36, 33, 32, 35, 34, 31, 96, 93];
const procs = new Map();

function start(name) {
  if (procs.has(name)) return console.log(`${name} sudah berjalan`);
  const color = COLORS[ORDER.indexOf(name) % COLORS.length];
  const child = spawn(process.execPath, [path.join(ROOT, 'services', name, 'index.js')], {
    env: { ...process.env, PORT: '' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const prefix = `\x1b[${color}m[${name.padEnd(10)}]\x1b[0m `;
  const out = (d) => d.toString().split(/\r?\n/).filter(Boolean).forEach((l) => console.log(prefix + l));
  child.stdout.on('data', out);
  child.stderr.on('data', out);
  child.on('exit', (code) => { procs.delete(name); console.log(`${prefix}berhenti (kode ${code ?? 'sinyal'})`); });
  procs.set(name, child);
}

function stop(name) {
  const p = procs.get(name);
  if (!p) return console.log(`${name} tidak berjalan`);
  p.kill();
}

ORDER.forEach(start);

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (line) => {
  const [cmd, name] = line.trim().split(/\s+/);
  if (!ORDER.includes(name)) return console.log(`Perintah: stop|start <${ORDER.join('|')}>`);
  if (cmd === 'stop') stop(name);
  else if (cmd === 'start') start(name);
});

const shutdown = () => { for (const p of procs.values()) p.kill(); process.exit(0); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

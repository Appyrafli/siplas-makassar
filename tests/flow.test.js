// Tes integrasi alur event-driven: setoran → event → poin & analitik & notifikasi.
// Jalankan: npm test (pastikan `npm start` tidak sedang berjalan karena memakai port yang sama).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const GW = 'http://localhost:8080/api';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'siplas-test-'));
let proc;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (p) => (await fetch(`${GW}/${p}`)).json();
const post = async (p, body) => {
  const r = await fetch(`${GW}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  return { status: r.status, body: await r.json() };
};
async function until(fn, ms = 10000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch {}
    await sleep(200);
  }
  throw new Error('timeout');
}

before(async () => {
  proc = spawn(process.execPath, [path.join(ROOT, 'scripts', 'dev.js')], { env: { ...process.env, DATA_DIR: dataDir, GEMINI_API_KEY: '' }, stdio: 'ignore' });
  await until(async () => (await get('system/health')).services.every((s) => s.status === 'ok'), 20000);
});

after(() => {
  proc?.kill();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('jemput → timbang → poin terkredit, analitik & notifikasi diperbarui', async () => {
  const p = await post('setoran/pickups', { wargaId: 'W002', bankSampahId: 'BS02', jenis: ['PET'], estimasiKg: 2 });
  assert.equal(p.status, 201);

  const d = await post('setoran/deposits', { pickupId: p.body.id, items: [{ jenis: 'PET', kg: 2 }, { jenis: 'PP', kg: 1 }] });
  assert.equal(d.status, 201);
  assert.equal(d.body.poin, 2 * 4000 + 2500);

  const w = await until(async () => { const x = await get('poin/wallets/W002'); return x.saldo === d.body.poin && x; });
  assert.equal(w.riwayat[0].ref, d.body.id);

  const s = await until(async () => { const x = await get('analitik/summary'); return x.jumlahSetoran === 1 && x; });
  assert.equal(s.totalKg, 3);
  assert.equal(s.perJenis.PET, 2);

  const n = await until(async () => { const x = await get('notifikasi/notifications/W002'); return x.some((m) => m.judul === 'Poin masuk') && x; });
  assert.ok(n.length >= 3);

  const again = await post('setoran/deposits', { pickupId: p.body.id, items: [{ jenis: 'PET', kg: 1 }] });
  assert.equal(again.status, 409, 'penjemputan yang sama tidak boleh ditimbang dua kali');
});

test('event duplikat tidak mengkredit poin dua kali (idempoten)', async () => {
  const before = (await get('poin/wallets/W003')).saldo;
  const event = { id: 'evt-dup-1', type: 'waste.deposited', source: 'test', time: new Date().toISOString(), data: { id: 'STR-X', wargaId: 'W003', poin: 1000, totalKg: 1, bankSampahNama: 'Uji' } };
  const msg = { message: { data: Buffer.from(JSON.stringify(event)).toString('base64'), messageId: event.id } };
  for (let i = 0; i < 2; i++) {
    const r = await fetch('http://localhost:8082/events', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(msg) });
    assert.ok(r.ok);
  }
  assert.equal((await get('poin/wallets/W003')).saldo, before + 1000);
});

test('bayar iuran dengan poin memotong saldo & tagihan lunas', async () => {
  const bills = await get('iuran/bills?wargaId=W002');
  const bill = bills.find((b) => b.status === 'belum');
  const saldo = (await get('poin/wallets/W002')).saldo;
  const r = await post(`iuran/bills/${bill.id}/pay`, { metode: 'poin' });
  assert.equal(r.status, 200);
  assert.equal(r.body.status, 'lunas');
  assert.equal((await get('poin/wallets/W002')).saldo, saldo - bill.jumlah);
  const lagi = await post(`iuran/bills/${bill.id}/pay`, { metode: 'qris' });
  assert.equal(lagi.status, 409);
});

test('scan AI mode simulasi mengembalikan jenis plastik', async () => {
  const r = await post('ai/classify', { imageBase64: 'data:image/jpeg;base64,AAAA', wargaId: 'W001' });
  assert.equal(r.status, 200);
  assert.equal(r.body.simulasi, true);
  assert.ok(r.body.hargaPerKg > 0);
});

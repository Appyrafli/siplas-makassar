// Layanan Iuran Sampah: tagihan bulanan, pembayaran online (QRIS simulasi / poin), bukti bayar & transparansi.
import crypto from 'node:crypto';
import { createService, asyncRoute, httpError } from '../../lib/service.js';
import { createStore, newId } from '../../lib/store.js';
import { publish } from '../../lib/events.js';
import { url } from '../../lib/config.js';
import { WARGA, IURAN_BULANAN } from '../../lib/seed.js';

const SVC = 'iuran';
const app = createService(SVC);

const periodeList = () => {
  const now = new Date();
  return [2, 1, 0].map((m) => {
    const d = new Date(now.getFullYear(), now.getMonth() - m, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
};

function seedBills() {
  const bills = [];
  for (const w of WARGA) {
    for (const periode of periodeList()) {
      bills.push({ id: `IUR-${w.id}-${periode}`, wargaId: w.id, wargaNama: w.nama, kecamatan: w.kecamatan, periode, jumlah: IURAN_BULANAN, status: 'belum', dibayar: null });
    }
  }
  return bills;
}

const db = createStore(SVC, { bills: seedBills() });

app.get('/bills', (req, res) => {
  const { wargaId } = req.query;
  res.json(db.data.bills.filter((b) => !wargaId || b.wargaId === wargaId).sort((a, b) => b.periode.localeCompare(a.periode)));
});

app.post('/bills/:id/pay', asyncRoute(async (req, res) => {
  const bill = db.data.bills.find((b) => b.id === req.params.id);
  const { metode = 'qris' } = req.body;
  if (!bill) throw httpError(404, 'Tagihan tidak ditemukan');
  if (bill.status === 'lunas') throw httpError(409, 'Tagihan sudah lunas');
  if (!['qris', 'poin'].includes(metode)) throw httpError(400, 'Metode bayar tidak dikenal');

  if (metode === 'poin') {
    // Panggilan sinkron ke layanan Poin (butuh konfirmasi saldo sebelum tagihan ditandai lunas)
    const r = await fetch(`${url('poin')}/wallets/${bill.wargaId}/redeem`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ poin: Math.max(bill.jumlah, 1000), metode: 'iuran', ref: bill.id }),
    });
    const body = await r.json().catch(() => ({}));
    if (!r.ok) throw httpError(r.status, body.error || 'Gagal memotong poin');
  }

  bill.status = 'lunas';
  bill.metode = metode === 'qris' ? 'QRIS (simulasi)' : 'Poin SIPLAS';
  bill.dibayar = new Date().toISOString();
  bill.ref = `TRX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  db.save();
  await publish('dues.paid', { billId: bill.id, wargaId: bill.wargaId, kecamatan: bill.kecamatan, periode: bill.periode, jumlah: bill.jumlah, metode: bill.metode, ref: bill.ref }, SVC);
  res.json(bill);
}));

// Transparansi: rekap iuran terkumpul per kecamatan (dapat dibuka publik)
app.get('/transparansi', (_req, res) => {
  const rekap = {};
  for (const b of db.data.bills) {
    const r = (rekap[b.kecamatan] ||= { kecamatan: b.kecamatan, tagihan: 0, lunas: 0, terkumpul: 0 });
    r.tagihan++;
    if (b.status === 'lunas') { r.lunas++; r.terkumpul += b.jumlah; }
  }
  res.json(Object.values(rekap));
});

app.start();

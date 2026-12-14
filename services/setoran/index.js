// Layanan Setoran & Jemput: direktori bank sampah, permintaan penjemputan, penimbangan setoran.
import { createService, asyncRoute, httpError } from '../../lib/service.js';
import { createStore, newId } from '../../lib/store.js';
import { publish } from '../../lib/events.js';
import { BANK_SAMPAH, HARGA, WARGA } from '../../lib/seed.js';

const SVC = 'setoran';
const app = createService(SVC);
const db = createStore(SVC, { pickups: [], deposits: [] });

const bank = (id) => BANK_SAMPAH.find((b) => b.id === id);
const warga = (id) => WARGA.find((w) => w.id === id);

app.get('/bank-sampah', (req, res) => {
  const { kecamatan } = req.query;
  res.json(kecamatan ? BANK_SAMPAH.filter((b) => b.kecamatan === kecamatan) : BANK_SAMPAH);
});
app.get('/harga', (_req, res) => res.json(HARGA));
app.get('/warga', (_req, res) => res.json(WARGA));

app.get('/pickups', (req, res) => {
  const { wargaId, bankSampahId, status } = req.query;
  res.json(
    db.data.pickups
      .filter((p) => (!wargaId || p.wargaId === wargaId) && (!bankSampahId || p.bankSampahId === bankSampahId) && (!status || p.status === status))
      .slice(0, 100),
  );
});

app.post('/pickups', asyncRoute(async (req, res) => {
  const { wargaId, bankSampahId, jenis = [], estimasiKg, alamat, catatan = '' } = req.body;
  const w = warga(wargaId);
  const b = bank(bankSampahId);
  if (!w) throw httpError(400, 'Warga tidak ditemukan');
  if (!b) throw httpError(400, 'Bank sampah tidak ditemukan');
  const kg = Number(estimasiKg);
  if (!(kg > 0 && kg <= 500)) throw httpError(400, 'Estimasi berat harus 0–500 kg');
  const pickup = {
    id: newId('JMP'),
    wargaId: w.id,
    wargaNama: w.nama,
    kecamatan: w.kecamatan,
    alamat: alamat || w.alamat,
    bankSampahId: b.id,
    bankSampahNama: b.nama,
    jenis: jenis.filter((j) => HARGA[j]),
    estimasiKg: kg,
    catatan: String(catatan).slice(0, 300),
    status: 'diajukan',
    dibuat: new Date().toISOString(),
  };
  db.data.pickups.unshift(pickup);
  db.save();
  await publish('pickup.requested', pickup, SVC);
  res.status(201).json(pickup);
}));

app.post('/pickups/:id/accept', asyncRoute(async (req, res) => {
  const p = db.data.pickups.find((x) => x.id === req.params.id);
  if (!p) throw httpError(404, 'Permintaan tidak ditemukan');
  if (p.status !== 'diajukan') throw httpError(409, `Status sudah ${p.status}`);
  p.status = 'dijemput';
  p.dijemput = new Date().toISOString();
  db.save();
  res.json(p);
}));

app.get('/deposits', (req, res) => {
  const { wargaId, bankSampahId } = req.query;
  res.json(
    db.data.deposits.filter((d) => (!wargaId || d.wargaId === wargaId) && (!bankSampahId || d.bankSampahId === bankSampahId)).slice(0, 100),
  );
});

// Penimbangan oleh petugas bank sampah = sumber kebenaran untuk poin (bukan foto warga)
app.post('/deposits', asyncRoute(async (req, res) => {
  const { pickupId, wargaId, bankSampahId, items = [], petugas = 'Petugas' } = req.body;
  const pickup = pickupId ? db.data.pickups.find((p) => p.id === pickupId) : null;
  if (pickupId && !pickup) throw httpError(404, 'Permintaan jemput tidak ditemukan');
  if (pickup?.status === 'selesai') throw httpError(409, 'Penjemputan ini sudah ditimbang');
  const w = warga(pickup?.wargaId || wargaId);
  const b = bank(pickup?.bankSampahId || bankSampahId);
  if (!w || !b) throw httpError(400, 'Warga atau bank sampah tidak valid');

  const clean = items
    .map((i) => ({ jenis: i.jenis, kg: Math.round(Number(i.kg) * 100) / 100 }))
    .filter((i) => HARGA[i.jenis] && i.kg > 0 && i.kg <= 500);
  if (!clean.length) throw httpError(400, 'Minimal satu jenis plastik dengan berat > 0');
  for (const i of clean) i.nilai = Math.round(i.kg * HARGA[i.jenis].harga);

  const totalKg = Math.round(clean.reduce((s, i) => s + i.kg, 0) * 100) / 100;
  const nilai = clean.reduce((s, i) => s + i.nilai, 0);
  const deposit = {
    id: newId('STR'),
    pickupId: pickup?.id || null,
    wargaId: w.id,
    wargaNama: w.nama,
    kecamatan: w.kecamatan,
    bankSampahId: b.id,
    bankSampahNama: b.nama,
    items: clean,
    totalKg,
    nilai,
    poin: nilai, // 1 poin = Rp1
    petugas,
    waktu: new Date().toISOString(),
  };
  db.data.deposits.unshift(deposit);
  if (pickup) { pickup.status = 'selesai'; pickup.selesai = deposit.waktu; pickup.depositId = deposit.id; }
  db.save();
  await publish('waste.deposited', deposit, SVC);
  res.status(201).json(deposit);
}));

app.start();

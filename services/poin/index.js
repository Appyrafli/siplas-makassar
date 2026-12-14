// Layanan Poin & Wallet: mengkredit poin dari event waste.deposited dan menukar poin.
import { createService, asyncRoute, httpError } from '../../lib/service.js';
import { createStore, newId } from '../../lib/store.js';
import { publish, subscribe } from '../../lib/events.js';

const SVC = 'poin';
const app = createService(SVC);
const db = createStore(SVC, { wallets: {}, processed: [] });
const processed = new Set(db.data.processed);

const wallet = (id) => (db.data.wallets[id] ||= { wargaId: id, saldo: 0, totalDiperoleh: 0, riwayat: [] });

subscribe(app, {
  'waste.deposited': async (event) => {
    const d = event.data;
    const w = wallet(d.wargaId);
    w.saldo += d.poin;
    w.totalDiperoleh += d.poin;
    w.riwayat.unshift({ id: newId('PN'), tipe: 'kredit', poin: d.poin, ket: `Setoran ${d.totalKg} kg di ${d.bankSampahNama}`, ref: d.id, waktu: new Date().toISOString() });
    processed.add(event.id);
    db.data.processed = [...processed].slice(-5000);
    db.save();
    // Produksi: gunakan pola transactional outbox agar event turunan dijamin terkirim
    await publish('points.credited', { wargaId: d.wargaId, poin: d.poin, saldo: w.saldo, depositId: d.id }, SVC)
      .catch((e) => console.warn('[poin] publish points.credited gagal:', e.message));
  },
}, processed);

app.get('/wallets/:wargaId', (req, res) => res.json(wallet(req.params.wargaId)));

const OPSI = { pulsa: 'Tukar pulsa', tunai: 'Cairkan tunai', sembako: 'Tukar sembako', iuran: 'Bayar iuran sampah' };

app.post('/wallets/:wargaId/redeem', asyncRoute(async (req, res) => {
  const { poin, metode, ref } = req.body;
  const jumlah = Math.floor(Number(poin));
  if (!OPSI[metode]) throw httpError(400, 'Metode penukaran tidak dikenal');
  if (!(jumlah >= 1000)) throw httpError(400, 'Minimal penukaran 1.000 poin');
  const w = wallet(req.params.wargaId);
  if (w.saldo < jumlah) throw httpError(409, 'Saldo poin tidak cukup');
  w.saldo -= jumlah;
  const tx = { id: newId('PN'), tipe: 'debit', poin: jumlah, ket: ref && metode !== 'iuran' ? `${OPSI[metode]} · ${String(ref).slice(0, 80)}` : OPSI[metode], ref: ref || null, waktu: new Date().toISOString() };
  w.riwayat.unshift(tx);
  db.save();
  await publish('points.redeemed', { wargaId: w.wargaId, poin: jumlah, metode, saldo: w.saldo, txId: tx.id }, SVC);
  res.json({ ...tx, saldo: w.saldo });
}));

app.start();

// Layanan Notifikasi: mengubah event menjadi notifikasi warga & mengirimkannya real-time (SSE).
// Produksi: kanal Firebase Cloud Messaging (FCM) & WhatsApp.
import { createService } from '../../lib/service.js';
import { createStore, newId } from '../../lib/store.js';
import { subscribe } from '../../lib/events.js';

const SVC = 'notifikasi';
const app = createService(SVC);
const db = createStore(SVC, { inbox: {} });
const rp = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;
const streams = new Map(); // wargaId -> Set(res)

function notify(wargaId, judul, pesan) {
  if (!wargaId) return;
  const n = { id: newId('NTF'), judul, pesan, waktu: new Date().toISOString(), dibaca: false };
  (db.data.inbox[wargaId] ||= []).unshift(n);
  db.data.inbox[wargaId].length = Math.min(db.data.inbox[wargaId].length, 50);
  db.save();
  for (const res of streams.get(wargaId) || []) res.write(`event: notif\ndata: ${JSON.stringify(n)}\n\n`);
}

subscribe(app, {
  'pickup.requested': ({ data }) => notify(data.wargaId, 'Permintaan jemput diterima', `Petugas ${data.bankSampahNama} akan menjemput ±${data.estimasiKg} kg plastik Anda.`),
  'waste.deposited': ({ data }) => notify(data.wargaId, 'Setoran ditimbang', `${data.totalKg} kg plastik senilai ${rp(data.nilai)} tercatat di ${data.bankSampahNama}.`),
  'points.credited': ({ data }) => notify(data.wargaId, 'Poin masuk', `+${data.poin.toLocaleString('id-ID')} poin. Saldo Anda kini ${data.saldo.toLocaleString('id-ID')} poin.`),
  'points.redeemed': ({ data }) => notify(data.wargaId, 'Poin ditukar', `${data.poin.toLocaleString('id-ID')} poin dipakai. Sisa saldo ${data.saldo.toLocaleString('id-ID')} poin.`),
  'dues.paid': ({ data }) => notify(data.wargaId, 'Iuran sampah lunas', `Iuran ${data.periode} sebesar ${rp(data.jumlah)} lunas via ${data.metode}. No. bukti ${data.ref}.`),
});

app.get('/notifications/:wargaId', (req, res) => res.json(db.data.inbox[req.params.wargaId] || []));

app.post('/notifications/:wargaId/read', (req, res) => {
  for (const n of db.data.inbox[req.params.wargaId] || []) n.dibaca = true;
  db.save();
  res.json({ ok: true });
});

app.get('/stream/:wargaId', (req, res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  res.write(': connected\n\n');
  const id = req.params.wargaId;
  if (!streams.has(id)) streams.set(id, new Set());
  streams.get(id).add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); streams.get(id)?.delete(res); });
});

app.start();

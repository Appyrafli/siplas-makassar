// Layanan Analitik: membangun read-model dashboard DLH dari event (CQRS) & menyiarkan pembaruan real-time via SSE.
// Produksi: event juga dialirkan ke BigQuery untuk analisis historis.
import { createService } from '../../lib/service.js';
import { createStore } from '../../lib/store.js';
import { subscribe } from '../../lib/events.js';

const SVC = 'analitik';
const app = createService(SVC);
const empty = () => ({
  totalKg: 0, totalNilai: 0, jumlahSetoran: 0, warga: [],
  perJenis: {}, perKecamatan: {}, stokBankSampah: {},
  permintaanJemput: 0, scanAI: 0, scanLayak: 0,
  iuranTerkumpul: 0, iuranTransaksi: 0, iuranPerKecamatan: {},
  poinDikredit: 0, poinDitukar: 0,
  harian: {}, aktivitas: [],
});
const db = createStore(SVC, empty());
const s = db.data;

const clients = new Set();
const broadcast = (type) => {
  const payload = `event: update\ndata: ${JSON.stringify({ type, summary: summary() })}\n\n`;
  for (const res of clients) res.write(payload);
};

const aktivitas = (text, type) => {
  s.aktivitas.unshift({ text, type, waktu: new Date().toISOString() });
  s.aktivitas.length = Math.min(s.aktivitas.length, 30);
};
const today = () => new Date().toISOString().slice(0, 10);

const handlers = {
  'pickup.requested': ({ data }) => {
    s.permintaanJemput++;
    aktivitas(`${data.wargaNama} (${data.kecamatan}) mengajukan jemput ±${data.estimasiKg} kg`, 'jemput');
  },
  'waste.deposited': ({ data }) => {
    s.totalKg = Math.round((s.totalKg + data.totalKg) * 100) / 100;
    s.totalNilai += data.nilai;
    s.jumlahSetoran++;
    if (!s.warga.includes(data.wargaId)) s.warga.push(data.wargaId);
    const k = (s.perKecamatan[data.kecamatan] ||= { kg: 0, setoran: 0 });
    k.kg = Math.round((k.kg + data.totalKg) * 100) / 100;
    k.setoran++;
    const stok = (s.stokBankSampah[data.bankSampahNama] ||= {});
    for (const i of data.items) {
      s.perJenis[i.jenis] = Math.round(((s.perJenis[i.jenis] || 0) + i.kg) * 100) / 100;
      stok[i.jenis] = Math.round(((stok[i.jenis] || 0) + i.kg) * 100) / 100;
    }
    s.harian[today()] = Math.round(((s.harian[today()] || 0) + data.totalKg) * 100) / 100;
    aktivitas(`${data.totalKg} kg plastik ditimbang di ${data.bankSampahNama}`, 'setoran');
  },
  'waste.classified': ({ data }) => {
    s.scanAI++;
    if (data.layakSetor) s.scanLayak++;
    aktivitas(`Scan AI Gemini: ${data.jenis}${data.simulasi ? ' (simulasi)' : ''}`, 'ai');
  },
  'points.credited': ({ data }) => { s.poinDikredit += data.poin; },
  'points.redeemed': ({ data }) => {
    s.poinDitukar += data.poin;
    aktivitas(`${data.poin.toLocaleString('id-ID')} poin ditukar (${data.metode})`, 'poin');
  },
  'dues.paid': ({ data }) => {
    s.iuranTerkumpul += data.jumlah;
    s.iuranTransaksi++;
    s.iuranPerKecamatan[data.kecamatan] = (s.iuranPerKecamatan[data.kecamatan] || 0) + data.jumlah;
    aktivitas(`Iuran ${data.periode} warga ${data.kecamatan} lunas via ${data.metode}`, 'iuran');
  },
};

const wrapped = Object.fromEntries(Object.entries(handlers).map(([t, fn]) => [t, async (e) => { fn(e); db.save(); broadcast(t); }]));
subscribe(app, wrapped);

function summary() {
  return { ...s, wargaAktif: s.warga.length, warga: undefined, diperbarui: new Date().toISOString() };
}

app.get('/summary', (_req, res) => res.json(summary()));

app.get('/stream', (req, res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  res.write(`event: update\ndata: ${JSON.stringify({ type: 'init', summary: summary() })}\n\n`);
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 20000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

app.start();

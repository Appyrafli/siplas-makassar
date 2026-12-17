// Layanan AI Agent: klasifikasi jenis plastik dari foto & asisten edukasi pemilahan memakai Gemini API.
// Tanpa GEMINI_API_KEY, layanan berjalan dalam mode simulasi agar demo tetap bisa dijalankan.
import { createService, asyncRoute, httpError } from '../../lib/service.js';
import { publish } from '../../lib/events.js';
import { GEMINI_API_KEY, GEMINI_MODEL } from '../../lib/config.js';
import { HARGA } from '../../lib/seed.js';

const SVC = 'ai';
const app = createService(SVC);
const JENIS = Object.keys(HARGA);

async function gemini(parts, json = false) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2, ...(json ? { responseMimeType: 'application/json' } : {}) },
    }),
    signal: AbortSignal.timeout(30000),
  });
  const body = await res.json();
  if (!res.ok) throw httpError(502, `Gemini: ${body.error?.message || res.status}`);
  return body.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || '').join('') || '';
}

const PROMPT_KLASIFIKASI = `Kamu adalah asisten bank sampah di Kota Makassar. Analisis foto sampah ini.
Jawab HANYA JSON dengan format:
{"jenis": salah satu dari ${JSON.stringify([...JENIS, 'BUKAN_PLASTIK'])},
 "objek": "nama benda singkat dalam bahasa Indonesia",
 "layakSetor": true/false,
 "keyakinan": angka 0-1,
 "tips": ["maksimal 3 tips singkat cara memilah/membersihkan sebelum disetor"]}`;

function simulasi(seed = '') {
  let h = 0;
  for (const c of seed.slice(0, 2000)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const contoh = [
    { jenis: 'PET', objek: 'Botol air mineral', tips: ['Kosongkan dan bilas botol', 'Lepas label dan tutup (tutup = PP)', 'Pipihkan agar hemat tempat'] },
    { jenis: 'HDPE', objek: 'Botol sampo', tips: ['Bilas sisa sabun', 'Pisahkan dari plastik lain'] },
    { jenis: 'PP', objek: 'Gelas plastik minuman', tips: ['Bilas sisa minuman', 'Lepas sedotan dan tutup'] },
    { jenis: 'LDPE', objek: 'Kantong plastik', tips: ['Pastikan kering dan bersih', 'Kumpulkan dan lipat menjadi satu'] },
  ];
  return { ...contoh[h % contoh.length], layakSetor: true, keyakinan: 0.75, simulasi: true };
}

app.post('/classify', asyncRoute(async (req, res) => {
  const { imageBase64, mimeType = 'image/jpeg', wargaId } = req.body;
  if (!imageBase64) throw httpError(400, 'Foto wajib diunggah');
  const data = imageBase64.replace(/^data:[^;]+;base64,/, '');
  if (data.length > 7_000_000) throw httpError(413, 'Foto terlalu besar (maks ±5 MB)');

  let hasil;
  if (GEMINI_API_KEY) {
    try {
      const text = await gemini([{ inline_data: { mime_type: mimeType, data } }, { text: PROMPT_KLASIFIKASI }], true);
      hasil = JSON.parse(text.replace(/```json|```/g, '').trim());
      if (Array.isArray(hasil)) hasil = hasil[0];
      if (!hasil || typeof hasil !== 'object') throw new Error('format tidak dikenali');
      hasil.simulasi = false;
    } catch (e) {
      // Fallback agar layanan tetap jalan saat Gemini sibuk (503) atau respons tak terbaca.
      console.warn('[ai] Gemini gagal, pakai simulasi:', e.message);
      hasil = simulasi(data);
    }
  } else {
    hasil = simulasi(data);
  }
  const info = HARGA[hasil.jenis];
  hasil.namaJenis = info?.nama || 'Bukan plastik / tidak dikenali';
  hasil.kodeResin = info?.kode || null;
  hasil.hargaPerKg = info?.harga || 0;
  hasil.layakSetor = Boolean(info) && hasil.layakSetor !== false;

  publish('waste.classified', { wargaId: wargaId || null, jenis: hasil.jenis, layakSetor: hasil.layakSetor, simulasi: hasil.simulasi }, SVC)
    .catch((e) => console.warn('[ai] publish gagal:', e.message));
  res.json(hasil);
}));

const FAQ = [
  [/styro|gabus/i, 'Styrofoam (PS, kode 6) sulit didaur ulang dan harganya rendah. Kurangi pemakaiannya; jika ada, bersihkan dan setor terpisah.'],
  [/sachet|kemasan kopi|multilayer/i, 'Sachet/multilayer (kode 7) bernilai rendah. Kumpulkan dalam keadaan bersih; beberapa bank sampah menerimanya untuk ecobrick atau kerajinan.'],
  [/kantong|kresek/i, 'Kantong plastik (LDPE, kode 4) bisa disetor jika kering dan bersih. Lipat dan kumpulkan dalam satu kantong.'],
  [/botol|aqua|mineral/i, 'Botol minum (PET, kode 1) paling bernilai. Bilas, lepas label dan tutup, lalu pipihkan sebelum disetor.'],
  [/poin|tukar/i, 'Setiap setoran yang ditimbang petugas otomatis menjadi poin (1 poin = Rp1). Poin bisa ditukar pulsa, sembako, tunai, atau membayar iuran sampah.'],
  [/iuran|retribusi/i, 'Iuran sampah bisa dibayar langsung di menu Iuran via QRIS atau poin, tanpa lewat perantara. Bukti bayar dan rekap per kecamatan tersedia secara transparan.'],
];

app.post('/chat', asyncRoute(async (req, res) => {
  const pertanyaan = String(req.body.pertanyaan || '').slice(0, 500);
  if (!pertanyaan.trim()) throw httpError(400, 'Pertanyaan kosong');
  if (GEMINI_API_KEY) {
    try {
      const jawaban = await gemini([{ text: `Kamu "Daeng Pilah", asisten edukasi pemilahan sampah plastik untuk warga Makassar di aplikasi SIPLAS (mini-app Lontara+). Jawab singkat (maks 4 kalimat), ramah, bahasa Indonesia sederhana, mudah dibacakan pembaca layar. Jangan gunakan markdown.\nPertanyaan: ${pertanyaan}` }]);
      if (jawaban.trim()) return res.json({ jawaban: jawaban.trim(), simulasi: false });
    } catch (e) {
      console.warn('[ai] Gemini gagal, pakai FAQ:', e.message);
    }
  }
  const hit = FAQ.find(([re]) => re.test(pertanyaan));
  res.json({ jawaban: hit ? hit[1] : 'Pisahkan plastik menurut jenisnya (lihat kode segitiga di kemasan), bersihkan dan keringkan, lalu setor ke bank sampah terdekat atau ajukan penjemputan.', simulasi: true });
}));

app.get('/status', (_req, res) => res.json({ gemini: Boolean(GEMINI_API_KEY), model: GEMINI_MODEL }));

app.start();

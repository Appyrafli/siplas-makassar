# SIPLAS Makassar ♻️

**Rancang Bangun Sistem Informasi Pengolahan Sampah Plastik Berbasis Microservices dengan Arsitektur Event-Driven**
MVP untuk **Makassar Hackathon 2026, Track Public Services**. Dirancang sebagai mini-app ekosistem **Lontara+**.

SIPLAS menghubungkan **warga**, **bank sampah**, dan **DLH Kota Makassar** secara real-time:

| Aplikasi | URL lokal | Fitur |
|---|---|---|
| Warga (mobile) | `/warga` | Scan jenis plastik (Gemini), ajukan jemput + peta bank sampah, dompet poin dan penukaran, bayar iuran sampah (QRIS simulasi / poin) dengan bukti dan transparansi, asisten edukasi "Daeng Pilah" (teks/suara), notifikasi real-time |
| Operator bank sampah | `/operator` | Antrian jemput, penimbangan per jenis plastik → poin otomatis |
| Dashboard DLH | `/dashboard` | KPI live (kg, nilai, warga aktif, iuran), grafik per jenis/kecamatan, stok bank sampah, observabilitas event bus |

Aksesibilitas: ukuran teks A−/A+, mode kontras tinggi, **Bacakan** (text-to-speech), input suara, label ARIA, `aria-live`, dan navigasi keyboard.

## Arsitektur

```
 Warga / Operator / DLH (Web, mini-app Lontara+)
                     │ HTTPS
              ┌──────▼──────┐
              │ API Gateway │  (static + proxy + SSE)
              └──────┬──────┘
  ┌─────────┬────────┼────────┬──────────┬────────────┐
Setoran    Poin    Iuran     AI       Analitik    Notifikasi
 & Jemput  Wallet           (Gemini)   (CQRS)     (SSE → FCM/WA)
  │  publish ▲ │     │        │           ▲            ▲
  └──────────┴─┴─────┴────────┴──► EVENT BUS ──push───┘
        Google Cloud Pub/Sub (produksi) / broker lokal (dev)
```

| Event (topic) | Penerbit | Pelanggan |
|---|---|---|
| `pickup.requested` | setoran | notifikasi, analitik |
| `waste.classified` | ai | analitik |
| `waste.deposited` | setoran | **poin**, analitik, notifikasi |
| `points.credited` / `points.redeemed` | poin | notifikasi, analitik |
| `dues.paid` | iuran | notifikasi, analitik |

Prinsip yang diterapkan:
- **Database per layanan.** MVP memakai file JSON; produksi memakai Firestore/Cloud SQL.
- **Komunikasi asinkron via event.**
- **Consumer idempoten.** Pub/Sub bersifat *at-least-once*.
- **Retry dengan backoff dan dead-letter queue.**
- **CQRS read-model** untuk dashboard.
- **Poin hanya dari timbangan petugas** (anti-kecurangan).

Broker lokal (`services/broker`) meniru format *push subscription* Pub/Sub. Karena itu kode layanan sama persis di lokal maupun di Cloud Run (`EVENT_BUS=pubsub`).

## Menjalankan secara lokal

Butuh Node.js ≥ 20.

```bash
npm install
cp .env.example .env     # opsional: isi GEMINI_API_KEY
npm start                # menjalankan 8 proses (gateway, broker, 6 layanan)
```

Buka **http://localhost:8080**. Tanpa `GEMINI_API_KEY`, layanan AI berjalan dalam **mode simulasi**.

**Demo ketahanan:** di terminal `npm start`, ketik `stop poin`, lalu lakukan setoran di Operator. Broker akan retry. Setelah itu ketik `start poin`: poin tetap masuk dan tidak dobel.

**Tes integrasi:** hentikan dulu `npm start`, lalu jalankan:

```bash
npm test
```

## Deploy ke Google Cloud

### 1. Siapkan proyek Google Cloud (sekali saja)
1. Buka <https://console.cloud.google.com> dan login dengan akun Google.
2. Akun baru: klik **Start free / Mulai gratis**, isi data dan kartu (verifikasi saja; dapat kredit gratis US$300 selama 90 hari, tidak ditagih otomatis).
3. Klik pemilih proyek di atas → **New Project** → nama mis. `siplas-makassar` → **Create**. Catat **Project ID**-nya.
4. Pastikan proyek terhubung ke billing: menu ☰ → **Billing** → *Link a billing account*.

### 2. (Opsional) API key Gemini
Buat di <https://aistudio.google.com/apikey>. Tanpa kunci, fitur Scan AI tetap jalan dalam mode simulasi.

### 3. Deploy dari Cloud Shell
Klik ikon **Cloud Shell** (`>_`) di kanan atas konsol, lalu jalankan:

```bash
git clone https://github.com/Appyrafli/siplas-makassar.git
cd siplas-makassar
PROJECT_ID=isi-project-id GEMINI_API_KEY=isi-kunci-atau-kosongkan bash deploy/deploy.sh
```

Proses ±10–15 menit (jawab `Y` jika ditanya). Di akhir muncul `Selesai. Buka: https://siplas-gateway-xxxx.a.run.app` — itu link demo HTTPS untuk juri; kamera Scan bisa dipakai langsung dari HP.

Skrip ini:
- membangun satu image (layanan dipilih lewat env `SERVICE`);
- men-deploy 7 layanan ke **Cloud Run** (layanan ber-state dikunci 1 instance);
- membuat topic dan *push subscription* **Pub/Sub** beserta dead-letter topic dan izin IAM-nya.

Update setelah ada perubahan kode: `git pull && PROJECT_ID=... bash deploy/deploy.sh`.

> Biaya: layanan memakai `--min-instances 1` agar demo tidak lambat, sehingga memakan kredit selama aktif. Setelah penjurian, hapus dengan
> `for s in gateway setoran poin iuran ai analitik notifikasi; do gcloud run services delete siplas-$s --region asia-southeast2 -q; done`.

> Catatan MVP: layanan di-deploy `--allow-unauthenticated` dan penyimpanan JSON berada di `/tmp`. Untuk produksi:
> - autentikasi OIDC pada push subscription, SSO Lontara+/Firebase Auth di gateway;
> - Firestore/Cloud SQL;
> - Secret Manager untuk kunci API.

## Teknologi Google
- **Cloud Run**: hosting tiap microservice.
- **Cloud Pub/Sub**: event bus.
- **Gemini API** (`gemini-3.5-flash-lite`): klasifikasi foto plastik dan asisten edukasi.
- **Google Antigravity**: lingkungan pengembangan (sesuai Panduan).
- **Roadmap**: Firebase Auth/FCM, Firestore, BigQuery + Looker Studio.

## Struktur
```
lib/          konfigurasi, event bus (publish/subscribe), store, data contoh
services/     gateway, broker, setoran, poin, iuran, ai, analitik, notifikasi
public/       frontend (HTML + Tailwind CDN + JS modul, tanpa build step)
tests/        tes integrasi alur event-driven (node:test)
deploy/       skrip Cloud Run + Pub/Sub
```

## Skenario uji coba untuk juri (±5 menit)
Buka tiga tab: **Warga** (`/warga`, sebaiknya di HP), **Operator** (`/operator`), dan **Dashboard DLH** (`/dashboard`).

1. **Scan AI** — Warga → menu *Scan* → izinkan kamera → jepret botol/gelas plastik → *Kenali dengan AI*. Gemini menampilkan jenis plastik (PET/HDPE/PP…), harga per kg, dan cara memilah.
2. **Ajukan jemput** — Warga → *Jemput* → pilih lokasi di peta & bank sampah → *Kirim permintaan*. Event `pickup.requested` terbit; permintaan langsung muncul di antrean tab Operator.
3. **Timbang** — Operator → pilih bank sampah yang sama → *Terima & jemput* → *Timbang* → isi berat per jenis → *Simpan timbangan & kredit poin*. Event `waste.deposited` → layanan Poin mengkredit saldo → warga menerima notifikasi real-time (🔔).
4. **Tukar poin** — Warga → Beranda → *Pulsa / Sembako / Tunai* → pilih nominal → struk & kode voucher muncul; saldo berkurang dan tercatat di riwayat.
5. **Bayar iuran** — Warga → *Iuran* → *Pakai poin* atau *Bayar QRIS* (simulasi).
6. **Dashboard DLH** — tonase per jenis & kecamatan, iuran terkumpul, dan log event diperbarui otomatis (SSE) tanpa refresh.
7. **Ketahanan event-driven** — Beranda (`/`) menampilkan *Status layanan (live)* dan log event; consumer idempoten sehingga event ganda tidak mengkredit poin dua kali.

Aksesibilitas: tombol **A−/A+**, **Kontras**, dan **Bacakan** (text-to-speech) di header aplikasi warga.

## Deklarasi (sesuai Panduan Makassar Hackathon 2026)
- **Pustaka pihak ketiga** (open-source, via CDN/npm):
  - Express;
  - @google-cloud/pubsub;
  - Tailwind CSS (CDN);
  - Leaflet + peta OpenStreetMap;
  - Chart.js.
- **API pihak ketiga**: Google Gemini API.
- **Bantuan AI**: sebagian kode dibuat dengan bantuan asisten AI (GitHub Copilot) dan ditinjau tim.
- **Data ilustratif**: data warga, lokasi bank sampah, harga plastik, dan nominal iuran adalah **contoh untuk demo**, bukan data resmi. Saat pilot, data diganti dengan Satu Data Makassar / DLH.
- **Pembayaran QRIS** masih **simulasi**. Produksi memakai payment gateway resmi Pemkot.

## Tim
**Kuda Hitam Kesiangan**
- Muh. Fachri Akbar (Hacker)
- Muh. Rafli (Hipster)
- Muh. Reski Ramadani (Hustler)

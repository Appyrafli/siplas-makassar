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

Jalankan di Cloud Shell:

```bash
PROJECT_ID=proyek-anda GEMINI_API_KEY=xxx bash deploy/deploy.sh
```

Skrip ini:
- membangun satu image (layanan dipilih lewat env `SERVICE`);
- men-deploy 7 layanan ke **Cloud Run**;
- membuat topic dan *push subscription* **Pub/Sub** beserta dead-letter topic.

> Catatan MVP: layanan di-deploy `--allow-unauthenticated` dan penyimpanan JSON berada di `/tmp`. Untuk produksi:
> - autentikasi OIDC pada push subscription, SSO Lontara+/Firebase Auth di gateway;
> - Firestore/Cloud SQL;
> - Secret Manager untuk kunci API.

## Teknologi Google
- **Cloud Run**: hosting tiap microservice.
- **Cloud Pub/Sub**: event bus.
- **Gemini API** (`gemini-2.5-flash`): klasifikasi foto plastik dan asisten edukasi.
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
[Nama 1] (Hacker) · [Nama 2] (Hipster) · [Nama 3] (Hustler)

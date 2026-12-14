// Data contoh (ILUSTRATIF) untuk MVP/demo. Ganti dengan data Satu Data Makassar / DLH saat pilot.

export const KECAMATAN = [
  'Biringkanaya', 'Bontoala', 'Kepulauan Sangkarrang', 'Makassar', 'Mamajang', 'Manggala', 'Mariso', 'Panakkukang',
  'Rappocini', 'Tallo', 'Tamalanrea', 'Tamalate', 'Ujung Pandang', 'Ujung Tanah', 'Wajo',
];

export const WARGA = [
  { id: 'W001', nama: 'Andi Pratama', kecamatan: 'Tamalate', alamat: 'Jl. Daeng Tata Raya No. 12' },
  { id: 'W002', nama: 'Siti Rahmawati', kecamatan: 'Rappocini', alamat: 'Jl. Sultan Alauddin Lr. 3' },
  { id: 'W003', nama: 'Rahman Daeng Ngalle', kecamatan: 'Panakkukang', alamat: 'Jl. Pengayoman Blok C' },
];

export const BANK_SAMPAH = [
  { id: 'BS01', nama: 'Bank Sampah Unit Tamalate 01', kecamatan: 'Tamalate', lat: -5.1840, lng: 119.4020, jam: 'Sen–Sab 08.00–15.00' },
  { id: 'BS02', nama: 'Bank Sampah Unit Rappocini 03', kecamatan: 'Rappocini', lat: -5.1700, lng: 119.4320, jam: 'Sen–Jum 09.00–16.00' },
  { id: 'BS03', nama: 'Bank Sampah Unit Panakkukang 02', kecamatan: 'Panakkukang', lat: -5.1480, lng: 119.4460, jam: 'Sel–Sab 08.00–14.00' },
  { id: 'BS04', nama: 'Bank Sampah Unit Manggala 01', kecamatan: 'Manggala', lat: -5.1650, lng: 119.4900, jam: 'Sen–Sab 08.00–15.00' },
  { id: 'BS05', nama: 'Bank Sampah Unit Tallo 04', kecamatan: 'Tallo', lat: -5.1100, lng: 119.4380, jam: 'Sen–Jum 08.00–15.00' },
  { id: 'BS06', nama: 'Bank Sampah Unit Biringkanaya 02', kecamatan: 'Biringkanaya', lat: -5.0880, lng: 119.5150, jam: 'Sen–Sab 08.00–16.00' },
  { id: 'BS07', nama: 'Bank Sampah Unit Tamalanrea 01', kecamatan: 'Tamalanrea', lat: -5.1300, lng: 119.4880, jam: 'Sen–Jum 09.00–15.00' },
  { id: 'BS08', nama: 'Bank Sampah Induk Kota Makassar', kecamatan: 'Ujung Pandang', lat: -5.1380, lng: 119.4120, jam: 'Sen–Sab 08.00–16.00' },
];

// Harga beli per kg (ilustratif)
export const HARGA = {
  PET: { nama: 'PET (botol minum)', kode: 1, harga: 4000 },
  HDPE: { nama: 'HDPE (galon, botol sampo)', kode: 2, harga: 3500 },
  PVC: { nama: 'PVC (pipa, kabel)', kode: 3, harga: 500 },
  LDPE: { nama: 'LDPE (kantong plastik)', kode: 4, harga: 1500 },
  PP: { nama: 'PP (gelas plastik, tutup botol)', kode: 5, harga: 2500 },
  PS: { nama: 'PS (styrofoam)', kode: 6, harga: 300 },
  MULTILAYER: { nama: 'Multilayer / sachet', kode: 7, harga: 200 },
};

export const IURAN_BULANAN = 10000; // Rp/bulan per rumah tangga (ilustratif)

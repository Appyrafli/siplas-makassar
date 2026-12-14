import { api, rp, num, waktu, esc, $, toast, speak, listen, stream, bindA11yControls } from '/js/common.js';

bindA11yControls();
const state = { warga: [], wargaId: localStorage.getItem('siplas-warga') || 'W001', bank: [], harga: {}, scan: null, map: null, markers: {}, stopNotif: null, unread: 0 };
const me = () => state.warga.find((w) => w.id === state.wargaId);

// ---------- Navigasi ----------
function go(view) {
  document.querySelectorAll('[data-view]').forEach((s) => { s.hidden = s.dataset.view !== view; });
  document.querySelectorAll('nav [data-go]').forEach((b) => {
    const active = b.dataset.go === view;
    b.classList.toggle('text-green-700', active);
    b.classList.toggle('font-bold', active);
    if (active) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  $('#konten').focus({ preventScroll: true });
  window.scrollTo(0, 0);
  if (view === 'scan' && !fotoData) bukaKamera(); else if (view !== 'scan') tutupKamera();
  if (view === 'jemput') initMap();
  if (view === 'iuran') loadIuran();
  if (view === 'notif') loadNotif(true);
  if (view === 'beranda') loadBeranda();
}
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => go(b.dataset.go)));
$('#btnNotif').addEventListener('click', () => go('notif'));

// ---------- Beranda ----------
const STATUS = { diajukan: ['Menunggu petugas', 'bg-amber-100 text-amber-800'], dijemput: ['Sedang dijemput', 'bg-sky-100 text-sky-800'], selesai: ['Selesai ditimbang', 'bg-green-100 text-green-800'] };

async function loadBeranda() {
  const [w, pickups, bills] = await Promise.all([
    api(`poin/wallets/${state.wargaId}`),
    api(`setoran/pickups?wargaId=${state.wargaId}`),
    api(`iuran/bills?wargaId=${state.wargaId}`),
  ]);
  $('#saldo').textContent = num(w.saldo);
  $('#totalPoin').textContent = num(w.totalDiperoleh);
  $('#riwayat').innerHTML = w.riwayat.slice(0, 8).map((r) => `
    <li class="py-2 flex justify-between gap-2"><span>${esc(r.ket)}<br><span class="text-xs text-slate-400">${waktu(r.waktu)}</span></span>
    <b class="${r.tipe === 'kredit' ? 'text-green-700' : 'text-red-600'} whitespace-nowrap">${r.tipe === 'kredit' ? '+' : '−'}${num(r.poin)}</b></li>`).join('')
    || '<li class="py-2 text-slate-400">Belum ada poin. Setor plastik pertama Anda!</li>';
  $('#listJemput').innerHTML = pickups.slice(0, 4).map((p) => `
    <li class="flex justify-between items-center gap-2 bg-slate-50 rounded-xl p-3"><span><b>${esc(p.id)}</b> · ±${p.estimasiKg} kg<br><span class="text-xs text-slate-500">${esc(p.bankSampahNama)}</span></span>
    <span class="chip ${STATUS[p.status][1]}">${STATUS[p.status][0]}</span></li>`).join('')
    || '<li class="text-slate-400">Belum ada permintaan jemput.</li>';
  const belum = bills.filter((b) => b.status !== 'lunas');
  $('#infoIuran').textContent = belum.length ? `${belum.length} tagihan belum dibayar` : 'Semua lunas ✓';
}

document.querySelectorAll('[data-tukar]').forEach((b) => b.addEventListener('click', async () => {
  const metode = b.dataset.tukar;
  const input = prompt(`Jumlah poin yang ditukar ke ${metode} (min. 1.000):`, '1000');
  if (!input) return;
  try {
    const r = await api(`poin/wallets/${state.wargaId}/redeem`, { body: { poin: Number(input), metode } });
    toast(`Berhasil menukar ${num(r.poin)} poin. Sisa ${num(r.saldo)} poin.`, 'ok');
    speak(`Berhasil menukar ${r.poin} poin.`);
    loadBeranda();
  } catch (e) { toast(e.message, 'error'); }
}));

// ---------- Scan AI (kamera langsung + galeri) ----------
let fotoData = null;
const cam = { stream: null, facing: 'environment' };

function tampilFoto(dataUrl) {
  fotoData = dataUrl;
  $('#preview').src = dataUrl;
  $('#preview').classList.remove('hidden');
  $('#fotoHint').classList.add('hidden');
  $('#btnScan').disabled = false;
  $('#btnUlang').classList.remove('hidden');
}

async function bukaKamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    toast('Kamera langsung butuh HTTPS/localhost. Membuka kamera bawaan…');
    $('#foto').setAttribute('capture', 'environment');
    $('#foto').click();
    $('#foto').removeAttribute('capture');
    return;
  }
  tutupKamera();
  try {
    cam.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: cam.facing }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
  } catch (e) {
    toast(e.name === 'NotAllowedError' ? 'Izin kamera ditolak. Aktifkan izin kamera di browser.' : 'Kamera tidak tersedia, gunakan Galeri.', 'error');
    return;
  }
  const v = $('#video');
  v.srcObject = cam.stream;
  v.style.transform = cam.facing === 'user' ? 'scaleX(-1)' : '';
  v.classList.remove('hidden');
  $('#bingkai').classList.remove('hidden');
  $('#preview').classList.add('hidden');
  $('#fotoHint').classList.add('hidden');
  $('#btnUlang').classList.add('hidden');
  $('#btnScan').disabled = true;
  $('#hasilScan').classList.add('hidden');
  const multi = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').length > 1;
  $('#btnFlip').classList.toggle('hidden', !multi);
  $('#btnKamera').textContent = '⚪';
  $('#btnKamera').setAttribute('aria-label', 'Jepret foto');
  speak('Kamera aktif. Arahkan ke sampah plastik lalu tekan tombol jepret.');
}

function tutupKamera() {
  cam.stream?.getTracks().forEach((t) => t.stop());
  cam.stream = null;
  $('#video').classList.add('hidden');
  $('#bingkai').classList.add('hidden');
  $('#btnFlip').classList.add('hidden');
  $('#btnKamera').textContent = '📷';
  $('#btnKamera').setAttribute('aria-label', 'Buka kamera');
}

function jepret() {
  const v = $('#video');
  const s = Math.min(1, 1024 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas');
  c.width = v.videoWidth * s; c.height = v.videoHeight * s;
  const ctx = c.getContext('2d');
  if (cam.facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
  ctx.drawImage(v, 0, 0, c.width, c.height);
  tutupKamera();
  tampilFoto(c.toDataURL('image/jpeg', 0.8));
  navigator.vibrate?.(50);
}

$('#btnKamera').addEventListener('click', () => (cam.stream ? jepret() : bukaKamera()));
$('#btnFlip').addEventListener('click', () => { cam.facing = cam.facing === 'user' ? 'environment' : 'user'; bukaKamera(); });
$('#btnUlang').addEventListener('click', bukaKamera);

$('#foto').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  tutupKamera();
  tampilFoto(await kompres(file));
  e.target.value = '';
});

// Perkecil foto sebelum dikirim (hemat kuota warga)
function kompres(file) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1024 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = img.width * s; c.height = img.height * s;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.8));
    };
    img.src = URL.createObjectURL(file);
  });
}

$('#btnScan').addEventListener('click', async () => {
  const btn = $('#btnScan');
  btn.disabled = true; btn.textContent = 'Menganalisis…';
  try {
    const h = await api('ai/classify', { body: { imageBase64: fotoData, mimeType: 'image/jpeg', wargaId: state.wargaId } });
    state.scan = h;
    $('#hasilScan').classList.remove('hidden');
    $('#hasilScan').innerHTML = `
      <div class="flex items-start gap-3">
        <div class="w-14 h-14 rounded-xl ${h.layakSetor ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-700'} grid place-items-center text-xl font-extrabold" aria-label="${h.kodeResin ? `Kode resin ${h.kodeResin}` : 'Bukan plastik'}">${h.kodeResin ? `♻${h.kodeResin}` : '✕'}</div>
        <div class="flex-1">
          <p class="text-xs text-slate-500">${h.simulasi ? 'Mode simulasi (tanpa kunci Gemini)' : 'Dianalisis oleh Gemini'} · keyakinan ${Math.round((h.keyakinan || 0) * 100)}%</p>
          <p class="font-bold text-lg">${esc(h.objek)}</p>
          <p class="text-sm">${esc(h.namaJenis)}</p>
          ${h.layakSetor ? `<p class="text-green-700 font-semibold text-sm">Laku ${rp(h.hargaPerKg)}/kg di bank sampah</p>` : '<p class="text-red-600 font-semibold text-sm">Tidak diterima bank sampah</p>'}
        </div>
      </div>
      <ul class="list-disc pl-5 text-sm mt-3 space-y-1">${(h.tips || []).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      ${h.layakSetor ? '<button id="scanJemput" class="mt-3 w-full bg-green-700 text-white rounded-xl py-3 font-bold">Ajukan jemput untuk plastik ini</button>' : ''}`;
    speak(`${h.objek}. ${h.namaJenis}. ${h.layakSetor ? `Laku ${h.hargaPerKg} rupiah per kilo.` : 'Tidak diterima bank sampah.'} ${(h.tips || []).join('. ')}`);
    $('#scanJemput')?.addEventListener('click', () => {
      go('jemput');
      document.querySelectorAll('#jenisJemput input').forEach((i) => { i.checked = i.value === h.jenis; });
    });
  } catch (e) { toast(e.message, 'error'); }
  btn.disabled = false; btn.textContent = 'Kenali dengan AI';
});

// ---------- Jemput + Peta ----------
function initMap() {
  if (state.map || !window.L) { state.map?.invalidateSize(); return; }
  state.map = L.map('peta').setView([-5.147, 119.432], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(state.map);
  for (const b of state.bank) {
    state.markers[b.id] = L.marker([b.lat, b.lng], { title: b.nama }).addTo(state.map)
      .bindPopup(`<b>${esc(b.nama)}</b><br>${esc(b.jam)}`)
      .on('click', () => { $('#bank').value = b.id; bankInfo(); });
  }
  setTimeout(() => state.map.invalidateSize(), 100);
  bankInfo();
}
function bankInfo() {
  const b = state.bank.find((x) => x.id === $('#bank').value);
  if (!b) return;
  $('#bankInfo').textContent = `${b.kecamatan} · ${b.jam}`;
  if (state.map) { state.map.setView([b.lat, b.lng], 14); state.markers[b.id]?.openPopup(); }
}
$('#bank').addEventListener('change', bankInfo);

$('#formJemput').addEventListener('submit', async (e) => {
  e.preventDefault();
  const jenis = [...document.querySelectorAll('#jenisJemput input:checked')].map((i) => i.value);
  try {
    const p = await api('setoran/pickups', { body: { wargaId: state.wargaId, bankSampahId: $('#bank').value, jenis, estimasiKg: Number($('#kg').value), alamat: $('#alamat').value, catatan: $('#catatan').value } });
    toast(`Permintaan ${p.id} terkirim ke ${p.bankSampahNama}`, 'ok');
    speak('Permintaan jemput terkirim. Petugas akan segera datang.');
    go('beranda');
  } catch (err) { toast(err.message, 'error'); }
});

// ---------- Iuran ----------
async function loadIuran() {
  const [bills, rekap, w] = await Promise.all([api(`iuran/bills?wargaId=${state.wargaId}`), api('iuran/transparansi'), api(`poin/wallets/${state.wargaId}`)]);
  $('#tagihan').innerHTML = bills.map((b) => `
    <li class="border rounded-xl p-3">
      <div class="flex justify-between items-center"><span><b>${bulan(b.periode)}</b><br><span class="text-sm">${rp(b.jumlah)}</span></span>
      ${b.status === 'lunas' ? `<span class="chip bg-green-100 text-green-800">Lunas · ${esc(b.ref)}</span>` : '<span class="chip bg-red-100 text-red-700">Belum bayar</span>'}</div>
      ${b.status === 'lunas' ? '' : `<div class="grid grid-cols-2 gap-2 mt-2 text-sm">
        <button data-bayar="${b.id}" data-metode="qris" class="bg-green-700 text-white rounded-lg py-2 font-semibold">Bayar QRIS</button>
        <button data-bayar="${b.id}" data-metode="poin" class="bg-amber-500 text-white rounded-lg py-2 font-semibold disabled:opacity-40" ${w.saldo < Math.max(b.jumlah, 1000) ? 'disabled title="Poin belum cukup"' : ''}>Pakai poin</button></div>`}
    </li>`).join('');
  $('#tagihan').querySelectorAll('[data-bayar]').forEach((btn) => btn.addEventListener('click', () => bayar(btn.dataset.bayar, btn.dataset.metode)));
  $('#transparansi').innerHTML = rekap.map((r) => `<tr class="border-t"><td class="py-1.5">${esc(r.kecamatan)}</td><td>${r.lunas}/${r.tagihan}</td><td class="text-right">${rp(r.terkumpul)}</td></tr>`).join('');
}
const bulan = (p) => new Date(`${p}-01`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });

async function bayar(id, metode) {
  if (metode === 'qris' && !(await qrisDialog(id))) return;
  try {
    const b = await api(`iuran/bills/${id}/pay`, { body: { metode } });
    $('#bukti').classList.remove('hidden');
    $('#bukti').innerHTML = `<p class="text-green-700 font-extrabold text-lg">✓ Pembayaran berhasil</p>
      <dl class="text-sm grid grid-cols-2 gap-y-1 mt-2"><dt class="text-slate-500">No. bukti</dt><dd class="font-mono">${esc(b.ref)}</dd>
      <dt class="text-slate-500">Periode</dt><dd>${bulan(b.periode)}</dd><dt class="text-slate-500">Jumlah</dt><dd>${rp(b.jumlah)}</dd>
      <dt class="text-slate-500">Metode</dt><dd>${esc(b.metode)}</dd><dt class="text-slate-500">Waktu</dt><dd>${waktu(b.dibayar)}</dd></dl>`;
    speak(`Pembayaran iuran ${bulan(b.periode)} berhasil.`);
    loadIuran();
  } catch (e) { toast(e.message, 'error'); }
}

function qrisDialog(id) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'rounded-2xl p-5 max-w-xs w-full';
    d.innerHTML = `<h2 class="font-bold text-lg">QRIS (simulasi)</h2><p class="text-xs text-slate-500">Pindai dengan e-wallet/m-banking. Produksi: payment gateway resmi Pemkot.</p>
      <div class="my-3 grid place-items-center">${fakeQr(id)}</div>
      <div class="grid grid-cols-2 gap-2"><button value="0" class="border rounded-lg py-2">Batal</button><button value="1" class="bg-green-700 text-white rounded-lg py-2 font-semibold">Sudah bayar</button></div>`;
    document.body.appendChild(d);
    d.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { d.close(); d.remove(); resolve(b.value === '1'); }));
    d.showModal();
  });
}
function fakeQr(seed) {
  let h = 7;
  const cells = [];
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) {
    h = (h * 31 + seed.charCodeAt((x + y) % seed.length) + x * y) >>> 0;
    const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
    const on = finder ? (x % 14 === 0 || x % 14 === 6 || y % 14 === 0 || y % 14 === 6 || (x % 14 >= 2 && x % 14 <= 4 && y % 14 >= 2 && y % 14 <= 4)) : h % 3 === 0;
    if (on) cells.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
  }
  return `<svg viewBox="-1 -1 23 23" class="w-44 h-44 qr" role="img" aria-label="Kode QR pembayaran simulasi"><rect x="-1" y="-1" width="23" height="23" fill="#fff"/><g fill="#111">${cells.join('')}</g></svg>`;
}

// ---------- Tanya Daeng Pilah ----------
function bubble(text, me) {
  const li = document.createElement('li');
  li.className = `max-w-[85%] rounded-2xl px-3 py-2 text-sm ${me ? 'ml-auto bg-green-700 text-white' : 'bg-white shadow'}`;
  li.textContent = text;
  $('#chat').appendChild(li);
  li.scrollIntoView({ behavior: 'smooth' });
  return li;
}
async function tanya(q) {
  if (!q.trim()) return;
  bubble(q, true);
  const wait = bubble('…', false);
  try {
    const r = await api('ai/chat', { body: { pertanyaan: q } });
    wait.textContent = r.jawaban;
    speak(r.jawaban);
  } catch (e) { wait.textContent = e.message; }
}
$('#formChat').addEventListener('submit', (e) => { e.preventDefault(); tanya($('#tanya').value); $('#tanya').value = ''; });
document.querySelectorAll('.sugesti').forEach((b) => b.addEventListener('click', () => tanya(b.textContent)));
$('#btnMic').addEventListener('click', () => listen((t) => tanya(t), (on) => { $('#btnMic').textContent = on ? '⏺' : '🎤'; }));

// ---------- Notifikasi real-time ----------
async function loadNotif(markRead = false) {
  const list = await api(`notifikasi/notifications/${state.wargaId}`);
  state.unread = list.filter((n) => !n.dibaca).length;
  updateBadge();
  $('#listNotif').innerHTML = list.map((n) => `<li class="bg-white rounded-xl shadow p-3 ${n.dibaca ? '' : 'border-l-4 border-green-600'}"><p class="font-semibold">${esc(n.judul)}</p><p class="text-sm">${esc(n.pesan)}</p><p class="text-xs text-slate-400">${waktu(n.waktu)}</p></li>`).join('')
    || '<li class="text-slate-400">Belum ada notifikasi.</li>';
  if (markRead && state.unread) { await api(`notifikasi/notifications/${state.wargaId}/read`, { method: 'POST' }); state.unread = 0; updateBadge(); }
}
function updateBadge() {
  $('#badge').textContent = state.unread;
  $('#badge').classList.toggle('hidden', !state.unread);
}
function listenNotif() {
  state.stopNotif?.();
  state.stopNotif = stream(`notifikasi/stream/${state.wargaId}`, (n) => {
    state.unread++;
    updateBadge();
    toast(`${n.judul}: ${n.pesan}`, 'ok');
    speak(`${n.judul}. ${n.pesan}`);
    if (!$('[data-view="beranda"]').hidden) loadBeranda();
    if (!$('[data-view="notif"]').hidden) loadNotif(true);
  }, 'notif');
}

// ---------- Init ----------
async function gantiWarga() {
  state.wargaId = $('#pilihWarga').value;
  localStorage.setItem('siplas-warga', state.wargaId);
  $('#alamat').value = me()?.alamat || '';
  listenNotif();
  loadNotif();
  go('beranda');
}

(async function init() {
  try {
    [state.warga, state.bank, state.harga] = await Promise.all([api('setoran/warga'), api('setoran/bank-sampah'), api('setoran/harga')]);
  } catch (e) { toast('Layanan belum siap, muat ulang halaman sebentar lagi', 'error'); return; }
  if (!me()) state.wargaId = state.warga[0].id;
  $('#pilihWarga').innerHTML = state.warga.map((w) => `<option class="text-slate-800" value="${w.id}">${esc(w.nama)}</option>`).join('');
  $('#pilihWarga').value = state.wargaId;
  $('#pilihWarga').addEventListener('change', gantiWarga);
  $('#bank').innerHTML = state.bank.map((b) => `<option value="${b.id}">${esc(b.nama)}</option>`).join('');
  const terdekat = state.bank.find((b) => b.kecamatan === me().kecamatan);
  if (terdekat) $('#bank').value = terdekat.id;
  $('#jenisJemput').innerHTML = Object.entries(state.harga).map(([k, v], i) => `
    <label class="flex items-center gap-2 border rounded-lg p-2"><input type="checkbox" value="${k}" ${i === 0 ? 'checked' : ''} class="w-4 h-4 accent-green-700" /> <span>${k} <span class="text-xs text-slate-500">${rp(v.harga)}/kg</span></span></label>`).join('');
  gantiWarga();
})();

// Utilitas bersama frontend SIPLAS
export async function api(path, opts = {}) {
  const res = await fetch(`/api/${path}`, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: opts.body ? { 'content-type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Gagal (${res.status})`);
  return data;
}

export const rp = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;
export const num = (n, d = 0) => Number(n || 0).toLocaleString('id-ID', { maximumFractionDigits: d });
export const waktu = (iso) => new Date(iso).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const $ = (sel, root = document) => root.querySelector(sel);

// ---------- Aksesibilitas ----------
const A11Y_KEY = 'siplas-a11y';
export const a11y = JSON.parse(localStorage.getItem(A11Y_KEY) || '{"scale":1,"contrast":false,"voice":false}');
export function applyA11y() {
  document.documentElement.style.fontSize = `${16 * a11y.scale}px`;
  document.documentElement.classList.toggle('hc', a11y.contrast);
  localStorage.setItem(A11Y_KEY, JSON.stringify(a11y));
  document.querySelectorAll('[data-a11y-state]').forEach((el) => {
    const k = el.dataset.a11yState;
    el.setAttribute('aria-pressed', String(Boolean(a11y[k])));
  });
}
export function bindA11yControls(root = document) {
  root.querySelectorAll('[data-a11y]').forEach((btn) => btn.addEventListener('click', () => {
    const act = btn.dataset.a11y;
    if (act === 'bigger') a11y.scale = Math.min(1.5, +(a11y.scale + 0.125).toFixed(3));
    if (act === 'smaller') a11y.scale = Math.max(0.875, +(a11y.scale - 0.125).toFixed(3));
    if (act === 'contrast') a11y.contrast = !a11y.contrast;
    if (act === 'voice') { a11y.voice = !a11y.voice; speak(a11y.voice ? 'Mode suara aktif.' : 'Mode suara nonaktif.', true); }
    applyA11y();
  }));
  applyA11y();
}

export function speak(text, force = false) {
  if (!('speechSynthesis' in window) || (!force && !a11y.voice)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'id-ID';
  u.rate = 0.95;
  speechSynthesis.speak(u);
}

export function listen(onText, onState) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Perangkat belum mendukung input suara'); return; }
  const r = new SR();
  r.lang = 'id-ID';
  r.interimResults = false;
  r.onresult = (e) => onText(e.results[0][0].transcript);
  r.onend = () => onState?.(false);
  r.onerror = () => onState?.(false);
  onState?.(true);
  r.start();
}

// ---------- Toast (diumumkan ke pembaca layar) ----------
export function toast(msg, type = 'info') {
  let box = document.getElementById('toast');
  if (!box) {
    box = document.createElement('div');
    box.id = 'toast';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    box.className = 'fixed top-4 left-1/2 -translate-x-1/2 z-[2000] flex flex-col gap-2 w-[92%] max-w-sm';
    document.body.appendChild(box);
  }
  const el = document.createElement('div');
  const color = type === 'error' ? 'bg-red-600' : type === 'ok' ? 'bg-green-700' : 'bg-slate-800';
  el.className = `${color} text-white px-4 py-3 rounded-xl shadow-lg text-sm`;
  el.textContent = msg;
  box.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

export function stream(path, onMessage, eventName = 'update') {
  let es;
  const connect = () => {
    es = new EventSource(`/api/${path}`);
    es.addEventListener(eventName, (e) => onMessage(JSON.parse(e.data)));
    es.onerror = () => { es.close(); setTimeout(connect, 3000); };
  };
  connect();
  return () => es.close();
}

export const JENIS_WARNA = { PET: '#1e88e5', HDPE: '#43a047', PVC: '#8e24aa', LDPE: '#fb8c00', PP: '#00897b', PS: '#e53935', MULTILAYER: '#6d4c41' };

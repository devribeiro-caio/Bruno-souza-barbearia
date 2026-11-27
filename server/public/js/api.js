/* Cliente REST do painel e da pagina publica. */
(function (global) {
  'use strict';

  const BASE = (global.API_BASE || '').replace(/\/$/, '');
  const KEY = 'bruno-souza.token';
  const UKEY = 'bruno-souza.user';

  // Em Android/producao pode ser necessario apontar para o servidor:
  // window.API_BASE = 'http://192.168.0.215:4000'
  function url(path) { return BASE + (path.startsWith('/') ? path : '/' + path); }

  function token() { return localStorage.getItem(KEY); }
  function setToken(t) { t ? localStorage.setItem(KEY, t) : localStorage.removeItem(KEY); }
  function user() { try { return JSON.parse(localStorage.getItem(UKEY) || 'null'); } catch (_) { return null; } }
  function setUser(u) { u ? localStorage.setItem(UKEY, JSON.stringify(u)) : localStorage.removeItem(UKEY); }

  async function request(path, opts = {}) {
    const headers = { Accept: 'application/json', ...(opts.headers || {}) };
    if (opts.body !== undefined && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const tk = token();
    if (tk) headers.Authorization = 'Bearer ' + tk;

    let res;
    try {
      res = await fetch(url(path), {
        method: opts.method || 'GET',
        headers,
        body: opts.body !== undefined ? (opts.body instanceof FormData ? opts.body : JSON.stringify(opts.body)) : undefined,
        signal: opts.signal,
      });
    } catch (err) {
      if (err.name === 'AbortError') throw err;
      throw new Error('Servidor indisponivel. Verifique se a API esta no ar (' + (err.message || 'sem rede') + ').');
    }

    let data = null;
    const text = await res.text();
    try { data = text ? JSON.parse(text) : null; } catch (_) { data = { raw: text }; }

    if (res.status === 401 && tk) { setToken(null); setUser(null); global.dispatchEvent(new CustomEvent('unauthorized')); }
    if (!res.ok) {
      const e = new Error((data && data.error) || ('Erro ' + res.status));
      e.status = res.status;
      e.details = data && data.details;
      throw e;
    }
    return data;
  }

  const get = (p, q) => request(p + (q ? '?' + new URLSearchParams(Object.entries(q).filter(([, v]) => v !== '' && v !== undefined && v !== null)).toString() : ''));
  const post = (p, b) => request(p, { method: 'POST', body: b });
  const put = (p, b) => request(p, { method: 'PUT', body: b });
  const patch = (p, b) => request(p, { method: 'PATCH', body: b });
  const del = (p, q) => request(p + (q ? '?' + new URLSearchParams(q) : ''), { method: 'DELETE' });

  /* ---------- helpers de apresentacao ---------- */
  const brl = (cents) => 'R$ ' + ((Number(cents) || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const brlInput = (cents) => ((Number(cents) || 0) / 100).toFixed(2).replace('.', ',');
  const parseBRL = (str) => {
    if (str === null || str === undefined || str === '') return null;
    const n = Number(String(str).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  };
  const diaSemana = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const meses = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = () => iso(new Date());
  const addDays = (dateStr, n) => { const [y, m, d] = dateStr.split('-').map(Number); const dt = new Date(y, m - 1, d); dt.setDate(dt.getDate() + n); return iso(dt); };
  const weekdayOf = (dateStr) => { const [y, m, d] = dateStr.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
  const labelDate = (dateStr) => { const [y, m, d] = dateStr.split('-').map(Number); const dt = new Date(y, m - 1, d); return `${diaSemana[dt.getDay()]}, ${d} de ${meses[m - 1]}`; };
  const labelDateTime = (s) => { const str = String(s); return `${str.slice(8, 10)}/${str.slice(5, 7)} ${str.slice(11, 16)}`; };
  const hm = (s) => String(s).slice(11, 16);
  const dur = (min) => (min < 60 ? `${min}min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, '0') : ''}`);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initials = (name) => String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  const STATUS = {
    pendente: { label: 'Pendente', cls: 'warn' },
    confirmado: { label: 'Confirmado', cls: 'info' },
    concluido: { label: 'Concluído', cls: 'ok' },
    cancelado: { label: 'Cancelado', cls: 'muted' },
    falta: { label: 'Falta', cls: 'danger' },
  };

  global.API = {
    request, get, post, put, patch, del,
    token, setToken, user, setUser,
    brl, brlInput, parseBRL, iso, today, addDays, weekdayOf, labelDate, labelDateTime, hm, dur, esc, initials, STATUS,
    BASE,
  };
})(window);



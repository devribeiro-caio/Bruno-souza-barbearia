/** Formatacao de dinheiro, datas e duracoes no padrao brasileiro. */

const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
const DIAS_CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];

export const brl = (cents) =>
  'R$ ' +
  (Math.round(Number(cents) || 0) / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const brlShort = (cents) => {
  const v = Math.round(Number(cents) || 0) / 100;
  if (v >= 1000) return 'R$ ' + (v / 1000).toFixed(v >= 10000 ? 0 : 1).replace('.', ',') + ' mil';
  return 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
};

/** Converte centavos digitados ("1.234,56" ou "1234.56") em centavos. */
export const toCents = (str) => {
  if (str === null || str === undefined || str === '') return 0;
  const n = Number(String(str).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};

export const dur = (min) => {
  const m = Math.round(Number(min) || 0);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h${String(r).padStart(2, '0')}` : `${h}h`;
};

/** "2026-11-16 09:30:00" -> "09:30" */
export const hm = (s) => {
  const str = String(s || '');
  if (str.length >= 16 && str.includes(' ')) return str.slice(11, 16);
  return str.slice(0, 5);
};

export const dateOf = (s) => String(s || '').slice(0, 10);

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const parseIso = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
};

export const addDays = (dateStr, n) => {
  const d = parseIso(dateStr);
  d.setDate(d.getDate() + n);
  return iso(d);
};

export const today = () => iso(new Date());

export const weekday = (dateStr) => parseIso(dateStr).getDay();

export const labelDate = (dateStr) => {
  const d = parseIso(dateStr);
  return `${DIAS_CURTO[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
};

export const labelDateLong = (dateStr) => {
  const d = parseIso(dateStr);
  return `${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`;
};

export const dayNum = (dateStr) => parseIso(dateStr).getDate();

export const isToday = (dateStr) => dateStr === today();

export const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

export const onlyDigits = (s) => String(s || '').replace(/\D/g, '');

export const maskPhone = (s) => {
  const d = String(s || '').replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

export const STATUS = {
  pendente: { label: 'Pendente', color: 'warn' },
  confirmado: { label: 'Confirmado', color: 'info' },
  concluido: { label: 'Concluido', color: 'ok' },
  cancelado: { label: 'Cancelado', color: 'muted' },
  falta: { label: 'Falta', color: 'danger' },
};

export const PAYMENTS = [
  { value: 'dinheiro', label: 'Dinheiro' },
  { value: 'pix', label: 'Pix' },
  { value: 'credito', label: 'Credito' },
  { value: 'debito', label: 'Debito' },
  { value: 'outro', label: 'Outro' },
];



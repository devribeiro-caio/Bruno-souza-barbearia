/**
 * Cliente REST do app mobile.
 * O endereco do servidor fica salvo no aparelho (AsyncStorage), entao cada
 * barbeiro pode apontar para a maquina onde a API roda na rede local.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const K_TOKEN = 'bruno-souza.token';
const K_USER = 'bruno-souza.user';
const K_BASE = 'bruno-souza.base';

const FALLBACK = 'http://192.168.0.215:4000';
const fromConfig = Constants.expoConfig?.extra?.apiBase || Constants.manifest2?.extra?.expoConfig?.extra?.apiBase;

const runtime = {
  base: String(fromConfig || FALLBACK).replace(/\/+$/, ''),
  token: null,
  user: null,
};

export const getBase = () => runtime.base;

/** Aceita "192.168.0.215:4000", "192.168.0.215" ou URL completa. */
export function normalizeBase(input) {
  let s = String(input || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
  s = s.replace(/\/+$/, '');
  // sem porta e sem ser localhost: assume 4000, o padrao do sistema
  if (!/:\d+$/.test(s.replace(/^https?:\/\//, '')) && !/^(localhost|127)/i.test(s)) s += ':4000';
  return s;
}

export async function loadRuntime() {
  try {
    const [base, token, user] = await AsyncStorage.multiGet([K_BASE, K_TOKEN, K_USER]).then((pairs) => pairs.map((p) => p[1]));
    if (base) runtime.base = String(base).replace(/\/+$/, '');
    if (token) runtime.token = token;
    if (user) runtime.user = JSON.parse(user);
  } catch (_) {
    /* primeiro uso: segue com o padrao */
  }
  return { base: runtime.base, token: runtime.token, user: runtime.user };
}

export async function setBase(url) {
  const clean = normalizeBase(url) || FALLBACK;
  runtime.base = clean;
  await AsyncStorage.setItem(K_BASE, clean);
  return clean;
}

function url(path, query) {
  let u = runtime.base + (path.startsWith('/') ? path : '/' + path);
  if (query) {
    const qs = Object.entries(query)
      .filter(([, v]) => v !== '' && v !== null && v !== undefined)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');
    if (qs) u += '?' + qs;
  }
  return u;
}

export class ApiError extends Error {
  constructor(message, status, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request(path, { method = 'GET', body, query, auth = true, silent = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && runtime.token) headers.Authorization = 'Bearer ' + runtime.token;

  let res;
  try {
    res = await fetch(url(path, query), {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    const e = new ApiError(
      'Nao foi possivel falar com o servidor.\nConfira o endereco no Configuracoes e se a API esta no ar na mesma rede Wi-Fi.',
      0,
    );
    e.offline = true;
    e.cause = err;
    throw e;
  }

  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { raw: text };
  }

  if (res.status === 401 && runtime.token) await clearSession();
  if (!res.ok) {
    throw new ApiError((data && (data.error || data.message)) || `Erro ${res.status}`, res.status, data && data.details);
  }
  return data;
}

async function persistSession(token, user) {
  runtime.token = token || null;
  runtime.user = user || null;
  if (token) await AsyncStorage.setItem(K_TOKEN, token);
  else await AsyncStorage.removeItem(K_TOKEN);
  if (user) await AsyncStorage.setItem(K_USER, JSON.stringify(user));
  else await AsyncStorage.removeItem(K_USER);
}

async function clearSession() {
  await persistSession(null, null);
}

export const getSession = () => ({ token: runtime.token, user: runtime.user });

export const api = {
  loadRuntime,
  getBase,
  setBase,
  normalizeBase,
  request,
  getSession,

  /* ---- sessao ---- */
  async login(email, password) {
    const data = await request('/api/auth/login', { method: 'POST', body: { email, password }, auth: false });
    await persistSession(data.token, data.user);
    return data.user;
  },
  async me() {
    const data = await request('/api/auth/me');
    if (data && data.user) await persistSession(runtime.token, data.user);
    return data && data.user;
  },
  async logout() {
    await clearSession();
  },
  changePassword(oldPassword, newPassword) {
    return request('/api/auth/password', { method: 'PUT', body: { current_password: oldPassword, new_password: newPassword } });
  },

  /* ---- dados mestres ---- */
  bootstrap() {
    return request('/api/bootstrap', { auth: false, silent: true });
  },
  services(query) {
    return request('/api/services', { query });
  },
  categories() {
    return request('/api/categories');
  },
  staff(query) {
    return request('/api/staff', { query });
  },

  /* ---- agenda ---- */
  agenda(query) {
    return request('/api/appointments/agenda', { query });
  },
  appointment(id) {
    return request(`/api/appointments/${id}`);
  },
  availability(query) {
    return request('/api/appointments/availability', { query, auth: false });
  },
  createAppointment(body) {
    return request('/api/appointments', { method: 'POST', body });
  },
  publicBooking(body) {
    return request('/api/appointments/public', { method: 'POST', body, auth: false });
  },
  lookupAppointment(code) {
    return request('/api/appointments/lookup', { query: { code }, auth: false });
  },
  updateAppointment(id, body) {
    return request(`/api/appointments/${id}`, { method: 'PUT', body });
  },
  setStatus(id, status, extra) {
    return request(`/api/appointments/${id}/status`, { method: 'PATCH', body: { status, ...(extra || {}) } });
  },

  /* ---- clientes ---- */
  customers(q) {
    return request('/api/customers', { query: { q, limit: 60 } });
  },
  customer(id) {
    return request(`/api/customers/${id}`);
  },

  /* ---- relatorios e configuracoes ---- */
  summary(query) {
    return request('/api/reports/summary', { query });
  },
  dayReport(date) {
    return request('/api/reports/day', { query: { date } });
  },
  occupancy(query) {
    return request('/api/reports/occupancy', { query });
  },
  settings() {
    return request('/api/settings', { auth: false });
  },
  saveSettings(body) {
    return request('/api/settings', { method: 'PUT', body });
  },
  activity() {
    return request('/api/settings/activity', { query: { limit: 20 } });
  },
};

export default api;



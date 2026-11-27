'use strict';
const { ApiError } = require('./errors');

const RE_PHONE = /^(?:\+?55\s?)?(?:\(\d{2}\)\s?)?9?\d{4,5}[-\s]?\d{4}$/;
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;
const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
const RE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const RE_DATETIME = /^\d{4}-\d{2}-\d{2}[T ]([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;

const isNil = (v) => v === undefined || v === null || v === '';

const rules = {
  /** Texto obrigatorio com tamanho maximo. */
  str(field, { min = 1, max = 255, label } = {}) {
    return (value) => {
      if (isNil(value)) throw ApiError.badRequest(`${label || field} e obrigatorio`);
      const s = String(value).trim();
      if (s.length < min) throw ApiError.badRequest(`${label || field} e muito curto`);
      if (s.length > max) throw ApiError.badRequest(`${label || field} deve ter no maximo ${max} caracteres`);
      return s;
    };
  },
  optStr(field, { max = 255 } = {}) {
    return (value) => {
      if (isNil(value)) return null;
      const s = String(value).trim();
      if (s.length > max) throw ApiError.badRequest(`${field} deve ter no maximo ${max} caracteres`);
      return s;
    };
  },
  // `def` definido (mesmo null) torna o campo opcional com esse padrao.
  int(field, { min = -Infinity, max = Infinity, def } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (def !== undefined) return def;
        throw ApiError.badRequest(`${field} e obrigatorio`);
      }
      const n = Number(value);
      if (!Number.isFinite(n) || !Number.isInteger(n)) throw ApiError.badRequest(`${field} deve ser um numero inteiro`);
      if (n < min || n > max) throw ApiError.badRequest(`${field} deve estar entre ${min} e ${max}`);
      return n;
    };
  },
  num(field, { min = -Infinity, max = Infinity, def } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (def !== undefined) return def;
        throw ApiError.badRequest(`${field} e obrigatorio`);
      }
      const n = Number(value);
      if (!Number.isFinite(n)) throw ApiError.badRequest(`${field} deve ser numerico`);
      if (n < min || n > max) throw ApiError.badRequest(`${field} deve estar entre ${min} e ${max}`);
      return n;
    };
  },
  /** Preco: aceita "45,90", 45.9 ou 4590 (centavos) e devolve sempre centavos. */
  moneyCents(field, { min = 0, max = 10_000_000, def, allowZero = true } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (def !== undefined) return def;
        throw ApiError.badRequest(`${field} e obrigatorio`);
      }
      const raw = String(value).trim().replace(/[R$\s]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0) throw ApiError.badRequest(`${field} invalido`);
      const cents = Math.round(n * 100);
      if (cents === 0 && !allowZero) throw ApiError.badRequest(`${field} deve ser maior que zero`);
      if (cents < min || cents > max) throw ApiError.badRequest(`${field} fora do intervalo permitido`);
      return cents;
    };
  },
  bool(field, { def = false } = {}) {
    return (value) => {
      if (isNil(value)) return def;
      if (typeof value === 'boolean') return value;
      return /^(1|true|yes|sim|on)$/i.test(String(value));
    };
  },
  date(field, { required = true, label } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (!required) return null;
        throw ApiError.badRequest(`${label || field} e obrigatorio (AAAA-MM-DD)`);
      }
      const s = String(value).slice(0, 10);
      if (!RE_DATE.test(s)) throw ApiError.badRequest(`${label || field} invalido, use AAAA-MM-DD`);
      const d = new Date(`${s}T00:00:00`);
      if (Number.isNaN(d.getTime()) || d.getFullYear() !== +s.slice(0, 4)) {
        throw ApiError.badRequest(`${label || field} e uma data inexistente`);
      }
      return s;
    };
  },
  time(field, { required = true } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (!required) return null;
        throw ApiError.badRequest(`${field} e obrigatorio (HH:MM)`);
      }
      const s = String(value).slice(0, 5);
      if (!RE_TIME.test(s)) throw ApiError.badRequest(`${field} invalido, use HH:MM`);
      return s;
    };
  },
  datetime(field, { required = true, label } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (!required) return null;
        throw ApiError.badRequest(`${label || field} e obrigatorio`);
      }
      const s = String(value).trim();
      if (!RE_DATETIME.test(s)) throw ApiError.badRequest(`${label || field} invalido, use AAAA-MM-DDTHH:MM`);
      const norm = s.replace(' ', 'T');
      const local = `${norm.slice(0, 10)} ${norm.slice(11, 16)}:00`;
      if (Number.isNaN(new Date(local.replace(' ', 'T')).getTime())) {
        throw ApiError.badRequest(`${label || field} e uma data invalida`);
      }
      return local; // 'YYYY-MM-DD HH:MM:SS' direto para o MySQL
    };
  },
  email(field = 'email', { required = false } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (required) throw ApiError.badRequest(`${field} e obrigatorio`);
        return null;
      }
      const s = String(value).trim().toLowerCase();
      if (!RE_EMAIL.test(s)) throw ApiError.badRequest(`${field} invalido`);
      return s.slice(0, 160);
    };
  },
  phone(field = 'telefone', { required = true } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (required) throw ApiError.badRequest(`${field} e obrigatorio`);
        return null;
      }
      const s = String(value).trim();
      if (!RE_PHONE.test(s)) throw ApiError.badRequest(`${field} invalido. Ex: (00) 00000-0000`);
      return s.slice(0, 30);
    };
  },
  oneOf(field, allowed, { required = true, label } = {}) {
    return (value) => {
      if (isNil(value)) {
        if (!required) return null;
        throw ApiError.badRequest(`${label || field} e obrigatorio`);
      }
      const s = String(value);
      if (!allowed.includes(s)) {
        throw ApiError.badRequest(`${label || field} invalido. Valores aceitos: ${allowed.join(', ')}`);
      }
      return s;
    };
  },
  /** Garante senha minima e devolve o texto cru (o hash e feito depois). */
  password(field = 'senha') {
    return (value) => {
      if (isNil(value)) throw ApiError.badRequest(`${field} e obrigatoria`);
      const s = String(value);
      if (s.length < 6) throw ApiError.badRequest(`${field} deve ter ao menos 6 caracteres`);
      if (s.length > 72) throw ApiError.badRequest(`${field} deve ter no maximo 72 caracteres`);
      return s;
    };
  },
  /** Lista de itens de servico: [{service_id, staff_id?}] */
  serviceItems(field = 'servicos') {
    return (value) => {
      if (!Array.isArray(value) || value.length === 0) {
        throw ApiError.badRequest(`${field}: informe ao menos um servico`);
      }
      if (value.length > 8) throw ApiError.badRequest(`${field}: maximo de 8 servicos por agendamento`);
      return value.map((it, i) => {
        if (!it || !Number.isFinite(Number(it.service_id)) || Number(it.service_id) <= 0) {
          throw ApiError.badRequest(`${field}[${i}]: service_id obrigatorio`);
        }
        const staffId = isNil(it.staff_id) ? null : Number(it.staff_id);
        if (staffId !== null && (!Number.isInteger(staffId) || staffId <= 0)) {
          throw ApiError.badRequest(`${field}[${i}]: staff_id invalido`);
        }
        return { service_id: Number(it.service_id), staff_id: staffId };
      });
    };
  },
};

/**
 * Aplica um mapa de validadores sobre `source` e devolve um objeto limpo.
 * Campos sem validador sao descartados (whitelist).
 *
 *   const data = validate(req.body, { name: rules.str('name',{max:120}) })
 */
function validate(source, schema) {
  const src = source || {};
  const out = {};
  for (const [field, fn] of Object.entries(schema)) {
    out[field] = fn(src[field], src);
  }
  return out;
}

module.exports = { validate, rules, ApiError, isNil };

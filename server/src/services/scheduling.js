'use strict';
/**
 * Motor de agenda da barbearia: horario de funcionamento, geracao de vagas
 * disponiveis, checagem de conflito e criacao/edicao de agendamentos.
 */
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const { ApiError } = require('../utils/errors');
const dt = require('../utils/datetime');

const BUSY_STATUSES = ['pendente', 'confirmado', 'concluido'];
const APPT_STATUSES = ['pendente', 'confirmado', 'concluido', 'cancelado', 'falta'];
const HORIZON_DAYS = 60; // janela maxima de varredura de agenda
const isMongo = () => config.db.driver === 'mongo';

/**
 * O mysql2/promise resolve consultas para [rows, fields] tanto no pool
 * quanto em uma conexao de transcacao. Normalizamos para a lista de linhas.
 */
const rowsOf = (res) => (Array.isArray(res) ? res[0] : res);

// ----------------------------------------------------------------------
// Configuracao
// ----------------------------------------------------------------------
async function getSettings() {
  if (isMongo()) return mongoGetSettings();
  const rows = await db.query('SELECT `key`,`value` FROM settings');
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return {
    salon: {
      name: map['salon.name'] || config.salonName,
      tagline: map['salon.tagline'] || '',
      phone: map['salon.phone'] || '',
      whatsapp: map['salon.whatsapp'] || '',
      email: map['salon.email'] || '',
      address: map['salon.address'] || '',
      instagram: map['salon.instagram'] || '',
      cnpj: map['salon.cnpj'] || '',
    },
    booking: {
      minAdvanceMin: Number(map['booking.min_advance_min'] ?? config.booking.minAdvanceMin),
      maxDaysAhead: Number(map['booking.max_days_ahead'] ?? config.booking.maxDaysAhead),
      cancelCutoffHours: Number(map['booking.cancel_cutoff_hours'] ?? config.booking.cancelCutoffHours),
      minDurationMin: config.booking.minDurationMin,
      autoConfirm: String(map['booking.auto_confirm'] ?? '1') === '1',
    },
    pix: {
      key: map['pix.key'] || '',
      keyType: map['pix.key_type'] || '',
      receiverName: map['pix.receiver_name'] || '',
      qrImageUrl: map['pix.qr_image_url'] || '',
      copyPaste: map['pix.copy_paste'] || '',
      instructions: map['pix.instructions'] || '',
    },
  };
}

/** Horario do salao por dia da semana: [{weekday, open, close, slotMin, closed}] */
async function getBusinessHours() {
  if (isMongo()) return mongoGetBusinessHours();
  const rows = await db.query('SELECT weekday, open_time, close_time, slot_min, active FROM business_hours ORDER BY weekday');
  const byDay = new Map(rows.map((r) => [+r.weekday, r]));
  const out = [];
  for (let w = 0; w < 7; w += 1) {
    const r = byDay.get(w);
    out.push({
      weekday: w,
      label: dt.WEEKDAY_LABELS[w],
      closed: !r || !r.active || !r.open_time || !r.close_time,
      open: r && r.open_time ? String(r.open_time).slice(0, 5) : null,
      close: r && r.close_time ? String(r.close_time).slice(0, 5) : null,
      slotMin: r ? Number(r.slot_min) || config.booking.slotMinDefault : config.booking.slotMinDefault,
    });
  }
  return out;
}

async function getBusinessHoursFor(dateStr) {
  const all = await getBusinessHours();
  return all[dt.weekdayOf(dateStr)];
}

/** Turno do profissional em um dia ('/' quando nao trabalha). */
async function getStaffShift(staffId, dateStr) {
  if (isMongo()) return mongoGetStaffShift(staffId, dateStr);
  const rows = await db.query(
    `SELECT start_time, end_time, break_start, break_end, active
       FROM staff_schedule
      WHERE staff_id = ? AND weekday = ? AND active = 1
   ORDER BY start_time`,
    [staffId, dt.weekdayOf(dateStr)],
  );
  return rows.map((r) => ({
    start: String(r.start_time).slice(0, 5),
    end: String(r.end_time).slice(0, 5),
    breakStart: r.break_start ? String(r.break_start).slice(0, 5) : null,
    breakEnd: r.break_end ? String(r.end_time ? r.break_end : r.break_end).slice(0, 5) : null,
  }));
}

/** Bloqueios do dia (salao inteiro quando staff_id IS NULL). */
async function getBlocks(staffId, dateStr) {
  if (isMongo()) return mongoGetBlocks(staffId, dateStr);
  const rows = await db.query(
    `SELECT staff_id, start_time, end_time, reason
       FROM blocked_slots
      WHERE day_date = ? AND (staff_id IS NULL OR staff_id = ?)`,
    [dateStr, staffId ?? 0],
  );
  return rows.map((r) => ({
    staffId: r.staff_id,
    start: String(r.start_time).slice(0, 5),
    end: String(r.end_time).slice(0, 5),
    reason: r.reason,
  }));
}

// ----------------------------------------------------------------------
// Agenda
// ----------------------------------------------------------------------
/**
 * Agendamentos que conflitam com a janela [start,end) para um dos profissionais.
 * @param {number[]} staffIds
 * @param {Date} start
 * @param {Date} end
 * @param {number|null} excludeAppointmentId
 * @param {object} [conn] conexão mysql2 (transação)
 */
async function findConflicts(staffIds, start, end, excludeAppointmentId = null, conn = db.getPool()) {
  if (isMongo()) return mongoFindConflicts(staffIds, start, end, excludeAppointmentId);
  const ids = [...new Set(staffIds.filter(Boolean).map(Number))];
  if (!ids.length) return [];
  const ph = ids.map(() => '?').join(',');
  const params = [...ids, dt.toDateTimeStr(end), ...ids, dt.toDateTimeStr(end)];
  let sql = `
    SELECT DISTINCT a.id, a.code, a.starts_at, a.ends_at, a.status, a.staff_id, c.name AS customer_name
      FROM appointments a
      JOIN customers c ON c.id = a.customer_id
      LEFT JOIN appointment_items ai ON ai.appointment_id = a.id
     WHERE a.status IN (${BUSY_STATUSES.map(() => '?').join(',')})
       AND a.starts_at < ?
       AND ( a.staff_id IN (${ph}) OR ai.staff_id IN (${ph}) )`;
  const args = [...BUSY_STATUSES, dt.toDateTimeStr(end), ...ids, ...ids];
  if (excludeAppointmentId) {
    sql += ' AND a.id <> ?';
    args.push(excludeAppointmentId);
  }
  sql += ' ORDER BY a.starts_at';
  const rows = rowsOf(await conn.query(sql, args));
  const result = [];
  for (const r of rows) {
    const s = dt.parseDateTime(r.starts_at);
    const e = dt.parseDateTime(r.ends_at);
    if (dt.overlaps(start, end, s, e)) result.push(r);
  }
  return result;
}

/**
 * Verifica se uma janela esta livre para o profissional, respeitando
 * horario do salao, turno, almoco, bloqueios e conflitos.
 * @returns {{ok:boolean, reason?:string, detail?:string}}
 */
async function checkWindow({ staffId, start, end, excludeAppointmentId = null, allowPast = false, settings = null, conn = db.getPool() }) {
  const dateStr = dt.toDateStr(start);
  const now = new Date();

  if (!allowPast && start.getTime() < now.getTime() - 60_000) {
    return { ok: false, reason: 'no_passado', detail: 'Horario ja passou.' };
  }

  const s = settings || (await getSettings());
  const maxDate = dt.addDays(dt.todayStr(), s.booking.maxDaysAhead);
  if (dateStr > maxDate) {
    return { ok: false, reason: 'fora_do_prazo', detail: `A agenda abre ${s.booking.maxDaysAhead} dias a frente.` };
  }

  const bh = await getBusinessHoursFor(dateStr);
  if (!bh || bh.closed) return { ok: false, reason: 'salao_fechado', detail: 'O salao nao abre nesse dia.' };
  const bhOpen = dt.timeToMin(bh.open);
  const bhClose = dt.timeToMin(bh.close);
  if (dt.dateToMin(start) < bhOpen || dt.dateToMin(end) > bhClose) {
    return { ok: false, reason: 'fora_do_horario', detail: `Funcionamento das ${bh.open} as ${bh.close}.` };
  }

  if (staffId) {
    const shifts = await getStaffShift(staffId, dateStr);
    if (!shifts.length) return { ok: false, reason: 'profissional_sem_turno', detail: 'Profissional nao trabalha nesse dia.' };
    const startMin = dt.dateToMin(start);
    const endMin = dt.dateToMin(end);
    const inside = shifts.find((sh) => startMin >= dt.timeToMin(sh.start) && endMin <= dt.timeToMin(sh.end));
    if (!inside) return { ok: false, reason: 'fora_do_turno', detail: 'Fora do turno do profissional.' };
    if (inside.breakStart && inside.breakEnd) {
      const b1 = dt.timeToMin(inside.breakStart);
      const b2 = dt.timeToMin(inside.breakEnd);
      if (startMin < b2 && endMin > b1) return { ok: false, reason: 'almoco', detail: `Intervalo do profissional: ${inside.breakStart}-${inside.breakEnd}.` };
    }
    const blocks = await getBlocks(staffId, dateStr);
    for (const b of blocks) {
      if (startMin < dt.timeToMin(b.end) && endMin > dt.timeToMin(b.start)) {
        return { ok: false, reason: 'bloqueado', detail: b.reason || 'Horario bloqueado na agenda.' };
      }
    }
  }

  const conflicts = await findConflicts([staffId].filter(Boolean), start, end, excludeAppointmentId, conn);
  if (conflicts.length) {
    const c = conflicts[0];
    return {
      ok: false,
      reason: 'conflito',
      detail: `14h ocupa ${String(c.starts_at).slice(11, 16)}-${String(c.ends_at).slice(11, 16)} (${c.customer_name})`.replace('14h', 'Horario'),
      conflicts,
    };
  }
  return { ok: true };
}

/**
 * Gera a lista de horarios oferecidos para um profissional + duracao num dia.
 * @returns {{date:string, weekday:number, closed:boolean, reason?:string,
 *            slots:Array<{time:string,label:string,available:boolean,reason?:string}>,
 *            summary:{total:number,available:number,booked:number}}}
 */
async function getAvailability({ staffId, date: dateInput, durationMin = 30, serviceIds = [], excludeAppointmentId = null, staffIds = null }) {
  if (isMongo()) return mongoGetAvailability({ staffId, date: dateInput, durationMin, serviceIds, excludeAppointmentId, staffIds });
  const date = dt.normalizeDate(dateInput) || dt.todayStr();
  if (!date) throw ApiError.badRequest('Data invalida');
  const dur = Math.max(config.booking.minDurationMin, Math.min(600, Number(durationMin) || config.booking.minDurationMin));
  const bh = await getBusinessHoursFor(date);
  const settings = await getSettings();

  if (!bh || bh.closed) {
    return { date, weekday: dt.weekdayOf(date), closed: true, reason: 'O salao nao abre neste dia.', slots: [], summary: { total: 0, available: 0, booked: 0 } };
  }

  // profissionais envolvidos (itens podem ser de pros diferentes)
  const involved = new Set((staffIds && staffIds.length ? staffIds : [staffId]).filter(Boolean).map(Number));
  if (serviceIds.length) {
    const ph = serviceIds.map(() => '?').join(',');
    const rows = await db.query(`SELECT id, staff_id FROM staff WHERE id IN (${ph})`, [...involved]).catch(() => []);
    rows.forEach((r) => involved.add(Number(r.id)));
  }

  const openMin = dt.timeToMin(bh.open);
  const closeMin = dt.timeToMin(bh.close);
  const step = bh.slotMin || config.booking.slotMinDefault;
  const now = new Date();
  const isToday = date === dt.toDateStr(now);
  const minStart = isToday ? dt.dateToMin(now) + settings.booking.minAdvanceMin : openMin;

  // agenda do(s) profissional(is) no dia
  const ids = [...involved];
  let busy = [];
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    const from = `${date} 00:00:00`;
    const to = `${dt.addDays(date, 1)} 00:00:00`;
    busy = await db.query(
      `SELECT a.id, a.starts_at, a.ends_at, a.status, a.staff_id
         FROM appointments a
        WHERE a.status IN (${BUSY_STATUSES.map(() => '?').join(',')})
          AND a.starts_at < ? AND a.ends_at >= ?
          AND (a.staff_id IN (${ph}) OR EXISTS (
                SELECT 1 FROM appointment_items x WHERE x.appointment_id = a.id AND x.staff_id IN (${ph})
              ))
          AND a.id <> ?`,
      [...BUSY_STATUSES, to, from, ...ids, ...ids, Number(excludeAppointmentId) || 0],
    );
  }
  const blocks = ids.length ? await getBlocks(ids[0], date) : [];
  const shifts = ids.length ? await getStaffShift(ids[0], date) : [];
  if (ids.length && !shifts.length) {
    return { date, weekday: dt.weekdayOf(date), closed: true, reason: 'Profissional sem turno neste dia.', slots: [], summary: { total: 0, available: 0, booked: 0 } };
  }

  const slots = [];
  for (let m = openMin; m + dur <= closeMin; m += step) {
    const time = dt.minToTime(m);
    const endM = m + dur;
    let available = true;
    let reason = null;

    if (m < minStart) {
      available = false;
      reason = isToday ? 'muito_imediato' : 'no_passado';
    }
    if (available && shifts.length) {
      const inShift = shifts.some((sh) => m >= dt.timeToMin(sh.start) && endM <= dt.timeToMin(sh.end));
      if (!inShift) { available = false; reason = 'fora_do_turno'; }
    }
    if (available) {
      const sh = shifts.find((x) => m >= dt.timeToMin(x.start) && endM <= dt.timeToMin(x.end));
      if (sh && sh.breakStart && sh.breakEnd) {
        const b1 = dt.timeToMin(sh.breakStart);
        const b2 = dt.timeToMin(sh.breakEnd);
        if (m < b2 && endM > b1) { available = false; reason = 'almoco'; }
      }
    }
    if (available) {
      for (const b of blocks) {
        if (m < dt.timeToMin(b.end) && endM > dt.timeToMin(b.start)) { available = false; reason = b.reason || 'bloqueado'; break; }
      }
    }
    if (available) {
      for (const a of busy) {
        if (Number(a.id) === Number(excludeAppointmentId)) continue;
        const sMin = dt.timeToMin(String(a.starts_at).slice(11, 16));
        const eMin = dt.timeToMin(String(a.ends_at).slice(11, 16));
        if (m < eMin && endM > sMin) { available = false; reason = 'ocupado'; break; }
      }
    }
    slots.push({ time, label: time, available, reason, end: dt.minToTime(endM) });
  }

  const availableCount = slots.filter((s) => s.available).length;
  return {
    date,
    weekday: dt.weekdayOf(date),
    label: dt.humanDate(date),
    closed: false,
    open: bh.open,
    close: bh.close,
    slotMin: step,
    durationMin: dur,
    staffIds: ids,
    slots,
    summary: { total: slots.length, available: availableCount, booked: busy.length },
  };
}

// ----------------------------------------------------------------------
// Precos
// ----------------------------------------------------------------------
/**
 * Carrega servicos e monta os itens de um agendamento com valores congelados.
 * Aceita [{service_id, staff_id}] ou [id, id, ...].
 */
async function resolveItems(input) {
  if (isMongo()) return mongoResolveItems(input);
  const list = (input || []).map((x) => (x && typeof x === 'object' ? x : { service_id: x }));
  const ids = [...new Set(list.map((x) => Number(x.service_id)).filter((n) => Number.isFinite(n) && n > 0))];
  if (!ids.length) throw ApiError.badRequest('Informe ao menos um servico valido');
  const ph = ids.map(() => '?').join(',');
  const rows = await db.query(
    `SELECT s.id, s.name, s.price_cents, s.promo_price_cents, s.duration_min, s.commission_pct, s.category_id,
            c.slug AS category_slug, c.is_chemical
       FROM services s
       JOIN categories c ON c.id = s.category_id
      WHERE s.id IN (${ph}) AND s.active = 1`,
    ids,
  );
  const byId = new Map(rows.map((r) => [Number(r.id), r]));
  const missing = ids.filter((i) => !byId.has(i));
  if (missing.length) throw ApiError.badRequest(`Servico inexistente ou inativo: ${missing.join(', ')}`);
  return list.map((req) => {
    const sv = byId.get(Number(req.service_id));
    if (!sv) throw ApiError.badRequest(`Servico duplicado ou inexistente: ${req.service_id}`);
    const price = sv.promo_price_cents === null || sv.promo_price_cents === undefined
      ? Number(sv.price_cents) : Number(sv.promo_price_cents);
    return {
      service_id: sv.id,
      service_name: sv.name,
      category_slug: sv.category_slug,
      is_chemical: Number(sv.is_chemical) === 1,
      price_cents: price,
      list_price_cents: Number(sv.price_cents),
      duration_min: Number(sv.duration_min),
      commission_pct: Number(sv.commission_pct) > 0 ? Number(sv.commission_pct) : null,
      staff_id: req.staff_id ? Number(req.staff_id) : null,
    };
  });
}

/**
 * Calcula subtotal, comissao e total.
 * Comissao = percentual do servico, senao o percentual do profissional.
 */
function computeTotals(items, staffDefaultCommissionPct, discountCents = 0) {
  let subtotal = 0;
  let commission = 0;
  for (const it of items) {
    const pct = it.commission_pct != null ? it.commission_pct : Number(staffDefaultCommissionPct || 0);
    it.commission_cents = Math.round((it.price_cents * pct) / 100);
    it.commission_pct_used = pct;
    subtotal += it.price_cents;
    commission += it.commission_cents;
  }
  const discount = Math.max(0, Math.min(Number(discountCents) || 0, subtotal));
  const total = subtotal - discount;
  // reduz a comissao na mesma proporcao do desconto dado
  const ratio = subtotal > 0 ? total / subtotal : 0;
  const commissionFinal = Math.round(commission * ratio);
  return { subtotal, discount, total, commission: commissionFinal };
}

// ----------------------------------------------------------------------
// Criacao / edicao de agendamento
// ----------------------------------------------------------------------
function genCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `BC-${out}`;
}

function resolveAppointmentStatus({ source, status, autoConfirm }) {
  if (source === 'publico') return 'pendente';
  return status || (autoConfirm ? 'confirmado' : 'pendente');
}

/**
 * Cria um agendamento garantindo ausencia de conflito dentro de uma transcacao.
 * @param {object} input
 * @param {{id:number, role:string, staff_id:number|null}} actor
 */
async function createAppointment(input, actor) {
  if (isMongo()) return mongoCreateAppointment(input, actor);
  const settings = await getSettings();
  const startsAt = dt.parseDateTime(input.starts_at);
  if (!startsAt) throw ApiError.badRequest('Data/hora de inicio invalida');

  const staffId = Number(input.staff_id);
  const staff = await db.queryOne('SELECT id, name, commission_pct, active FROM staff WHERE id = ?', [staffId]);
  if (!staff) throw ApiError.notFound('Profissional nao encontrado');
  if (!staff.active) throw ApiError.badRequest(`${staff.name} esta inativo na agenda`);

  const items = await resolveItems(input.items);
  // itens sem profissional proprio herdam o responsavel
  items.forEach((it) => { if (!it.staff_id) it.staff_id = staffId; });

  const totalDur = Math.max(config.booking.minDurationMin, items.reduce((acc, i) => acc + i.duration_min, 0));
  if (!totalDur) throw ApiError.badRequest('A duracao total dos servicos e zero');
  const endsAt = new Date(startsAt.getTime() + totalDur * 60000);

  // minimo de antecedencia apenas para agendamento do cliente final
  if (input.source === 'publico') {
    const limit = new Date(Date.now() + settings.booking.minAdvanceMin * 60000);
    if (startsAt < limit) {
      throw ApiError.badRequest(`Combinacao minima de antecedencia de ${settings.booking.minAdvanceMin} minutos`);
    }
  }

  // valida janela completa do responsavel
  const win = await checkWindow({ staffId, start: startsAt, end: endsAt, settings, allowPast: actor && actor.role !== 'cliente' && input.allowPast });
  if (!win.ok) throw ApiError.conflict(win.detail || 'Horario indisponivel', { reason: win.reason, conflicts: win.conflicts });

  // valida janelas individuais de profissionais parceiros
  let cursor = startsAt.getTime();
  for (const it of items) {
    const s = new Date(cursor);
    const e = new Date(cursor + it.duration_min * 60000);
    cursor = e.getTime();
    if (it.staff_id !== staffId) {
      const w2 = await checkWindow({ staffId: it.staff_id, start: s, end: e, settings, allowPast: true });
      if (!w2.ok) throw ApiError.conflict(`${it.service_name}: ${w2.detail}`, { reason: w2.reason });
    }
  }

  const totals = computeTotals(items, staff.commission_pct, input.discount_cents || 0);
  const status = resolveAppointmentStatus({ source: input.source, status: input.status, autoConfirm: settings.booking.autoConfirm });
  if (!APPT_STATUSES.includes(status)) throw ApiError.badRequest('Status invalido');

  return db.transaction(async (conn) => {
    // resolve/cria cliente
    let customerId = input.customer_id ? Number(input.customer_id) : null;
    if (!customerId && input.customer) {
      const ph = String(input.customer.phone || '').trim();
      let found = await conn.query('SELECT id FROM customers WHERE phone = ? LIMIT 1', [ph]);
      let cid = found[0] && found[0].length ? Number(found[0][0].id) : null;
      if (!cid) {
        const [res] = await conn.execute(
          'INSERT INTO customers (name, phone, email, notes) VALUES (?,?,?,?)',
          [input.customer.name, ph, input.customer.email || null, input.customer.notes || null],
        );
        cid = res.insertId;
      }
      customerId = cid;
    }
    if (!customerId) throw ApiError.badRequest('Informe o cliente (customer_id ou customer)');

    // reconfirma conflito dentro da transcacao (lock otimista simples)
    const conflicts = await findConflicts([staffId, ...items.map((i) => i.staff_id)], startsAt, endsAt, null, conn);
    if (conflicts.length) {
      throw ApiError.conflict('Este horario acabou de ser ocupado. Escolha outro.', { reason: 'conflito', conflicts });
    }

    const [res] = await conn.execute(
      `INSERT INTO appointments
        (code, customer_id, staff_id, starts_at, ends_at, status, price_cents, discount_cents, total_cents,
         commission_cents, material_cents, payment_method, paid, notes, source, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        genCode(), customerId, staffId, dt.toDateTimeStr(startsAt), dt.toDateTimeStr(endsAt), status,
        totals.subtotal, totals.discount, totals.total, totals.commission,
        Number(input.material_cents) || 0,
        input.payment_method || null, input.payment_method === 'pix' ? 0 : (input.paid ? 1 : 0),
        input.notes ? String(input.notes).slice(0, 500) : null,
        input.source || 'painel', actor && actor.id ? actor.id : null,
      ],
    );
    const apptId = res.insertId;
    for (const it of items) {
      await conn.execute(
        `INSERT INTO appointment_items
           (appointment_id, service_id, service_name, category_slug, is_chemical, price_cents, duration_min, staff_id)
         VALUES (?,?,?,?,?,?,?,?)`,
        [apptId, it.service_id, it.service_name, it.category_slug, it.is_chemical ? 1 : 0, it.price_cents, it.duration_min, it.staff_id],
      );
    }
    await conn.execute(
      'INSERT INTO activity_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
      [actor && actor.id ? actor.id : null, 'agendamento.criado', 'appointments', apptId, `${status} ${dt.toDateTimeStr(startsAt)}`],
    );

    return getAppointmentById(apptId, conn);
  });
}

/** Busca um agendamento completo (cliente, itens, valores). */
async function getAppointmentById(id, conn = db.getPool()) {
  if (isMongo()) return mongoGetAppointmentById(id);
  const rows = await conn.query(
    `SELECT a.*, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            s.name AS staff_name, s.color AS staff_color, s.role AS staff_role
       FROM appointments a
       JOIN customers c ON c.id = a.customer_id
       JOIN staff s ON s.id = a.staff_id
      WHERE a.id = ?`,
    [Number(id)],
  );
  const appt = rows[0] && rows[0].length ? rows[0][0] : null;
  if (!appt) return null;
  const items = rowsOf(await conn.query(
    `SELECT ai.*, st.name AS staff_name, st.id AS staff_ref_id
       FROM appointment_items ai
       LEFT JOIN staff st ON st.id = ai.staff_id
      WHERE ai.appointment_id = ?
   ORDER BY ai.id`,
    [appt.id],
  ));
  appt.items = items.map((i) => ({
    id: i.id,
    service_id: i.service_id,
    name: i.service_name,
    category_slug: i.category_slug,
    is_chemical: !!Number(i.is_chemical),
    price_cents: Number(i.price_cents),
    duration_min: Number(i.duration_min),
    staff_id: i.staff_id,
    staff_name: i.staff_name,
  }));
  appt.duration_min = Math.max(0, dt.diffMin(dt.parseDateTime(appt.starts_at), dt.parseDateTime(appt.ends_at)));
  return appt;
}

/**
 * Atualiza um agendamento (reagendamento e/ou novos itens e/ou status/pagamento).
 */
async function updateAppointment(id, patch, actor) {
  if (isMongo()) return mongoUpdateAppointment(id, patch, actor);
  const existing = await getAppointmentById(id);
  if (!existing) throw ApiError.notFound('Agendamento nao encontrado');

  const settings = await getSettings();
  return db.transaction(async (conn) => {
    const next = {
      staff_id: patch.staff_id ? Number(patch.staff_id) : Number(existing.staff_id),
      starts_at: patch.starts_at ? dt.parseDateTime(patch.starts_at) : dt.parseDateTime(existing.starts_at),
      status: patch.status || existing.status,
      discount_cents: patch.discount_cents != null ? Number(patch.discount_cents) : Number(existing.discount_cents),
      payment_method: patch.payment_method !== undefined ? patch.payment_method : existing.payment_method,
      paid: patch.paid !== undefined ? (patch.paid ? 1 : 0) : Number(existing.paid),
      notes: patch.notes !== undefined ? patch.notes : existing.notes,
      material_cents: patch.material_cents != null ? Number(patch.material_cents) : Number(existing.material_cents),
      cancel_reason: patch.cancel_reason !== undefined ? patch.cancel_reason : existing.cancel_reason,
      customer_id: patch.customer_id ? Number(patch.customer_id) : Number(existing.customer_id),
    };

    if (!APPT_STATUSES.includes(next.status)) throw ApiError.badRequest(`Status invalido. Use: ${APPT_STATUSES.join(', ')}`);

    // Itens: substitui quando enviado, senao reaproveita os atuais
    let items;
    if (Array.isArray(patch.items) && patch.items.length) {
      items = await resolveItems(patch.items);
    } else {
      items = existing.items.map((i) => ({
        service_id: i.service_id, service_name: i.name, category_slug: i.category_slug,
        is_chemical: i.is_chemical, price_cents: i.price_cents, duration_min: i.duration_min,
        commission_pct: null, staff_id: i.staff_id,
      }));
    }
    items.forEach((it) => { if (!it.staff_id) it.staff_id = next.staff_id; });
    const totalDur = items.reduce((a, i) => a + i.duration_min, 0);
    const endsAt = new Date(next.starts_at.getTime() + Math.max(config.booking.minDurationMin, totalDur) * 60000);

    const frees = ['cancelado', 'falta'].includes(next.status);
    if (!frees) {
      const staff = await conn.query('SELECT commission_pct, active, name FROM staff WHERE id = ?', [next.staff_id]).then((r) => (r[0] && r[0].length ? r[0][0] : null));
      if (!staff) throw ApiError.notFound('Profissional nao encontrado');
      if (!staff.active) throw ApiError.badRequest(`${staff.name} esta inativo`);
      const win = await checkWindow({ staffId: next.staff_id, start: next.starts_at, end: endsAt, excludeAppointmentId: Number(id), settings, conn, allowPast: true });
      if (!win.ok) throw ApiError.conflict(win.detail || 'Horario indisponivel', { reason: win.reason, conflicts: win.conflicts });
    }

    const staffRow = await conn.query('SELECT commission_pct FROM staff WHERE id = ?', [next.staff_id]).then((r) => (r[0] && r[0].length ? r[0][0] : { commission_pct: 0 }));
    const totals = computeTotals(items, staffRow.commission_pct, next.discount_cents);

    await conn.execute(
      `UPDATE appointments
          SET customer_id=?, staff_id=?, starts_at=?, ends_at=?, status=?, price_cents=?, discount_cents=?,
              total_cents=?, commission_cents=?, material_cents=?, payment_method=?, paid=?, notes=?, cancel_reason=?
        WHERE id=?`,
      [
        next.customer_id, next.staff_id, dt.toDateTimeStr(next.starts_at), dt.toDateTimeStr(endsAt), next.status,
        totals.subtotal, totals.discount, totals.total, totals.commission, next.material_cents || 0,
        next.payment_method || null, next.paid, next.notes || null, next.cancel_reason || null, Number(id),
      ],
    );

    if (Array.isArray(patch.items) && patch.items.length) {
      await conn.execute('DELETE FROM appointment_items WHERE appointment_id = ?', [Number(id)]);
      for (const it of items) {
        await conn.execute(
          `INSERT INTO appointment_items
             (appointment_id, service_id, service_name, category_slug, is_chemical, price_cents, duration_min, staff_id)
           VALUES (?,?,?,?,?,?,?,?)`,
          [Number(id), it.service_id, it.service_name, it.category_slug, it.is_chemical ? 1 : 0, it.price_cents, it.duration_min, it.staff_id],
        );
      }
    }

    await conn.execute(
      'INSERT INTO activity_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
      [actor && actor.id ? actor.id : null, 'agendamento.atualizado', 'appointments', Number(id), `status=${next.status}`],
    );
    return getAppointmentById(id, conn);
  });
}

/** Agenda de um periodo (dia, semana) com totais por profissional. */
async function getAgenda({ from, to, staffId = null, status = null }) {
  if (isMongo()) return mongoGetAgenda({ from, to, staffId, status });
  const f = dt.normalizeDate(from);
  const t = dt.normalizeDate(to);
  if (!f || !t) throw ApiError.badRequest('Informe from e to (AAAA-MM-DD)');
  const params = [`${f} 00:00:00`, `${dt.addDays(t, 1)} 00:00:00`];
  let sql = `
    SELECT a.id, a.code, a.starts_at, a.ends_at, a.status, a.total_cents, a.price_cents, a.discount_cents,
           a.commission_cents, a.payment_method, a.paid, a.notes, a.source, a.material_cents,
           c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
           s.id AS staff_id, s.name AS staff_name, s.color AS staff_color, s.role AS staff_role
      FROM appointments a
      JOIN customers c ON c.id = a.customer_id
      JOIN staff s ON s.id = a.staff_id
     WHERE a.starts_at >= ? AND a.starts_at < ?`;
  if (staffId) { sql += ' AND a.staff_id = ?'; params.push(Number(staffId)); }
  if (status) { sql += ' AND a.status = ?'; params.push(status); }
  sql += ' ORDER BY a.starts_at, s.name';

  const rows = await db.query(sql, params);
  const ids = rows.map((r) => r.id);
  let items = [];
  if (ids.length) {
    const ph = ids.map(() => '?').join(',');
    items = await db.query(
      `SELECT appointment_id, id, service_id, service_name, category_slug, is_chemical, price_cents, duration_min, staff_id
         FROM appointment_items WHERE appointment_id IN (${ph}) ORDER BY id`,
      ids,
    );
  }
  const byAppt = new Map();
  items.forEach((i) => {
    const k = Number(i.appointment_id);
    if (!byAppt.has(k)) byAppt.set(k, []);
    byAppt.get(k).push({
      id: i.id, service_id: i.service_id, name: i.service_name, category: i.category_slug,
      is_chemical: !!Number(i.is_chemical), price_cents: Number(i.price_cents), duration_min: Number(i.duration_min), staff_id: i.staff_id,
    });
  });

  const appointments = rows.map((r) => ({
    ...r,
    time: String(r.starts_at).slice(11, 16),
    endTime: String(r.ends_at).slice(11, 16),
    date: String(r.starts_at).slice(0, 10),
    duration_min: dt.diffMin(dt.parseDateTime(r.starts_at), dt.parseDateTime(r.ends_at)),
    items: byAppt.get(Number(r.id)) || [],
    has_chemical: (byAppt.get(Number(r.id)) || []).some((i) => i.is_chemical),
  }));

  const byStaff = new Map();
  const byDay = new Map();
  for (const a of appointments) {
    if (['cancelado'].includes(a.status)) continue;
    const st = byStaff.get(a.staff_id) || { staff_id: a.staff_id, name: a.staff_name, color: a.staff_color, count: 0, revenue_cents: 0, commission_cents: 0 };
    st.count += 1;
    if (a.status === 'concluido') {
      st.revenue_cents += Number(a.total_cents);
      st.commission_cents += Number(a.commission_cents);
    }
    byStaff.set(a.staff_id, st);
    const d = byDay.get(a.date) || { date: a.date, count: 0, revenue_cents: 0 };
    d.count += 1;
    if (a.status === 'concluido') d.revenue_cents += Number(a.total_cents);
    byDay.set(a.date, d);
  }

  const totals = {
    count: appointments.length,
    pending: appointments.filter((a) => a.status === 'pendente').length,
    confirmed: appointments.filter((a) => a.status === 'confirmado').length,
    done: appointments.filter((a) => a.status === 'concluido').length,
    cancelled: appointments.filter((a) => a.status === 'cancelado').length,
    noShow: appointments.filter((a) => a.status === 'falta').length,
    revenue_cents: appointments.filter((a) => a.status === 'concluido').reduce((s, a) => s + Number(a.total_cents), 0),
    commission_cents: appointments.filter((a) => a.status === 'concluido').reduce((s, a) => s + Number(a.commission_cents), 0),
    chemical_cents: appointments.reduce((s, a) => s + a.items.filter((i) => i.is_chemical).reduce((x, i) => x + i.price_cents, 0), 0),
  };

  return {
    from: f, to: t, appointments,
    byStaff: [...byStaff.values()].sort((a, b) => b.revenue_cents - a.revenue_cents),
    byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)),
    totals,
  };
}


// Implementacao MongoDB do motor de agenda.
async function mongoNextId(name) {
  const database = await mongo.getDb();
  const row = await database.collection('counters').findOneAndUpdate({ _id: name }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
  return Number(row.value);
}

async function mongoGetSettings() {
  const rows = await (await mongo.getDb()).collection('settings').find({}).toArray();
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { salon: { name: map['salon.name'] || config.salonName, tagline: map['salon.tagline'] || '', phone: map['salon.phone'] || '', whatsapp: map['salon.whatsapp'] || '', email: map['salon.email'] || '', address: map['salon.address'] || '', instagram: map['salon.instagram'] || '', cnpj: map['salon.cnpj'] || '' }, booking: { minAdvanceMin: Number(map['booking.min_advance_min'] ?? config.booking.minAdvanceMin), maxDaysAhead: Number(map['booking.max_days_ahead'] ?? config.booking.maxDaysAhead), cancelCutoffHours: Number(map['booking.cancel_cutoff_hours'] ?? config.booking.cancelCutoffHours), minDurationMin: config.booking.minDurationMin, autoConfirm: String(map['booking.auto_confirm'] ?? '1') === '1' }, pix: { key: map['pix.key'] || '', keyType: map['pix.key_type'] || '', receiverName: map['pix.receiver_name'] || '', qrImageUrl: map['pix.qr_image_url'] || '', copyPaste: map['pix.copy_paste'] || '', instructions: map['pix.instructions'] || '' } };
}

async function mongoGetBusinessHours() {
  const rows = await (await mongo.getDb()).collection('business_hours').find({}).sort({ weekday: 1 }).toArray();
  const byDay = new Map(rows.map((r) => [Number(r.weekday), r]));
  return Array.from({ length: 7 }, (_, w) => { const r = byDay.get(w); return { weekday: w, label: dt.WEEKDAY_LABELS[w], closed: !r || !r.active || !r.open_time || !r.close_time, open: r && r.open_time ? String(r.open_time).slice(0, 5) : null, close: r && r.close_time ? String(r.close_time).slice(0, 5) : null, slotMin: r ? Number(r.slot_min) || config.booking.slotMinDefault : config.booking.slotMinDefault }; });
}

async function mongoGetStaffShift(staffId, dateStr) {
  const rows = await (await mongo.getDb()).collection('staff_schedule').find({ staff_id: Number(staffId), weekday: dt.weekdayOf(dateStr), active: true }).sort({ start_time: 1 }).toArray();
  return rows.map((r) => ({ start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5), breakStart: r.break_start ? String(r.break_start).slice(0, 5) : null, breakEnd: r.break_end ? String(r.break_end).slice(0, 5) : null }));
}

async function mongoGetBlocks(staffId, dateStr) {
  const rows = await (await mongo.getDb()).collection('blocked_slots').find({ day_date: dateStr, $or: [{ staff_id: null }, { staff_id: Number(staffId) }] }).toArray();
  return rows.map((r) => ({ staffId: r.staff_id, start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5), reason: r.reason }));
}

async function mongoFindConflicts(staffIds, start, end, excludeAppointmentId = null) {
  const ids = [...new Set(staffIds.filter(Boolean).map(Number))];
  if (!ids.length) return [];
  const dbm = await mongo.getDb();
  const rows = await dbm.collection('appointments').find({ status: { $in: BUSY_STATUSES }, starts_at: { $lt: dt.toDateTimeStr(end) }, $or: [{ staff_id: { $in: ids } }, { 'items.staff_id': { $in: ids } }] }).sort({ starts_at: 1 }).toArray();
  const out = [];
  for (const a of rows) {
    if (excludeAppointmentId && Number(a.id) === Number(excludeAppointmentId)) continue;
    const s = dt.parseDateTime(a.starts_at); const e = dt.parseDateTime(a.ends_at);
    if (!dt.overlaps(start, end, s, e)) continue;
    const c = await dbm.collection('customers').findOne({ id: Number(a.customer_id) }, { projection: { name: 1 } });
    out.push({ id: a.id, code: a.code, starts_at: a.starts_at, ends_at: a.ends_at, status: a.status, staff_id: a.staff_id, customer_name: c ? c.name : null });
  }
  return out;
}

async function mongoResolveItems(input) {
  const list = (input || []).map((x) => (x && typeof x === 'object' ? x : { service_id: x }));
  const ids = [...new Set(list.map((x) => Number(x.service_id)).filter((n) => Number.isFinite(n) && n > 0))];
  if (!ids.length) throw ApiError.badRequest('Informe ao menos um servico valido');
  const dbm = await mongo.getDb();
  const services = await dbm.collection('services').find({ id: { $in: ids }, active: true }).toArray();
  const categories = await dbm.collection('categories').find({ id: { $in: services.map((s) => Number(s.category_id)) } }).toArray();
  const cats = new Map(categories.map((c) => [Number(c.id), c]));
  const byId = new Map(services.map((s) => [Number(s.id), s]));
  const missing = ids.filter((i) => !byId.has(i));
  if (missing.length) throw ApiError.badRequest(`Servico inexistente ou inativo: ${missing.join(', ')}`);
  return list.map((req) => { const s = byId.get(Number(req.service_id)); const c = cats.get(Number(s.category_id)) || {}; const price = s.promo_price_cents == null ? Number(s.price_cents) : Number(s.promo_price_cents); return { service_id: s.id, service_name: s.name, category_slug: c.slug || s.category_slug || null, is_chemical: Boolean(c.is_chemical ?? s.is_chemical), price_cents: price, list_price_cents: Number(s.price_cents), duration_min: Number(s.duration_min), commission_pct: Number(s.commission_pct) > 0 ? Number(s.commission_pct) : null, staff_id: req.staff_id ? Number(req.staff_id) : null }; });
}

async function mongoGetAvailability({ staffId, date: dateInput, durationMin = 90, serviceIds = [], excludeAppointmentId = null, staffIds = null }) {
  const date = dt.normalizeDate(dateInput) || dt.todayStr(); const dur = Math.max(config.booking.minDurationMin, Math.min(600, Number(durationMin) || config.booking.minDurationMin)); const bh = await getBusinessHoursFor(date); const settings = await getSettings();
  if (!bh || bh.closed) return { date, weekday: dt.weekdayOf(date), closed: true, reason: 'O salao nao abre neste dia.', slots: [], summary: { total: 0, available: 0, booked: 0 } };
  const ids = [...new Set((staffIds && staffIds.length ? staffIds : [staffId]).filter(Boolean).map(Number))]; const shifts = ids.length ? await mongoGetStaffShift(ids[0], date) : []; const blocks = ids.length ? await mongoGetBlocks(ids[0], date) : [];
  if (ids.length && !shifts.length) return { date, weekday: dt.weekdayOf(date), closed: true, reason: 'Profissional sem turno neste dia.', slots: [], summary: { total: 0, available: 0, booked: 0 } };
  const rows = ids.length ? await (await mongo.getDb()).collection('appointments').find({ status: { $in: BUSY_STATUSES }, starts_at: { $lt: `${dt.addDays(date, 1)} 00:00:00` }, ends_at: { $gte: `${date} 00:00:00` }, $or: [{ staff_id: { $in: ids } }, { 'items.staff_id': { $in: ids } }] }).toArray() : [];
  const openMin = dt.timeToMin(bh.open), closeMin = dt.timeToMin(bh.close), step = bh.slotMin || config.booking.slotMinDefault, now = new Date(), isToday = date === dt.toDateStr(now), minStart = isToday ? dt.dateToMin(now) + settings.booking.minAdvanceMin : openMin;
  const slots = []; for (let m = openMin; m + dur <= closeMin; m += step) { const time = dt.minToTime(m), endM = m + dur; let available = true; let reason = null; if (m < minStart) { available = false; reason = isToday ? 'muito_imediato' : 'no_passado'; } if (available && shifts.length && !shifts.some((sh) => m >= dt.timeToMin(sh.start) && endM <= dt.timeToMin(sh.end))) { available = false; reason = 'fora_do_turno'; } const sh = shifts.find((x) => m >= dt.timeToMin(x.start) && endM <= dt.timeToMin(x.end)); if (available && sh && sh.breakStart && sh.breakEnd && m < dt.timeToMin(sh.breakEnd) && endM > dt.timeToMin(sh.breakStart)) { available = false; reason = 'almoco'; } if (available && blocks.some((b) => m < dt.timeToMin(b.end) && endM > dt.timeToMin(b.start))) { available = false; reason = 'bloqueado'; } if (available && rows.some((a) => Number(a.id) !== Number(excludeAppointmentId) && m < dt.timeToMin(String(a.ends_at).slice(11, 16)) && endM > dt.timeToMin(String(a.starts_at).slice(11, 16)))) { available = false; reason = 'ocupado'; } slots.push({ time, label: time, available, reason, end: dt.minToTime(endM) }); }
  return { date, weekday: dt.weekdayOf(date), label: dt.humanDate(date), closed: false, open: bh.open, close: bh.close, slotMin: step, durationMin: dur, staffIds: ids, slots, summary: { total: slots.length, available: slots.filter((s) => s.available).length, booked: rows.length } };
}

function mongoPublicAppointment(a, customer, staff) { return { ...a, customer_name: customer ? customer.name : null, customer_phone: customer ? customer.phone : null, customer_email: customer ? customer.email : null, staff_name: staff ? staff.name : null, staff_color: staff ? staff.color : null, staff_role: staff ? staff.role : null, items: (a.items || []).map((i) => ({ id: i.id, service_id: i.service_id, name: i.service_name, category_slug: i.category_slug, is_chemical: Boolean(i.is_chemical), price_cents: Number(i.price_cents), duration_min: Number(i.duration_min), staff_id: i.staff_id, staff_name: i.staff_name || null })) }; }

async function mongoGetAppointmentById(id) { const dbm = await mongo.getDb(); const a = await dbm.collection('appointments').findOne({ id: Number(id) }); if (!a) return null; const c = await dbm.collection('customers').findOne({ id: Number(a.customer_id) }); const s = await dbm.collection('staff').findOne({ id: Number(a.staff_id) }); const itemStaff = await dbm.collection('staff').find({ id: { $in: (a.items || []).map((i) => Number(i.staff_id)).filter(Boolean) } }).toArray(); const by = new Map(itemStaff.map((x) => [Number(x.id), x.name])); const out = mongoPublicAppointment({ ...a, items: (a.items || []).map((i) => ({ ...i, staff_name: by.get(Number(i.staff_id)) || null })) }, c, s); out.duration_min = Math.max(0, dt.diffMin(dt.parseDateTime(a.starts_at), dt.parseDateTime(a.ends_at))); return out; }

async function mongoCreateAppointment(input, actor) { const settings = await getSettings(); const startsAt = dt.parseDateTime(input.starts_at); if (!startsAt) throw ApiError.badRequest('Data/hora de inicio invalida'); const dbm = await mongo.getDb(); const staff = await dbm.collection('staff').findOne({ id: Number(input.staff_id) }); if (!staff) throw ApiError.notFound('Profissional nao encontrado'); if (!staff.active) throw ApiError.badRequest(`${staff.name} esta inativo na agenda`); const items = await mongoResolveItems(input.items); items.forEach((i) => { if (!i.staff_id) i.staff_id = Number(input.staff_id); }); const totalDur = Math.max(config.booking.minDurationMin, items.reduce((x, i) => x + i.duration_min, 0)); if (!totalDur) throw ApiError.badRequest('A duracao total dos servicos e zero'); const endsAt = new Date(startsAt.getTime() + totalDur * 60000); if (input.source === 'publico' && startsAt < new Date(Date.now() + settings.booking.minAdvanceMin * 60000)) throw ApiError.badRequest(`Combinacao minima de antecedencia de ${settings.booking.minAdvanceMin} minutos`); const win = await checkWindow({ staffId: Number(input.staff_id), start: startsAt, end: endsAt, settings, allowPast: actor && actor.role !== 'cliente' && input.allowPast }); if (!win.ok) throw ApiError.conflict(win.detail || 'Horario indisponivel', { reason: win.reason, conflicts: win.conflicts }); let customerId = input.customer_id ? Number(input.customer_id) : null; if (!customerId && input.customer) { const ph = String(input.customer.phone || '').trim(); let c = await dbm.collection('customers').findOne({ phone: ph }); if (!c) { customerId = await mongoNextId('customers'); await dbm.collection('customers').insertOne({ id: customerId, name: input.customer.name, phone: ph, phone_normalized: ph, email: input.customer.email || null, notes: input.customer.notes || null, loyalty_points: 0, created_at: new Date(), updated_at: new Date() }); } else customerId = c.id; } if (!customerId) throw ApiError.badRequest('Informe o cliente (customer_id ou customer)'); const conflicts = await mongoFindConflicts([Number(input.staff_id), ...items.map((i) => i.staff_id)], startsAt, endsAt); if (conflicts.length) throw ApiError.conflict('Este horario acabou de ser ocupado. Escolha outro.', { reason: 'conflito', conflicts }); const totals = computeTotals(items, staff.commission_pct, input.discount_cents || 0); const id = await mongoNextId('appointments'); const appt = { id, code: genCode(), customer_id: customerId, staff_id: Number(input.staff_id), starts_at: dt.toDateTimeStr(startsAt), ends_at: dt.toDateTimeStr(endsAt), status: resolveAppointmentStatus({ source: input.source, status: input.status, autoConfirm: settings.booking.autoConfirm }), price_cents: totals.subtotal, discount_cents: totals.discount, total_cents: totals.total, commission_cents: totals.commission, material_cents: Number(input.material_cents) || 0, payment_method: input.payment_method || null, paid: input.payment_method === 'pix' ? false : Boolean(input.paid), notes: input.notes ? String(input.notes).slice(0, 500) : null, source: input.source || 'painel', created_by: actor && actor.id ? Number(actor.id) : null, cancel_reason: null, items: items.map((i, n) => ({ ...i, id: n + 1 })), created_at: new Date(), updated_at: new Date() }; if (!APPT_STATUSES.includes(appt.status)) throw ApiError.badRequest('Status invalido'); await dbm.collection('appointments').insertOne(appt); await dbm.collection('activity_log').insertOne({ id: await mongoNextId('activity_log'), user_id: appt.created_by, action: 'agendamento.criado', entity: 'appointments', entity_id: id, detail: `${appt.status} ${appt.starts_at}`, created_at: new Date() }); return mongoGetAppointmentById(id); }

async function mongoUpdateAppointment(id, patch, actor) { const existing = await mongoGetAppointmentById(id); if (!existing) throw ApiError.notFound('Agendamento nao encontrado'); const settings = await getSettings(); const dbm = await mongo.getDb(); const next = { staff_id: patch.staff_id ? Number(patch.staff_id) : Number(existing.staff_id), starts_at: patch.starts_at ? dt.parseDateTime(patch.starts_at) : dt.parseDateTime(existing.starts_at), status: patch.status || existing.status, discount_cents: patch.discount_cents != null ? Number(patch.discount_cents) : Number(existing.discount_cents), payment_method: patch.payment_method !== undefined ? patch.payment_method : existing.payment_method, paid: patch.paid !== undefined ? Boolean(patch.paid) : Boolean(existing.paid), notes: patch.notes !== undefined ? patch.notes : existing.notes, material_cents: patch.material_cents != null ? Number(patch.material_cents) : Number(existing.material_cents), cancel_reason: patch.cancel_reason !== undefined ? patch.cancel_reason : existing.cancel_reason, customer_id: patch.customer_id ? Number(patch.customer_id) : Number(existing.customer_id) }; if (!APPT_STATUSES.includes(next.status)) throw ApiError.badRequest(`Status invalido. Use: ${APPT_STATUSES.join(', ')}`); let items = Array.isArray(patch.items) && patch.items.length ? await mongoResolveItems(patch.items) : existing.items.map((i) => ({ service_id: i.service_id, service_name: i.name, category_slug: i.category_slug, is_chemical: i.is_chemical, price_cents: i.price_cents, duration_min: i.duration_min, commission_pct: null, staff_id: i.staff_id })); items.forEach((i) => { if (!i.staff_id) i.staff_id = next.staff_id; }); const endsAt = new Date(next.starts_at.getTime() + items.reduce((x, i) => x + i.duration_min, 0) * 60000); if (!['cancelado', 'falta'].includes(next.status)) { const st = await dbm.collection('staff').findOne({ id: next.staff_id }); if (!st) throw ApiError.notFound('Profissional nao encontrado'); if (!st.active) throw ApiError.badRequest(`${st.name} esta inativo`); const win = await checkWindow({ staffId: next.staff_id, start: next.starts_at, end: endsAt, excludeAppointmentId: Number(id), settings, allowPast: true }); if (!win.ok) throw ApiError.conflict(win.detail || 'Horario indisponivel', { reason: win.reason, conflicts: win.conflicts }); } const st = await dbm.collection('staff').findOne({ id: next.staff_id }); const totals = computeTotals(items, st ? st.commission_pct : 0, next.discount_cents); await dbm.collection('appointments').updateOne({ id: Number(id) }, { $set: { ...next, starts_at: dt.toDateTimeStr(next.starts_at), ends_at: dt.toDateTimeStr(endsAt), price_cents: totals.subtotal, discount_cents: totals.discount, total_cents: totals.total, commission_cents: totals.commission, items: items.map((i, n) => ({ ...i, id: n + 1 })), updated_at: new Date() } }); await dbm.collection('activity_log').insertOne({ id: await mongoNextId('activity_log'), user_id: actor && actor.id ? Number(actor.id) : null, action: 'agendamento.atualizado', entity: 'appointments', entity_id: Number(id), detail: `status=${next.status}`, created_at: new Date() }); return mongoGetAppointmentById(id); }

async function mongoGetAgenda({ from, to, staffId = null, status = null }) { const f = dt.normalizeDate(from), t = dt.normalizeDate(to); if (!f || !t) throw ApiError.badRequest('Informe from e to (AAAA-MM-DD)'); const dbm = await mongo.getDb(); const q = { starts_at: { $gte: `${f} 00:00:00`, $lt: `${dt.addDays(t, 1)} 00:00:00` } }; if (staffId) q.staff_id = Number(staffId); if (status) q.status = status; const rows = await dbm.collection('appointments').find(q).sort({ starts_at: 1 }).toArray(); const appointments = []; for (const a of rows) { const x = await mongoGetAppointmentById(a.id); const st = await dbm.collection('staff').findOne({ id: Number(a.staff_id) }); appointments.push({ ...x, time: String(a.starts_at).slice(11, 16), endTime: String(a.ends_at).slice(11, 16), date: String(a.starts_at).slice(0, 10), staff_name: st ? st.name : null, staff_color: st ? st.color : null, staff_role: st ? st.role : null, items: (x.items || []).map((i) => ({ ...i, category: i.category_slug })) }); } const byStaff = new Map(), byDay = new Map(); for (const a of appointments) { if (a.status === 'cancelado') continue; const st = byStaff.get(a.staff_id) || { staff_id: a.staff_id, name: a.staff_name, color: a.staff_color, count: 0, revenue_cents: 0, commission_cents: 0 }; st.count++; if (a.status === 'concluido') { st.revenue_cents += Number(a.total_cents); st.commission_cents += Number(a.commission_cents); } byStaff.set(a.staff_id, st); const d = byDay.get(a.date) || { date: a.date, count: 0, revenue_cents: 0 }; d.count++; if (a.status === 'concluido') d.revenue_cents += Number(a.total_cents); byDay.set(a.date, d); } return { from: f, to: t, appointments, byStaff: [...byStaff.values()].sort((a, b) => b.revenue_cents - a.revenue_cents), byDay: [...byDay.values()].sort((a, b) => a.date.localeCompare(b.date)), totals: { count: appointments.length, pending: appointments.filter((a) => a.status === 'pendente').length, confirmed: appointments.filter((a) => a.status === 'confirmado').length, done: appointments.filter((a) => a.status === 'concluido').length, cancelled: appointments.filter((a) => a.status === 'cancelado').length, noShow: appointments.filter((a) => a.status === 'falta').length, revenue_cents: appointments.filter((a) => a.status === 'concluido').reduce((s, a) => s + Number(a.total_cents), 0), commission_cents: appointments.filter((a) => a.status === 'concluido').reduce((s, a) => s + Number(a.commission_cents), 0), chemical_cents: appointments.reduce((s, a) => s + (a.items || []).filter((i) => i.is_chemical).reduce((x, i) => x + Number(i.price_cents), 0), 0) } }; }

module.exports = {
  APPT_STATUSES, BUSY_STATUSES,
  getSettings, getBusinessHours, getBusinessHoursFor, getStaffShift, getBlocks,
  findConflicts, checkWindow, getAvailability, resolveItems, computeTotals,
  createAppointment, updateAppointment, getAppointmentById, getAgenda, genCode, resolveAppointmentStatus,
};

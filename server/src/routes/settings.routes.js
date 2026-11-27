'use strict';
/** Configuracoes do salao: dados, horario de funcionamento, bloqueios de agenda. */
const express = require('express');
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const { ApiError, wrap } = require('../utils/errors');
const { validate, rules } = require('../utils/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const sched = require('../services/scheduling');
const dt = require('../utils/datetime');

const router = express.Router();
const MANAGE = [requireAuth, requireRole('admin', 'gerente')];
const STAFF_ONLY = [requireAuth, requireRole('admin', 'gerente', 'barbeiro', 'recepcionista')];
const isMongo = () => config.db.driver === 'mongo';

/** GET /api/settings - dados publicos do salao + regras de agendamento */
router.get('/', wrap(async (_req, res) => {
  const s = await sched.getSettings();
  const hours = await sched.getBusinessHours();
  res.json({ ok: true, ...s, business_hours: hours, timezone: process.env.TIMEZONE || 'America/Sao_Paulo' });
}));

/** PUT /api/settings - admin ajusta nome, contato e regras */
router.put('/', MANAGE, wrap(async (req, res) => {
  const allowed = [
    'salon.name', 'salon.tagline', 'salon.phone', 'salon.whatsapp', 'salon.email',
    'salon.address', 'salon.instagram', 'salon.cnpj',
    'booking.min_advance_min', 'booking.max_days_ahead', 'booking.cancel_cutoff_hours',
    'booking.auto_confirm', 'sales.chemical_default_commission_pct', 'sales.corte_default_commission_pct',
    'pix.key', 'pix.key_type', 'pix.receiver_name', 'pix.qr_image_url', 'pix.copy_paste', 'pix.instructions',
  ];
  const incoming = req.body || {};
  const flat = {};
  for (const [group, vals] of Object.entries(incoming)) {
    if (vals && typeof vals === 'object') {
      for (const [k, v] of Object.entries(vals)) flat[`${group}.${k}`] = v;
    } else flat[group] = vals;
  }
  const entries = [];
  for (const [k, v] of Object.entries(flat)) {
    if (!allowed.includes(k)) continue;
    let value = v === null || v === undefined ? '' : String(v).trim();
    const integerRanges = {
      'booking.min_advance_min': [0, 1440],
      'booking.max_days_ahead': [1, 365],
      'booking.cancel_cutoff_hours': [0, 168],
    };
    if (integerRanges[k]) {
      const [min, max] = integerRanges[k];
      const number = Number(value);
      if (!Number.isInteger(number) || number < min || number > max) throw ApiError.badRequest(`Valor inválido para ${k}.`);
      value = String(number);
    }
    if (k.startsWith('sales.') && k.endsWith('_commission_pct')) {
      const number = Number(value);
      if (!Number.isFinite(number) || number < 0 || number > 100) throw ApiError.badRequest(`Percentual inválido para ${k}.`);
      value = String(number);
    }
    if (k === 'booking.auto_confirm') {
      const normalized = value.toLowerCase();
      if (!['1', '0', 'true', 'false', 'yes', 'no', 'on', 'off'].includes(normalized)) {
        throw ApiError.badRequest('Valor inválido para confirmação automática.');
      }
      value = /^(1|true|yes|on)$/.test(normalized) ? '1' : '0';
    }
    if (k === 'pix.key_type' && value && !['cpf', 'cnpj', 'email', 'telefone', 'aleatoria'].includes(value)) {
      throw ApiError.badRequest('Tipo de chave Pix inválido.');
    }
    const maxLengths = { 'pix.key': 200, 'pix.key_type': 20, 'pix.receiver_name': 120, 'pix.qr_image_url': 500, 'pix.copy_paste': 4096, 'pix.instructions': 500 };
    if (k.startsWith('pix.') && value.length > maxLengths[k]) throw ApiError.badRequest(`O campo ${k} excede o tamanho permitido.`);
    if (k === 'pix.qr_image_url' && value) {
      const localPath = value.startsWith('/') && !value.startsWith('//') && !value.includes('\\') && !value.split('/').includes('..');
      let secureUrl = false;
      try {
        const parsed = new URL(value);
        secureUrl = parsed.protocol === 'https:' && Boolean(parsed.hostname);
      } catch (_) { /* URL inválida */ }
      if (!localPath && !secureUrl) {
        throw ApiError.badRequest('A imagem do QR Pix deve usar caminho local ou URL HTTPS.');
      }
    }
    if (k.startsWith('salon.') && value.length > 300) throw ApiError.badRequest(`O campo ${k} excede o tamanho permitido.`);
    entries.push([k, value]);
  }
  if (!entries.length) throw ApiError.badRequest(`Nenhuma chave valida. Permitidas: ${allowed.join(', ')}`);
  if (isMongo()) {
    const database = await mongo.getDb(); const settings = database.collection('settings');
    for (const [key, value] of entries) await settings.updateOne({ key }, { $set: { value, updated_at: new Date() }, $setOnInsert: { key } }, { upsert: true });
    return res.json({ ok: true, updated: entries.length });
  }
  await db.transaction(async (conn) => {
    for (const [key, value] of entries) {
      await conn.execute('INSERT INTO settings (`key`,`value`) VALUES (?,?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)', [key, value]);
    }
  });
  res.json({ ok: true, updated: entries.length });
}));

/** PUT /api/settings/business-hours */
router.put('/business-hours', MANAGE, wrap(async (req, res) => {
  const list = Array.isArray(req.body.hours) ? req.body.hours : null;
  if (!list) throw ApiError.badRequest('Envie hours como lista');
  const clean = list.map((h) => validate(h, {
    weekday: rules.int('weekday', { min: 0, max: 6 }),
    open: rules.time('open', { required: false }),
    close: rules.time('close', { required: false }),
    slot_min: rules.int('slot_min', { min: 5, max: 120, def: 15 }),
    closed: rules.bool('closed', { def: false }),
  }));
  if (isMongo()) {
    const database = await mongo.getDb(); const collection = database.collection('business_hours');
    for (const h of clean) {
      const closed = h.closed || !h.open || !h.close;
      if (!closed && dt.timeToMin(h.open) >= dt.timeToMin(h.close)) throw ApiError.badRequest('Horario de abertura deve ser anterior ao fechamento');
      await collection.updateOne({ weekday: h.weekday }, { $set: { open_time: closed ? null : h.open, close_time: closed ? null : h.close, slot_min: h.slot_min, active: !closed, updated_at: new Date() }, $setOnInsert: { weekday: h.weekday } }, { upsert: true });
    }
    return res.json({ ok: true, hours: await sched.getBusinessHours() });
  }
  await db.transaction(async (conn) => {
    for (const h of clean) {
      const closed = h.closed || !h.open || !h.close;
      if (!closed && dt.timeToMin(h.open) >= dt.timeToMin(h.close)) {
        throw ApiError.badRequest('Horario de abertura deve ser anterior ao fechamento');
      }
      await conn.execute(
        `INSERT INTO business_hours (weekday, open_time, close_time, slot_min, active)
         VALUES (?,?,?,?,?) ON DUPLICATE KEY UPDATE open_time=VALUES(open_time), close_time=VALUES(close_time),
           slot_min=VALUES(slot_min), active=VALUES(active)`,
        [h.weekday, closed ? null : h.open, closed ? null : h.close, h.slot_min, closed ? 0 : 1],
      );
    }
  });
  res.json({ ok: true, hours: await sched.getBusinessHours() });
}));

// ---------------------------------------------------------------------
// Bloqueios (almoco extra, curso, feriado, folga)
// ---------------------------------------------------------------------
router.get('/blocks', STAFF_ONLY, wrap(async (req, res) => {
  if (isMongo()) {
    const database = await mongo.getDb(); const filter = { day_date: { $gte: req.query.from || dt.todayStr() } };
    if (req.query.to) filter.day_date.$lte = String(req.query.to);
    if (req.query.staff_id) filter.$or = [{ staff_id: Number(req.query.staff_id) }, { staff_id: null }];
    const rows = await database.collection('blocked_slots').find(filter).sort({ day_date: 1, start_time: 1 }).toArray();
    const staff = await database.collection('staff').find({ id: { $in: [...new Set(rows.map((r) => Number(r.staff_id)).filter(Boolean))] } }).toArray(); const byId = new Map(staff.map((s) => [Number(s.id), s.name]));
    return res.json({ ok: true, data: rows.map((r) => ({ ...r, staff_name: byId.get(Number(r.staff_id)) || null, start: String(r.start_time).slice(0,5), end: String(r.end_time).slice(0,5) })) });
  }
  const params = [];
  let where = 'WHERE day_date >= ?';
  params.push(req.query.from || dt.todayStr());
  if (req.query.to) { where += ' AND day_date <= ?'; params.push(req.query.to); }
  if (req.query.staff_id) { where += ' AND (staff_id = ? OR staff_id IS NULL)'; params.push(Number(req.query.staff_id)); }
  const rows = await db.query(
    `SELECT b.*, s.name AS staff_name FROM blocked_slots b LEFT JOIN staff s ON s.id=b.staff_id
      ${where} ORDER BY day_date, start_time`, params,
  );
  res.json({ ok: true, data: rows.map((r) => ({ ...r, start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5) })) });
}));

router.post('/blocks', MANAGE, wrap(async (req, res) => {
  const d = validate(req.body, {
    date: rules.date('date', { label: 'Data' }),
    start: rules.time('start'),
    end: rules.time('end'),
    staff_id: rules.int('staff_id', { min: 1, def: null }),
    reason: rules.optStr('reason', { max: 160 }),
  });
  if (dt.timeToMin(d.start) >= dt.timeToMin(d.end)) throw ApiError.badRequest('Bloqueio com inicio apos o fim');
  if (isMongo()) {
    const database = await mongo.getDb(); const counter = await database.collection('counters').findOneAndUpdate({ _id: 'blocked_slots' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
    const doc = counter && counter.value && typeof counter.value === 'object' ? counter.value : counter; const id = Number(doc.value);
    if (d.staff_id && !await database.collection('staff').findOne({ id: d.staff_id })) throw ApiError.badRequest('Profissional inexistente');
    await database.collection('blocked_slots').insertOne({ id, staff_id: d.staff_id, day_date: d.date, start_time: d.start, end_time: d.end, reason: d.reason || 'Bloqueio', created_at: new Date() });
    return res.status(201).json({ ok: true, id });
  }
  const r = await db.execute(
    'INSERT INTO blocked_slots (staff_id, day_date, start_time, end_time, reason) VALUES (?,?,?,?,?)',
    [d.staff_id, d.date, d.start, d.end, d.reason || 'Bloqueio'],
  );
  res.status(201).json({ ok: true, id: r.insertId });
}));

router.delete('/blocks/:id', MANAGE, wrap(async (req, res) => {
  if (isMongo()) { const r = await (await mongo.getDb()).collection('blocked_slots').deleteOne({ id: Number(req.params.id) }); if (!r.deletedCount) throw ApiError.notFound('Bloqueio nao encontrado'); return res.json({ ok: true }); }
  const r = await db.execute('DELETE FROM blocked_slots WHERE id = ?', [Number(req.params.id)]);
  if (!r.affectedRows) throw ApiError.notFound('Bloqueio nao encontrado');
  res.json({ ok: true });
}));

/** GET /api/settings/activity - ultimas acoes do painel */
router.get('/activity', MANAGE, wrap(async (req, res) => {
  if (isMongo()) {
    const database = await mongo.getDb(); const rows = await database.collection('activity_log').find({}).sort({ created_at: -1 }).limit(60).toArray();
    const ids = [...new Set(rows.map((r) => Number(r.user_id)).filter(Boolean))]; const users = await database.collection('users').find({ id: { $in: ids } }).toArray(); const byId = new Map(users.map((u) => [Number(u.id), u.name]));
    return res.json({ ok: true, data: rows.map((r) => ({ ...r, user_name: byId.get(Number(r.user_id)) || null })) });
  }
  const rows = await db.query(
    `SELECT l.*, u.name AS user_name FROM activity_log l LEFT JOIN users u ON u.id=l.user_id
      ORDER BY l.id DESC LIMIT 60`,
  );
  res.json({ ok: true, data: rows });
}));

module.exports = router;

'use strict';
/** Clientes: busca, ficha, historico. */
const express = require('express');
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const isMongo = () => config.db.driver === 'mongo';
const { ApiError, wrap } = require('../utils/errors');
const { validate, rules } = require('../utils/validate');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const STAFF = [requireAuth, requireRole('admin', 'gerente', 'barbeiro', 'recepcionista')];

/** GET /api/customers?q=&limit= */
router.get('/', STAFF, wrap(async (req, res) => {
  if (isMongo()) { const q = String(req.query.q || '').trim(); const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30)); const rows = await mongoCustomerList(q, limit); return res.json({ ok: true, data: rows, count: rows.length }); }
  const q = String(req.query.q || '').trim();
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const params = [];
  let where = '';
  if (q) {
    where = 'WHERE c.name LIKE ? OR c.phone LIKE ? OR c.email LIKE ?';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  params.push(limit);
  const rows = await db.query(
    `SELECT c.*,
            (SELECT COUNT(*) FROM appointments a WHERE a.customer_id = c.id) AS total_visits,
            (SELECT MAX(a.starts_at) FROM appointments a WHERE a.customer_id = c.id AND a.status='concluido') AS last_visit,
            (SELECT COALESCE(SUM(a.total_cents),0) FROM appointments a WHERE a.customer_id = c.id AND a.status='concluido') AS spent_cents
       FROM customers c ${where}
      ORDER BY total_visits DESC, c.name LIMIT ?`,
    params,
  );
  res.json({ ok: true, data: rows, count: rows.length });
}));

/** GET /api/customers/:id - ficha completa com historico */
router.get('/:id', STAFF, wrap(async (req, res) => {
  if (isMongo()) return res.json({ ok: true, data: await mongoCustomerDetail(Number(req.params.id)) });
  const id = Number(req.params.id);
  const c = await db.queryOne('SELECT * FROM customers WHERE id = ?', [id]);
  if (!c) throw ApiError.notFound('Cliente nao encontrado');
  const history = await db.query(
    `SELECT a.id, a.code, a.starts_at, a.ends_at, a.status, a.total_cents, a.payment_method, a.paid,
            s.name AS staff_name,
            (SELECT GROUP_CONCAT(i.service_name SEPARATOR ' + ') FROM appointment_items i WHERE i.appointment_id = a.id) AS services,
            (SELECT MAX(i.is_chemical) FROM appointment_items i WHERE i.appointment_id = a.id) AS had_chemical
       FROM appointments a JOIN staff s ON s.id = a.staff_id
      WHERE a.customer_id = ? ORDER BY a.starts_at DESC LIMIT 60`,
    [id],
  );
  const stats = await db.queryOne(
    `SELECT COUNT(*) AS visits,
            COALESCE(SUM(CASE WHEN a.status='concluido' THEN a.total_cents ELSE 0 END),0) AS spent_cents,
            COALESCE(SUM(CASE WHEN a.status='cancelado' THEN 1 ELSE 0 END),0) AS cancels,
            COALESCE(SUM(CASE WHEN a.status='falta' THEN 1 ELSE 0 END),0) AS no_shows,
            MIN(a.starts_at) AS first_visit
       FROM appointments a WHERE a.customer_id = ? AND a.status <> 'pendente'`,
    [id],
  );
  res.json({ ok: true, data: { ...c, stats, history } });
}));

router.post('/', STAFF, wrap(async (req, res) => {
  if (isMongo()) { const d = validate(req.body, { name: rules.str('name', { max: 120, label: 'Nome' }), phone: rules.phone('telefone'), email: rules.email('email'), birth_date: rules.date('birth_date', { required: false }), notes: rules.optStr('notes', { max: 500 }), chemical_safety: rules.optStr('chemical_safety', { max: 300 }) }); return res.status(201).json({ ok: true, id: await mongoCreateCustomer(d) }); }
  const d = validate(req.body, {
    name: rules.str('name', { max: 120, label: 'Nome' }),
    phone: rules.phone('telefone'),
    email: rules.email('email'),
    birth_date: rules.date('birth_date', { required: false }),
    notes: rules.optStr('notes', { max: 500 }),
    chemical_safety: rules.optStr('chemical_safety', { max: 300 }),
  });
  const dup = await db.queryOne('SELECT id FROM customers WHERE phone = ? LIMIT 1', [d.phone]);
  if (dup) throw ApiError.conflict('Ja existe um cliente com este telefone', { customer_id: dup.id });
  const r = await db.execute(
    'INSERT INTO customers (name, phone, email, birth_date, notes, chemical_safety) VALUES (?,?,?,?,?,?)',
    [d.name, d.phone, d.email, d.birth_date, d.notes, d.chemical_safety],
  );
  res.status(201).json({ ok: true, id: r.insertId });
}));

router.put('/:id', STAFF, wrap(async (req, res) => {
  if (isMongo()) { const b = req.body || {}; const d = {}; if (b.name !== undefined) d.name = rules.str('name', { max: 120 })(b.name); if (b.phone !== undefined) d.phone = rules.phone('telefone')(b.phone); if (b.email !== undefined) d.email = rules.email('email')(b.email); if (b.birth_date !== undefined) d.birth_date = rules.date('birth_date', { required: false })(b.birth_date); if (b.notes !== undefined) d.notes = rules.optStr('notes', { max: 500 })(b.notes); if (b.chemical_safety !== undefined) d.chemical_safety = rules.optStr('chemical_safety', { max: 300 })(b.chemical_safety); if (b.loyalty_points !== undefined) d.loyalty_points = rules.int('loyalty_points', { min: 0, max: 1000000 })(b.loyalty_points); if (!Object.keys(d).length) throw ApiError.badRequest('Nada para atualizar'); await mongoUpdateCustomer(Number(req.params.id), d); return res.json({ ok: true }); }
  const id = Number(req.params.id);
  const cur = await db.queryOne('SELECT id FROM customers WHERE id = ?', [id]);
  if (!cur) throw ApiError.notFound('Cliente nao encontrado');
  const b = req.body || {};
  const d = {};
  if (b.name !== undefined) d.name = rules.str('name', { max: 120 })(b.name);
  if (b.phone !== undefined) d.phone = rules.phone('telefone')(b.phone);
  if (b.email !== undefined) d.email = rules.email('email')(b.email);
  if (b.birth_date !== undefined) d.birth_date = rules.date('birth_date', { required: false })(b.birth_date);
  if (b.notes !== undefined) d.notes = rules.optStr('notes', { max: 500 })(b.notes);
  if (b.chemical_safety !== undefined) d.chemical_safety = rules.optStr('chemical_safety', { max: 300 })(b.chemical_safety);
  if (b.loyalty_points !== undefined) d.loyalty_points = rules.int('loyalty_points', { min: 0, max: 1000000 })(b.loyalty_points);
  if (!Object.keys(d).length) throw ApiError.badRequest('Nada para atualizar');
  const dup = d.phone ? await db.queryOne('SELECT id FROM customers WHERE phone = ? AND id <> ?', [d.phone, id]) : null;
  if (dup) throw ApiError.conflict('Outro cliente ja usa este telefone');
  await db.execute(`UPDATE customers SET ${Object.keys(d).map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, [...Object.values(d), id]);
  res.json({ ok: true });
}));

router.delete('/:id', [requireAuth, requireRole('admin')], wrap(async (req, res) => {
  if (isMongo()) { const dbm = await mongo.getDb(); const id = Number(req.params.id); if (await dbm.collection('appointments').findOne({ customer_id: id })) throw ApiError.conflict('Cliente possui agendamentos: nao pode ser excluido'); const r = await dbm.collection('customers').deleteOne({ id }); if (!r.deletedCount) throw ApiError.notFound('Cliente nao encontrado'); return res.json({ ok: true }); }
  const id = Number(req.params.id);
  const used = await db.queryOne('SELECT COUNT(*) AS n FROM appointments WHERE customer_id = ?', [id]);
  if (Number(used.n) > 0) throw ApiError.conflict('Cliente possui agendamentos: nao pode ser excluido');
  const r = await db.execute('DELETE FROM customers WHERE id = ?', [id]);
  if (!r.affectedRows) throw ApiError.notFound('Cliente nao encontrado');
  res.json({ ok: true });
}));


async function mongoCustomerStats(customerId) {
  const dbm = await mongo.getDb(); const rows = await dbm.collection('appointments').find({ customer_id: Number(customerId) }).toArray(); const done = rows.filter((a) => a.status === 'concluido'); return { visits: rows.filter((a) => a.status !== 'pendente').length, spent_cents: done.reduce((s, a) => s + Number(a.total_cents || 0), 0), cancels: rows.filter((a) => a.status === 'cancelado').length, no_shows: rows.filter((a) => a.status === 'falta').length, first_visit: rows.filter((a) => a.status !== 'pendente').map((a) => a.starts_at).sort()[0] || null };
}
async function mongoCustomerList(q, limit) { const dbm = await mongo.getDb(); const filter = q ? { $or: [{ name: { $regex: q, $options: 'i' } }, { phone: { $regex: q, $options: 'i' } }, { email: { $regex: q, $options: 'i' } }] } : {}; const rows = await dbm.collection('customers').find(filter).toArray(); for (const c of rows) { const appts = await dbm.collection('appointments').find({ customer_id: c.id }).toArray(); c.total_visits = appts.length; c.last_visit = appts.filter((a) => a.status === 'concluido').map((a) => a.starts_at).sort().pop() || null; c.spent_cents = appts.filter((a) => a.status === 'concluido').reduce((s, a) => s + Number(a.total_cents || 0), 0); } return rows.sort((a, b) => Number(b.total_visits || 0) - Number(a.total_visits || 0) || String(a.name).localeCompare(String(b.name))).slice(0, limit); }
async function mongoCustomerDetail(id) { const dbm = await mongo.getDb(); const c = await dbm.collection('customers').findOne({ id: Number(id) }); if (!c) throw ApiError.notFound('Cliente nao encontrado'); const appts = await dbm.collection('appointments').find({ customer_id: Number(id) }).sort({ starts_at: -1 }).limit(60).toArray(); const history = []; for (const a of appts) { const st = await dbm.collection('staff').findOne({ id: Number(a.staff_id) }); history.push({ id: a.id, code: a.code, starts_at: a.starts_at, ends_at: a.ends_at, status: a.status, total_cents: a.total_cents, payment_method: a.payment_method, paid: a.paid, staff_name: st ? st.name : null, services: (a.items || []).map((i) => i.service_name).join(' + '), had_chemical: (a.items || []).some((i) => i.is_chemical) ? 1 : 0 }); } return { ...c, stats: await mongoCustomerStats(id), history }; }
async function mongoCustomerNextId() { const dbm = await mongo.getDb(); const row = await dbm.collection('counters').findOneAndUpdate({ _id: 'customers' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' }); return Number(row.value); }
async function mongoCreateCustomer(d) { const dbm = await mongo.getDb(); const dup = await dbm.collection('customers').findOne({ phone: d.phone }); if (dup) throw ApiError.conflict('Ja existe um cliente com este telefone', { customer_id: dup.id }); const id = await mongoCustomerNextId(); await dbm.collection('customers').insertOne({ id, name: d.name, phone: d.phone, phone_normalized: d.phone, email: d.email, birth_date: d.birth_date, notes: d.notes, chemical_safety: d.chemical_safety, loyalty_points: 0, created_at: new Date(), updated_at: new Date() }); return id; }
async function mongoUpdateCustomer(id, d) { const dbm = await mongo.getDb(); if (!await dbm.collection('customers').findOne({ id: Number(id) })) throw ApiError.notFound('Cliente nao encontrado'); if (d.phone) { const dup = await dbm.collection('customers').findOne({ phone: d.phone, id: { $ne: Number(id) } }); if (dup) throw ApiError.conflict('Outro cliente ja usa este telefone'); } await dbm.collection('customers').updateOne({ id: Number(id) }, { $set: { ...d, ...(d.phone ? { phone_normalized: d.phone } : {}), updated_at: new Date() } }); }

module.exports = router;

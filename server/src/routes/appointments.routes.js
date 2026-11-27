'use strict';
/** Agendamentos: agenda, vagas, criacao (interna e publica), atualizacao. */
const express = require('express');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const { ApiError, wrap } = require('../utils/errors');
const { validate, rules } = require('../utils/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const sched = require('../services/scheduling');

const router = express.Router();
const isMongo = () => config.db.driver === 'mongo';
const STAFF_ONLY = [requireAuth, requireRole('admin', 'gerente', 'barbeiro', 'recepcionista')];
const ADMIN_ONLY = [requireAuth, requireRole('admin')];

// ---------------------------------------------------------------------
// GET /api/appointments/agenda?from=&to=&staff_id=&status=
// ---------------------------------------------------------------------
router.get('/agenda', STAFF_ONLY, wrap(async (req, res) => {
  const q = validate(req.query, {
    from: rules.date('from', { required: false }),
    to: rules.date('to', { required: false }),
  });
  const today = require('../utils/datetime').todayStr();
  const from = q.from || today;
  const to = q.to || require('../utils/datetime').addDays(from, 6);
  if (to < from) throw ApiError.badRequest('A data final deve ser maior ou igual a inicial');
  const agenda = await sched.getAgenda({
    from, to,
    staffId: req.query.staff_id ? Number(req.query.staff_id) : null,
    status: req.query.status || null,
  });
  res.json({ ok: true, ...agenda });
}));

// ---------------------------------------------------------------------
// GET /api/appointments/availability?staff_id=&date=&service_ids=1,2
// Vagas publicas (o cliente escolhe o horario sem login).
// ---------------------------------------------------------------------
router.get('/availability', wrap(async (req, res) => {
  const date = rules.date('date')(req.query.date || req.query.data);
  const staffId = req.query.staff_id ? Number(req.query.staff_id) : null;
  if (!staffId) throw ApiError.badRequest('Informe staff_id');
  const serviceIds = String(req.query.service_ids || req.query.service_id || '')
    .split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0);

  let durationMin = Number(req.query.duration_min) || 0;
  let staffIds = [staffId];
  if (serviceIds.length) {
    if (isMongo()) {
      const services = await (await mongo.getDb()).collection('services').find({ id: { $in: serviceIds }, active: true }).toArray();
      durationMin = services.reduce((sum, s) => sum + Number(s.duration_min || 0), 0);
      if (req.query.all_staff_ids) staffIds = String(req.query.all_staff_ids).split(',').map(Number).filter(Boolean);
    } else {
    const ph = serviceIds.map(() => '?').join(',');
    const rows = await db.query(`SELECT COALESCE(SUM(duration_min),0) AS d FROM services WHERE id IN (${ph}) AND active = 1`, serviceIds);
    durationMin = Number(rows[0].d) || 0;
    if (req.query.all_staff_ids) {
      staffIds = String(req.query.all_staff_ids).split(',').map(Number).filter(Boolean);
    }
    }
  }
  if (!durationMin) {
    const bh = await sched.getBusinessHoursFor(date);
    durationMin = bh && bh.slotMin ? bh.slotMin : 30;
  }
  const out = await sched.getAvailability({
    staffId, date, durationMin,
    serviceIds: staffId ? [] : serviceIds,
    staffIds,
    excludeAppointmentId: req.query.exclude_id ? Number(req.query.exclude_id) : null,
  });
  res.json({ ok: true, ...out });
}));

// ---------------------------------------------------------------------
// GET /api/appointments/:id
// ---------------------------------------------------------------------
// apenas ids numericos, para nao engolir /lookup e outras rotas nomeadas
router.get('/:id(\\d+)', STAFF_ONLY, wrap(async (req, res) => {
  const appt = await sched.getAppointmentById(Number(req.params.id));
  if (!appt) throw ApiError.notFound('Agendamento nao encontrado');
  res.json({ ok: true, data: appt });
}));

// ---------------------------------------------------------------------
// POST /api/appointments  (balcao / painel / app do barbeiro)
// ---------------------------------------------------------------------
const createSchema = {
  items: rules.serviceItems(),
  starts_at: rules.datetime('starts_at', { label: 'Data e hora' }),
  staff_id: rules.int('staff_id', { min: 1, label: 'Profissional' }),
  customer_id: rules.int('customer_id', { min: 1, def: null }),
  discount_cents: rules.moneyCents('discount_cents', { def: 0, label: 'Desconto' }),
  material_cents: rules.moneyCents('material_cents', { def: 0, label: 'Material' }),
  payment_method: rules.oneOf('payment_method', ['dinheiro', 'pix', 'credito', 'debito', 'outro'], { required: false }),
  paid: rules.bool('paid', { def: false }),
  status: rules.oneOf('status', sched.APPT_STATUSES, { required: false }),
  notes: rules.optStr('notes', { max: 500 }),
  allowPast: rules.bool('allow_past', { def: false }),
};

router.post('/', STAFF_ONLY, wrap(async (req, res) => {
  const d = validate(req.body, createSchema);
  let customerId = d.customer_id;
  let customer = null;
  if (!customerId) {
    if (!req.body.customer || !req.body.customer.name) throw ApiError.badRequest('Informe customer_id ou cadastre o cliente');
    customer = validate(req.body.customer, {
      name: rules.str('name', { max: 120, label: 'Nome do cliente' }),
      phone: rules.phone('telefone'),
      email: rules.email('email'),
      notes: rules.optStr('notes', { max: 500 }),
    });
  }
  const appt = await sched.createAppointment(
    { ...d, customer_id: customerId, customer, source: req.body.source || 'painel' },
    { id: req.user.sub, role: req.user.role, staff_id: req.user.staff_id },
  );
  res.status(201).json({ ok: true, data: appt });
}));

// ---------------------------------------------------------------------
// POST /api/appointments/public  (agendamento pelo site/app do cliente)
// ---------------------------------------------------------------------
const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.PUBLIC_BOOKING_RATE || 12),
  standardHeaders: true,
  legacyHeaders: false,
  message: { ok: false, error: 'Muitas tentativas. Aguarde um minuto e tente novamente.' },
});

router.post('/public', publicLimiter, wrap(async (req, res) => {
  const d = validate(req.body, {
    items: rules.serviceItems(),
    starts_at: rules.datetime('starts_at', { label: 'Data e hora' }),
    staff_id: rules.int('staff_id', { min: 1, label: 'Profissional' }),
    name: rules.str('name', { max: 120, label: 'Nome' }),
    phone: rules.phone('telefone'),
    email: rules.email('email'),
    notes: rules.optStr('notes', { max: 500 }),
  });

  // impede reserva duplicada do mesmo cliente no mesmo horario
  if (isMongo()) {
    const database = await mongo.getDb();
    const customer = await database.collection('customers').findOne({ phone: d.phone });
    if (customer && await database.collection('appointments').findOne({ customer_id: customer.id, starts_at: d.starts_at, status: { $in: ['pendente', 'confirmado', 'concluido'] } })) {
      throw ApiError.conflict('Voce ja tem um agendamento neste horario');
    }
  } else {
  const dup = await db.queryOne(
    `SELECT a.id FROM appointments a JOIN customers c ON c.id = a.customer_id
      WHERE c.phone = ? AND a.starts_at = ? AND a.status IN ('pendente','confirmado','concluido') LIMIT 1`,
    [d.phone, d.starts_at],
  );
  if (dup) throw ApiError.conflict('Voce ja tem um agendamento neste horario', { appointment_id: dup.id });
  }

  const appt = await sched.createAppointment(
    {
      items: d.items, starts_at: d.starts_at, staff_id: d.staff_id,
      customer: { name: d.name, phone: d.phone, email: d.email, notes: d.notes },
      notes: d.notes, source: 'publico', status: 'pendente', payment_method: 'pix', paid: false,
    },
    { id: null, role: 'cliente' },
  );
  res.status(201).json({
    ok: true,
    data: {
      id: appt.id, code: appt.code, starts_at: appt.starts_at, ends_at: appt.ends_at,
      status: appt.status, total_cents: appt.total_cents, staff_name: appt.staff_name,
      customer_name: appt.customer_name, items: appt.items.map((i) => ({ name: i.name, price_cents: i.price_cents })),
    },
    message: 'Solicitação registrada como pendente. A equipe confirmará o horário e o recebimento do Pix manualmente.',
  });
}));

/** GET /api/appointments/lookup?code=BC-XXXXXX  (cliente acompanha o pedido) */
router.get('/lookup', publicLimiter, wrap(async (req, res) => {
  const code = String(req.body?.code || req.query.code || '').trim().toUpperCase();
  if (!/^BC-[A-HJ-NP-Z2-9]{6}$/.test(code)) throw ApiError.badRequest('Informe o código BC-XXXXXX recebido no agendamento.');
  if (isMongo()) {
    const database = await mongo.getDb();
    const appointment = await database.collection('appointments').findOne({ code });
    if (!appointment) throw ApiError.notFound('Agendamento nao encontrado para este codigo');
    const customer = await database.collection('customers').findOne({ id: appointment.customer_id });
    const staff = await database.collection('staff').findOne({ id: appointment.staff_id });
    return res.json({ ok: true, data: {
      code: appointment.code, starts_at: appointment.starts_at, ends_at: appointment.ends_at,
      status: appointment.status, total_cents: appointment.total_cents,
      customer_name: customer ? customer.name : null, staff_name: staff ? staff.name : null,
      items: (appointment.items || []).map((i) => ({ service_name: i.service_name, price_cents: i.price_cents, is_chemical: Boolean(i.is_chemical) })),
    } });
  }
  const a = await db.queryOne(
    `SELECT a.id, a.code, a.starts_at, a.ends_at, a.status, a.total_cents,
            c.name AS customer_name, s.name AS staff_name
       FROM appointments a JOIN customers c ON c.id=a.customer_id JOIN staff s ON s.id=a.staff_id
      WHERE a.code = ?`,
    [code],
  );
  if (!a) throw ApiError.notFound('Agendamento nao encontrado para este codigo');
  const items = await db.query('SELECT service_name, price_cents, is_chemical FROM appointment_items WHERE appointment_id = ?', [a.id]);
  res.json({ ok: true, data: {
    code: a.code, starts_at: a.starts_at, ends_at: a.ends_at, status: a.status,
    total_cents: a.total_cents, customer_name: a.customer_name, staff_name: a.staff_name, items,
  } });
}));

// ---------------------------------------------------------------------
// PUT /api/appointments/:id
// ---------------------------------------------------------------------
router.put('/:id', STAFF_ONLY, wrap(async (req, res) => {
  const patch = {};
  const b = req.body || {};
  if (b.paid !== undefined) throw ApiError.forbidden('O pagamento Pix só pode ser confirmado pelo administrador no painel.');
  if (b.items) patch.items = rules.serviceItems()(b.items);
  if (b.starts_at !== undefined) patch.starts_at = rules.datetime('starts_at', { label: 'Data e hora' })(b.starts_at);
  if (b.staff_id !== undefined) patch.staff_id = Number(b.staff_id);
  if (b.customer_id !== undefined) patch.customer_id = Number(b.customer_id);
  if (b.status !== undefined) patch.status = b.status;
  if (b.discount_cents !== undefined) patch.discount_cents = rules.moneyCents('discount_cents', { label: 'Desconto' })(b.discount_cents);
  if (b.material_cents !== undefined) patch.material_cents = rules.moneyCents('material_cents', { label: 'Material' })(b.material_cents);
  if (b.payment_method !== undefined) patch.payment_method = b.payment_method === '' ? null : rules.oneOf('payment_method', ['dinheiro', 'pix', 'credito', 'debito', 'outro'])(b.payment_method);
  if (b.notes !== undefined) patch.notes = rules.optStr('notes', { max: 500 })(b.notes);
  if (b.cancel_reason !== undefined) patch.cancel_reason = rules.optStr('cancel_reason', { max: 255 })(b.cancel_reason);
  const appt = await sched.updateAppointment(Number(req.params.id), patch, { id: req.user.sub, role: req.user.role });
  res.json({ ok: true, data: appt });
}));

/** PATCH /api/appointments/:id/status  (confirmar / concluir / cancelar / falta) */
router.patch('/:id/status', STAFF_ONLY, wrap(async (req, res) => {
  if (req.body && (req.body.paid !== undefined || req.body.payment_method !== undefined)) {
    throw ApiError.forbidden('Status e pagamento são operações separadas.');
  }
  const status = rules.oneOf('status', sched.APPT_STATUSES, { label: 'Status' })(req.body && req.body.status);
  const appt = await sched.updateAppointment(
    Number(req.params.id),
    { status, cancel_reason: req.body && req.body.cancel_reason },
    { id: req.user.sub, role: req.user.role },
  );
  res.json({ ok: true, data: appt });
}));

/** PATCH /api/appointments/:id/payment/confirm-pix - confirmação manual pelo administrador */
router.patch('/:id/payment/confirm-pix', ADMIN_ONLY, wrap(async (req, res) => {
  if (isMongo()) {
    const database = await mongo.getDb();
    const id = Number(req.params.id);
    const current = await database.collection('appointments').findOne({ id });
    if (!current) throw ApiError.notFound('Agendamento nao encontrado');
    if (current.status === 'cancelado') throw ApiError.badRequest('Não é possível confirmar pagamento de agendamento cancelado.');
    if (current.payment_method !== 'pix') throw ApiError.badRequest('Este agendamento não está registrado como Pix.');
    if (!current.paid) {
      await database.collection('appointments').updateOne({ id }, { $set: { paid: true, updated_at: new Date() } });
      await database.collection('activity_log').insertOne({ user_id: Number(req.user.sub), action: 'pagamento.pix_confirmado', entity: 'appointments', entity_id: id, detail: 'Recebimento Pix confirmado manualmente pelo administrador', created_at: new Date() });
    }
    const appt = await sched.getAppointmentById(id);
    return res.json({ ok: true, data: appt, message: 'Recebimento Pix confirmado manualmente.' });
  }
  const id = Number(req.params.id);
  await db.transaction(async (conn) => {
    const [rows] = await conn.query('SELECT id, status, payment_method, paid FROM appointments WHERE id = ? FOR UPDATE', [id]);
    const current = rows[0];
    if (!current) throw ApiError.notFound('Agendamento nao encontrado');
    if (current.status === 'cancelado') throw ApiError.badRequest('Não é possível confirmar pagamento de agendamento cancelado.');
    if (current.payment_method !== 'pix') throw ApiError.badRequest('Este agendamento não está registrado como Pix.');
    if (Number(current.paid)) return;
    await conn.execute('UPDATE appointments SET paid = 1 WHERE id = ?', [id]);
    await conn.execute(
      'INSERT INTO activity_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)',
      [req.user.sub, 'pagamento.pix_confirmado', 'appointments', id, 'Recebimento Pix confirmado manualmente pelo administrador'],
    );
  });
  const appt = await sched.getAppointmentById(id);
  res.json({ ok: true, data: appt, message: 'Recebimento Pix confirmado manualmente.' });
}));

/** DELETE - cancela (nao apaga o historico) */
router.delete('/:id', STAFF_ONLY, wrap(async (req, res) => {
  const appt = await sched.updateAppointment(
    Number(req.params.id),
    { status: 'cancelado', cancel_reason: (req.query.reason || 'Cancelado pelo painel') },
    { id: req.user.sub, role: req.user.role },
  );
  res.json({ ok: true, data: appt, message: 'Agendamento cancelado' });
}));

module.exports = router;



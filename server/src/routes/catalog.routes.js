'use strict';
/** Catálogo: categorias, serviços e profissionais, com MongoDB e MySQL. */
const express = require('express');
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const { ApiError, wrap } = require('../utils/errors');
const { validate, rules } = require('../utils/validate');
const { requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();
const MANAGE = [requireAuth, requireRole('admin', 'gerente')];
const isMongo = () => config.db.driver === 'mongo';
const num = (v) => Number(v || 0);
const bool = (v) => v === true || v === 1 || v === '1';
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function nextId(name) {
  const d = await mongo.getDb();
  const result = await d.collection('counters').findOneAndUpdate(
    { _id: name }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' },
  );
  const counter = result && result.value && typeof result.value === 'object' ? result.value : result;
  return Number(counter.value);
}

async function logActivity(userId, action, entity, entityId, detail) {
  const d = await mongo.getDb();
  const id = await nextId('activity_log');
  await d.collection('activity_log').insertOne({ id, user_id: Number(userId), action, entity, entity_id: Number(entityId), detail, created_at: new Date() });
}

// Categorias
router.get('/categories', wrap(async (_req, res) => {
  if (isMongo()) {
    const d = await mongo.getDb();
    const [categories, services] = await Promise.all([
      d.collection('categories').find({}).sort({ sort_order: 1, name: 1 }).toArray(),
      d.collection('services').find({ active: { $in: [true, 1] } }, { projection: { category_id: 1 } }).toArray(),
    ]);
    const counts = new Map();
    services.forEach((s) => counts.set(Number(s.category_id), (counts.get(Number(s.category_id)) || 0) + 1));
    return res.json({ ok: true, data: categories.map((c) => ({ ...c, is_chemical: bool(c.is_chemical), active: bool(c.active), services_count: counts.get(Number(c.id)) || 0 })) });
  }
  const rows = await db.query(`SELECT c.*, (SELECT COUNT(*) FROM services s WHERE s.category_id = c.id AND s.active = 1) AS services_count FROM categories c ORDER BY c.sort_order, c.name`);
  res.json({ ok: true, data: rows });
}));

router.post('/categories', MANAGE, wrap(async (req, res) => {
  const d = validate(req.body, {
    name: rules.str('name', { max: 80, label: 'Nome da categoria' }),
    slug: rules.optStr('slug', { max: 80 }), is_chemical: rules.bool('is_chemical'),
    color: rules.optStr('color', { max: 9 }), sort_order: rules.int('sort_order', { min: 0, max: 9999, def: 0 }),
  });
  const slug = d.slug || d.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  if (isMongo()) {
    const database = await mongo.getDb();
    const id = await nextId('categories');
    try { await database.collection('categories').insertOne({ id, name: d.name, slug, is_chemical: Boolean(d.is_chemical), color: d.color || '#C8963E', sort_order: d.sort_order, active: true, created_at: new Date(), updated_at: new Date() }); }
    catch (err) { if (err.code === 11000) throw ApiError.conflict('Já existe uma categoria com esse endereço.'); throw err; }
    await logActivity(req.user.sub, 'categoria.criada', 'categories', id, d.name);
    return res.status(201).json({ ok: true, id });
  }
  const r = await db.execute('INSERT INTO categories (name, slug, is_chemical, color, sort_order) VALUES (?,?,?,?,?)', [d.name, slug, d.is_chemical ? 1 : 0, d.color || '#C8963E', d.sort_order]);
  res.status(201).json({ ok: true, id: r.insertId });
}));

// Serviços / valores
router.get('/services', wrap(async (req, res) => {
  if (isMongo()) {
    const d = await mongo.getDb();
    const filter = {};
    if (req.query.active !== undefined && req.query.active !== '') filter.active = req.query.active === '1' || req.query.active === 'true';
    else filter.active = { $in: [true, 1] };
    if (req.query.q) { const re = new RegExp(escapeRegex(String(req.query.q).trim()), 'i'); filter.$or = [{ name: re }, { description: re }]; }
    if (req.query.min_price) filter.price_cents = { ...(filter.price_cents || {}), $gte: Math.round(Number(req.query.min_price) * 100) };
    if (req.query.max_price) filter.price_cents = { ...(filter.price_cents || {}), $lte: Math.round(Number(req.query.max_price) * 100) };
    let rows = await d.collection('services').find(filter).sort({ sort_order: 1, price_cents: 1 }).toArray();
    const categoryIds = [...new Set(rows.map((s) => Number(s.category_id)))];
    const cats = await d.collection('categories').find({ id: { $in: categoryIds } }).toArray();
    const byId = new Map(cats.map((c) => [Number(c.id), c]));
    if (req.query.category) rows = rows.filter((s) => (byId.get(Number(s.category_id)) || {}).slug === String(req.query.category));
    const data = rows.map((s) => {
      const c = byId.get(Number(s.category_id)) || {};
      const price = num(s.price_cents); const promo = s.promo_price_cents == null ? null : num(s.promo_price_cents);
      return { ...s, category_id: Number(s.category_id), category_name: c.name || s.category_name || null, category_slug: c.slug || s.category_slug || null, category_is_chemical: bool(c.is_chemical ?? s.is_chemical), category_color: c.color || null, price_cents: price, promo_price_cents: promo, effective_price_cents: promo == null ? price : promo, duration_min: num(s.duration_min), commission_pct: num(s.commission_pct), is_chemical: bool(c.is_chemical ?? s.is_chemical), active: bool(s.active), featured: bool(s.featured) };
    });
    const groups = {};
    data.forEach((s) => { (groups[s.category_slug] = groups[s.category_slug] || []).push(s); });
    return res.json({ ok: true, data, groups, count: data.length });
  }
  const where = ['s.active = 1']; const params = [];
  if (req.query.category) { where.push('c.slug = ?'); params.push(String(req.query.category)); }
  if (req.query.active !== undefined && req.query.active !== '') { where.push('s.active = ?'); params.push(req.query.active === '1' || req.query.active === 'true' ? 1 : 0); }
  if (req.query.q) { where.push('(s.name LIKE ? OR s.description LIKE ?)'); params.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  if (req.query.min_price) { where.push('s.price_cents >= ?'); params.push(Math.round(Number(req.query.min_price) * 100)); }
  if (req.query.max_price) { where.push('s.price_cents <= ?'); params.push(Math.round(Number(req.query.max_price) * 100)); }
  const rows = await db.query(`SELECT s.id, s.name, s.description, s.price_cents, s.promo_price_cents, s.duration_min, s.commission_pct, s.chem_neutralization_note, s.active, s.featured, s.sort_order, c.id AS category_id, c.name AS category_name, c.slug AS category_slug, c.is_chemical AS category_is_chemical, c.color AS category_color FROM services s JOIN categories c ON c.id = s.category_id WHERE ${where.join(' AND ')} ORDER BY c.sort_order, s.sort_order, s.price_cents`, params);
  const data = rows.map((r) => ({ ...r, price_cents: Number(r.price_cents), promo_price_cents: r.promo_price_cents === null ? null : Number(r.promo_price_cents), effective_price_cents: r.promo_price_cents === null ? Number(r.price_cents) : Number(r.promo_price_cents), duration_min: Number(r.duration_min), is_chemical: !!Number(r.category_is_chemical), active: !!Number(r.active), featured: !!Number(r.featured) }));
  const groups = {}; data.forEach((s) => { (groups[s.category_slug] = groups[s.category_slug] || []).push(s); });
  res.json({ ok: true, data, groups, count: data.length });
}));

router.get('/services/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (isMongo()) {
    const d = await mongo.getDb(); const s = await d.collection('services').findOne({ id, active: { $in: [true, 1] } });
    if (!s) throw ApiError.notFound('Serviço não encontrado');
    const c = await d.collection('categories').findOne({ id: Number(s.category_id) }) || {};
    const price = num(s.price_cents); const promo = s.promo_price_cents == null ? null : num(s.promo_price_cents);
    return res.json({ ok: true, data: { ...s, price_cents: price, promo_price_cents: promo, effective_price_cents: promo == null ? price : promo, duration_min: num(s.duration_min), commission_pct: num(s.commission_pct), featured: bool(s.featured), category_name: c.name || null, category_slug: c.slug || s.category_slug || null, category_is_chemical: bool(c.is_chemical ?? s.is_chemical), is_chemical: bool(c.is_chemical ?? s.is_chemical) } });
  }
  const row = await db.queryOne('SELECT s.id, s.name, s.description, s.price_cents, s.promo_price_cents, s.duration_min, s.chem_neutralization_note, s.featured, c.name AS category_name, c.slug AS category_slug, c.is_chemical AS category_is_chemical FROM services s JOIN categories c ON c.id = s.category_id WHERE s.id = ? AND s.active = 1', [id]);
  if (!row) throw ApiError.notFound('Serviço não encontrado');
  res.json({ ok: true, data: row });
}));

const serviceSchema = {
  category_id: rules.int('category_id', { min: 1, label: 'Categoria' }), name: rules.str('name', { max: 120, label: 'Nome do serviço' }),
  description: rules.optStr('description', { max: 500 }), price: rules.moneyCents('price', { label: 'Valor' }),
  promo_price: rules.moneyCents('promo_price', { def: null, label: 'Valor promocional' }), duration_min: rules.int('duration_min', { min: 5, max: 600, def: 30, label: 'Duração' }),
  commission_pct: rules.num('commission_pct', { min: 0, max: 100, def: 0 }), chem_neutralization_note: rules.optStr('chem_neutralization_note', { max: 300 }),
  active: rules.bool('active', { def: true }), featured: rules.bool('featured', { def: false }), sort_order: rules.int('sort_order', { min: 0, max: 9999, def: 0 }),
};
router.post('/services', MANAGE, wrap(async (req, res) => {
  const d = validate(req.body, serviceSchema);
  if (isMongo()) {
    const database = await mongo.getDb();
    if (!await database.collection('categories').findOne({ id: d.category_id })) throw ApiError.badRequest('Categoria inexistente');
    const id = await nextId('services'); const now = new Date();
    const service = { id, category_id: d.category_id, name: d.name, description: d.description || '', price_cents: d.price, promo_price_cents: d.promo_price, duration_min: d.duration_min, commission_pct: d.commission_pct, chem_neutralization_note: d.chem_neutralization_note || null, active: Boolean(d.active), featured: Boolean(d.featured), sort_order: d.sort_order, created_at: now, updated_at: now };
    await database.collection('services').insertOne(service);
    await logActivity(req.user.sub, 'servico.criado', 'services', id, `${d.name} = ${d.price} centavos`);
    return res.status(201).json({ ok: true, id });
  }
  const cat = await db.queryOne('SELECT id FROM categories WHERE id = ?', [d.category_id]); if (!cat) throw ApiError.badRequest('Categoria inexistente');
  const r = await db.execute(`INSERT INTO services (category_id, name, description, price_cents, promo_price_cents, duration_min, commission_pct, chem_neutralization_note, active, featured, sort_order) VALUES (?,?,?,?,?,?,?,?,?,?,?)`, [d.category_id, d.name, d.description, d.price, d.promo_price, d.duration_min, d.commission_pct, d.chem_neutralization_note, d.active ? 1 : 0, d.featured ? 1 : 0, d.sort_order]);
  await db.execute('INSERT INTO activity_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)', [req.user.sub, 'servico.criado', 'services', r.insertId, `${d.name} = ${d.price} centavos`]);
  res.status(201).json({ ok: true, id: r.insertId });
}));

router.put('/services/:id', MANAGE, wrap(async (req, res) => {
  const id = Number(req.params.id);
  const schema = { category_id: rules.int('category_id', { min: 1, def: null }), name: rules.optStr('name', { max: 120 }), description: rules.optStr('description', { max: 500 }), price: rules.moneyCents('price', { def: null, label: 'Valor' }), promo_price: rules.moneyCents('promo_price', { def: null, label: 'Valor promocional' }), duration_min: rules.int('duration_min', { min: 5, max: 600, def: null }), commission_pct: rules.num('commission_pct', { min: 0, max: 100, def: null }), chem_neutralization_note: rules.optStr('chem_neutralization_note', { max: 300 }), active: rules.bool('active', { def: null }), featured: rules.bool('featured', { def: null }), sort_order: rules.int('sort_order', { min: 0, max: 9999, def: null }) };
  const d = validate(req.body, schema); const keys = { category_id: 'category_id', name: 'name', description: 'description', price: 'price_cents', promo_price: 'promo_price_cents', duration_min: 'duration_min', commission_pct: 'commission_pct', chem_neutralization_note: 'chem_neutralization_note', active: 'active', featured: 'featured', sort_order: 'sort_order' };
  const patch = {}; for (const [key, field] of Object.entries(keys)) if (req.body[key] !== undefined) patch[field] = d[key];
  if (!Object.keys(patch).length) throw ApiError.badRequest('Nada para atualizar');
  if (isMongo()) {
    const database = await mongo.getDb();
    if (!await database.collection('services').findOne({ id })) throw ApiError.notFound('Serviço não encontrado');
    if (patch.category_id && !await database.collection('categories').findOne({ id: patch.category_id })) throw ApiError.badRequest('Categoria inexistente');
    try { await database.collection('services').updateOne({ id }, { $set: { ...patch, updated_at: new Date() } }); }
    catch (err) { if (err.code === 11000) throw ApiError.conflict('Não foi possível atualizar o serviço.'); throw err; }
    await logActivity(req.user.sub, 'servico.atualizado', 'services', id, Object.keys(patch).join(', '));
    return res.json({ ok: true, message: 'Serviço atualizado' });
  }
  const cur = await db.queryOne('SELECT id FROM services WHERE id = ?', [id]); if (!cur) throw ApiError.notFound('Serviço não encontrado');
  const sets = []; const params = []; for (const [key, col] of Object.entries(keys)) if (req.body[key] !== undefined) { sets.push(`${col} = ?`); params.push(d[key] === true ? 1 : d[key] === false ? 0 : d[key]); }
  params.push(id); await db.execute(`UPDATE services SET ${sets.join(', ')} WHERE id = ?`, params);
  await db.execute('INSERT INTO activity_log (user_id, action, entity, entity_id, detail) VALUES (?,?,?,?,?)', [req.user.sub, 'servico.atualizado', 'services', id, sets.join(', ')]);
  res.json({ ok: true, message: 'Serviço atualizado' });
}));

router.delete('/services/:id', MANAGE, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (isMongo()) {
    const database = await mongo.getDb(); const services = database.collection('services');
    if (!await services.findOne({ id })) throw ApiError.notFound('Serviço não encontrado');
    const used = await database.collection('appointments').findOne({ 'items.service_id': id }, { projection: { _id: 1 } });
    if (used) { await services.updateOne({ id }, { $set: { active: false, updated_at: new Date() } }); return res.json({ ok: true, deactivated: true, message: 'Serviço possui histórico: foi desativado em vez de excluído' }); }
    await services.deleteOne({ id }); await logActivity(req.user.sub, 'servico.excluido', 'services', id, 'Serviço sem agendamentos excluído'); return res.json({ ok: true, deleted: true });
  }
  const used = await db.queryOne('SELECT COUNT(*) AS n FROM appointment_items WHERE service_id = ?', [id]);
  if (Number(used.n) > 0) { await db.execute('UPDATE services SET active = 0 WHERE id = ?', [id]); return res.json({ ok: true, deactivated: true, message: 'Serviço possui histórico: foi desativado em vez de excluído' }); }
  const r = await db.execute('DELETE FROM services WHERE id = ?', [id]); if (!r.affectedRows) throw ApiError.notFound('Serviço não encontrado');
  res.json({ ok: true, deleted: true });
}));

// Profissionais
router.get('/staff', requireAuth, wrap(async (req, res) => {
  if (isMongo()) {
    const database = await mongo.getDb(); const filter = {};
    if (req.query.active !== undefined && req.query.active !== '') filter.active = req.query.active === '1' || req.query.active === 'true';
    let rows = await database.collection('staff').find(filter).sort({ active: -1, name: 1 }).toArray();
    const [schedules, appointments] = await Promise.all([
      database.collection('staff_schedule').find({ active: { $in: [true, 1] } }).sort({ weekday: 1, start_time: 1 }).toArray(),
      database.collection('appointments').find({}).toArray(),
    ]);
    const today = require('../utils/datetime').todayStr();
    const byStaff = new Map();
    schedules.forEach((s) => { const a = byStaff.get(Number(s.staff_id)) || []; a.push({ weekday: num(s.weekday), start: String(s.start_time).slice(0, 5), end: String(s.end_time).slice(0, 5), break_start: s.break_start ? String(s.break_start).slice(0, 5) : null, break_end: s.break_end ? String(s.break_end).slice(0, 5) : null }); byStaff.set(Number(s.staff_id), a); });
    rows = rows.map((s) => {
      const appts = appointments.filter((a) => Number(a.staff_id) === Number(s.id));
      return { ...s, commission_pct: num(s.commission_pct), active: bool(s.active), schedule: byStaff.get(Number(s.id)) || [], today_count: appts.filter((a) => String(a.starts_at).slice(0, 10) === today && ['pendente', 'confirmado'].includes(a.status)).length, clients_total: new Set(appts.filter((a) => a.status === 'concluido').map((a) => Number(a.customer_id))).size };
    });
    return res.json({ ok: true, data: rows });
  }
  const params = []; let where = '';
  if (req.query.active !== undefined && req.query.active !== '') { where = 'WHERE st.active = ?'; params.push(req.query.active === '1' || req.query.active === 'true' ? 1 : 0); }
  const rows = await db.query(`SELECT st.*, (SELECT COUNT(*) FROM appointments a WHERE a.staff_id = st.id AND a.status IN ('pendente','confirmado') AND DATE(a.starts_at) = CURDATE()) AS today_count, (SELECT COUNT(DISTINCT a.customer_id) FROM appointments a WHERE a.staff_id = st.id AND a.status = 'concluido') AS clients_total FROM staff st ${where} ORDER BY st.active DESC, st.name`, params);
  const schedules = await db.query('SELECT staff_id, weekday, start_time, end_time, break_start, break_end FROM staff_schedule WHERE active = 1 ORDER BY weekday, start_time'); const byStaff = {};
  schedules.forEach((s) => { const k = Number(s.staff_id); byStaff[k] = byStaff[k] || []; byStaff[k].push({ weekday: Number(s.weekday), start: String(s.start_time).slice(0, 5), end: String(s.end_time).slice(0, 5), break_start: s.break_start ? String(s.break_start).slice(0, 5) : null, break_end: s.break_end ? String(s.break_end).slice(0, 5) : null }); });
  res.json({ ok: true, data: rows.map((r) => ({ ...r, commission_pct: Number(r.commission_pct), active: !!Number(r.active), schedule: byStaff[r.id] || [] })) });
}));

const staffSchema = { name: rules.str('name', { max: 120, label: 'Nome' }), role: rules.oneOf('role', ['barbeiro', 'colorista', 'esteticista', 'gerente', 'recepcionista'], { label: 'Função', required: false }) || 'barbeiro', specialty: rules.optStr('specialty', { max: 160 }), bio: rules.optStr('bio', { max: 500 }), phone: rules.phone('phone', { required: false }), commission_pct: rules.num('commission_pct', { min: 0, max: 100, def: 50 }), color: rules.optStr('color', { max: 9 }), active: rules.bool('active', { def: true }) };
router.post('/staff', MANAGE, wrap(async (req, res) => {
  const d = validate(req.body, staffSchema); d.role = d.role || 'barbeiro';
  if (isMongo()) { const database = await mongo.getDb(); const id = await nextId('staff'); await database.collection('staff').insertOne({ id, name: d.name, role: d.role, specialty: d.specialty || '', bio: d.bio || '', phone: d.phone || null, commission_pct: d.commission_pct, color: d.color || '#C8963E', active: Boolean(d.active), created_at: new Date(), updated_at: new Date() }); await logActivity(req.user.sub, 'profissional.criado', 'staff', id, d.name); return res.status(201).json({ ok: true, id }); }
  const r = await db.execute('INSERT INTO staff (name, role, specialty, bio, phone, commission_pct, color, active) VALUES (?,?,?,?,?,?,?,?)', [d.name, d.role, d.specialty, d.bio, d.phone, d.commission_pct, d.color || '#C8963E', d.active ? 1 : 0]);
  res.status(201).json({ ok: true, id: r.insertId });
}));

router.put('/staff/:id', MANAGE, wrap(async (req, res) => {
  const id = Number(req.params.id); const d = validate(req.body, { name: rules.optStr('name', { max: 120 }), role: rules.oneOf('role', ['barbeiro', 'colorista', 'esteticista', 'gerente', 'recepcionista'], { required: false }), specialty: rules.optStr('specialty', { max: 160 }), bio: rules.optStr('bio', { max: 500 }), phone: rules.phone('phone', { required: false }), commission_pct: rules.num('commission_pct', { min: 0, max: 100, def: null }), color: rules.optStr('color', { max: 9 }), active: rules.bool('active', { def: null }) });
  const allowed = ['name', 'role', 'specialty', 'bio', 'phone', 'commission_pct', 'color', 'active']; const patch = {}; allowed.forEach((k) => { if (req.body[k] !== undefined) patch[k] = k === 'active' ? Boolean(d[k]) : d[k]; });
  if (!Object.keys(patch).length) throw ApiError.badRequest('Nada para atualizar');
  if (isMongo()) { const database = await mongo.getDb(); const r = await database.collection('staff').updateOne({ id }, { $set: { ...patch, updated_at: new Date() } }); if (!r.matchedCount) throw ApiError.notFound('Profissional não encontrado'); await logActivity(req.user.sub, 'profissional.atualizado', 'staff', id, Object.keys(patch).join(', ')); return res.json({ ok: true }); }
  const map = { name: 'name', role: 'role', specialty: 'specialty', bio: 'bio', phone: 'phone', commission_pct: 'commission_pct', color: 'color', active: 'active' }; const sets = []; const params = [];
  for (const k of allowed) if (req.body[k] !== undefined) { sets.push(`${map[k]} = ?`); params.push(k === 'active' ? (d[k] ? 1 : 0) : d[k]); } params.push(id);
  const r = await db.execute(`UPDATE staff SET ${sets.join(', ')} WHERE id = ?`, params); if (!r.affectedRows) throw ApiError.notFound('Profissional não encontrado'); res.json({ ok: true });
}));

router.put('/staff/:id/schedule', MANAGE, wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (!Array.isArray(req.body.schedule)) throw ApiError.badRequest('Envie schedule como lista de dias');
  const entries = req.body.schedule.map((s) => validate(s, { weekday: rules.int('weekday', { min: 0, max: 6, label: 'Dia da semana' }), start: rules.time('start'), end: rules.time('end'), break_start: rules.time('break_start', { required: false }), break_end: rules.time('break_end', { required: false }) }));
  for (const e of entries) { if (toMin(e.start) >= toMin(e.end)) throw ApiError.badRequest(`Turno inválido no dia ${e.weekday}: início precisa ser antes do fim`); if (Boolean(e.break_start) !== Boolean(e.break_end)) throw ApiError.badRequest(`Informe início e fim do intervalo no dia ${e.weekday}.`); if (e.break_start && (toMin(e.break_start) < toMin(e.start) || toMin(e.break_end) > toMin(e.end) || toMin(e.break_start) >= toMin(e.break_end))) throw ApiError.badRequest(`Intervalo fora do turno no dia ${e.weekday}.`); }
  if (isMongo()) {
    const database = await mongo.getDb(); if (!await database.collection('staff').findOne({ id })) throw ApiError.notFound('Profissional não encontrado');
    const c = database.collection('staff_schedule'); await c.deleteMany({ staff_id: id });
    if (entries.length) await c.insertMany(entries.map((e) => ({ staff_id: id, weekday: e.weekday, start_time: e.start, end_time: e.end, break_start: e.break_start || null, break_end: e.break_end || null, active: true })));
    await logActivity(req.user.sub, 'agenda_profissional.atualizada', 'staff_schedule', id, `${entries.length} turnos`);
    return res.json({ ok: true, saved: entries.length });
  }
  const st = await db.queryOne('SELECT id FROM staff WHERE id = ?', [id]); if (!st) throw ApiError.notFound('Profissional não encontrado');
  await db.transaction(async (conn) => { await conn.execute('DELETE FROM staff_schedule WHERE staff_id = ?', [id]); for (const e of entries) await conn.execute('INSERT INTO staff_schedule (staff_id, weekday, start_time, end_time, break_start, break_end) VALUES (?,?,?,?,?,?)', [id, e.weekday, e.start, e.end, e.break_start, e.break_end]); });
  res.json({ ok: true, saved: entries.length });
}));
function toMin(t) { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; }

module.exports = router;

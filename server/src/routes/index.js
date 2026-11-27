'use strict';
const express = require('express');
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const { wrap, ApiError } = require('../utils/errors');
const sched = require('../services/scheduling');
const dt = require('../utils/datetime');

const router = express.Router();
const isMongo = () => config.db.driver === 'mongo';

router.use('/auth', require('./auth.routes'));
// o router de catalogo ja declara /services, /categories e /staff
router.use('/', require('./catalog.routes'));
router.use('/appointments', require('./appointments.routes'));
router.use('/customers', require('./customers.routes'));
router.use('/reports', require('./reports.routes'));
router.use('/settings', require('./settings.routes'));

/**
 * GET /api/bootstrap
 * Payload unico para o app web/mobile: valores de cortes e quimicos,
 * profissionais, horario e regras. Aberto (e a vitrine do salao).
 */
router.get('/bootstrap', wrap(async (_req, res) => {
  const settings = await sched.getSettings();
  if (isMongo()) {
    const database = await mongo.getDb();
    const [services, staff, hours] = await Promise.all([
      database.collection('services').find({ active: true }).sort({ sort_order: 1 }).toArray(),
      database.collection('staff').find({ active: true }).sort({ name: 1 }).toArray(),
      sched.getBusinessHours(),
    ]);
    const categories = await database.collection('categories').find({ id: { $in: services.map((s) => Number(s.category_id)) } }).toArray();
    const byCategory = new Map(categories.map((c) => [Number(c.id), c]));
    const list = services.map((s) => { const c = byCategory.get(Number(s.category_id)) || {}; return { id: s.id, name: s.name, description: s.description, price_cents: Number(s.price_cents), promo_price_cents: s.promo_price_cents == null ? null : Number(s.promo_price_cents), effective_price_cents: s.promo_price_cents == null ? Number(s.price_cents) : Number(s.promo_price_cents), duration_min: Number(s.duration_min), featured: Boolean(s.featured), is_chemical: Boolean(c.is_chemical ?? s.is_chemical), category_slug: c.slug || s.category_slug, safety_note: s.chem_neutralization_note, category: { id: c.id || s.category_id, name: c.name, slug: c.slug || s.category_slug, color: c.color } }; });
    const min = list.length ? Math.min(...list.map((s) => s.effective_price_cents)) : 0;
    const max = list.length ? Math.max(...list.map((s) => s.effective_price_cents)) : 0;
    res.set('Cache-Control', 'public, max-age=20');
    return res.json({ ok: true, salon: settings.salon, booking: settings.booking, pix: settings.pix, business_hours: hours, staff: staff.map((s) => ({ ...s, commission_pct: Number(s.commission_pct || 0) })), services: list, price_range: { min_cents: min, max_cents: max, min_brl: dt.centsToBRL(min), max_brl: dt.centsToBRL(max) }, generated_at: dt.toDateTimeStr(new Date()) });
  }
  const [services, staff, hours] = await Promise.all([
    db.query(
      `SELECT s.id, s.name, s.description, s.price_cents, s.promo_price_cents, s.duration_min,
              s.featured, s.sort_order, s.chem_neutralization_note,
              c.id AS category_id, c.name AS category_name, c.slug AS category_slug,
              c.is_chemical AS category_is_chemical, c.color AS category_color
         FROM services s JOIN categories c ON c.id = s.category_id
        WHERE s.active = 1
        ORDER BY c.sort_order, s.sort_order`,
    ),
    db.query(`SELECT id, name, role, specialty, bio, color, avatar_url
                FROM staff WHERE active = 1 ORDER BY FIELD(role,'gerente','barbeiro','colorista','esteticista','recepcionista'), name`),
    sched.getBusinessHours(),
  ]);

  const mapService = (s) => ({
    id: s.id, name: s.name, description: s.description,
    price_cents: Number(s.price_cents),
    promo_price_cents: s.promo_price_cents === null ? null : Number(s.promo_price_cents),
    effective_price_cents: s.promo_price_cents === null ? Number(s.price_cents) : Number(s.promo_price_cents),
    duration_min: Number(s.duration_min),
    featured: !!Number(s.featured),
    is_chemical: !!Number(s.category_is_chemical),
    category_slug: s.category_slug,
    safety_note: s.chem_neutralization_note,
    category: { id: s.category_id, name: s.category_name, slug: s.category_slug, color: s.category_color },
  });

  const list = services.map(mapService);
  const min = list.length ? Math.min(...list.map((s) => s.effective_price_cents)) : 0;
  const max = list.length ? Math.max(...list.map((s) => s.effective_price_cents)) : 0;

  res.set('Cache-Control', 'public, max-age=20');
  res.json({
    ok: true,
    salon: settings.salon,
    booking: settings.booking,
    pix: settings.pix,
    business_hours: hours,
    staff: staff.map((s) => ({ ...s, commission_pct: Number(s.commission_pct) })),
    services: list,
    price_range: { min_cents: min, max_cents: max, min_brl: dt.centsToBRL(min), max_brl: dt.centsToBRL(max) },
    generated_at: dt.toDateTimeStr(new Date()),
  });
}));

/** GET /api/health - status da API e da conexao com o MySQL */
router.get('/health', wrap(async (_req, res) => {
  let databaseOk = false;
  let databaseError = null;
  try {
    if (isMongo()) await mongo.ping();
    else await db.ping();
    databaseOk = true;
  } catch (err) {
    databaseError = err.code || err.message;
  }
  const status = databaseOk ? 200 : 503;
  res.status(status).json({
    ok: databaseOk,
    service: 'bruno-souza-barbearia-api',
    version: require('../../package.json').version,
    env: config.env,
    [isMongo() ? 'mongodb' : 'mysql']: databaseOk ? 'online' : `offline (${databaseError})`,
    uptime_s: Math.round(process.uptime()),
    now: dt.toDateTimeStr(new Date()),
  });
}));

router.all('*', (req, res, next) => {
  if (req.path.startsWith('/api')) return next(ApiError.notFound(`Rota inexistente: ${req.method} ${req.path}`));
  next();
});

module.exports = router;

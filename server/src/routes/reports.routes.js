'use strict';
/** Relatorios gerenciais: faturamento, quimicos, comissoes, ocupacao. */
const express = require('express');
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const { ApiError, wrap } = require('../utils/errors');
const { validate, rules } = require('../utils/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const dt = require('../utils/datetime');

const router = express.Router();
const MANAGE = [requireAuth, requireRole('admin', 'gerente')];
const isMongo = () => config.db.driver === 'mongo';
const n = (v) => Number(v || 0);
const truthy = (v) => v === true || v === 1 || v === '1';
function inRange(value, from, to) {
  const day = value instanceof Date ? value.toISOString().slice(0, 10) : String(value || '').slice(0, 10);
  return day >= from && day <= to;
}
function appointmentItems(a) { return Array.isArray(a.items) ? a.items : Array.isArray(a.services) ? a.services : []; }

function range(req) {
  const q = validate(req.query, {
    from: rules.date('from', { required: false }),
    to: rules.date('to', { required: false }),
  });
  const today = dt.todayStr();
  const to = q.to || today;
  const from = q.from || dt.addDays(to, -29);
  if (to < from) throw ApiError.badRequest('Periodo invalido: "to" menor que "from"');
  return { from, to };
}

/** GET /api/reports/summary?from=&to= */
router.get('/summary', MANAGE, wrap(async (req, res) => {
  const { from, to } = range(req);
  if (isMongo()) {
    const d = await mongo.getDb();
    const [allAppointments, staff, customers, externalItems, categories] = await Promise.all([
      d.collection('appointments').find({}).toArray(), d.collection('staff').find({}).toArray(),
      d.collection('customers').find({}).toArray(), d.collection('appointment_items').find({}).toArray(),
      d.collection('categories').find({}).toArray(),
    ]);
    const appointments = allAppointments.filter((a) => inRange(a.starts_at, from, to));
    const done = appointments.filter((a) => a.status === 'concluido');
    const total = (list, field) => list.reduce((sum, a) => sum + n(a[field]), 0);
    const revenue = total(done, 'total_cents');
    const totals = {
      appts: appointments.length, revenue_cents: revenue, commission_cents: total(done, 'commission_cents'),
      material_cents: total(done, 'material_cents'), discount_cents: total(done, 'discount_cents'), done: done.length,
      cancelled: appointments.filter((a) => a.status === 'cancelado').length,
      no_shows: appointments.filter((a) => a.status === 'falta').length,
      pending: appointments.filter((a) => a.status === 'pendente').length,
    };
    const paymentMap = new Map();
    done.forEach((a) => { const key = a.payment_method || 'nao_informado'; const v = paymentMap.get(key) || { method: key, n: 0, total_cents: 0 }; v.n++; v.total_cents += n(a.total_cents); paymentMap.set(key, v); });
    const itemRows = [];
    const externalByAppointment = new Map();
    externalItems.forEach((it) => { const key = Number(it.appointment_id); externalByAppointment.set(key, [...(externalByAppointment.get(key) || []), it]); });
    done.forEach((a) => (appointmentItems(a).length ? appointmentItems(a) : externalByAppointment.get(Number(a.id)) || []).forEach((it) => itemRows.push(it)));
    const serviceMap = new Map(); const categoryMap = new Map();
    itemRows.forEach((it) => {
      const name = it.service_name || it.name || 'Serviço'; const slug = it.category_slug || 'sem-categoria'; const chemical = truthy(it.is_chemical);
      const key = `${name}|${slug}|${chemical}`; const row = serviceMap.get(key) || { service_name: name, category_slug: slug, is_chemical: chemical ? 1 : 0, qty: 0, total_cents: 0 };
      row.qty++; row.total_cents += n(it.price_cents); serviceMap.set(key, row);
      const c = categoryMap.get(slug) || { category: null, slug, is_chemical: chemical ? 1 : 0, total_cents: 0, qty: 0 };
      c.total_cents += n(it.price_cents); c.qty++; categoryMap.set(slug, c);
    });
    const catsBySlug = new Map(categories.map((c) => [c.slug, c]));
    const byCategory = [...categoryMap.values()].map((c) => ({ ...c, category: catsBySlug.get(c.slug)?.name || c.category, is_chemical: truthy(catsBySlug.get(c.slug)?.is_chemical) || !!c.is_chemical ? 1 : 0 })).sort((a,b) => b.total_cents-a.total_cents);
    const staffById = new Map(staff.map((s) => [Number(s.id), s]));
    const staffMap = new Map();
    staff.forEach((s) => staffMap.set(Number(s.id), { id: Number(s.id), name: s.name, role: s.role, commission_pct: n(s.commission_pct), appts: 0, revenue_cents: 0, commission_cents: 0 }));
    appointments.forEach((a) => { const key = Number(a.staff_id); const s = staffById.get(key); if (!s) return; const row = staffMap.get(key); row.appts++; if (a.status === 'concluido') { row.revenue_cents += n(a.total_cents); row.commission_cents += n(a.commission_cents); } });
    const days = new Map(); appointments.forEach((a) => { const day = String(a.starts_at).slice(0,10); const r = days.get(day) || { day, appts: 0, revenue_cents: 0 }; r.appts++; if (a.status === 'concluido') r.revenue_cents += n(a.total_cents); days.set(day,r); });
    const customerById = new Map(customers.map((c) => [Number(c.id), c])); const customersAgg = new Map();
    done.forEach((a) => { const c = customerById.get(Number(a.customer_id)); if (!c) return; const k = Number(c.id); const r = customersAgg.get(k) || { id:k, name:c.name, phone:c.phone, visits:0, spent_cents:0 }; r.visits++; r.spent_cents += n(a.total_cents); customersAgg.set(k,r); });
    const chemicals = byCategory.filter((c) => !!Number(c.is_chemical)); const chemicalRevenue = chemicals.reduce((s,c) => s+n(c.total_cents),0); const chemicalQty = chemicals.reduce((s,c) => s+n(c.qty),0);
    return res.json({ ok:true, from, to, totals:{ ...totals, average_ticket_cents: totals.done ? Math.round(revenue/totals.done) : 0, net_cents: revenue-totals.commission_cents-totals.material_cents, loss_rate: totals.appts ? +(((totals.cancelled+totals.no_shows)/totals.appts)*100).toFixed(1) : 0 }, revenue_brl:dt.centsToBRL(revenue), by_payment:[...paymentMap.values()].sort((a,b)=>b.total_cents-a.total_cents), by_service:[...serviceMap.values()].sort((a,b)=>b.total_cents-a.total_cents).slice(0,40), by_category:byCategory, by_staff:[...staffMap.values()].sort((a,b)=>b.revenue_cents-a.revenue_cents), by_day:[...days.values()].sort((a,b)=>a.day.localeCompare(b.day)), top_customers:[...customersAgg.values()].sort((a,b)=>b.spent_cents-a.spent_cents).slice(0,10), chemical:{ revenue_cents:chemicalRevenue, qty:chemicalQty, share_pct:revenue?+((chemicalRevenue/revenue)*100).toFixed(1):0 } });
  }
  const p = [`${from} 00:00:00`, `${dt.addDays(to, 1)} 00:00:00`];

  const totais = await db.queryOne(
    `SELECT COUNT(*) AS appts,
            COALESCE(SUM(CASE WHEN status='concluido' THEN total_cents ELSE 0 END),0) AS revenue_cents,
            COALESCE(SUM(CASE WHEN status='concluido' THEN commission_cents ELSE 0 END),0) AS commission_cents,
            COALESCE(SUM(CASE WHEN status='concluido' THEN material_cents ELSE 0 END),0) AS material_cents,
            COALESCE(SUM(CASE WHEN status='concluido' THEN discount_cents ELSE 0 END),0) AS discount_cents,
            COALESCE(SUM(CASE WHEN status='concluido' THEN 1 ELSE 0 END),0) AS done,
            COALESCE(SUM(CASE WHEN status='cancelado' THEN 1 ELSE 0 END),0) AS cancelled,
            COALESCE(SUM(CASE WHEN status='falta' THEN 1 ELSE 0 END),0) AS no_shows,
            COALESCE(SUM(CASE WHEN status='pendente' THEN 1 ELSE 0 END),0) AS pending
       FROM appointments WHERE starts_at >= ? AND starts_at < ?`, p,
  );

  const porPagamento = await db.query(
    `SELECT COALESCE(payment_method,'nao_informado') AS method, COUNT(*) AS n,
            COALESCE(SUM(total_cents),0) AS total_cents
       FROM appointments WHERE status='concluido' AND starts_at >= ? AND starts_at < ?
      GROUP BY payment_method ORDER BY total_cents DESC`, p,
  );

  const porServico = await db.query(
    `SELECT i.service_name, i.category_slug, i.is_chemical,
            COUNT(*) AS qty, COALESCE(SUM(i.price_cents),0) AS total_cents
       FROM appointment_items i JOIN appointments a ON a.id = i.appointment_id
      WHERE a.status='concluido' AND a.starts_at >= ? AND a.starts_at < ?
      GROUP BY i.service_name, i.category_slug, i.is_chemical
      ORDER BY total_cents DESC LIMIT 40`, p,
  );

  const porCategoria = await db.query(
    `SELECT c.name AS category, c.slug, c.is_chemical,
            COALESCE(SUM(i.price_cents),0) AS total_cents, COUNT(i.id) AS qty
       FROM appointment_items i
       JOIN appointments a ON a.id = i.appointment_id
       LEFT JOIN categories c ON c.slug = i.category_slug
      WHERE a.status='concluido' AND a.starts_at >= ? AND a.starts_at < ?
      GROUP BY c.name, c.slug, c.is_chemical ORDER BY total_cents DESC`, p,
  );

  const porProfissional = await db.query(
    `SELECT s.id, s.name, s.role, s.commission_pct,
            COUNT(a.id) AS appts,
            COALESCE(SUM(CASE WHEN a.status='concluido' THEN a.total_cents ELSE 0 END),0) AS revenue_cents,
            COALESCE(SUM(CASE WHEN a.status='concluido' THEN a.commission_cents ELSE 0 END),0) AS commission_cents
       FROM staff s LEFT JOIN appointments a ON a.staff_id = s.id AND a.starts_at >= ? AND a.starts_at < ?
      GROUP BY s.id, s.name, s.role, s.commission_pct
      ORDER BY revenue_cents DESC`, p,
  );

  const porDia = await db.query(
    `SELECT DATE(starts_at) AS day, COUNT(*) AS appts,
            COALESCE(SUM(CASE WHEN status='concluido' THEN total_cents ELSE 0 END),0) AS revenue_cents
       FROM appointments WHERE starts_at >= ? AND starts_at < ?
      GROUP BY DATE(starts_at) ORDER BY day`, p,
  );

  const topClientes = await db.query(
    `SELECT c.id, c.name, c.phone, COUNT(a.id) AS visits, COALESCE(SUM(a.total_cents),0) AS spent_cents
       FROM appointments a JOIN customers c ON c.id = a.customer_id
      WHERE a.status='concluido' AND a.starts_at >= ? AND a.starts_at < ?
      GROUP BY c.id, c.name, c.phone ORDER BY spent_cents DESC LIMIT 10`, p,
  );

  const revenue = Number(totais.revenue_cents) || 0;
  res.json({
    ok: true, from, to,
    totals: {
      ...totais,
      average_ticket_cents: Number(totais.done) ? Math.round(revenue / Number(totais.done)) : 0,
      net_cents: revenue - Number(totais.commission_cents) - Number(totais.material_cents),
      loss_rate: Number(totais.appts) ? +(((Number(totais.cancelled) + Number(totais.no_shows)) / Number(totais.appts)) * 100).toFixed(1) : 0,
    },
    revenue_brl: dt.centsToBRL(revenue),
    by_payment: porPagamento,
    by_service: porServico,
    by_category: porCategoria,
    by_staff: porProfissional,
    by_day: porDia,
    top_customers: topClientes,
    chemical: {
      revenue_cents: porCategoria.filter((c) => Number(c.is_chemical)).reduce((s, c) => s + Number(c.total_cents), 0),
      qty: porCategoria.filter((c) => Number(c.is_chemical)).reduce((s, c) => s + Number(c.qty), 0),
      share_pct: revenue ? +((porCategoria.filter((c) => Number(c.is_chemical)).reduce((s, c) => s + Number(c.total_cents), 0) / revenue) * 100).toFixed(1) : 0,
    },
  });
}));

/** GET /api/reports/day?date= - fechamento do dia */
router.get('/day', MANAGE, wrap(async (req, res) => {
  const date = rules.date('date', { required: false })(req.query.date) || dt.todayStr();
  if (isMongo()) {
    const d = await mongo.getDb();
    const [rows, customers, staff] = await Promise.all([
      d.collection('appointments').find({}).toArray(), d.collection('customers').find({}).toArray(), d.collection('staff').find({}).toArray(),
    ]);
    const customerMap = new Map(customers.map((c) => [Number(c.id), c.name])); const staffMap = new Map(staff.map((s) => [Number(s.id), s.name]));
    const dayRows = rows.filter((a) => String(a.starts_at).slice(0,10) === date).sort((a,b) => String(a.starts_at).localeCompare(String(b.starts_at)));
    const closed = dayRows.filter((a) => a.status === 'concluido'); const sum = (key) => closed.reduce((total,a) => total+n(a[key]),0); const byMethod = {};
    closed.forEach((a) => { const m=a.payment_method||'nao_informado'; byMethod[m]=(byMethod[m]||0)+n(a.total_cents); });
    return res.json({ ok:true, date, count:dayRows.length, closed:closed.length, revenue_cents:sum('total_cents'), commission_cents:sum('commission_cents'), material_cents:sum('material_cents'), discount_cents:sum('discount_cents'), pending_cents:dayRows.filter((a)=>a.status!=='concluido'&&a.status!=='cancelado').reduce((x,a)=>x+n(a.total_cents),0), by_method:byMethod, unpaid_cents:closed.filter((a)=>!truthy(a.paid)).reduce((x,a)=>x+n(a.total_cents),0), appointments:dayRows.map((a)=>({ id:a.id, code:a.code, time:String(a.starts_at).slice(11,16), status:a.status, customer_name:customerMap.get(Number(a.customer_id))||a.customer_name||null, staff_name:staffMap.get(Number(a.staff_id))||a.staff_name||null, total_cents:n(a.total_cents), payment_method:a.payment_method, paid:truthy(a.paid) })) });
  }
  const rows = await db.query(
    `SELECT a.*, c.name AS customer_name, s.name AS staff_name
       FROM appointments a JOIN customers c ON c.id=a.customer_id JOIN staff s ON s.id=a.staff_id
      WHERE DATE(a.starts_at) = ? ORDER BY a.starts_at`, [date],
  );
  const closed = rows.filter((r) => r.status === 'concluido');
  const soma = (k) => closed.reduce((acc, r) => acc + Number(r[k] || 0), 0);
  const byMethod = {};
  closed.forEach((r) => {
    const m = r.payment_method || 'nao_informado';
    byMethod[m] = (byMethod[m] || 0) + Number(r.total_cents);
  });
  res.json({
    ok: true, date, count: rows.length, closed: closed.length,
    revenue_cents: soma('total_cents'), commission_cents: soma('commission_cents'),
    material_cents: soma('material_cents'), discount_cents: soma('discount_cents'),
    pending_cents: rows.filter((r) => r.status !== 'concluido' && r.status !== 'cancelado').reduce((a, r) => a + Number(r.total_cents), 0),
    by_method: byMethod,
    unpaid_cents: closed.filter((r) => !Number(r.paid)).reduce((a, r) => a + Number(r.total_cents), 0),
    appointments: rows.map((r) => ({
      id: r.id, code: r.code, time: String(r.starts_at).slice(11, 16), status: r.status,
      customer_name: r.customer_name, staff_name: r.staff_name, total_cents: Number(r.total_cents),
      payment_method: r.payment_method, paid: !!Number(r.paid),
    })),
  });
}));

/** GET /api/reports/occupancy?from=&to= - taxa de ocupacao por profissional */
router.get('/occupancy', MANAGE, wrap(async (req, res) => {
  const { from, to } = range(req);
  if (isMongo()) {
    const d = await mongo.getDb();
    const [appointments, staff, hours] = await Promise.all([
      d.collection('appointments').find({}).toArray(), d.collection('staff').find({}).toArray(),
      d.collection('business_hours').find({ active: { $in:[true,1] } }).toArray(),
    ]);
    const booked = appointments.filter((a)=>inRange(a.starts_at,from,to)&&['confirmado','concluido'].includes(a.status));
    const capMinPerDay = hours.reduce((acc,h)=>!h.open_time||!h.close_time?acc:acc+dt.timeToMin(String(h.close_time).slice(0,5))-dt.timeToMin(String(h.open_time).slice(0,5)),0);
    const days = Math.round((new Date(`${to}T00:00:00`)-new Date(`${from}T00:00:00`))/86400000)+1; const agg=new Map(); const staffById=new Map(staff.map((s)=>[Number(s.id),s]));
    booked.forEach((a)=>{const sid=Number(a.staff_id);const st=staffById.get(sid);if(!st)return;const start=new Date(a.starts_at).getTime();const end=a.ends_at?new Date(a.ends_at).getTime():NaN;const mins=Number.isFinite(end)&&Number.isFinite(start)&&end>start?Math.round((end-start)/60000):appointmentItems(a).reduce((v,it)=>v+n(it.duration_min),0)||30;const x=agg.get(sid)||{staff_id:sid,name:st.name,booked_min:0,count:0};x.booked_min+=mins;x.count++;agg.set(sid,x);});
    const capacity=capMinPerDay*days;
    return res.json({ok:true,from,to,working_minutes_capacity:capacity,data:[...agg.values()].map((s)=>({...s,occupancy_pct:capacity?+((s.booked_min/capacity)*100).toFixed(1):0})).sort((a,b)=>b.occupancy_pct-a.occupancy_pct)});
  }
  const rows = await db.query(
    `SELECT s.id, s.name, TIME(a.starts_at) AS t, DATE(a.starts_at) AS d, a.status
       FROM appointments a JOIN staff s ON s.id = a.staff_id
      WHERE a.starts_at >= ? AND a.starts_at < ? AND a.status IN ('confirmado','concluido')`,
    [`${from} 00:00:00`, `${dt.addDays(to, 1)} 00:00:00`],
  );
  const hours = await db.query('SELECT weekday, open_time, close_time FROM business_hours WHERE active=1');
  const capMinPerDay = hours.reduce((acc, h) => {
    if (!h.open_time || !h.close_time) return acc;
    return acc + (dt.timeToMin(String(h.close_time).slice(0, 5)) - dt.timeToMin(String(h.open_time).slice(0, 5)));
  }, 0);
  const days = (dt.normalizeDate(to) - 0) && (Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000) + 1);
  const staffAgg = new Map();
  rows.forEach((r) => {
    const k = Number(r.id);
    const m = staffAgg.get(k) || { staff_id: k, name: r.name, booked_min: 0, count: 0 };
    m.booked_min += Math.round((new Date(String(r.d).slice(0, 10) + 'T' + String(r.t).slice(0, 8)) - new Date(String(r.d).slice(0, 10) + 'T' + String(r.t).slice(0, 5))) / 60000) || 30;
    m.count += 1;
    staffAgg.set(k, m);
  });
  const capacity = capMinPerDay * days;
  res.json({
    ok: true, from, to, working_minutes_capacity: capacity,
    data: [...staffAgg.values()].map((s) => ({
      ...s,
      occupancy_pct: capacity ? +((s.booked_min / capacity) * 100).toFixed(1) : 0,
    })).sort((a, b) => b.occupancy_pct - a.occupancy_pct),
  });
}));

module.exports = router;

'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const db = require('../db');
const mongo = require('../mongo');
const config = require('../config');
const { ApiError, wrap } = require('../utils/errors');
const { validate, rules } = require('../utils/validate');
const { sign, requireAuth, requireRole } = require('../middleware/auth');

const router = express.Router();

const MONGO_DUMMY_HASH = '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';

async function nextMongoId(name) {
  const database = await mongo.getDb();
  const row = await database.collection('counters').findOneAndUpdate(
    { _id: name },
    { $inc: { value: 1 } },
    { upsert: true, returnDocument: 'after' },
  );
  return Number(row.value);
}

async function mongoUserById(id) {
  const database = await mongo.getDb();
  const user = await database.collection('users').findOne({ id: Number(id) });
  if (!user) return null;
  const staff = user.staff_id ? await database.collection('staff').findOne({ id: Number(user.staff_id) }) : null;
  return { ...user, staff_name: staff ? staff.name : null, staff_color: staff ? staff.color : null, staff_role: staff ? staff.role : null };
}

function isMongo() { return config.db.driver === 'mongo'; }

function publicUser(u) {
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role,
    staff_id: u.staff_id, staff_name: u.staff_name || null,
  };
}

const SELECT_USER = `
  SELECT u.id, u.name, u.email, u.phone, u.password_hash, u.role, u.staff_id, u.active, u.last_login_at,
         s.name AS staff_name, s.color AS staff_color, s.role AS staff_role
    FROM users u LEFT JOIN staff s ON s.id = u.staff_id`;

/** POST /api/auth/login */
router.post('/login', wrap(async (req, res) => {
  const { email, password } = validate(req.body, {
    email: rules.email('email', { required: true }),
    password: rules.password('senha'),
  });
  if (isMongo()) {
    const database = await mongo.getDb();
    const user = await database.collection('users').findOne({ email_normalized: email.toLowerCase() });
    const ok = await bcrypt.compare(password, user ? user.password_hash : MONGO_DUMMY_HASH);
    if (!user || !ok) throw ApiError.unauthorized('E-mail ou senha incorretos');
    if (!user.active) throw ApiError.forbidden('Usuario desativado. Fale com o administrador.');
    await database.collection('users').updateOne({ id: user.id }, { $set: { last_login_at: new Date() } });
    const hydrated = await mongoUserById(user.id);
    return res.json({ ok: true, token: sign(hydrated), user: publicUser(hydrated) });
  }
  const user = await db.queryOne(`${SELECT_USER} WHERE u.email = ? LIMIT 1`, [email.toLowerCase()]);
  // comparacao sempre executada (mitiga timing attack)
  const hash = user ? user.password_hash : '$2a$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidinv';
  const ok = await bcrypt.compare(password, hash);
  if (!user || !ok) throw ApiError.unauthorized('E-mail ou senha incorretos');
  if (!Number(user.active)) throw ApiError.forbidden('Usuario desativado. Fale com o administrador.');

  await db.execute('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
  const token = sign(user);
  res.json({ ok: true, token, user: publicUser(user) });
}));

/** POST /api/auth/register - somente admin autenticado cria usuario */
router.post('/register', requireAuth, requireRole('admin'), wrap(async (req, res) => {
  const data = validate(req.body, {
    name: rules.str('name', { max: 120, label: 'Nome' }),
    email: rules.email('email', { required: true }),
    phone: rules.phone('telefone', { required: false }),
    password: rules.password('senha'),
    role: rules.oneOf('role', ['admin', 'gerente', 'barbeiro', 'recepcionista'], { label: 'Perfil' }),
    staff_id: rules.int('staff_id', { min: 1, def: null }),
  });
  if (isMongo()) {
    const database = await mongo.getDb();
    const users = database.collection('users');
    const exists = await users.findOne({ email_normalized: data.email });
    if (exists) throw ApiError.conflict('Ja existe um usuario com este e-mail');
    if (data.staff_id) {
      const staff = await database.collection('staff').findOne({ id: data.staff_id });
      if (!staff) throw ApiError.badRequest('Profissional vinculado inexistente');
    }
    const user = {
      id: await nextMongoId('users'), name: data.name, email: data.email,
      email_normalized: data.email, phone: data.phone,
      password_hash: await bcrypt.hash(data.password, 12), role: data.role,
      staff_id: data.staff_id, active: true, last_login_at: null,
      created_at: new Date(), updated_at: new Date(),
    };
    try {
      await users.insertOne(user);
    } catch (err) {
      if (err && err.code === 11000) throw ApiError.conflict('Ja existe um usuario com este e-mail');
      throw err;
    }
    const hydrated = await mongoUserById(user.id);
    return res.status(201).json({ ok: true, user: publicUser(hydrated) });
  }
  const exists = await db.queryOne('SELECT id FROM users WHERE email = ?', [data.email]);
  if (exists) throw ApiError.conflict('Ja existe um usuario com este e-mail');
  if (data.staff_id) {
    const st = await db.queryOne('SELECT id FROM staff WHERE id = ?', [data.staff_id]);
    if (!st) throw ApiError.badRequest('Profissional vinculado inexistente');
  }
  const hash = await bcrypt.hash(data.password, 12);
  const r = await db.execute(
    'INSERT INTO users (name, email, phone, password_hash, role, staff_id) VALUES (?,?,?,?,?,?)',
    [data.name, data.email, data.phone, hash, data.role, data.staff_id],
  );
  const user = await db.queryOne(`${SELECT_USER} WHERE u.id = ?`, [r.insertId]);
  res.status(201).json({ ok: true, user: publicUser(user) });
}));

/** GET /api/auth/me */
router.get('/me', requireAuth, wrap(async (req, res) => {
  if (isMongo()) {
    const user = await mongoUserById(req.user.sub);
    if (!user) throw ApiError.unauthorized('Usuario nao encontrado');
    return res.json({ ok: true, user: publicUser(user) });
  }
  const user = await db.queryOne(`${SELECT_USER} WHERE u.id = ?`, [req.user.sub]);
  if (!user) throw ApiError.unauthorized('Usuario nao encontrado');
  res.json({ ok: true, user: publicUser(user) });
}));

/** PUT /api/auth/password */
router.put('/password', requireAuth, wrap(async (req, res) => {
  const { current_password, new_password } = validate(req.body, {
    current_password: rules.password('senha atual'),
    new_password: rules.password('nova senha'),
  });
  if (isMongo()) {
    const database = await mongo.getDb();
    const users = database.collection('users');
    const user = await users.findOne({ id: Number(req.user.sub) });
    if (!user) throw ApiError.unauthorized();
    if (!(await bcrypt.compare(current_password, user.password_hash))) {
      throw ApiError.badRequest('Senha atual incorreta');
    }
    await users.updateOne(
      { id: user.id },
      { $set: { password_hash: await bcrypt.hash(new_password, 10), updated_at: new Date() } },
    );
    return res.json({ ok: true, message: 'Senha atualizada' });
  }
  const user = await db.queryOne('SELECT id, password_hash FROM users WHERE id = ?', [req.user.sub]);
  if (!user) throw ApiError.unauthorized();
  if (!(await bcrypt.compare(current_password, user.password_hash))) {
    throw ApiError.badRequest('Senha atual incorreta');
  }
  await db.execute('UPDATE users SET password_hash = ? WHERE id = ?', [await bcrypt.hash(new_password, 10), user.id]);
  res.json({ ok: true, message: 'Senha atualizada' });
}));

module.exports = router;

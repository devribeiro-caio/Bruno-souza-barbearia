'use strict';
const bcrypt = require('bcryptjs');
const config = require('./config');
const mongo = require('./mongo');
const { ensureIndexes } = require('./mongo-schema');

async function createMongoAdmin() {
  if (config.db.driver !== 'mongo') throw new Error('Configure DB_DRIVER=mongo antes de criar o administrador.');
  const name = String(process.env.ADMIN_NAME || '').trim();
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!name || name.length > 120) throw new Error('ADMIN_NAME precisa ter de 1 a 120 caracteres.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) throw new Error('ADMIN_EMAIL inválido.');
  if (password.length < 12 || password.length > 72) throw new Error('ADMIN_PASSWORD precisa ter de 12 a 72 caracteres.');

  await ensureIndexes();
  const database = await mongo.getDb();
  const users = database.collection('users');
  const locks = database.collection('bootstrap_locks');
  try {
    await locks.insertOne({ _id: 'create-first-admin', created_at: new Date() });
  } catch (err) {
    if (err && err.code === 11000) throw new Error('Outro processo está executando a criação inicial do administrador.');
    throw err;
  }
  try {
    if (await users.countDocuments({ role: 'admin' })) throw new Error('Já existe um administrador; nenhuma conta foi alterada.');
    if (await users.findOne({ email_normalized: email })) throw new Error('Este e-mail já está cadastrado.');
    const counter = await database.collection('counters').findOneAndUpdate({ _id: 'users' }, { $inc: { value: 1 } }, { upsert: true, returnDocument: 'after' });
    const doc = counter && counter.value && typeof counter.value === 'object' ? counter.value : counter;
    const id = Number(doc.value);
    await users.insertOne({ id, name, email, email_normalized: email, phone: null, password_hash: await bcrypt.hash(password, 12), role: 'admin', staff_id: null, active: true, last_login_at: null, created_at: new Date(), updated_at: new Date() });
    console.log(`[ok] primeira conta administradora criada para ${email}; a senha não foi exibida.`);
  } finally {
    await locks.deleteOne({ _id: 'create-first-admin' });
  }
}

if (require.main === module) {
  createMongoAdmin().catch((err) => { console.error('[erro] criação de administrador MongoDB:', err.message); process.exitCode = 1; }).finally(async () => { try { await mongo.close(); } catch (_) { /* noop */ } });
}
module.exports = { createMongoAdmin };

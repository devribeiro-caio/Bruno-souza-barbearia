'use strict';

const mongo = require('./mongo');

async function ensureIndexes() {
  const db = await mongo.getDb();
  const unique = async (name, key, options = {}) => db.collection(name).createIndex(key, { unique: true, ...options });
  await unique('settings', { key: 1 });
  await unique('schema_migrations', { version: 1 });
  await unique('users', { email_normalized: 1 });
  await unique('staff', { id: 1 });
  await unique('categories', { id: 1 });
  await unique('categories', { slug: 1 });
  await unique('services', { id: 1 });
  await unique('customers', { id: 1 });
  await unique('appointments', { id: 1 });
  await unique('appointments', { code: 1 });
  await unique('business_hours', { weekday: 1 });
  await unique('staff_schedule', { staff_id: 1, weekday: 1, start_time: 1 });

  await db.collection('users').createIndex({ staff_id: 1, active: 1 });
  await db.collection('services').createIndex({ category_id: 1, active: 1, sort_order: 1 });
  await db.collection('customers').createIndex({ phone_normalized: 1 }, { unique: true, sparse: true });
  await db.collection('appointments').createIndex({ starts_at: 1, status: 1 });
  await db.collection('appointments').createIndex({ staff_id: 1, starts_at: 1, status: 1 });
  await db.collection('appointments').createIndex({ customer_id: 1, starts_at: 1 });
  await db.collection('blocked_slots').createIndex({ day_date: 1, staff_id: 1, start_time: 1 });
  await db.collection('activity_log').createIndex({ created_at: -1 });
  return true;
}

if (require.main === module) {
  ensureIndexes()
    .then(async () => { console.log('[ok] índices MongoDB preparados'); await mongo.close(); })
    .catch(async (err) => { console.error('[erro] índices MongoDB:', err.message); await mongo.close(); process.exitCode = 1; });
}

module.exports = { ensureIndexes };

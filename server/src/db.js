'use strict';
const mysql = require('mysql2/promise');
const config = require('./config');

let pool = null;
let adminPool = null;

function parseDatabaseUrl(connectionString) {
  const url = new URL(connectionString);
  if (!['mysql:', 'mysql2:'].includes(url.protocol)) {
    throw new Error('DATABASE_URL deve usar o protocolo mysql://.');
  }
  const options = {
    host: url.hostname,
    port: Number(url.port) || 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, '')),
  };

  const sslMode = (url.searchParams.get('ssl-mode') || url.searchParams.get('sslmode') || '').toLowerCase();
  const sslFlag = (url.searchParams.get('ssl') || '').toLowerCase();
  const tlsDisabled = ['disable', 'disabled', '0', 'false'].includes(sslMode || sslFlag);
  const localHost = ['localhost', '127.0.0.1', '::1'].includes(url.hostname.toLowerCase());
  const tlsRequested = Boolean(sslMode) || ['1', 'true', 'required'].includes(sslFlag) || !localHost;
  if (tlsRequested && !tlsDisabled) {
    options.ssl = { rejectUnauthorized: true };
  }
  return options;
}

function poolConfig({ useDatabaseUrl = true, includeDatabase = true, ...extra } = {}) {
  const base = useDatabaseUrl && config.db.url
    ? parseDatabaseUrl(config.db.url)
    : {
      host: config.db.host,
      port: config.db.port,
      user: config.db.user,
      password: config.db.password,
      database: config.db.database,
    };
  if (!includeDatabase) delete base.database;
  return {
    ...base,
    waitForConnections: true,
    connectionLimit: config.db.connectionLimit,
    queueLimit: 0,
    connectTimeout: config.db.connectTimeout,
    charset: 'utf8mb4_unicode_ci',
    timezone: 'local',
    supportBigNumbers: true,
    dateStrings: true,
    multipleStatements: false,
    ...extra,
  };
}

function getPool() {
  if (!pool) pool = mysql.createPool(poolConfig());
  return pool;
}

function getAdminPool() {
  if (!adminPool) adminPool = mysql.createPool(poolConfig({ useDatabaseUrl: false, includeDatabase: false }));
  return adminPool;
}

async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows && rows.length ? rows[0] : null;
}

async function execute(sql, params = []) {
  const [result] = await getPool().execute(sql, params);
  return result;
}

async function transaction(fn) {
  const conn = await getPool().getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (err) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    throw err;
  } finally {
    conn.release();
  }
}

async function ping() {
  const conn = await getPool().getConnection();
  try { await conn.ping(); return true; } finally { conn.release(); }
}

async function close() {
  if (pool) { await pool.end(); pool = null; }
  if (adminPool) { await adminPool.end(); adminPool = null; }
}

module.exports = { getPool, getAdminPool, query, queryOne, execute, transaction, ping, close, parseDatabaseUrl };



'use strict';
const path = require('path');
const crypto = require('crypto');
require('dotenv').config({ path: path.resolve(__dirname, '..', '.env') });

const num = (v, d) => (v === undefined || v === '' || isNaN(Number(v)) ? d : Number(v));
const bool = (v, d) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(String(v)));
const env = process.env.NODE_ENV || 'development';
const jwtSecret = String(process.env.BRUNO_SOUZA_SESSION_SECRET || '').trim() || (env === 'production' ? '' : crypto.randomBytes(32).toString('hex'));
const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const config = {
  env,
  port: num(process.env.PORT, env === 'production' ? 3000 : 4000),
  host: process.env.HOST || '0.0.0.0',

  db: {
    driver: process.env.DB_DRIVER || 'mysql',
    url: process.env.DATABASE_URL || '',
    host: process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'bruno_souza_barbearia',
    connectionLimit: num(process.env.DB_POOL, 10),
    connectTimeout: num(process.env.DB_CONNECT_TIMEOUT, 15000),
  },

  mongo: {
    uri: process.env.MONGODB_URI || '',
    database: process.env.MONGODB_DB || 'bruno_souza_barbearia',
    connectTimeoutMS: num(process.env.MONGODB_CONNECT_TIMEOUT_MS, 15000),
    serverSelectionTimeoutMS: num(process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS, 10000),
  },

  // Parâmetros de origem exclusivamente para o importador autorizado do catálogo local.
  localDb: {
    url: process.env.LOCAL_DB_URL || '',
    host: process.env.LOCAL_DB_HOST || process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.LOCAL_DB_PORT || process.env.DB_PORT, 3306),
    user: process.env.LOCAL_DB_USER || process.env.DB_USER || 'root',
    password: process.env.LOCAL_DB_PASSWORD || process.env.DB_PASSWORD || '',
    database: process.env.LOCAL_DB_NAME || process.env.DB_NAME || 'bruno_souza_barbearia',
    connectTimeout: num(process.env.LOCAL_DB_CONNECT_TIMEOUT || process.env.DB_CONNECT_TIMEOUT, 15000),
  },

  jwt: {
    secret: jwtSecret,
    expires: process.env.JWT_EXPIRES || '12h',
  },

  // Origens móveis podem ser liberadas por ALLOWED_ORIGINS quando o APK for retomado.
  allowedOrigins: env === 'production'
    ? configuredOrigins.filter((origin) => origin !== '*')
    : configuredOrigins,

  salonName: process.env.SALON_NAME || "BRUNO SOUZA BARBEARIA",
  timezone: process.env.TIMEZONE || 'America/Sao_Paulo',

  // Regras de agendamento (fallback quando não houver registro na tabela settings)
  booking: {
    minAdvanceMin: num(process.env.BOOKING_MIN_ADVANCE, 30),
    maxDaysAhead: num(process.env.BOOKING_MAX_DAYS, 45),
    cancelCutoffHours: num(process.env.BOOKING_CANCEL_CUTOFF, 3),
    minDurationMin: 90,
    slotMinDefault: 15,
    bufferMin: num(process.env.BOOKING_BUFFER, 0),
  },
};

if (config.env === 'production' && config.jwt.secret.length < 32) {
  throw new Error('BRUNO_SOUZA_SESSION_SECRET é obrigatório em produção e deve ter ao menos 32 caracteres.');
}

module.exports = config;



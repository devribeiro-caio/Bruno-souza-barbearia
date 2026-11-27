'use strict';
const jwt = require('jsonwebtoken');
const config = require('../config');
const { ApiError } = require('../utils/errors');

function sign(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, staff_id: user.staff_id, name: user.name, email: user.email },
    config.jwt.secret,
    { expiresIn: config.jwt.expires, issuer: 'bruno-souza-barbearia' },
  );
}

function readToken(req) {
  const h = req.headers.authorization || req.headers.Authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  if (req.query && req.query.token) return String(req.query.token);
  return null;
}

/** Popula req.user quando houver token valido; nunca reprova a request. */
function optionalAuth(req, _res, next) {
  const token = readToken(req);
  if (!token) return next();
  try {
    req.user = jwt.verify(token, config.jwt.secret, { issuer: 'bruno-souza-barbearia' });
  } catch (_) {
    req.user = null;
  }
  next();
}

/** Exige token valido. */
function requireAuth(req, _res, next) {
  const token = readToken(req);
  if (!token) return next(ApiError.unauthorized('Facaa login para continuar'));
  try {
    req.user = jwt.verify(token, config.jwt.secret, { issuer: 'bruno-souza-barbearia' });
    next();
  } catch (err) {
    next(ApiError.unauthorized(err.name === 'TokenExpiredError' ? 'Sessao expirada, faca login novamente' : 'Token invalido'));
  }
}

const STAFF_ROLES = ['admin', 'gerente', 'barbeiro', 'recepcionista'];

/** Exige um dos papéis informados. */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(ApiError.forbidden(`Acao restrita a: ${roles.join(', ')}`));
    }
    next();
  };
}

/** Barbeiro so mexe na propria agenda; admin/gerente em todas. */
function scopeStaff(req, _res, next) {
  if (!req.user) return next(ApiError.unauthorized());
  const isManager = ['admin', 'gerente', 'recepcionista'].includes(req.user.role);
  if (isManager) return next();
  if (!req.user.staff_id) return next(ApiError.forbidden('Usuario sem profissional vinculado'));
  req.managedStaffId = Number(req.user.staff_id);
  next();
}

module.exports = { sign, optionalAuth, requireAuth, requireRole, scopeStaff, STAFF_ROLES };



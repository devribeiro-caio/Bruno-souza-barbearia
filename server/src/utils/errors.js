'use strict';

/** Erro com status HTTP, lancado pela camada de negocio. */
class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    if (details) this.details = details;
  }
  static badRequest(msg, details) { return new ApiError(400, msg, details); }
  static unauthorized(msg = 'Autenticacao necessaria') { return new ApiError(401, msg); }
  static forbidden(msg = 'Voce nao tem permissao para esta acao') { return new ApiError(403, msg); }
  static notFound(msg = 'Registro nao encontrado') { return new ApiError(404, msg); }
  static conflict(msg, details) { return new ApiError(409, msg, details); }
}

/** Envolve handlers async para propagar erros ao middleware central. */
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

module.exports = { ApiError, wrap };

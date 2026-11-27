'use strict';
const { ApiError } = require('../utils/errors');

const MYSQL_MESSAGES = {
  ER_DUP_ENTRY: (err) => {
    const m = /for key '([^']+)'/.exec(err.sqlMessage || '');
    const field = (m && m[1]) || '';
    if (/phone/.test(field)) return 'Ja existe um cliente com este telefone';
    if (/email/.test(field)) return 'Ja existe um registro com este e-mail';
    if (/slug/.test(field)) return 'Ja existe um cadastro com este slug';
    return 'Registro duplicado';
  },
  ER_NO_REFERENCED_ROW_2: () => 'Referencia inexistente: verifique os itens selecionados',
  ER_ROW_IS_REFERENCED_2: () => 'Este registro esta em uso e nao pode ser excluido. Prefira desativa-lo.',
  ECONNREFUSED: () => 'Banco MySQL indisponivel. Verifique DB_HOST/DB_PORT e se o servico esta ativo.',
  ER_ACCESS_DENIED_ERROR: () => 'Acesso negado ao MySQL. Confira DB_USER e DB_PASSWORD no arquivo .env',
  ER_BAD_DB_ERROR: () => 'Database nao existe. Rode: npm run db:setup',
  ER_PARSE_ERROR: () => 'Erro de sintaxe na query (reporte ao suporte)',
};

function notFound(req, res) {
  if (req.accepts('html') && !req.path.startsWith('/api/')) {
    return res.status(404).sendFile('404.html', { root: require('path').join(__dirname, '..', '..', 'public') },
      (err) => { if (err) res.status(404).json({ ok: false, error: 'Rota nao encontrada' }); });
  }
  return res.status(404).json({ ok: false, error: `Rota nao encontrada: ${req.method} ${req.path}` });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let status = err.status || err.statusCode || 500;
  let message = err.message || 'Erro interno';

  if (err.type === 'entity.parse.failed') { status = 400; message = 'JSON invalido no corpo da requisicao'; }
  if (err.code && MYSQL_MESSAGES[err.code]) message = MYSQL_MESSAGES[err.code](err);
  if (err.code === 'ECONNREFUSED') status = 503;

  if (status >= 500) {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
    if (process.env.NODE_ENV === 'production' && err.code !== 'ECONNREFUSED') message = 'Erro interno do servidor';
  }

  res.status(status).json({
    ok: false,
    error: message,
    ...(err.details ? { details: err.details } : {}),
    ...(process.env.NODE_ENV === 'development' && status >= 500 ? { stack: err.stack } : {}),
  });
}

module.exports = { notFound, errorHandler, ApiError };



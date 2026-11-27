'use strict';
const os = require('os');
const config = require('./config');
const db = require('./db');
const mongo = require('./mongo');
const { createApp } = require('./app');

function lanAddresses() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) out.push({ name, address: a.address });
    }
  }
  return out;
}

async function main() {
  const app = createApp();

  // confere a conexao antes de abrir a porta (mensagem amigavel se o MySQL caiu)
  try {
    if (config.db.driver === 'mongo') {
      await mongo.ping();
      await require('./mongo-schema').ensureIndexes();
    } else await db.ping();
  } catch (err) {
    const databaseName = config.db.driver === 'mongo' ? 'MongoDB' : 'MySQL';
    console.error(`\n[ERRO] Nao consegui conectar no ${databaseName}:`, err.code || err.message);
    if (config.db.driver === 'mongo') console.error(`       database=${config.mongo.database}`);
    else console.error(`       host=${config.db.host}:${config.db.port} user=${config.db.user} db=${config.db.database}`);
    console.error(`       Confirme as variaveis de ambiente do ${databaseName} e tente novamente.\n`);
    if (config.env === 'production') process.exit(1);
    console.warn('[AVISO] seguindo no modo desenvolvimento sem banco - as rotas vao retornar 503\n');
  }

  const server = app.listen(config.port, config.host, () => {
    const lan = lanAddresses();
    console.log('=====================================================');
    console.log('  BRUNO SOUZA BARBEARIA - servidor iniciado');
    console.log('=====================================================');
    console.log(`  Ambiente     : ${config.env}`);
    console.log(` Local        : http://localhost:${config.port}`);
    lan.forEach((l) => console.log(`  Rede         : http://${l.address}:${config.port}  (${l.name})`));
    console.log(`  API           : http://localhost:${config.port}/api/health`);
    if (lan[0]) console.log(`  App mobile   : exponha a porta ${config.port} ou use o IP da LAN no app`);
    console.log('-----------------------------------------------------');
  });

  const shutdown = (signal) => {
    console.log(`\n${signal} recebido, encerrando...`);
    server.close(async () => {
      try { await db.close(); } catch (_) { /* noop */ }
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 8000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (r) => console.error('[unhandledRejection]', r));
}

if (require.main === module) main();
module.exports = { main };



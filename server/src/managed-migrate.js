'use strict';

const fs = require('fs');
const path = require('path');
const db = require('./db');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'sql', 'migrations');

async function migrateManaged() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL ausente; migração gerenciada não será executada.');
  }

  await db.query(`CREATE TABLE IF NOT EXISTS app_schema_migrations (
    version VARCHAR(128) NOT NULL,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (version)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);

  const files = fs.readdirSync(MIGRATIONS_DIR)
    .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
    .sort();

  for (const file of files) {
    const version = file.replace(/\.sql$/i, '');
    if (await db.queryOne('SELECT version FROM app_schema_migrations WHERE version = ?', [version])) {
      continue;
    }

    const source = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    const statements = source.split(/;\s*(?:\r?\n|$)/).map((sql) => sql.trim()).filter(Boolean);
    for (const statement of statements) {
      await db.getPool().query(statement);
    }
    await db.execute('INSERT INTO app_schema_migrations (version) VALUES (?)', [version]);
    console.log(`[ok] migração aplicada: ${version}`);
  }

  console.log('[ok] banco gerenciado preparado com migrações aditivas');
}

if (require.main === module) {
  migrateManaged()
    .catch((err) => {
      console.error('[erro] migração gerenciada:', err.code || err.message);
      process.exitCode = 1;
    })
    .finally(async () => { try { await db.close(); } catch (_) { /* noop */ } });
}

module.exports = { migrateManaged };



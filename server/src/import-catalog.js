'use strict';

const mysql = require('mysql2/promise');
const config = require('./config');
const db = require('./db');

const IMPORT_KEY = 'local-catalog-settings-v1';
const SETTING_KEYS = [
  'salon.name', 'salon.tagline', 'salon.phone', 'salon.whatsapp', 'salon.email',
  'salon.address', 'salon.instagram', 'salon.cnpj',
  'booking.min_advance_min', 'booking.max_days_ahead', 'booking.cancel_cutoff_hours', 'booking.auto_confirm',
  'sales.chemical_default_commission_pct', 'sales.corte_default_commission_pct',
];

function openLocalSource() {
  const source = config.localDb;
  if (source.url) {
    return mysql.createPool(source.url);
  }
  return mysql.createPool({
    host: source.host,
    port: source.port,
    user: source.user,
    password: source.password,
    database: source.database,
    waitForConnections: true,
    connectionLimit: 2,
    queueLimit: 0,
    connectTimeout: source.connectTimeout,
    charset: 'utf8mb4_unicode_ci',
    dateStrings: true,
    multipleStatements: false,
  });
}

async function importCatalog() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL ausente; a importação não será executada.');
  }

  const source = openLocalSource();
  try {
    const completed = await db.queryOne('SELECT import_key FROM app_data_imports WHERE import_key = ?', [IMPORT_KEY]);
    if (completed) {
      console.log('[ok] catálogo/configurações já importados; nenhuma alteração feita');
      return { skipped: true };
    }

    const targetCounts = await db.queryOne(`
      SELECT
        (SELECT COUNT(*) FROM categories) AS categories_count,
        (SELECT COUNT(*) FROM services) AS services_count,
        (SELECT COUNT(*) FROM settings) AS settings_count,
        (SELECT COUNT(*) FROM business_hours) AS hours_count`);
    if (Object.values(targetCounts).some((n) => Number(n) > 0)) {
      throw new Error('O banco gerenciado já tem dados de catálogo/configuração sem marcador de importação; nada foi sobrescrito.');
    }

    // Somente tabelas autorizadas: categorias, serviços, settings allowlist e horários do salão.
    const [categories] = await source.query(`
      SELECT id, name, slug, is_chemical, color, sort_order, active
      FROM categories ORDER BY id`);
    const [services] = await source.query(`
      SELECT id, category_id, name, description, price_cents, promo_price_cents, duration_min,
             commission_pct, chem_neutralization_note, active, featured, sort_order
      FROM services ORDER BY id`);
    const placeholders = SETTING_KEYS.map(() => '?').join(',');
    const [settings] = await source.query(
      `SELECT \`key\`, \`value\` FROM settings WHERE \`key\` IN (${placeholders}) ORDER BY \`key\``,
      SETTING_KEYS,
    );
    const [hours] = await source.query(`
      SELECT weekday, open_time, close_time, slot_min, active
      FROM business_hours ORDER BY weekday`);

    await db.transaction(async (conn) => {
      for (const c of categories) {
        await conn.execute(`
          INSERT INTO categories (id, name, slug, is_chemical, color, sort_order, active)
          VALUES (?,?,?,?,?,?,?)`,
        [c.id, c.name, c.slug, c.is_chemical, c.color, c.sort_order, c.active]);
      }
      for (const s of services) {
        await conn.execute(`
          INSERT INTO services
            (id, category_id, name, description, price_cents, promo_price_cents, duration_min,
             commission_pct, chem_neutralization_note, active, featured, sort_order)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [s.id, s.category_id, s.name, s.description, s.price_cents, s.promo_price_cents, s.duration_min,
          s.commission_pct, s.chem_neutralization_note, s.active, s.featured, s.sort_order]);
      }
      for (const setting of settings) {
        await conn.execute('INSERT INTO settings (`key`, `value`) VALUES (?,?)', [setting.key, setting.value]);
      }
      for (const h of hours) {
        await conn.execute(`
          INSERT INTO business_hours (weekday, open_time, close_time, slot_min, active)
          VALUES (?,?,?,?,?)`, [h.weekday, h.open_time, h.close_time, h.slot_min, h.active]);
      }
      await conn.execute(
        'INSERT INTO app_data_imports (import_key, counts_json) VALUES (?,?)',
        [IMPORT_KEY, JSON.stringify({ categories: categories.length, services: services.length, settings: settings.length, business_hours: hours.length })],
      );
    });

    const counts = { categories: categories.length, services: services.length, settings: settings.length, business_hours: hours.length };
    console.log(`[ok] catálogo/configurações importados: ${JSON.stringify(counts)}`);
    return { skipped: false, counts };
  } finally {
    try { await source.end(); } catch (_) { /* noop */ }
    try { await db.close(); } catch (_) { /* noop */ }
  }
}

if (require.main === module) {
  importCatalog()
    .catch((err) => {
      console.error('[erro] importação do catálogo:', err.code || err.message);
      process.exitCode = 1;
    });
}

module.exports = { importCatalog, IMPORT_KEY, SETTING_KEYS };



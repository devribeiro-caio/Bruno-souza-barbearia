'use strict';
/**
 * CLI de administracao do banco:
 *   node src/cli.js create-database   cria a database (se nao existir)
 *   node src/cli.js migrate           aplica sql/schema.sql
 *   node src/cli.js seed              aplica sql/seed.sql + usuarios + agenda de exemplo
 *   node src/cli.js reset             migrate + seed do zero (APAGA TUDO)
 *   node src/cli.js user <email> <senha> <role>  cria usuario administrador
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const config = require('./config');
const dt = require('./utils/datetime');
const db = require('./db');

const SQL_DIR = path.join(__dirname, '..', 'sql');
const readSql = (f) => fs.readFileSync(path.join(SQL_DIR, f), 'utf8');

function adminConnection(database) {
  const base = config.db.url
    ? db.parseDatabaseUrl(config.db.url)
    : { host: config.db.host, port: config.db.port, user: config.db.user, password: config.db.password, database: config.db.database };
  if (database && !config.db.url) base.database = database;
  return mysql.createConnection({
    ...base,
    multipleStatements: true, bigNumberStrings: false, dateStrings: true,
    connectTimeout: config.db.connectTimeout,
  });
}

async function createDatabase() {
  const conn = await adminConnection();
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${config.db.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  console.log(`[ok] database ${config.db.database} disponivel`);
  await conn.end();
}

async function migrate() {
  const conn = await adminConnection(config.db.database);
  console.log('[..] aplicando schema.sql');
  await conn.query(readSql('schema.sql'));
  const [tables] = await conn.query(
    'SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [config.db.database],
  );
  console.log(`[ok] schema aplicado (${tables.length} objetos): ${tables.map((r) => r.t).join(', ')}`);
  await conn.end();
}

async function seedSql() {
  const conn = await adminConnection(config.db.database);
  console.log('[..] aplicando seed.sql');
  await conn.query(readSql('seed.sql'));
  await conn.end();
}

/** Não cria usuários nem senhas padrão de demonstração. */
async function seedUsers() {
  console.log('[skip] usuários de demonstração desativados; crie o administrador com o fluxo protegido.');
}

/** Agenda de demonstracao: dias passados (faturamento) + proximos 7 dias. */
async function seedAppointments() {
  const conn = await adminConnection(config.db.database);
  const [[{ n: already }]] = await conn.query('SELECT COUNT(*) AS n FROM appointments');
  if (Number(already) > 0) {
    console.log(`[..] ja existem ${already} agendamentos - pulando seed de agenda`);
    await conn.end();
    return;
  }
  const [services] = await conn.query(
    'SELECT id, name, price_cents, promo_price_cents, duration_min, commission_pct, category_id FROM services WHERE active = 1',
  );
  const [staff] = await conn.query(
    'SELECT id, commission_pct FROM staff WHERE active = 1',
  );
  const [customers] = await conn.query('SELECT id FROM customers');
  const [admins] = await conn.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  const userId = admins[0] ? admins[0].id : null;

  const svcByCat = (catId) => services.filter((s) => Number(s.category_id) === catId);
  const pick = (arr, i) => arr[i % arr.length];
  const rnd = (max) => Math.floor(Math.random() * max);

  let created = 0;
  // historico: 45 dias para tras
  for (let back = 45; back >= 1; back -= 1) {
    const date = dt.addDays(dt.todayStr(), -back);
    const weekday = dt.weekdayOf(date);
    if (weekday === 0) continue; // domingo fechado
    const perDay = 6 + rnd(9);
    for (let k = 0; k < perDay; k += 1) {
      const st = pick(staff, rnd(staff.length));
      const useChemical = Math.random() < 0.28;
      const pool = useChemical ? [...svcByCat(3), ...svcByCat(1)] : svcByCat(Math.random() < 0.25 ? 2 : 1);
      if (!pool.length) continue;
      const main = pick(pool, rnd(pool.length));
      const items = [{
        service_id: main.id,
        price: main.promo_price_cents ?? main.price_cents,
        dur: main.duration_min,
        pct: Number(main.commission_pct) > 0 ? Number(main.commission_pct) : Number(st.commission_pct),
        name: main.name, cat: useChemical && Number(main.category_id) === 3 ? 'quimico' : 'corte',
        chem: Number(main.category_id) === 3 ? 1 : 0,
      }];
      if (Math.random() < 0.35) {
        const extra = pick(svcByCat(2), rnd(Math.max(1, svcByCat(2).length)));
        if (extra) items.push({
          service_id: extra.id, price: extra.promo_price_cents ?? extra.price_cents, dur: extra.duration_min,
          pct: Number(extra.commission_pct) > 0 ? Number(extra.commission_pct) : Number(st.commission_pct),
          name: extra.name, cat: 'barba', chem: 0,
        });
      }
      const open = { 1: 9, 2: 9, 3: 9, 4: 9, 5: 9, 6: 8 }[weekday] || 9;
      const startMin = open * 60 + rnd(8) * 30;
      const totalDur = items.reduce((a, i) => a + i.dur, 0);
      const gross = items.reduce((a, i) => a + Number(i.price), 0);
      const discount = Math.random() < 0.12 ? Math.round(gross * 0.1) : 0;
      const net = gross - discount;
      const commission = Math.round(items.reduce((a, i) => a + (Number(i.price) * i.pct) / 100, 0) * (gross ? net / gross : 0));
      const r = Math.random();
      const status = r < 0.84 ? 'concluido' : r < 0.92 ? 'cancelado' : 'falta';
      const method = pick(['dinheiro', 'pix', 'pix', 'credito', 'debito'], rnd(5));

      const [res] = await conn.execute(
        `INSERT INTO appointments (code, customer_id, staff_id, starts_at, ends_at, status, price_cents, discount_cents,
            total_cents, commission_cents, material_cents, payment_method, paid, notes, source, created_by, created_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          dt.toDateStr(new Date()).slice(2).replace(/-/g, '') + String(created).padStart(4, '0'),
          pick(customers, rnd(customers.length)).id, st.id,
          `${date} ${dt.minToTime(startMin)}:00`, `${date} ${dt.minToTime(startMin + totalDur)}:00`,
          status, gross, discount, net, commission,
          items.some((i) => i.chem) ? 1800 + rnd(2500) : 0,
          status === 'concluido' ? method : null, status === 'concluido' ? 1 : 0,
          items.some((i) => i.chem) ? 'Usou teste de mecha antes da aplicacao' : null,
          'painel', userId, `${date} 08:00:00`,
        ],
      );
      for (const it of items) {
        await conn.execute(
          `INSERT INTO appointment_items (appointment_id, service_id, service_name, category_slug, is_chemical, price_cents, duration_min, staff_id)
           VALUES (?,?,?,?,?,?,?,?)`,
          [res.insertId, it.service_id, it.name, it.cat, it.chem, it.price, it.dur, st.id],
        );
      }
      created += 1;
    }
  }

  // proximos 7 dias (agenda viva para demonstrar)
  const upcoming = [
    { off: 0, time: '09:30', staff: 1, cust: 1, svcs: [25], status: 'confirmado' },
    { off: 0, time: '11:00', staff: 3, cust: 2, svcs: [12, 7], status: 'confirmado' },
    { off: 0, time: '14:00', staff: 2, cust: 3, svcs: [2], status: 'concluido' },
    { off: 0, time: '16:30', staff: 4, cust: 6, svcs: [4], status: 'pendente' },
    { off: 1, time: '09:00', staff: 1, cust: 5, svcs: [26], status: 'confirmado' },
    { off: 1, time: '10:30', staff: 3, cust: 7, svcs: [14], status: 'confirmado' },
    { off: 1, time: '15:00', staff: 2, cust: 4, svcs: [1, 8], status: 'pendente' },
    { off: 2, time: '09:30', staff: 5, cust: 6, svcs: [23], status: 'confirmado' },
    { off: 2, time: '13:00', staff: 1, cust: 2, svcs: [15], status: 'confirmado' },
    { off: 3, time: '11:00', staff: 4, cust: 3, svcs: [3], status: 'pendente' },
    { off: 4, time: '10:00', staff: 3, cust: 7, svcs: [18, 21], status: 'confirmado' },
    { off: 5, time: '14:30', staff: 2, cust: 1, svcs: [2], status: 'confirmado' },
  ];
  const svcById = new Map(services.map((s) => [Number(s.id), s]));
  for (const u of upcoming) {
    const date = dt.addDays(dt.todayStr(), u.off);
    if (dt.weekdayOf(date) === 0) continue;
    const items = u.svcs.map((id) => svcById.get(id)).filter(Boolean);
    if (!items.length) continue;
    const startMin = dt.timeToMin(u.time);
    const totalDur = items.reduce((a, s) => a + Number(s.duration_min), 0);
    const gross = items.reduce((a, s) => a + Number(s.promo_price_cents ?? s.price_cents), 0);
    const commission = Math.round(items.reduce((a, s) => a + (Number(s.promo_price_cents ?? s.price_cents) * (Number(s.commission_pct) > 0 ? Number(s.commission_pct) : 50)) / 100, 0));
    const stRow = staff.find((s) => s.id === u.staff) || staff[0];
    const [res] = await conn.execute(
      `INSERT INTO appointments (code, customer_id, staff_id, starts_at, ends_at, status, price_cents, discount_cents,
          total_cents, commission_cents, payment_method, paid, notes, source, created_by)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        `BC-${String(1000 + created).slice(-6)}`, u.cust, stRow.id,
        `${date} ${u.time}:00`, `${date} ${dt.minToTime(startMin + totalDur)}:00`, u.status,
        gross, 0, gross, u.status === 'concluido' ? commission : 0,
        u.status === 'concluido' ? 'pix' : null, u.status === 'concluido' ? 1 : 0,
        null, 'publico', userId,
      ],
    );
    for (const s of items) {
      await conn.execute(
        `INSERT INTO appointment_items (appointment_id, service_id, service_name, category_slug, is_chemical, price_cents, duration_min, staff_id)
         VALUES (?,?,?,?,?,?,?,?)`,
        [res.insertId, s.id, s.name, Number(s.category_id) === 3 ? 'quimico' : 'corte', Number(s.category_id) === 3 ? 1 : 0,
          Number(s.promo_price_cents ?? s.price_cents), Number(s.duration_min), stRow.id],
      );
    }
    created += 1;
  }
  console.log(`[ok] ${created} agendamentos de demonstracao criados`);
  await conn.end();
}

async function seed() {
  await seedSql();
  await seedUsers();
  await seedAppointments();
  console.log('[ok] seed concluido');
}

async function reset() {
  const conn = await adminConnection();
  await conn.query(`DROP DATABASE IF EXISTS \`${config.db.database}\``);
  await conn.query(`CREATE DATABASE \`${config.db.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.end();
  await migrate();
  await seed();
}

async function createAdmin() {
  if (!process.env.DATABASE_URL) throw new Error('create-admin exige DATABASE_URL e não opera no MySQL local.');
  const name = String(process.env.ADMIN_NAME || '').trim();
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!name || name.length > 120) throw new Error('ADMIN_NAME precisa ter de 1 a 120 caracteres.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 160) throw new Error('ADMIN_EMAIL inválido.');
  if (password.length < 12 || password.length > 72) throw new Error('ADMIN_PASSWORD precisa ter de 12 a 72 caracteres.');

  const conn = await db.getPool().getConnection();
  let lockAcquired = false;
  try {
    const [locks] = await conn.query('SELECT GET_LOCK(?, 8) AS acquired', ['bruno-souza-first-admin']);
    lockAcquired = Number(locks[0] && locks[0].acquired) === 1;
    if (!lockAcquired) throw new Error('Não foi possível obter o bloqueio de bootstrap administrativo.');
    const [admins] = await conn.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    if (admins.length) throw new Error('Já existe uma conta administrativa; o bootstrap não alterou nenhum usuário.');
    const [existing] = await conn.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing.length) throw new Error('O e-mail escolhido já está cadastrado.');
    const passwordHash = await bcrypt.hash(password, 12);
    await conn.execute(
      'INSERT INTO users (name, email, password_hash, role, active) VALUES (?,?,?,\'admin\',1)',
      [name, email, passwordHash],
    );
    console.log('[ok] primeira conta administrativa criada; senha não exibida.');
  } finally {
    if (lockAcquired) {
      try { await conn.query('SELECT RELEASE_LOCK(?)', ['bruno-souza-first-admin']); } catch (_) { /* noop */ }
    }
    conn.release();
    try { await db.close(); } catch (_) { /* noop */ }
  }
}

const COMMANDS = {
  'create-database': createDatabase,
  migrate,
  seed,
  reset,
  'managed-migrate': () => require('./managed-migrate').migrateManaged(),
  'import-catalog': () => require('./import-catalog').importCatalog(),
  'create-admin': createAdmin,
};
const LOCAL_COMMANDS = new Set(['create-database', 'migrate', 'seed', 'reset']);
const MANAGED_COMMANDS = new Set(['managed-migrate', 'import-catalog', 'create-admin']);

(async () => {
  const [cmd, ...args] = process.argv.slice(2);
  if (!cmd || !COMMANDS[cmd]) {
    console.log('Uso: node src/cli.js <create-database|migrate|seed|reset|managed-migrate|import-catalog|create-admin>');
    process.exit(cmd ? 1 : 0);
  }
  try {
    const localOverride = args[0] === '--local';
    if (localOverride) args.shift();
    if (LOCAL_COMMANDS.has(cmd) && (config.env === 'production' || (process.env.DATABASE_URL && !localOverride))) {
      throw new Error('Comando local bloqueado neste ambiente. Use o comando gerenciado apropriado; --local exige intenção explícita.');
    }
    if (MANAGED_COMMANDS.has(cmd) && !process.env.DATABASE_URL) {
      throw new Error('Este comando exige DATABASE_URL do MySQL gerenciado.');
    }
    if (LOCAL_COMMANDS.has(cmd) && cmd !== 'create-database') await createDatabase();
    await COMMANDS[cmd](args);
    process.exit(0);
  } catch (err) {
    console.error(`[erro] ${cmd}:`, err.message);
    if (err.code === 'ECONNREFUSED' && !process.env.DATABASE_URL) {
      console.error('       -> MySQL nao esta respondendo em ' + config.db.host + ':' + config.db.port);
    }
    process.exit(1);
  }
})();



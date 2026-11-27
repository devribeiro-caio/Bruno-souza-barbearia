'use strict';

process.env.NODE_ENV = 'test';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseDatabaseUrl } = require('../src/db');
const { resolveAppointmentStatus } = require('../src/services/scheduling');

test('DATABASE_URL gerenciada usa TLS validado por padrão em host remoto', () => {
  const parsed = parseDatabaseUrl('mysql://salon:secret@db.example.net:3306/bruno_souza?ssl-mode=REQUIRED');
  assert.equal(parsed.host, 'db.example.net');
  assert.equal(parsed.port, 3306);
  assert.equal(parsed.user, 'salon');
  assert.equal(parsed.database, 'bruno_souza');
  assert.deepEqual(parsed.ssl, { rejectUnauthorized: true });
});

test('DATABASE_URL local sem TLS explícito não força TLS', () => {
  const parsed = parseDatabaseUrl('mysql://root:secret@127.0.0.1:3306/bruno_souza');
  assert.equal(parsed.ssl, undefined);
});

test('DATABASE_URL rejeita protocolos que não sejam MySQL', () => {
  assert.throws(() => parseDatabaseUrl('postgres://user:pass@db.example.net/app'), /mysql:\/\//);
});

test('agendamento público permanece pendente mesmo com confirmação automática habilitada', () => {
  assert.equal(resolveAppointmentStatus({ source: 'publico', status: 'confirmado', autoConfirm: true }), 'pendente');
});

test('agendamento interno continua respeitando a configuração de confirmação', () => {
  assert.equal(resolveAppointmentStatus({ source: 'painel', autoConfirm: true }), 'confirmado');
  assert.equal(resolveAppointmentStatus({ source: 'painel', autoConfirm: false }), 'pendente');
});

'use strict';
/**
 * Verificações HTTP somente leitura, sem credenciais, clientes ou alterações no catálogo.
 * Uso: API_URL=https://... node scripts/smoke-test.js
 */
const BASE = (process.env.API_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
const checks = [];

async function get(path) {
  const response = await fetch(`${BASE}${path}`, { headers: { Accept: 'application/json' } });
  let json = null;
  try { json = await response.json(); } catch (_) { /* inválido será reportado pela verificação */ }
  return { status: response.status, json };
}
function check(name, passed, detail = '') {
  checks.push({ name, passed: Boolean(passed), detail });
}

(async () => {
  const health = await get('/api/health');
  check('health responde com MySQL disponível', health.status === 200 && health.json && health.json.ok === true);

  const bootstrap = await get('/api/bootstrap');
  const data = bootstrap.json || {};
  check('vitrine pública carrega', bootstrap.status === 200 && data.ok === true && /BRUNO SOUZA/i.test(data.salon?.name || ''));
  check('serviços ativos são listados', bootstrap.status === 200 && Array.isArray(data.services));
  check('dados Pix públicos são explicitamente limitados', bootstrap.status === 200 && data.pix && !Object.hasOwn(data, 'raw'));

  const settings = await get('/api/settings');
  check('configuração pública não expõe mapa interno', settings.status === 200 && settings.json && !Object.hasOwn(settings.json, 'raw'));

  const register = await fetch(`${BASE}/api/auth/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
  });
  check('cadastro de usuário exige autenticação', register.status === 401 || register.status === 403, `HTTP ${register.status}`);

  for (const result of checks) {
    console.log(`${result.passed ? 'OK' : 'FALHOU'} ${result.name}${result.detail ? ` — ${result.detail}` : ''}`);
  }
  const failures = checks.filter((result) => !result.passed).length;
  console.log(`\n${checks.length - failures}/${checks.length} verificações passaram.`);
  process.exitCode = failures ? 1 : 0;
})().catch((error) => {
  console.error('Falha no smoke test somente leitura:', error.message);
  process.exitCode = 2;
});



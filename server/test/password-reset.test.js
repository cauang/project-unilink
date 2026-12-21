import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as esperar } from 'node:timers/promises';
import { criarUsuario, envio, novaApi, pool, prepararBanco, SENHA } from './helpers.js';

prepararBanco();

// O envio acontece depois da resposta HTTP
async function solicitarToken(api, email) {
  const antes = envio.mock.callCount();
  await api.post('/auth/forgot-password').send({ email }).expect(200);
  for (let i = 0; i < 100 && envio.mock.callCount() === antes; i++) await esperar(20);
  const [para, link] = envio.mock.calls.at(-1).arguments;
  return { para, link, token: new URL(link).searchParams.get('token') };
}

test('redefine a senha com o link enviado, que só funciona uma vez', async () => {
  const api = novaApi();
  const { email, matricula } = await criarUsuario();
  const { para, link, token } = await solicitarToken(api, email.toUpperCase());

  assert.equal(para, email);
  assert.ok(link.startsWith('http://localhost:5173/reset-password?token='));

  await api.get('/auth/validate-reset').query({ token }).expect(200);
  await api.post('/auth/reset-password').send({ token, senha: 'nova-senha' }).expect(200);

  await api.post('/auth/login').send({ matricula, senha: SENHA }).expect(401);
  await api.post('/auth/login').send({ matricula, senha: 'nova-senha' }).expect(200);

  await api.post('/auth/reset-password').send({ token, senha: 'outra-senha' }).expect(404);
  await api.get('/auth/validate-reset').query({ token }).expect(404);
});

test('usos simultâneos do mesmo token: apenas um é aceito', async () => {
  const api = novaApi();
  const { token } = await solicitarToken(api, (await criarUsuario()).email);
  const respostas = await Promise.all(
    ['senha-um', 'senha-dois'].map((senha) => api.post('/auth/reset-password').send({ token, senha }))
  );
  assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 404]);
});

test('o banco guarda apenas o hash do token', async () => {
  const api = novaApi();
  const { token } = await solicitarToken(api, (await criarUsuario()).email);
  const { rows: [salvo] } = await pool.query('SELECT token FROM unilink.password_resets');
  assert.notEqual(salvo.token, token);
  await api.post('/auth/reset-password').send({ token: salvo.token, senha: 'nova-senha' }).expect(404);
});

test('recusa token expirado e senha curta', async () => {
  const api = novaApi();
  const { token } = await solicitarToken(api, (await criarUsuario()).email);
  await api.post('/auth/reset-password').send({ token, senha: '123' }).expect(400);
  await pool.query("UPDATE unilink.password_resets SET expires_at = now() - interval '1 minute'");
  await api.get('/auth/validate-reset').query({ token }).expect(410);
  await api.post('/auth/reset-password').send({ token, senha: 'nova-senha' }).expect(410);
});

test('não revela se o e-mail existe, nem quando o envio falha', async (t) => {
  const api = novaApi();
  const { email } = await criarUsuario();
  t.mock.method(console, 'error', () => {});
  envio.mock.mockImplementationOnce(async () => { throw new Error('SMTP fora do ar'); });

  const existente = await api.post('/auth/forgot-password').send({ email }).expect(200);
  const inexistente = await api.post('/auth/forgot-password').send({ email: 'ninguem@example.com' }).expect(200);
  assert.deepEqual(existente.body, inexistente.body);

  await esperar(200);
  assert.equal(envio.mock.callCount(), 1);
});

test('limita pedidos repetidos para o mesmo e-mail', async () => {
  const api = novaApi();
  for (let i = 0; i < 5; i++) await api.post('/auth/forgot-password').send({ email: 'x@example.com' }).expect(200);
  await api.post('/auth/forgot-password').send({ email: 'x@example.com' }).expect(429);
});

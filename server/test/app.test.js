import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { novaApi, prepararBanco } from './helpers.js';

prepararBanco();

test('health check responde com cabeçalhos de segurança', async () => {
  const res = await novaApi().get('/').expect(200, { ok: true });
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-powered-by'], undefined);
});

test('CORS libera apenas as origens permitidas', async () => {
  const api = novaApi();
  for (const origem of ['http://localhost:5173', 'https://unilinkce.vercel.app']) {
    const res = await api.options('/auth/login').set('Origin', origem).set('Access-Control-Request-Method', 'POST');
    assert.equal(res.headers['access-control-allow-origin'], origem);
  }
  const res = await api.get('/').set('Origin', 'https://malicioso.example.com');
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('JSON inválido não devolve nem registra o corpo enviado', async () => {
  const log = mock.method(console, 'error', () => {});
  const res = await novaApi()
    .post('/auth/login')
    .set('Content-Type', 'application/json')
    .send('{"matricula":"1","senha":"segredo-vazado"')
    .expect(400);
  assert.deepEqual(res.body, { message: 'JSON inválido no corpo da requisição' });
  assert.equal(log.mock.callCount(), 0);
  log.mock.restore();
});

test('recusa corpo grande demais e responde 404 em JSON para rota inexistente', async () => {
  const api = novaApi();
  await api.post('/auth/login').send({ matricula: 'x'.repeat(200_000) }).expect(413);
  await api.get('/nao-existe').expect(404, { message: 'Rota não encontrada' });
});

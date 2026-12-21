import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.JWT_SECRET ||= 'segredo-usado-apenas-para-carregar-o-modulo';
process.env.DATABASE_URL ||= 'postgresql://u:p@localhost:5432/unilink_test';
const { loadConfig } = await import('../config.js');

const base = { JWT_SECRET: 'x'.repeat(32), DATABASE_URL: 'postgresql://u:p@localhost:5432/unilink' };

test('recusa iniciar sem JWT_SECRET ou com o antigo valor público', () => {
  assert.throws(() => loadConfig({ ...base, JWT_SECRET: undefined }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...base, JWT_SECRET: '' }), /JWT_SECRET/);
  assert.throws(() => loadConfig({ ...base, JWT_SECRET: 'sua_chave_secreta' }), /JWT_SECRET/);
});

test('recusa iniciar sem conexão de banco ou com valores inválidos', () => {
  assert.throws(() => loadConfig({ JWT_SECRET: base.JWT_SECRET }), /DATABASE_URL/);
  assert.throws(() => loadConfig({ ...base, TRUST_PROXY: 'sim' }), /TRUST_PROXY/);
  assert.throws(() => loadConfig({ ...base, DATABASE_SSL: 'talvez' }), /DATABASE_SSL/);
});

test('mantém compatibilidade com o banco de produção', () => {
  const remota = 'postgresql://u:p@db.example.com:5432/postgres';
  const { db } = loadConfig({ ...base, SUPABASE_CONNECTION_STRING: remota });
  assert.equal(db.connectionString, remota);
  assert.deepEqual(db.ssl, { rejectUnauthorized: false });
  assert.equal(loadConfig(base).db.ssl, false);
});

test('CORS usa a lista do ambiente ou as origens padrão', () => {
  assert.deepEqual(
    loadConfig({ ...base, FRONTEND_URL: 'https://app.example.com/' }).corsOrigins,
    ['https://app.example.com', 'http://localhost:5173', 'https://unilinkce.vercel.app']
  );
  assert.deepEqual(
    loadConfig({ ...base, CORS_ORIGINS: 'https://a.example.com/, https://b.example.com' }).corsOrigins,
    ['https://a.example.com', 'https://b.example.com']
  );
});

test('confia em um proxy por padrão apenas em produção', () => {
  assert.equal(loadConfig(base).trustProxy, 0);
  assert.equal(loadConfig({ ...base, NODE_ENV: 'production' }).trustProxy, 1);
  assert.equal(loadConfig({ ...base, NODE_ENV: 'production', TRUST_PROXY: '2' }).trustProxy, 2);
});

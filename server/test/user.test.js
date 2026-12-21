import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarUsuario, novaApi, pool, prepararBanco } from './helpers.js';

prepararBanco();

const formulario = (dados = {}) => ({
  nome: 'Nome Novo',
  email: 'novo@example.com',
  telefone: '(85) 91111-1111',
  curso: 'Odontologia',
  semestre: 6,
  biografia: 'Olá',
  ...dados,
});

test('atualiza somente o próprio perfil e apenas os campos permitidos', async () => {
  const api = novaApi();
  const ana = await criarUsuario('Voluntario');
  const bia = await criarUsuario('Voluntario');

  const res = await api
    .put('/user/profile')
    .set(ana.auth)
    .send(formulario({ id_usuario: bia.id, matricula: '1', tipo_usuario: 'Estudante', horas_complementares: 999 }))
    .expect(200);

  assert.equal(res.body.id_usuario, ana.id);
  assert.equal(res.body.nome, 'Nome Novo');
  assert.equal(res.body.matricula, ana.matricula);
  assert.equal(res.body.tipo_usuario, 'Voluntario');
  assert.equal(res.body.horas_complementares, 0);
  assert.equal(res.body.senha, undefined);

  const { rows: [intacta] } = await pool.query('SELECT nome, email FROM unilink.usuario WHERE id_usuario = $1', [bia.id]);
  assert.deepEqual(intacta, { nome: bia.nome, email: bia.email });
});

test('recusa e-mail de outra pessoa e dados inválidos', async () => {
  const api = novaApi();
  const ana = await criarUsuario();
  const bia = await criarUsuario();
  const salvar = (dados) => api.put('/user/profile').set(ana.auth).send(formulario(dados));

  await salvar({ email: bia.email.toUpperCase() }).expect(409);
  await salvar({ email: 'invalido' }).expect(400);
  await salvar({ nome: '' }).expect(400);
  await salvar({ semestre: 'abc' }).expect(400);
  await salvar({ semestre: '' }).expect(200);
  await salvar({ email: ana.email }).expect(200);
});

test('exige autenticação', async () => {
  const api = novaApi();
  await api.get('/user/profile').expect(401);
  await api.put('/user/profile').send(formulario()).expect(401);
});

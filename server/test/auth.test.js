import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import { criarUsuario, novaApi, pool, prepararBanco, SENHA } from './helpers.js';

prepararBanco();

const cadastro = (dados = {}) => ({
  nome: 'Ana Teste',
  email: 'ana.teste@edu.unifor.br',
  matricula: '2024001234',
  telefone: '',
  curso: 'Odontologia',
  semestre: '3',
  senha: SENHA,
  ...dados,
});

describe('cadastro', () => {
  test('cria a conta com senha em hash e permite entrar', async () => {
    const api = novaApi();
    const criado = await api.post('/auth/register').send(cadastro()).expect(201);
    assert.equal(typeof criado.body.id_usuario, 'number');

    const { rows: [salvo] } = await pool.query('SELECT senha FROM unilink.usuario');
    assert.match(salvo.senha, /^\$2b\$10\$/);

    const login = await api.post('/auth/login').send({ matricula: '2024001234', senha: SENHA }).expect(200);
    assert.equal(login.body.user.nome, 'Ana Teste');
    assert.equal(login.body.user.semestre, 3);
    assert.equal(login.body.user.senha, undefined);

    const perfil = await api.get('/user/profile').set('Authorization', `Bearer ${login.body.token}`).expect(200);
    assert.equal(perfil.body.matricula, '2024001234');
  });

  test('ignora o tipo de usuário enviado pelo cliente', async () => {
    await novaApi().post('/auth/register').send(cadastro({ tipo_usuario: 'Estudante' })).expect(201);
    const { rows: [salvo] } = await pool.query('SELECT tipo_usuario FROM unilink.usuario');
    assert.equal(salvo.tipo_usuario, 'Voluntario');
  });

  test('recusa matrícula ou e-mail repetido, sem diferenciar maiúsculas', async () => {
    const api = novaApi();
    await api.post('/auth/register').send(cadastro()).expect(201);
    await api.post('/auth/register').send(cadastro({ email: 'outra@edu.unifor.br' })).expect(409);
    await api.post('/auth/register').send(cadastro({ matricula: '99', email: 'ANA.TESTE@edu.unifor.br' })).expect(409);
  });

  test('recusa dados inválidos', async () => {
    const api = novaApi();
    const invalidos = [
      { nome: '' },
      { nome: { $ne: null } },
      { email: 'ana@example.com' },
      { email: 'a@evil.com,b@edu.unifor.br' },
      { senha: '12345' },
      { senha: 'a'.repeat(73) },
      { semestre: 'terceiro' },
      { matricula: '1'.repeat(300) },
    ];
    for (const dados of invalidos) {
      const res = await api.post('/auth/register').send(cadastro(dados));
      assert.equal(res.status, 400, JSON.stringify(dados));
    }
    await api.post('/auth/register').expect(400);
  });
});

describe('login', () => {
  test('dá a mesma resposta para matrícula inexistente e senha errada', async () => {
    const api = novaApi();
    const { matricula } = await criarUsuario();
    const senhaErrada = await api.post('/auth/login').send({ matricula, senha: 'errada' }).expect(401);
    const inexistente = await api.post('/auth/login').send({ matricula: '000', senha: 'errada' }).expect(401);
    assert.deepEqual(senhaErrada.body, inexistente.body);
  });

  test('responde 400 quando faltam credenciais ou o tipo é inesperado', async () => {
    const api = novaApi();
    await api.post('/auth/login').send({}).expect(400);
    await api.post('/auth/login').send({ matricula: ['1'], senha: { a: 1 } }).expect(400);
  });

  test('não é vulnerável a SQL injection na matrícula', async () => {
    await criarUsuario();
    await novaApi().post('/auth/login').send({ matricula: "' OR '1'='1", senha: SENHA }).expect(401);
  });

  test('bloqueia após muitas falhas, sem afetar outra matrícula no mesmo IP', async () => {
    const api = novaApi();
    const vitima = await criarUsuario();
    const colega = await criarUsuario();
    for (let i = 0; i < 10; i++) {
      await api.post('/auth/login').send({ matricula: vitima.matricula, senha: 'errada' }).expect(401);
    }
    const bloqueado = await api.post('/auth/login').send({ matricula: vitima.matricula, senha: SENHA }).expect(429);
    assert.match(bloqueado.body.message, /Muitas tentativas/);
    await api.post('/auth/login').send({ matricula: colega.matricula, senha: SENHA }).expect(200);
  });
});

describe('token JWT', () => {
  const perfil = (token) => novaApi().get('/user/profile').set('Authorization', `Bearer ${token}`);

  test('recusa ausência de token, segredo público antigo, alg none, outro algoritmo e token expirado', async () => {
    const { id } = await criarUsuario();
    await novaApi().get('/user/profile').expect(401);
    await perfil(jwt.sign({ id }, 'sua_chave_secreta')).expect(401);
    await perfil(jwt.sign({ id }, null, { algorithm: 'none' })).expect(401);
    await perfil(jwt.sign({ id }, process.env.JWT_SECRET, { algorithm: 'HS512' })).expect(401);
    await perfil(jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: -1 })).expect(401);
    await perfil(jwt.sign({ id }, process.env.JWT_SECRET)).expect(200);
  });
});

describe('check-matricula', () => {
  test('mantém o formato usado pela tela de cadastro', async () => {
    const api = novaApi();
    const { matricula } = await criarUsuario();
    await api.get('/auth/check-matricula').query({ matricula }).expect(200, { exists: true, isOdonto: true });
    await api.get('/auth/check-matricula').query({ matricula: '000' }).expect(200, { exists: false, isOdonto: false });
    await api.get('/auth/check-matricula').expect(400);
    await api.get('/auth/check-matricula?matricula=1&matricula=2').expect(400);
  });
});

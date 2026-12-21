import { before, beforeEach, after, mock } from 'node:test';
import crypto from 'node:crypto';

// Os testes apagam dados: só rodam em um banco local cujo nome termina em "_test".
const url = process.env.TEST_DATABASE_URL || 'postgresql://postgres:postgres@localhost:55432/unilink_test';
const { hostname, pathname } = new URL(url);
if (!['localhost', '127.0.0.1'].includes(hostname) || !pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL deve apontar para um banco local com nome terminado em "_test"');
}

// Definidas antes de carregar a aplicação, para que um server/.env local não interfira.
Object.assign(process.env, {
  NODE_ENV: 'test',
  SUPABASE_CONNECTION_STRING: url,
  DATABASE_URL: url,
  DATABASE_SSL: 'disable',
  JWT_SECRET: crypto.randomBytes(32).toString('hex'),
  FRONTEND_URL: 'http://localhost:5173',
  CORS_ORIGINS: '',
  TRUST_PROXY: '0',
  SMTP_HOST: '',
});

const { default: supertest } = await import('supertest');
const { default: bcrypt } = await import('bcrypt');
const { default: jwt } = await import('jsonwebtoken');
export const { default: pool } = await import('../db.js');
const { createApp } = await import('../app.js');
const { migrate } = await import('../scripts/migrate.js');
const { mailer } = await import('../services/mailer.js');

export const SENHA = 'senha-de-teste';
const SENHA_HASH = await bcrypt.hash(SENHA, 4);

export const envio = mock.method(mailer, 'sendResetEmail', async () => null);

// Cada app tem os próprios contadores de limite de requisições
export const novaApi = () => supertest(createApp());

export function prepararBanco() {
  before(async () => {
    await pool.query('DROP SCHEMA IF EXISTS unilink CASCADE');
    mock.method(console, 'log', () => {});
    await migrate();
  });
  beforeEach(async () => {
    envio.mock.resetCalls();
    await pool.query('TRUNCATE unilink.usuario, unilink.procedimentos, unilink.inscricoes, unilink.password_resets RESTART IDENTITY CASCADE');
  });
  after(() => pool.end());
}

let sequencia = 0;

export async function criarUsuario(tipo = 'Voluntario', dados = {}) {
  const n = ++sequencia;
  const usuario = {
    matricula: `9${String(n).padStart(7, '0')}`,
    nome: `Pessoa ${n}`,
    email: `pessoa${n}@example.com`,
    telefone: '(85) 90000-0000',
    ...dados,
  };
  const { rows: [{ id_usuario }] } = await pool.query(
    `INSERT INTO unilink.usuario (nome, matricula, curso, email, telefone, semestre, senha, tipo_usuario)
     VALUES ($1, $2, 'Odontologia', $3, $4, 5, $5, $6) RETURNING id_usuario`,
    [usuario.nome, usuario.matricula, usuario.email, usuario.telefone, SENHA_HASH, tipo]
  );
  const token = jwt.sign({ id: id_usuario, tipo_usuario: tipo }, process.env.JWT_SECRET, { expiresIn: '1h' });
  return { ...usuario, id: id_usuario, auth: { Authorization: `Bearer ${token}` } };
}

export const solicitacao = (dados = {}) => ({
  titulo: 'Exame Periodontal',
  descricao: '',
  requisitos: '',
  observacoes: '',
  data: '2030-05-20',
  horario: '10:30',
  duracao: '45 minutos',
  local: 'Clínica Odontológica - Bloco A',
  equipamentos: ['Espelho bucal'],
  ...dados,
});

export async function criarProcedimento(api, estudante, dados) {
  const res = await api.post('/procedimentos').set(estudante.auth).send(solicitacao(dados));
  if (res.status !== 201) throw new Error(`Falha ao criar procedimento: ${res.status} ${res.text}`);
  return res.body;
}

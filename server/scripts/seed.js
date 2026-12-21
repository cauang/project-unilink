// Popula um banco LOCAL com dados fictícios de demonstração. Pode ser executado mais de uma vez.
import bcrypt from 'bcrypt';
import pool from '../db.js';
import { config } from '../config.js';

const SENHA_DEMO = 'unilink123';

const USUARIOS = [
  { matricula: '20250001', nome: 'Maria Silva', curso: 'Odontologia', semestre: 6, tipo: 'Estudante', email: 'maria.silva@example.com' },
  { matricula: '20250002', nome: 'João Santos', curso: 'Odontologia', semestre: 5, tipo: 'Estudante', email: 'joao.santos@example.com' },
  { matricula: '20259999', nome: 'Voluntário Demo', curso: 'Ciência da Computação', semestre: 7, tipo: 'Voluntario', email: 'voluntario.demo@example.com' },
];

// `dias` é relativo à data de execução, para sempre haver procedimentos futuros e passados
const PROCEDIMENTOS = [
  { titulo: 'Limpeza e Profilaxia', descricao: 'Procedimento de higiene bucal', dias: 7, horario: '14:00', duracao: '60 minutos', local: 'Clínica Odontológica - Bloco A', status: 'agendado', estudante: '20250001', inscricao: 'confirmado' },
  { titulo: 'Exame Periodontal', descricao: 'Avaliação periodontal', dias: 9, horario: '10:00', duracao: '60 minutos', local: 'Clínica Odontológica - Bloco B', status: 'disponivel', estudante: '20250002' },
  { titulo: 'Aplicação de Flúor', descricao: 'Aplicação tópica de flúor', dias: 11, horario: '15:30', duracao: '45 minutos', local: 'Clínica Odontológica - Bloco A', status: 'disponivel', estudante: '20250001' },
  { titulo: 'Exame Clínico', descricao: 'Avaliação clínica de rotina', dias: -30, horario: '11:00', duracao: '60 minutos', local: 'Clínica Odontológica - Bloco B', status: 'concluido', estudante: '20250002', inscricao: 'concluido' },
];

async function seed() {
  const senha = await bcrypt.hash(SENHA_DEMO, 10);
  for (const u of USUARIOS) {
    await pool.query(
      `INSERT INTO unilink.usuario (nome, matricula, curso, email, telefone, semestre, senha, tipo_usuario, biografia, horas_complementares, avaliacao)
       VALUES ($1, $2, $3, $4, '(85) 90000-0000', $5, $6, $7, 'Conta de demonstração', 0, 0)
       ON CONFLICT (matricula) DO NOTHING`,
      [u.nome, u.matricula, u.curso, u.email, u.semestre, senha, u.tipo]
    );
  }

  const { rows: [{ total }] } = await pool.query('SELECT count(*)::int AS total FROM unilink.procedimentos');
  if (total > 0) {
    console.log('O banco já tem procedimentos; nenhum foi criado.');
    return;
  }

  const idPorMatricula = '(SELECT id_usuario FROM unilink.usuario WHERE matricula = $1)';
  for (const p of PROCEDIMENTOS) {
    const { rows: [{ id }] } = await pool.query(
      `INSERT INTO unilink.procedimentos (titulo, descricao, data, horario, duracao, local, status, estudante_id)
       VALUES ($2, $3, CURRENT_DATE + $4::int, $5, $6, $7, $8, ${idPorMatricula}) RETURNING id`,
      [p.estudante, p.titulo, p.descricao, p.dias, p.horario, p.duracao, p.local, p.status]
    );
    if (p.inscricao) {
      await pool.query(
        `INSERT INTO unilink.inscricoes (procedimento_id, voluntario_id, status) VALUES ($2, ${idPorMatricula}, $3)`,
        ['20259999', id, p.inscricao]
      );
    }
  }
}

try {
  // A senha de demonstração é pública: estas contas nunca podem existir no banco de produção.
  if (config.isProduction || !config.db.isLocal) {
    throw new Error('o seed só pode ser executado em um banco local');
  }
  await seed();
  console.log(`Seed aplicado. Entre com a matrícula 20250001 (estudante) ou 20259999 (voluntário) e a senha ${SENHA_DEMO}.`);
} catch (err) {
  console.error('Falha no seed:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}

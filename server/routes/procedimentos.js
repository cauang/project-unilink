import express from 'express';
import pool, { withTransaction } from '../db.js';
import { authMiddleware, requireTipo } from '../middleware/auth.js';
import { isErroDeDado, isTexto, isTextoOpcional, parseId } from '../utils/validation.js';

const router = express.Router();

// Interrompe a transação e define a resposta enviada ao cliente
class RegraDeNegocioError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Bloqueia o procedimento até o fim da transação. Toda operação que muda o status começa por aqui,
// o que impede duas inscrições simultâneas e mantém a ordem dos bloqueios.
async function bloquearProcedimento(client, id) {
  const { rows } = await client.query(
    'SELECT status, estudante_id FROM unilink.procedimentos WHERE id = $1 FOR UPDATE',
    [id]
  );
  if (rows.length === 0) throw new RegraDeNegocioError(404, 'Procedimento não encontrado');
  return rows[0];
}

const isDono = (procedimento, userId) => String(procedimento.estudante_id) === String(userId);

// Executa uma ação sobre o procedimento informado em `procedimentoId`, dentro de uma transação
const acaoEmProcedimento = (acao, { sucesso, erro }) => async (req, res) => {
  const procedimentoId = parseId(req.body?.procedimentoId);
  if (!procedimentoId) return res.status(400).json({ message: 'Procedimento inválido' });

  try {
    await withTransaction((client) => acao(client, procedimentoId, req.userId));
    res.json({ message: sucesso });
  } catch (err) {
    if (err instanceof RegraDeNegocioError) return res.status(err.status).json({ message: err.message });
    console.error(`${erro}:`, err);
    res.status(500).json({ message: erro });
  }
};

// Buscar procedimentos agendados do voluntário
router.get('/meus-agendados', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        p.*,
        u.nome as estudante_nome,
        u.email as estudante_email,
        u.telefone as estudante_telefone,
        u.semestre as estudante_semestre
       FROM unilink.procedimentos p
       JOIN unilink.inscricoes i ON p.id = i.procedimento_id
       JOIN unilink.usuario u ON p.estudante_id = u.id_usuario
       WHERE i.voluntario_id = $1 AND i.status = 'confirmado'
       ORDER BY p.data DESC`,
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Erro ao buscar procedimentos agendados:', err);
    res.status(500).json({ message: 'Erro ao buscar procedimentos' });
  }
});

// Buscar procedimentos disponíveis (exclui os que o voluntário já se inscreveu).
// O contato do estudante só é liberado depois da inscrição, por isso vai como null.
router.get('/disponiveis', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        p.*,
        u.nome as estudante_nome,
        NULL as estudante_email,
        NULL as estudante_telefone,
        u.semestre as estudante_semestre
       FROM unilink.procedimentos p
       JOIN unilink.usuario u ON p.estudante_id = u.id_usuario
       WHERE p.status = 'disponivel'
       AND NOT EXISTS (
         SELECT 1 FROM unilink.inscricoes i 
         WHERE i.procedimento_id = p.id 
         AND i.voluntario_id = $1
       )
       ORDER BY p.data ASC`,
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Erro ao buscar procedimentos disponíveis:', err);
    res.status(500).json({ message: 'Erro ao buscar procedimentos' });
  }
});

// Buscar histórico de procedimentos (concluídos/cancelados) do voluntário
router.get('/historico', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        p.*,
        i.status as inscricao_status,
        i.created_at as inscricao_data
       FROM unilink.procedimentos p
       JOIN unilink.inscricoes i ON p.id = i.procedimento_id
       WHERE i.voluntario_id = $1 
       AND i.status IN ('concluido', 'cancelado')
       ORDER BY i.created_at DESC`,
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Erro ao buscar histórico:', err);
    res.status(500).json({ message: 'Erro ao buscar histórico' });
  }
});

// Buscar procedimentos criados pelo estudante logado
router.get('/meus-procedimentos', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT 
        p.*,
        u.nome as estudante_nome,
        u.email as estudante_email,
        u.telefone as estudante_telefone,
        u.semestre as estudante_semestre,
        (SELECT count(*)::int FROM unilink.inscricoes i
         WHERE i.procedimento_id = p.id
         AND i.status IN ('confirmado', 'concluido')) as voluntarios_count
       FROM unilink.procedimentos p
       JOIN unilink.usuario u ON p.estudante_id = u.id_usuario
       WHERE p.estudante_id = $1
       ORDER BY p.data DESC`,
      [req.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error('Erro ao buscar meus procedimentos:', err);
    res.status(500).json({ message: 'Erro ao buscar meus procedimentos' });
  }
});

const DADOS_PESSOAIS = [
  'estudante_email', 'estudante_telefone', 'estudante_matricula',
  'voluntario_id', 'voluntario_nome', 'voluntario_email', 'voluntario_telefone', 'voluntario_matricula',
];

// Buscar detalhes de um procedimento específico.
// Dados de contato só são visíveis para o estudante responsável e para o voluntário inscrito.
router.get('/:id', authMiddleware, async (req, res) => {
  const id = parseId(req.params.id);
  if (!id) return res.status(404).json({ message: 'Procedimento não encontrado' });

  try {
    const result = await pool.query(
      `SELECT 
        p.*,
        u.nome as estudante_nome,
        u.email as estudante_email,
        u.telefone as estudante_telefone,
        u.semestre as estudante_semestre,
        u.matricula as estudante_matricula,
        i.status as inscricao_status,
        v.id_usuario as voluntario_id,
        v.nome as voluntario_nome,
        v.email as voluntario_email,
        v.telefone as voluntario_telefone,
        v.matricula as voluntario_matricula,
        EXISTS (
          SELECT 1 FROM unilink.inscricoes mi
          WHERE mi.procedimento_id = p.id
          AND mi.voluntario_id = $2
          AND mi.status IN ('confirmado', 'concluido')
        ) as participa
       FROM unilink.procedimentos p
       JOIN unilink.usuario u ON p.estudante_id = u.id_usuario
       LEFT JOIN unilink.inscricoes i ON p.id = i.procedimento_id AND i.status = 'confirmado'
       LEFT JOIN unilink.usuario v ON i.voluntario_id = v.id_usuario
       WHERE p.id = $1`,
      [id, req.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Procedimento não encontrado' });
    }

    const { participa, ...procedimento } = result.rows[0];
    if (!participa && !isDono(procedimento, req.userId)) {
      for (const campo of DADOS_PESSOAIS) procedimento[campo] = null;
    }

    res.json(procedimento);
  } catch (err) {
    console.error('Erro ao buscar procedimento:', err);
    res.status(500).json({ message: 'Erro ao buscar procedimento' });
  }
});

// Inscrever-se em um procedimento (transação)
router.post(
  '/inscrever',
  authMiddleware,
  requireTipo('Voluntario', 'Apenas voluntários podem se inscrever em procedimentos'),
  acaoEmProcedimento(async (client, procedimentoId, userId) => {
    const procedimento = await bloquearProcedimento(client, procedimentoId);

    const inscrito = await client.query(
      'SELECT 1 FROM unilink.inscricoes WHERE procedimento_id = $1 AND voluntario_id = $2',
      [procedimentoId, userId]
    );
    if (inscrito.rows.length > 0) {
      throw new RegraDeNegocioError(400, 'Você já está inscrito neste procedimento');
    }
    if (procedimento.status !== 'disponivel') {
      throw new RegraDeNegocioError(400, 'Este procedimento não está mais disponível');
    }

    await client.query(
      `INSERT INTO unilink.inscricoes (procedimento_id, voluntario_id, status) VALUES ($1, $2, 'confirmado')`,
      [procedimentoId, userId]
    );
    await client.query(`UPDATE unilink.procedimentos SET status = 'agendado' WHERE id = $1`, [procedimentoId]);
  }, { sucesso: 'Inscrição realizada com sucesso', erro: 'Erro ao realizar inscrição' })
);

// Cancelar inscrição em um procedimento (transação)
router.post(
  '/cancelar',
  authMiddleware,
  acaoEmProcedimento(async (client, procedimentoId, userId) => {
    await bloquearProcedimento(client, procedimentoId);

    const inscricao = await client.query(
      `UPDATE unilink.inscricoes SET status = 'cancelado'
       WHERE procedimento_id = $1 AND voluntario_id = $2 AND status = 'confirmado'`,
      [procedimentoId, userId]
    );
    if (inscricao.rowCount === 0) {
      throw new RegraDeNegocioError(400, 'Você não está inscrito neste procedimento');
    }

    // Só reabre a vaga se o procedimento ainda estava agendado
    await client.query(
      `UPDATE unilink.procedimentos SET status = 'disponivel' WHERE id = $1 AND status = 'agendado'`,
      [procedimentoId]
    );
  }, { sucesso: 'Inscrição cancelada com sucesso', erro: 'Erro ao cancelar inscrição' })
);

// Cancelar a própria solicitação, junto com a inscrição de quem já tinha se oferecido (transação)
router.post(
  '/cancelar-solicitacao',
  authMiddleware,
  acaoEmProcedimento(async (client, procedimentoId, userId) => {
    const procedimento = await bloquearProcedimento(client, procedimentoId);

    if (!isDono(procedimento, userId)) {
      throw new RegraDeNegocioError(403, 'Você só pode cancelar as suas próprias solicitações');
    }
    if (!['disponivel', 'agendado'].includes(procedimento.status)) {
      throw new RegraDeNegocioError(400, 'Esta solicitação não pode mais ser cancelada');
    }

    await client.query(
      `UPDATE unilink.inscricoes SET status = 'cancelado' WHERE procedimento_id = $1 AND status = 'confirmado'`,
      [procedimentoId]
    );
    await client.query(`UPDATE unilink.procedimentos SET status = 'cancelado' WHERE id = $1`, [procedimentoId]);
  }, { sucesso: 'Solicitação cancelada com sucesso', erro: 'Erro ao cancelar solicitação' })
);

// Criar um novo procedimento (solicitação) pelo estudante logado
router.post(
  '/',
  authMiddleware,
  requireTipo('Estudante', 'Apenas estudantes podem solicitar procedimentos'),
  async (req, res) => {
    const {
      titulo,
      descricao,
      requisitos,
      observacoes,
      data,
      horario,
      duracao,
      local,
      equipamentos = [],
    } = req.body ?? {};

    if (![titulo, data, horario, duracao, local].every(isTexto)) {
      return res.status(400).json({ message: 'Preencha os campos obrigatórios (Tipo, Data, Horário, Duração, Local)' });
    }
    const formatoValido =
      /^\d{4}-\d{2}-\d{2}$/.test(data) &&
      /^\d{2}:\d{2}(:\d{2})?$/.test(horario) &&
      [descricao, requisitos, observacoes].every(isTextoOpcional) &&
      Array.isArray(equipamentos) &&
      equipamentos.every(isTexto);
    if (!formatoValido) return res.status(400).json({ message: 'Formato de dado inválido' });

    try {
      const result = await pool.query(
        `INSERT INTO unilink.procedimentos (titulo, descricao, requisitos, observacoes, data, horario, duracao, local, equipamentos, status, estudante_id, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,'disponivel',$10,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)
         RETURNING *`,
        [titulo, descricao, requisitos, observacoes, data, horario, duracao, local, JSON.stringify(equipamentos), req.userId]
      );

      res.status(201).json(result.rows[0]);
    } catch (err) {
      if (isErroDeDado(err)) return res.status(400).json({ message: 'Formato de dado inválido' });
      console.error('Erro ao criar procedimento:', err);
      res.status(500).json({ message: 'Erro ao criar procedimento' });
    }
  }
);

export default router;

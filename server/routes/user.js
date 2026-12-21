import express from 'express';
import pool from '../db.js';
import { authMiddleware } from '../middleware/auth.js';
import { emailEmUsoPorOutro, resolveTipoUsuario } from '../repositories/users.js';
import { isEmail, isErroDeDado, isTexto, isTextoOpcional } from '../utils/validation.js';

const router = express.Router();

const CAMPOS_PERFIL =
  'id_usuario, matricula, nome, curso, email, telefone, semestre, biografia, horas_complementares, avaliacao, tipo_usuario';

router.get('/profile', authMiddleware, async (req, res) => {
  try {
    const { rows: [user] } = await pool.query(
      `SELECT ${CAMPOS_PERFIL} FROM unilink.usuario WHERE id_usuario = $1`,
      [req.userId]
    );
    if (!user) return res.status(404).json({ message: 'Usuário não encontrado' });

    res.json({ ...user, tipo_usuario: await resolveTipoUsuario(user) });
  } catch (err) {
    console.error('Erro ao buscar perfil:', err);
    res.status(500).json({ message: 'Erro interno do servidor' });
  }
});

router.put('/profile', authMiddleware, async (req, res) => {
  const { nome, email, telefone, curso, semestre, biografia } = req.body ?? {};

  if (!isTexto(nome) || !isTexto(email)) {
    return res.status(400).json({ message: 'Nome e E-mail são obrigatórios.' });
  }
  if (!isEmail(email)) return res.status(400).json({ message: 'E-mail inválido.' });
  if (![telefone, curso, biografia].every(isTextoOpcional)) {
    return res.status(400).json({ message: 'Formato de dado inválido' });
  }

  try {
    if (await emailEmUsoPorOutro(email, req.userId)) {
      return res.status(409).json({ message: 'O endereço de e-mail já está em uso.' });
    }

    const { rows: [user] } = await pool.query(
      `UPDATE unilink.usuario
       SET nome = $1, email = $2, telefone = $3, curso = $4, semestre = $5, biografia = $6
       WHERE id_usuario = $7
       RETURNING ${CAMPOS_PERFIL}`,
      // O formulário envia semestre vazio quando ele não foi preenchido
      [nome, email, telefone, curso, semestre === '' ? null : semestre, biografia, req.userId]
    );
    if (!user) return res.status(404).json({ message: 'Usuário não encontrado para atualização.' });

    res.json({ ...user, tipo_usuario: await resolveTipoUsuario(user) });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ message: 'O endereço de e-mail já está em uso.' });
    if (isErroDeDado(err)) return res.status(400).json({ message: 'Formato de dado inválido' });
    console.error('Erro ao atualizar perfil:', err.message);
    res.status(500).json({ message: 'Erro interno do servidor' });
  }
});

export default router;

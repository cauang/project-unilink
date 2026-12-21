import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import pool from '../db.js';
import { config } from '../config.js';
import { mailer } from '../services/mailer.js';
import {
  existsUserByMatriculaOrEmail,
  createUser,
  findByMatricula,
  findByEmail,
  resolveTipoUsuario
} from '../repositories/users.js';
import {
  createPasswordReset,
  findPasswordResetByToken,
  isExpirado,
  redefinirSenha
} from '../repositories/passwordResets.js';
import { erroDeSenha, isEmailInstitucional, isErroDeDado, isTexto, isTextoOpcional } from '../utils/validation.js';

const router = express.Router();

const RESET_VALIDADE_MS = 60 * 60 * 1000; // 1h
const MENSAGEM_RESET = 'Se o e-mail existir, você receberá instruções para resetar a senha.';

// Comparado quando a matrícula não existe, para que o tempo de resposta não revele isso.
const HASH_FICTICIO = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);

// check-matricula
router.get('/check-matricula', async (req, res) => {
  const { matricula } = req.query;
  if (!isTexto(matricula)) {
    return res.status(400).json({ message: 'Matrícula é obrigatória' });
  }

  try {
    const user = await findByMatricula(matricula);
    res.json({ exists: Boolean(user), isOdonto: user?.curso === 'Odontologia' });
  } catch (err) {
    console.error('Erro ao verificar matrícula:', err);
    res.status(500).json({ message: 'Erro ao verificar matrícula' });
  }
});

// register
router.post('/register', async (req, res) => {
  const { nome, curso, matricula, email, telefone, senha, semestre, biografia } = req.body ?? {};
  if (![nome, curso, matricula, email, senha].every(isTexto) || !semestre) {
    return res.status(400).json({ message: 'Preencha todos os campos obrigatórios' });
  }
  if (!isEmailInstitucional(email)) {
    return res.status(400).json({ message: 'Use seu email institucional (@edu.unifor.br)' });
  }
  const senhaInvalida = erroDeSenha(senha);
  if (senhaInvalida) return res.status(400).json({ message: senhaInvalida });
  if (![telefone, biografia].every(isTextoOpcional)) {
    return res.status(400).json({ message: 'Formato de dado inválido' });
  }

  try {
    const exists = await existsUserByMatriculaOrEmail(matricula, email);
    if (exists) return res.status(409).json({ message: 'Matrícula ou e-mail já cadastrado' });

    const hash = await bcrypt.hash(senha, 10);
    // O tipo é sempre definido pelo servidor; um `tipo_usuario` enviado pelo cliente é ignorado.
    const inserted = await createUser({ nome, curso, matricula, email, telefone, senha: hash, semestre, tipo_usuario: 'Voluntario', biografia });
    return res.status(201).json({ message: 'Usuário cadastrado com sucesso', id_usuario: inserted.id_usuario });
  } catch (err) {
    // Chave única (cadastros simultâneos com a mesma matrícula ou e-mail)
    if (err.code === '23505') return res.status(409).json({ message: 'Matrícula ou e-mail já cadastrado' });
    if (isErroDeDado(err)) return res.status(400).json({ message: 'Formato de dado inválido' });
    console.error('Erro no register:', err.message);
    return res.status(500).json({ message: 'Erro ao cadastrar usuário' });
  }
});

// login
router.post('/login', async (req, res) => {
  const { matricula, senha } = req.body ?? {};
  if (!isTexto(matricula) || !isTexto(senha)) {
    return res.status(400).json({ message: 'Matrícula e senha são obrigatórias' });
  }

  try {
    const user = await findByMatricula(matricula);
    const senhaCorreta = await bcrypt.compare(senha, user?.senha ?? HASH_FICTICIO);
    if (!user || !senhaCorreta) return res.status(401).json({ message: 'Matrícula ou senha incorreta' });

    const tipo = await resolveTipoUsuario(user);
    const token = jwt.sign({
      id: user.id_usuario,
      matricula: user.matricula,
      nome: user.nome,
      curso: user.curso,
      email: user.email,
      tipo_usuario: tipo
    }, config.jwt.secret, { algorithm: config.jwt.algorithm, expiresIn: config.jwt.expiresIn });

    // Remove a senha antes de enviar os dados do usuário
    delete user.senha;

    // Atualiza o campo ultimo_login no banco no formato brasileiro (DD/MM/YYYY HH24:MI:SS)
    try {
      await pool.query("UPDATE unilink.usuario SET ultimo_login = to_char(NOW(), 'DD/MM/YYYY HH24:MI:SS') WHERE id_usuario = $1", [user.id_usuario]);
    } catch (err) {
      // Não interrompe o login se falhar ao gravar o timestamp
      console.error('Erro ao atualizar ultimo_login:', err.message);
    }

    res.json({
      token,
      user: {
        ...user,
        tipo_usuario: tipo
      }
    });
  } catch (err) {
    console.error('Erro no login:', err);
    res.status(500).json({ message: 'Erro interno do servidor' });
  }
});

async function enviarLinkDeRedefinicao(email) {
  const user = await findByEmail(email);
  if (!user) return;

  const token = crypto.randomBytes(32).toString('hex');
  await createPasswordReset(user.id_usuario, token, new Date(Date.now() + RESET_VALIDADE_MS));
  await mailer.sendResetEmail(user.email, `${config.frontendUrl}/reset-password?token=${token}`);
}

// forgot-password
router.post('/forgot-password', (req, res) => {
  const { email } = req.body ?? {};
  if (!isTexto(email)) return res.status(400).json({ message: 'Email é obrigatório' });

  // Responde sem esperar o envio: nem o tempo de resposta nem uma falha de SMTP
  // devem revelar se o e-mail está cadastrado.
  res.json({ message: MENSAGEM_RESET });
  enviarLinkDeRedefinicao(email).catch((err) => console.error('Erro em forgot-password:', err.message));
});

// validate-reset
router.get('/validate-reset', async (req, res) => {
  const { token } = req.query;
  if (!isTexto(token)) return res.status(400).json({ message: 'Token é obrigatório' });
  try {
    const reset = await findPasswordResetByToken(token);
    if (!reset) return res.status(404).json({ message: 'Token inválido' });
    if (isExpirado(reset)) return res.status(410).json({ message: 'Token expirado' });
    return res.json({ ok: true, user_id: reset.user_id });
  } catch (err) {
    console.error('Erro validate-reset:', err);
    return res.status(500).json({ message: 'Erro interno' });
  }
});

// reset-password
router.post('/reset-password', async (req, res) => {
  const { token, senha } = req.body ?? {};
  if (!isTexto(token) || !isTexto(senha)) return res.status(400).json({ message: 'Token e senha são obrigatórios' });
  const senhaInvalida = erroDeSenha(senha);
  if (senhaInvalida) return res.status(400).json({ message: senhaInvalida });

  try {
    const resultado = await redefinirSenha(token, await bcrypt.hash(senha, 10));
    if (resultado === 'invalido') return res.status(404).json({ message: 'Token inválido' });
    if (resultado === 'expirado') return res.status(410).json({ message: 'Token expirado' });
    return res.json({ message: 'Senha redefinida com sucesso' });
  } catch (err) {
    console.error('Erro reset-password:', err);
    return res.status(500).json({ message: 'Erro interno' });
  }
});

export default router;

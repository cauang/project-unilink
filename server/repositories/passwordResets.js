import crypto from 'crypto';
import pool, { withTransaction } from '../db.js';

// O banco guarda apenas o hash do token: quem ler a tabela não consegue usar os links.
// O token tem 256 bits aleatórios, então SHA-256 sem salt é suficiente.
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

export async function createPasswordReset(userId, token, expiresAt) {
  await pool.query('DELETE FROM unilink.password_resets WHERE user_id = $1 AND expires_at < now()', [userId]);
  await pool.query(
    'INSERT INTO unilink.password_resets (user_id, token, expires_at) VALUES ($1, $2, $3)',
    [userId, hashToken(token), expiresAt]
  );
}

export async function findPasswordResetByToken(token, db = pool) {
  const lock = db === pool ? '' : 'FOR UPDATE';
  const res = await db.query(
    `SELECT id, user_id, expires_at FROM unilink.password_resets WHERE token = $1 ${lock}`,
    [hashToken(token)]
  );
  return res.rows[0];
}

export const isExpirado = (reset) => new Date(reset.expires_at) < new Date();

// Troca a senha e consome o token na mesma transação, para que ele só possa ser usado uma vez.
// Devolve 'ok', 'invalido' ou 'expirado'.
export async function redefinirSenha(token, senhaHash) {
  return withTransaction(async (client) => {
    const reset = await findPasswordResetByToken(token, client);
    if (!reset) return 'invalido';
    if (isExpirado(reset)) return 'expirado';

    await client.query('UPDATE unilink.usuario SET senha = $1 WHERE id_usuario = $2', [senhaHash, reset.user_id]);
    await client.query('DELETE FROM unilink.password_resets WHERE user_id = $1', [reset.user_id]);
    return 'ok';
  });
}

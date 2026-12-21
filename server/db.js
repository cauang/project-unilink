import pg from 'pg';
import { config } from './config.js';

const pool = new pg.Pool({
  connectionString: config.db.connectionString,
  ssl: config.db.ssl,
});

pool.on('error', (err) => {
  console.error('Erro inesperado na pool do banco de dados:', err.message);
});

// Executa `fn` em uma única conexão. BEGIN/COMMIT via pool.query() não funcionam como
// transação, porque cada chamada pode usar uma conexão diferente da pool.
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export default pool;

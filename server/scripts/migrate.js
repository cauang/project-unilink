// Aplica, em ordem, as migrations que ainda não foram executadas no banco configurado.
import fs from 'fs/promises';
import { fileURLToPath } from 'url';
import pool, { withTransaction } from '../db.js';

const DIRETORIO = new URL('../migrations/', import.meta.url);

export async function migrate() {
  await pool.query(`
    CREATE SCHEMA IF NOT EXISTS unilink;
    CREATE TABLE IF NOT EXISTS unilink.schema_migrations (
      nome TEXT PRIMARY KEY,
      aplicada_em TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const { rows } = await pool.query('SELECT nome FROM unilink.schema_migrations');
  const aplicadas = new Set(rows.map((r) => r.nome));
  const pendentes = (await fs.readdir(DIRETORIO)).filter((f) => f.endsWith('.sql') && !aplicadas.has(f)).sort();

  for (const nome of pendentes) {
    const sql = await fs.readFile(new URL(nome, DIRETORIO), 'utf8');
    await withTransaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO unilink.schema_migrations (nome) VALUES ($1)', [nome]);
    });
    console.log(`Migration aplicada: ${nome}`);
  }
  if (pendentes.length === 0) console.log('Nenhuma migration pendente.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await migrate();
  } catch (err) {
    console.error('Falha ao aplicar as migrations:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

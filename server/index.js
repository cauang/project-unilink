import { config } from './config.js';
import { createApp } from './app.js';
import pool from './db.js';
import { verificarSmtp } from './services/mailer.js';

config.avisos.forEach((aviso) => console.warn('Aviso de configuração:', aviso));

const server = createApp().listen(config.port, config.host, () => {
  console.log(`Servidor rodando em http://${config.host}:${config.port}`);
});

pool.query('SELECT 1')
  .then(() => console.log('Conexão com o banco estabelecida com sucesso!'))
  .catch((err) => console.error('Erro ao conectar ao banco:', err.message));

verificarSmtp();

// Encerra as conexões abertas quando o contêiner é parado
for (const sinal of ['SIGTERM', 'SIGINT']) {
  process.once(sinal, () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
    server.closeIdleConnections();
  });
}

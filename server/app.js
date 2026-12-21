import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import { aplicarLimites } from './middleware/rateLimit.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/user.js';
import procedimentosRoutes from './routes/procedimentos.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);

  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '100kb' }));
  aplicarLimites(app);

  app.use('/auth', authRoutes);
  app.use('/user', userRoutes);
  app.use('/procedimentos', procedimentosRoutes);

  // health check
  app.get('/', (req, res) => res.json({ ok: true }));

  app.use((req, res) => res.status(404).json({ message: 'Rota não encontrada' }));

  // O Express só reconhece o tratador de erros se ele declarar os quatro parâmetros.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    // Erros de leitura do corpo carregam o conteúdo enviado (inclusive senhas):
    // não devem ir para a resposta nem para o log.
    if (err.type === 'entity.parse.failed') {
      return res.status(400).json({ message: 'JSON inválido no corpo da requisição' });
    }
    if (err.type === 'entity.too.large') {
      return res.status(413).json({ message: 'Requisição muito grande' });
    }
    if (err.expose && err.status >= 400 && err.status < 500) {
      return res.status(err.status).json({ message: 'Requisição inválida' });
    }

    console.error('Erro não tratado:', err.stack || err);
    res.status(500).json({ message: 'Erro interno do servidor' });
  });

  return app;
}

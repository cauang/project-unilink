import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const MINUTO = 60 * 1000;

const criarLimite = (opcoes) =>
  rateLimit({
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { message: 'Muitas tentativas. Aguarde alguns minutos e tente novamente.' },
    ...opcoes,
  });

const ipComCampo = (campo) => (req) =>
  `${ipKeyGenerator(req.ip)}|${String(req.body?.[campo] ?? '').toLowerCase().slice(0, 254)}`;

// Os limites por IP são folgados porque a rede da universidade sai por poucos IPs;
// a proteção mais rígida combina IP com a matrícula ou o e-mail informado.
export function aplicarLimites(app) {
  app.use(
    '/auth/login',
    criarLimite({ windowMs: 15 * MINUTO, limit: 200, skipSuccessfulRequests: true }),
    criarLimite({ windowMs: 15 * MINUTO, limit: 10, skipSuccessfulRequests: true, keyGenerator: ipComCampo('matricula') }),
  );
  app.use('/auth/register', criarLimite({ windowMs: 60 * MINUTO, limit: 30 }));
  // Consultado a cada tecla digitada no formulário de cadastro.
  app.use('/auth/check-matricula', criarLimite({ windowMs: MINUTO, limit: 60 }));
  app.use(
    '/auth/forgot-password',
    criarLimite({ windowMs: 15 * MINUTO, limit: 30 }),
    criarLimite({ windowMs: 15 * MINUTO, limit: 5, keyGenerator: ipComCampo('email') }),
  );
  app.use(['/auth/validate-reset', '/auth/reset-password'], criarLimite({ windowMs: 15 * MINUTO, limit: 30 }));
}

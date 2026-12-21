import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import dotenv from 'dotenv';

// Carrega o .env da pasta /server. Variáveis já definidas no ambiente têm prioridade.
dotenv.config({ path: join(dirname(fileURLToPath(import.meta.url)), '.env') });

// 'db' é o nome do serviço no docker-compose.yml
const HOSTS_LOCAIS = ['localhost', '127.0.0.1', '[::1]', 'db'];
const ORIGENS_PADRAO = ['http://localhost:5173', 'https://unilinkce.vercel.app'];
// Valor que já esteve fixo no código-fonte: é público e, portanto, não serve como segredo.
const SEGREDO_PUBLICO = 'sua_chave_secreta';

const semBarraFinal = (url) => url.trim().replace(/\/+$/, '');

function inteiro(env, nome, padrao) {
  if (env[nome] === undefined || env[nome] === '') return padrao;
  const valor = Number(env[nome]);
  if (!Number.isInteger(valor) || valor < 0) {
    throw new Error(`${nome} deve ser um número inteiro maior ou igual a zero`);
  }
  return valor;
}

function hostDoBanco(connectionString) {
  try {
    return new URL(connectionString).hostname;
  } catch {
    throw new Error('A string de conexão do banco é inválida. Use postgresql://usuario:senha@host:5432/banco');
  }
}

// 'disable' (sem TLS), 'no-verify' (TLS sem validar o certificado) ou 'verify'.
function sslDoBanco(modo) {
  if (modo === 'disable') return false;
  if (modo === 'no-verify') return { rejectUnauthorized: false };
  if (modo === 'verify') return { rejectUnauthorized: true };
  throw new Error("DATABASE_SSL deve ser 'disable', 'no-verify' ou 'verify'");
}

export function loadConfig(env = process.env) {
  const jwtSecret = env.JWT_SECRET;
  if (!jwtSecret || jwtSecret === SEGREDO_PUBLICO) {
    throw new Error('JWT_SECRET não definido ou inseguro. Gere um valor com: openssl rand -hex 32');
  }

  const connectionString = env.SUPABASE_CONNECTION_STRING || env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('Defina SUPABASE_CONNECTION_STRING ou DATABASE_URL com a conexão do PostgreSQL');
  }

  const isProduction = env.NODE_ENV === 'production';
  const dbHost = hostDoBanco(connectionString);
  const dbLocal = HOSTS_LOCAIS.includes(dbHost);
  const frontendUrl = semBarraFinal(env.FRONTEND_URL || 'http://localhost:5173');
  const corsOrigins = env.CORS_ORIGINS
    ? env.CORS_ORIGINS.split(',').map(semBarraFinal).filter(Boolean)
    : [...new Set([frontendUrl, ...ORIGENS_PADRAO])];

  const avisos = [];
  if (jwtSecret.length < 32) avisos.push('JWT_SECRET tem menos de 32 caracteres; troque por um valor mais longo.');
  if (isProduction && !env.FRONTEND_URL) avisos.push('FRONTEND_URL não definida: os links de redefinição de senha apontarão para localhost.');
  if (isProduction && !env.SMTP_HOST) avisos.push('SMTP_HOST não definido: e-mails de redefinição de senha não serão enviados.');

  return {
    isProduction,
    avisos,
    port: inteiro(env, 'PORT', 8080),
    host: env.HOST || '0.0.0.0',
    frontendUrl,
    corsOrigins,
    // Quantidade de proxies confiáveis à frente da API. Necessário para obter o IP real do cliente.
    trustProxy: inteiro(env, 'TRUST_PROXY', isProduction ? 1 : 0),
    jwt: { secret: jwtSecret, algorithm: 'HS256', expiresIn: '24h' },
    db: {
      connectionString,
      isLocal: dbLocal,
      ssl: sslDoBanco(env.DATABASE_SSL || (dbLocal ? 'disable' : 'no-verify')),
    },
    smtp: env.SMTP_HOST
      ? {
          host: env.SMTP_HOST,
          port: inteiro(env, 'SMTP_PORT', 587),
          secure: env.SMTP_SECURE === 'true',
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
          from: env.SMTP_FROM || env.SMTP_USER,
          timeout: inteiro(env, 'SMTP_TIMEOUT', 30000),
          rejectUnauthorized: env.SMTP_TLS_REJECT_UNAUTHORIZED !== 'false',
        }
      : null,
  };
}

export const config = loadConfig();

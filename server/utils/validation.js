const INT4_MAX = 2147483647;

export const SENHA_MIN = 6;
const SENHA_MAX_BYTES = 72; // limite do bcrypt: o que passa disso é ignorado no hash

export const isTexto = (valor) => typeof valor === 'string' && valor.trim() !== '';

export const isTextoOpcional = (valor) => valor === undefined || valor === null || typeof valor === 'string';

export const isEmail = (valor) =>
  typeof valor === 'string' && valor.length <= 254 && /^[^\s@<>"'(),;:\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(valor);

export const isEmailInstitucional = (valor) => isEmail(valor) && valor.toLowerCase().endsWith('@edu.unifor.br');

// Converte para id inteiro válido no PostgreSQL ou devolve null
export function parseId(valor) {
  if (!/^\d{1,10}$/.test(String(valor))) return null;
  const id = Number(valor);
  return id > 0 && id <= INT4_MAX ? id : null;
}

export function erroDeSenha(senha) {
  if (typeof senha !== 'string' || senha.length < SENHA_MIN) {
    return `A senha deve ter no mínimo ${SENHA_MIN} caracteres`;
  }
  if (Buffer.byteLength(senha) > SENHA_MAX_BYTES) return 'A senha é longa demais';
  return null;
}

// Códigos do PostgreSQL causados por dados inválidos do cliente (e não por falha do servidor):
// tipo inválido, texto longo demais, número ou data fora do intervalo, bytes inválidos.
const ERROS_DE_DADO = new Set(['22P02', '22001', '22003', '22007', '22008', '22021']);

export const isErroDeDado = (err) => ERROS_DE_DADO.has(err?.code);

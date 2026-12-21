import nodemailer from 'nodemailer';
import { config } from '../config.js';

const { smtp } = config;

const transporter = smtp
  ? nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: { user: smtp.user, pass: smtp.pass },
      connectionTimeout: smtp.timeout,
      tls: { rejectUnauthorized: smtp.rejectUnauthorized },
    })
  : null;

export async function verificarSmtp() {
  if (!transporter) return;
  try {
    await transporter.verify();
    console.log('SMTP verificado com sucesso');
  } catch (err) {
    console.warn('Falha ao verificar SMTP:', err.message);
  }
}

export const mailer = {
  async sendResetEmail(to, resetLink) {
    if (!transporter) {
      // O link dá acesso à conta, então só aparece no log em desenvolvimento.
      if (config.isProduction) console.error('SMTP não configurado: e-mail de redefinição não enviado');
      else console.log('Link de redefinição (SMTP não configurado):', resetLink);
      return null;
    }

    return transporter.sendMail({
      from: smtp.from,
      to,
      subject: 'Redefinição de senha - UniLink',
      html: `<p>Olá,</p><p>Clique no link abaixo para redefinir sua senha (válido por 1 hora):</p><p><a href="${resetLink}">${resetLink}</a></p>`,
    });
  },
};

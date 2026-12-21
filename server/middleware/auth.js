import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export const authMiddleware = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ message: 'Token não fornecido' });

  try {
    const decoded = jwt.verify(token, config.jwt.secret, { algorithms: [config.jwt.algorithm] });
    req.userId = decoded.id;
    req.userTipo = decoded.tipo_usuario;
    next();
  } catch {
    return res.status(401).json({ message: 'Token inválido' });
  }
};

// Restringe a rota a um tipo de usuário ('Estudante' ou 'Voluntario'). Use após authMiddleware.
export const requireTipo = (tipo, message) => (req, res, next) => {
  if (req.userTipo !== tipo) return res.status(403).json({ message });
  next();
};

-- Tabela de usuários. As demais migrations dependem dela.
CREATE SCHEMA IF NOT EXISTS unilink;

CREATE TABLE IF NOT EXISTS unilink.usuario (
    id_usuario SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    matricula VARCHAR(20) NOT NULL UNIQUE,
    curso VARCHAR(100),
    email VARCHAR(254) NOT NULL UNIQUE,
    telefone VARCHAR(20),
    semestre INTEGER,
    senha VARCHAR(60) NOT NULL, -- hash bcrypt
    biografia TEXT,
    horas_complementares INTEGER DEFAULT 0,
    avaliacao NUMERIC(3, 2) DEFAULT 0,
    ultimo_login VARCHAR(20) -- DD/MM/YYYY HH24:MI:SS
);

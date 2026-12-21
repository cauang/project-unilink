-- Lista de equipamentos informada pelo estudante ao criar a solicitação
ALTER TABLE unilink.procedimentos
  ADD COLUMN IF NOT EXISTS equipamentos JSONB DEFAULT '[]'::jsonb;

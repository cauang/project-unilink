import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { criarProcedimento, criarUsuario, novaApi, pool, prepararBanco, solicitacao } from './helpers.js';

prepararBanco();

async function cenario() {
  const api = novaApi();
  const estudante = await criarUsuario('Estudante');
  const voluntario = await criarUsuario('Voluntario');
  const procedimento = await criarProcedimento(api, estudante);
  const acao = (nome, usuario, procedimentoId = procedimento.id) =>
    api.post(`/procedimentos/${nome}`).set(usuario.auth).send({ procedimentoId });
  const listar = async (nome, usuario) => (await api.get(`/procedimentos/${nome}`).set(usuario.auth).expect(200)).body;
  const detalhes = async (usuario) => (await api.get(`/procedimentos/${procedimento.id}`).set(usuario.auth).expect(200)).body;
  return { api, estudante, voluntario, procedimento, acao, listar, detalhes };
}

test('todas as rotas exigem autenticação', async () => {
  const api = novaApi();
  for (const rota of ['meus-agendados', 'disponiveis', 'historico', 'meus-procedimentos', '1']) {
    await api.get(`/procedimentos/${rota}`).expect(401);
  }
  for (const rota of ['', '/inscrever', '/cancelar', '/cancelar-solicitacao']) {
    await api.post(`/procedimentos${rota}`).send({}).expect(401);
  }
});

describe('criação', () => {
  test('usa sempre o estudante autenticado como responsável', async () => {
    const { api, estudante, voluntario, listar } = await cenario();
    const criado = await criarProcedimento(api, estudante, { estudante_id: voluntario.id, status: 'concluido' });
    assert.equal(criado.estudante_id, estudante.id);
    assert.equal(criado.status, 'disponivel');
    assert.deepEqual(criado.equipamentos, ['Espelho bucal']);
    assert.equal((await listar('meus-procedimentos', estudante)).length, 2);
    assert.equal((await listar('meus-procedimentos', voluntario)).length, 0);
  });

  test('é exclusiva de estudantes', async () => {
    const { api, voluntario } = await cenario();
    await api.post('/procedimentos').set(voluntario.auth).send(solicitacao()).expect(403);
  });

  test('recusa dados inválidos', async () => {
    const { api, estudante } = await cenario();
    const invalidos = [
      { titulo: '' }, { data: undefined }, { data: '20/05/2030' }, { data: '2030-02-31' },
      { horario: '25:99' }, { local: 'x'.repeat(101) }, { equipamentos: 'Espelho' }, { equipamentos: [1] },
    ];
    for (const dados of invalidos) {
      const res = await api.post('/procedimentos').set(estudante.auth).send(solicitacao(dados));
      assert.equal(res.status, 400, JSON.stringify(dados));
    }
  });
});

describe('inscrição', () => {
  test('percorre o fluxo de inscrever e cancelar', async () => {
    const { estudante, voluntario, procedimento, acao, listar, detalhes } = await cenario();

    assert.equal((await listar('disponiveis', voluntario))[0].id, procedimento.id);
    await acao('inscrever', voluntario, String(procedimento.id)).expect(200);
    assert.equal((await listar('disponiveis', voluntario)).length, 0);
    assert.equal((await listar('meus-agendados', voluntario))[0].id, procedimento.id);
    assert.equal((await detalhes(voluntario)).status, 'agendado');
    assert.equal((await listar('meus-procedimentos', estudante))[0].voluntarios_count, 1);

    await acao('cancelar', voluntario).expect(200);
    assert.equal((await listar('meus-procedimentos', estudante))[0].voluntarios_count, 0);
    assert.equal((await listar('meus-agendados', voluntario)).length, 0);
    assert.equal((await listar('historico', voluntario))[0].inscricao_status, 'cancelado');
    assert.equal((await detalhes(voluntario)).status, 'disponivel');
  });

  test('é exclusiva de voluntários, única e valida o identificador', async () => {
    const { voluntario, acao } = await cenario();
    const outroEstudante = await criarUsuario('Estudante');
    await acao('inscrever', outroEstudante).expect(403);
    await acao('inscrever', voluntario).expect(200);
    await acao('inscrever', voluntario).expect(400);
    await acao('inscrever', voluntario, 9999).expect(404);
    await acao('inscrever', voluntario, '1; DROP TABLE x').expect(400);
  });

  test('duas inscrições simultâneas: apenas uma é confirmada', async () => {
    const { voluntario, procedimento, acao } = await cenario();
    const outros = await Promise.all([1, 2, 3].map(() => criarUsuario('Voluntario')));
    const respostas = await Promise.all([voluntario, ...outros].map((v) => acao('inscrever', v)));
    assert.deepEqual(respostas.map((r) => r.status).sort(), [200, 400, 400, 400]);
    const { rows } = await pool.query('SELECT 1 FROM unilink.inscricoes WHERE procedimento_id = $1', [procedimento.id]);
    assert.equal(rows.length, 1);
  });

  test('ninguém cancela a inscrição de outra pessoa', async () => {
    const { estudante, voluntario, acao, detalhes } = await cenario();
    const intruso = await criarUsuario('Voluntario');
    await acao('inscrever', voluntario).expect(200);
    await acao('cancelar', intruso).expect(400);
    await acao('cancelar', estudante).expect(400);
    assert.equal((await detalhes(voluntario)).status, 'agendado');
  });

  test('cancelar não reabre um procedimento já concluído', async () => {
    const { voluntario, procedimento, acao, detalhes } = await cenario();
    await acao('inscrever', voluntario).expect(200);
    await pool.query("UPDATE unilink.procedimentos SET status = 'concluido' WHERE id = $1", [procedimento.id]);
    await acao('cancelar', voluntario).expect(200);
    assert.equal((await detalhes(voluntario)).status, 'concluido');
  });
});

describe('cancelamento da solicitação', () => {
  test('só o estudante responsável pode cancelar', async () => {
    const { estudante, voluntario, acao, detalhes, listar } = await cenario();
    const outroEstudante = await criarUsuario('Estudante');
    await acao('inscrever', voluntario).expect(200);
    await acao('cancelar-solicitacao', outroEstudante).expect(403);
    await acao('cancelar-solicitacao', voluntario).expect(403);
    assert.equal((await detalhes(estudante)).status, 'agendado');

    await acao('cancelar-solicitacao', estudante).expect(200);
    assert.equal((await detalhes(estudante)).status, 'cancelado');
    assert.equal((await listar('meus-agendados', voluntario)).length, 0);
    await acao('cancelar-solicitacao', estudante).expect(400);
  });
});

describe('dados pessoais', () => {
  test('contatos aparecem apenas para quem participa do procedimento', async () => {
    const { estudante, voluntario, acao, detalhes, listar } = await cenario();
    const curioso = await criarUsuario('Voluntario');

    const [disponivel] = await listar('disponiveis', curioso);
    assert.equal(disponivel.estudante_nome, estudante.nome);
    assert.equal(disponivel.estudante_email, null);
    assert.equal(disponivel.estudante_telefone, null);

    await acao('inscrever', voluntario).expect(200);

    const visto = await detalhes(curioso);
    assert.equal(visto.estudante_nome, estudante.nome);
    for (const campo of ['estudante_email', 'estudante_telefone', 'estudante_matricula', 'voluntario_id', 'voluntario_nome', 'voluntario_email', 'voluntario_telefone', 'voluntario_matricula']) {
      assert.equal(visto[campo], null, campo);
    }

    assert.equal((await detalhes(voluntario)).estudante_email, estudante.email);
    const doEstudante = await detalhes(estudante);
    assert.equal(doEstudante.voluntario_email, voluntario.email);
    assert.equal('participa' in doEstudante, false);
  });

  test('identificador inexistente ou malformado responde 404', async () => {
    const { api, voluntario } = await cenario();
    for (const id of ['9999', 'abc', '99999999999']) {
      await api.get(`/procedimentos/${id}`).set(voluntario.auth).expect(404);
    }
  });
});

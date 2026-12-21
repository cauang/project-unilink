# UniLink

[![CI](https://github.com/cauang/project-unilink/actions/workflows/ci.yml/badge.svg)](https://github.com/cauang/project-unilink/actions/workflows/ci.yml)

Plataforma que aproxima estudantes de Odontologia, que precisam de pessoas para realizar procedimentos na clínica da universidade, de colegas de qualquer curso dispostos a se voluntariar. Projeto desenvolvido em equipe na Universidade de Fortaleza (Unifor).

**Demonstração:** <https://unilinkce.vercel.app>

![Painel do estudante com as solicitações, seus status e o número de voluntários (dados fictícios)](docs/dashboard-estudante.jpg)

## O que dá para fazer

**Estudante de Odontologia**

- publicar uma solicitação com data, horário, local, requisitos e equipamentos
- acompanhar as solicitações e ver o contato de quem se inscreveu
- cancelar uma solicitação

**Voluntário**

- ver os procedimentos disponíveis e se inscrever
- cancelar a inscrição, o que devolve a vaga
- consultar o histórico de participações

Os dois perfis têm calendário, exportação de eventos em `.ics`, edição de perfil e redefinição de senha por e-mail.

## Arquitetura

```
Navegador ── React (Vercel) ── HTTP/JSON + JWT ── API Express (contêiner) ── PostgreSQL
                                                        └── SMTP (redefinição de senha)
```

| Camada | Tecnologias |
| --- | --- |
| Front-end | React 19, Vite, Tailwind CSS 4, React Router, Zustand, Axios |
| API | Node.js, Express 4, JWT, bcrypt, Nodemailer |
| Banco | PostgreSQL 16, acessado com SQL parametrizado (`pg`) |
| Qualidade | `node:test`, Supertest, ESLint, GitHub Actions |

```
├── src/                 # front-end
│   ├── api/             # cliente HTTP
│   ├── components/
│   ├── pages/
│   ├── store/           # sessão do usuário
│   └── utils/
├── server/              # API
│   ├── app.js           # monta o Express (usado também pelos testes)
│   ├── index.js         # inicia o servidor
│   ├── config.js        # lê e valida as variáveis de ambiente
│   ├── middleware/      # autenticação e limite de requisições
│   ├── migrations/      # estrutura do banco, em ordem numérica
│   ├── repositories/    # consultas de usuários e de redefinição de senha
│   ├── routes/
│   ├── scripts/         # migrate e seed
│   └── test/
└── docker-compose.yml   # PostgreSQL + API para desenvolvimento
```

## Como rodar

Requisitos: Node.js 20.19 ou superior e Docker (ou um PostgreSQL já instalado).

```bash
git clone https://github.com/cauang/project-unilink.git
cd project-unilink
cp .env.example .env
cp server/.env.example server/.env
```

Gere um segredo com `openssl rand -hex 32` e coloque o valor em `JWT_SECRET`, no arquivo `server/.env`. Sem ele a API não inicia.

### API e banco com Docker

```bash
docker compose up -d --build --wait
docker compose exec api npm run db:seed   # dados de demonstração (opcional)
```

### API sem Docker

Crie um banco vazio, ajuste `DATABASE_URL` em `server/.env` e execute:

```bash
cd server
npm install
npm run db:setup   # cria as tabelas e insere os dados de demonstração
npm run dev
```

`db:setup` é a soma de `db:migrate`, que aplica só as migrations pendentes, com `db:seed`, que se recusa a rodar fora de um banco local.

### Front-end

Na raiz do projeto:

```bash
npm install
npm run dev
```

Abra <http://localhost:5173>. Contas criadas pelo seed, todas com a senha `unilink123`:

| Perfil | Matrícula |
| --- | --- |
| Estudante | `20250001` ou `20250002` |
| Voluntário | `20259999` |

Todo cadastro feito pelo site cria um **voluntário**. O perfil de estudante é atribuído direto no banco:

```sql
UPDATE unilink.usuario SET tipo_usuario = 'Estudante' WHERE matricula = '...';
```

## Variáveis de ambiente

Front-end (`.env`):

| Variável | Descrição | Padrão |
| --- | --- | --- |
| `VITE_API_URL` | Endereço da API | `http://localhost:8080` |

API (`server/.env`):

| Variável | Descrição | Padrão |
| --- | --- | --- |
| `JWT_SECRET` | Segredo que assina os tokens | **obrigatória** |
| `DATABASE_URL` ou `SUPABASE_CONNECTION_STRING` | Conexão com o PostgreSQL. Se as duas existirem, vale a segunda | **obrigatória** |
| `DATABASE_SSL` | `disable`, `no-verify` ou `verify` | `disable` em banco local, `no-verify` nos demais |
| `NODE_ENV` | `production` em produção (a imagem Docker já define) | — |
| `PORT` / `HOST` | Endereço em que a API escuta | `8080` / `0.0.0.0` |
| `FRONTEND_URL` | Endereço do site, usado nos links enviados por e-mail | `http://localhost:5173` |
| `CORS_ORIGINS` | Origens liberadas, separadas por vírgula | `FRONTEND_URL`, `http://localhost:5173` e o site publicado |
| `TRUST_PROXY` | Número de proxies à frente da API, usado para identificar o IP real | `1` em produção, `0` fora dela |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_TIMEOUT` | Envio de e-mail. Sem `SMTP_HOST`, o link aparece no log, exceto em produção | porta `587`, tempo limite de 30 s |
| `SMTP_TLS_REJECT_UNAUTHORIZED` | `false` aceita certificado inválido no servidor de e-mail | `true` |

## Testes e verificação

```bash
npm run lint
npm test
npm run build
```

Os testes da API usam um PostgreSQL real e apagam os dados do banco em que rodam. Por isso só aceitam um banco local com nome terminado em `_test`:

```bash
docker run -d --rm --name unilink-test-pg -p 55432:5432 \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=unilink_test postgres:16-alpine

cd server && npm install && npm test
docker stop unilink-test-pg
```

Para usar outro endereço, defina `TEST_DATABASE_URL`. Nenhum e-mail é enviado durante os testes.

## Segurança

- Senhas com bcrypt e sessão em JWT (HS256, 24 horas), mantida só na memória do navegador.
- Tokens de redefinição valem 1 hora, funcionam uma única vez e ficam no banco apenas como hash.
- Login e redefinição de senha respondem da mesma forma para contas existentes e inexistentes.
- Limite de requisições em login, cadastro, consulta de matrícula e redefinição de senha.
- Dados de contato visíveis só para o estudante responsável e para o voluntário inscrito.
- Inscrições em transação com bloqueio de linha, para que duas pessoas não ocupem a mesma vaga.
- CORS restrito, cabeçalhos do Helmet e limite de tamanho no corpo das requisições.

Limitações conhecidas:

- O e-mail institucional é exigido no cadastro, mas não é confirmado.
- A consulta de matrícula e o cadastro revelam se uma matrícula já existe.
- Trocar a senha não invalida os tokens de sessão já emitidos.

## Equipe

Projeto acadêmico feito em grupo. A lista de quem participou está na [página de contribuidores](https://github.com/cauang/project-unilink/graphs/contributors).

# Publicação — Bruno Souza Barbearia

## Serviço publicado

| Item | Valor |
| --- | --- |
| URL do site e do painel | https://bruno-souza-barbearia.onrender.com |
| Saúde da API | https://bruno-souza-barbearia.onrender.com/api/health |
| Serviço no Render | `srv-dc4pfs7f3r2c73c99bv0` (`bruno-souza-barbearia`) |
| Workspace | `tea-dc26vquq1p3s738uccrg` — Caio's workspace |
| Região / plano | virginia / free |
| Repositório / branch | `devribeiro-caio/Bruno-souza-barbearia`, branch `main` |
| Diretório raiz | `server` |
| Build / start | `npm ci` / `npm start` |
| Health check | `/api/health` |

O deploy é automático: cada push na branch `main` do repositório gera um novo deploy. O serviço antigo "Brutus Cortes" (`brutus-cortes.onrender.com`) continua separado e não foi alterado.

## Variáveis de ambiente configuradas no Render

| Variável | Origem |
| --- | --- |
| `NODE_ENV` | `production` |
| `DB_DRIVER` | `mongo` |
| `MONGODB_URI` | segredo — connection string do Atlas, só no painel do Render |
| `MONGODB_DB` | `bruno_souza_barbearia` |
| `TIMEZONE` | `America/Sao_Paulo` |
| `SALON_NAME` | `BRUNO SOUZA BARBEARIA` |
| `BRUNO_SOUZA_SESSION_SECRET` | gerado automaticamente (64 caracteres hex) |
| `ALLOWED_ORIGINS` | `https://bruno-souza-barbearia.onrender.com` |

A URI do MongoDB é segredo: ela existe apenas no painel do Render e no `server/.env` local (que está no `.gitignore`). Não grave a URI no Git, neste arquivo ou em mensagens.

> `ALLOWED_ORIGINS` precisa conter a URL pública exata. Se você trocar o domínio (domínio próprio, por exemplo), atualize essa variável e refaça o deploy — senão o painel recebe erro de CORS ao enviar formulários.

## Criar o primeiro administrador

Não existe usuário padrão. A conta é criada pelo script `mongo:create-admin`, que só funciona enquanto não houver nenhum administrador:

```bash
# dentro de server/, com as variáveis definidas:
ADMIN_NAME="Bruno Souza"
ADMIN_EMAIL="seu-email@exemplo.com"
ADMIN_PASSWORD="senha-com-12-ou-mais-caracteres"
npm run mongo:create-admin
```

O script cria os índices antes de inserir, valida e-mail e tamanho da senha e nunca imprime a senha. Para rodar no Render, use o Shell do serviço com essas variáveis temporárias e apague `ADMIN_PASSWORD` depois. Também funciona localmente, apontando para o mesmo banco do Atlas.

## Primeiro acesso e configuração

1. Entre em https://bruno-souza-barbearia.onrender.com com a conta criada.
2. Cadastre categorias e serviços (nome, duração, preço em centavos).
3. Cadastre profissionais, escalas e horários de funcionamento.
4. Revise dados de contato, regras de agendamento e chave Pix em Configurações.
5. Confira o catálogo público em `/valores` e o agendamento em `/agendar`.

O banco MongoDB é novo: não há catálogo, agenda nem configurações vindos da instalação MySQL anterior. A migração MySQL → MongoDB é manual (`db:managed:import-catalog` é só MySQL e não grava no Mongo).

## Limitações do plano gratuito

- O serviço hiberna após cerca de 15 minutos sem tráfego e a primeira visita seguinte leva 30–60 segundos (cold start).
- O `preDeployCommand` não existe no plano free; por isso os índices são garantidos na inicialização do app (`src/index.js` chama `ensureIndexes()`), e o `render.yaml` não usa mais esse campo.
- Instâncias free têm pouca memória (512 MB) e podem ser reiniciadas pelo Render em manutenções; o estado vive no MongoDB, então nada é perdido.
- Para o site ficar sempre ativo, o caminho é o plano pago (a partir de US$ 7/mês) ou um monitor externo gratuito (ex.: UptimeRobot) batendo em `/api/health` a cada 10–15 minutos.

## Blueprint (opcional)

O `render.yaml` descreve o mesmo serviço para quem preferir criar por Blueprint no painel. Ele mantém `MONGODB_URI` e `ALLOWED_ORIGINS` com `sync: false`, ou seja, o Render pede esses valores na hora de aplicar.

## Aplicativo móvel

Depois do deploy, atualize `extra.apiBase` em `mobile/app.json` para `https://bruno-souza-barbearia.onrender.com` antes de gerar um novo APK.

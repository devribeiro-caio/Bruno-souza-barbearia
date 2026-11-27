# Publicação — Bruno Souza Barbearia

## Estado da configuração

O Blueprint `render.yaml` está preparado para iniciar a API com `DB_DRIVER=mongo`, instalar dependências com `npm ci`, preparar os índices MongoDB e verificar `/api/health`. Ele não executa migrações ou seeds MySQL.

O serviço usa o driver nativo `mongodb` do Node.js. As rotas do sistema devem apontar para uma instância MongoDB acessível pelo Render. A URI é um segredo: configure-a no painel do Render e não a grave no Git, neste arquivo ou em mensagens.

## Pré-requisitos

1. Crie ou escolha uma instância MongoDB Atlas e uma database dedicada. Garanta que as regras de rede do Atlas permitam conexões vindas do Render; use uma política restrita compatível com sua configuração de rede.
2. No Render, conecte o repositório GitHub e crie o serviço a partir do Blueprint deste repositório. O serviço usa `server/` como diretório raiz.
3. Informe `MONGODB_URI` como Secret/Environment no Render. `MONGODB_DB`, `DB_DRIVER`, o segredo da sessão e demais opções são declarados no Blueprint; confirme os valores antes de aplicar.
4. Configure `ALLOWED_ORIGINS` com os domínios reais do site e das interfaces que chamarão a API. Não use `*` em produção.
5. Aguarde o deploy e confirme que `/api/health` retorna HTTP 200 e indica `mongodb: online`.

## Criar o primeiro administrador

O Blueprint não cria usuários com senha padrão. Depois de conectar ao MongoDB e do primeiro deploy:

1. Defina temporariamente no painel do Render as variáveis `ADMIN_NAME`, `ADMIN_EMAIL` e `ADMIN_PASSWORD`. Use uma senha nova com pelo menos 12 caracteres.
2. Abra o Shell do serviço e execute:

   ```bash
   npm run mongo:create-admin
   ```

3. O comando só cria a conta se ainda não houver administrador, cria índices antes de inserir e nunca imprime a senha. Remova `ADMIN_PASSWORD` (e, se desejar, as demais variáveis temporárias) das variáveis do serviço após a execução.
4. Entre no painel com a conta criada e cadastre/valide categorias, serviços, profissionais, escalas e horários do salão; confirme também dados de contato e configurações de agendamento/Pix.

## Dados anteriores e catálogo

O comando de migração/importação existente `db:managed:import-catalog` é específico para MySQL e **não** migra dados para MongoDB. Um MongoDB novo começa sem catálogo, agenda, usuários ou configurações operacionais. Não execute os scripts `db:seed`, `db:managed:migrate` ou `db:managed:admin` nesse serviço Mongo.

Se for necessário preservar dados da instalação antiga, faça e valide uma migração explícita para MongoDB antes de direcionar clientes ao novo serviço. Não conecte a produção a um banco vazio presumindo que os dados MySQL serão copiados automaticamente.

## Aplicativo móvel

Após o Render fornecer a URL HTTPS do serviço, atualize `extra.apiBase` em `mobile/app.json` com essa URL antes de gerar/publicar o aplicativo móvel.

# Bruno Souza — Sistema de Barbearia

Sistema full-stack para gestão de uma barbearia e estúdio de química. Inclui painel web/PWA para computador e celular, catálogo público de preços, agendamento público e aplicativo Android nativo criado com Expo.

## O que vem no projeto

- **Painel web/PWA:** agenda por dia e profissional, criação e acompanhamento de agendamentos, cadastro e ficha de clientes, catálogo de preços, equipe, relatórios e configurações.
- **Páginas públicas:** catálogo em `/valores` e reserva em `/agendar`, sem exigir conta do cliente.
- **App Android:** agenda e atualização de status, wizard de agendamento, preços e notas de segurança química, busca e histórico de clientes, relatórios e ajustes de conexão.
- **API:** Node.js, Express e MySQL 8, com autenticação JWT, validação de conflitos de agenda, controle de perfis e registros financeiros em centavos.

## Status do APK

O APK ainda não foi gerado nesta estação. A compilação release chegou à configuração CMake, mas o Gradle não conseguiu executar `clang.exe` (`Permission denied`). Portanto, este pacote contém o código-fonte Android/Expo, não um instalador APK. Gere o APK seguindo a seção abaixo em um ambiente que permita a execução dos compiladores do Android NDK.

O aplicativo acessa a API do computador/servidor. Telefone e computador precisam estar na mesma rede Wi-Fi, e o servidor deve permanecer ligado. O endereço inicial do app é `http://192.168.0.215:4000`; se o IP local mudar, ajuste `extra.apiBase` em `mobile/app.json` antes de gerar outro APK. A porta 4000 deve estar liberada no firewall do computador.

## Executar o painel e a API no Windows

Requisitos: Node.js 18 ou superior e MySQL 8. Se o MySQL local ainda não tiver o banco, crie um usuário com permissão de criar banco ou ajuste as credenciais abaixo.

1. Abra o PowerShell e entre em `server` dentro desta pasta.
2. Copie `.env.example` para `.env` e ajuste `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD` e `BRUNO_SOUZA_SESSION_SECRET`. Em ambiente real, use uma chave nova e forte e não publique o `.env`.
3. Instale as dependências com `npm.cmd install`.
4. Crie as tabelas e os dados de catálogo com `npm.cmd run db:setup`; o seed não cria senha administrativa.
5. Inicie a API e o painel com `npm.cmd start`.
6. No computador servidor, acesse `http://localhost:4000`. Em outro aparelho da mesma rede, use `http://IP-DO-COMPUTADOR:4000`.

O catálogo e agendamento do cliente ficam em `/valores` e `/agendar`; o painel da equipe fica em `/`.

## Acesso administrativo

Não existe credencial administrativa padrão no seed. Crie o primeiro usuário por meio do bootstrap administrativo protegido e defina uma senha própria antes de usar o sistema com dados reais.

## Validar a API

Com o servidor iniciado, em outro terminal dentro de `server`, rode `node scripts/smoke-test.js`. O smoke test cobre autenticação, consulta de preços, horários disponíveis, conflitos, reservas, relatórios e validações.

## Gerar o APK (Windows/Expo)

A pasta-fonte Expo está em `mobile/`. Ajuste `mobile/app.json` (`extra.apiBase`) para o endereço do servidor que o aparelho alcança. Com Node.js, Java 17 e Android SDK instalados:

```powershell
cd mobile
npm.cmd install
npx.cmd expo prebuild --platform android --no-install
cd android
.\gradlew.bat assembleRelease -PreactNativeArchitectures=arm64-v8a
```

O arquivo resultante fica em `mobile/android/app/build/outputs/apk/release/app-release.apk`. O Gradle pode precisar baixar dependências na primeira execução. O comando acima limita o APK a aparelhos ARM64. Para disponibilizar o sistema fora da rede local, hospede a API em um servidor com HTTPS e atualize o endereço no app; não exponha a porta 4000 diretamente à internet sem configuração de segurança adequada.

## Estrutura principal

```text
server/       API Express, esquema/seed MySQL e painel web servido pela API
mobile/       código-fonte Expo, assets e telas React Native
branding/     logo e arte da marca
outputs/      APK Android e arquivos finais de entrega
```





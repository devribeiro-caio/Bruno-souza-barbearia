# TODO — Bruno Souza’s Web

## Catálogo público de cortes e procedimentos químicos
- [x] Os clientes conseguem consultar, pela web, os serviços ativos e seus valores, incluindo cortes e procedimentos químicos, na página de valores.
- [x] A nuvem recebe somente o catálogo de serviços/categorias e as configurações do salão aprovadas para importação; clientes, usuários locais e agendamentos existentes não são migrados.

## Agendamento público e painel central da equipe
- [ ] O cliente consegue escolher serviço, profissional, data e horário disponíveis e informar seus dados necessários para reservar.
- [ ] Cada novo agendamento público é gravado no MySQL gerenciado da Manus e fica visível para o usuário administrativo central no painel da equipe.
- [ ] O painel protegido permite à equipe acompanhar e gerenciar a agenda e atualizar o estado do agendamento; o banco MySQL local permanece intacto.

## Pix manual com confirmação administrativa
- [ ] A página de reserva mostra somente a chave ou o QR Pix fornecido pelo responsável do salão; não inventar dados financeiros nem confirmar transferência automaticamente.
- [ ] O pagamento de uma reserva Pix começa como pendente e o administrador central consegue confirmar manualmente o recebimento no painel.

## Hospedagem web e segurança de produção
- [ ] O site responsivo é acessível por computador e celular por URL web pública Manus; o APK/Expo fica para uma etapa posterior.
- [ ] O servidor usa Node.js/Express e o MySQL gerenciado; configurações de produção não dependem de IP local/localhost nem de credenciais de demonstração.
- [ ] O schema é preparado de forma aditiva e segura; não executar `schema.sql` destrutivo, não apagar dados e não migrar clientes/agendamentos locais.
- [ ] Segredos locais (`.env`) não entram em Managed Git, checkpoints, imagem publicada ou frontend.



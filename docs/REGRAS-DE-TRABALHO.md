# Regras de trabalho (para qualquer IA ou pessoa que altere este repositório)

Leia **antes** de alterar qualquer coisa. Objetivo: não quebrar o que funciona, não deixar lixo no código e não prometer o que não foi verificado. Visual: `docs/PADRAO-VISUAL.md`. Adaptadas das regras que o dono do projeto usa nos outros sistemas dele.

## 1. Escopo e autorização
1. Faça **só o que foi aprovado**. Mudança extra: proponha numerada e espere aprovação. Várias melhorias = lista numerada para aprovação seletiva.
2. **Dúvida de regra de negócio, ou pedido que conflita com outra regra: valide antes de mexer**, dizendo o que o código faz hoje e o que muda. Não pergunte o que já está documentado.
3. **Nunca sem autorização explícita:** publicar no ambiente oficial, alterar ou apagar dados do banco, mudar regras de segurança, mexer em configuração de produção, trocar serviço externo, migrar banco, ou qualquer mudança que afete todos os usuários de uma vez.
4. Dados reais e segredos: nunca alterar. Sem credenciais em arquivo público; a chave da conta de serviço do Firebase nunca vai para o chat nem para o GitHub. Backups do dono só em leitura, em cópia.
5. Manter 100% gratuito, na série 1.6.x, sem Supabase.

## 2. Antes de alterar (análise de impacto)
1. Leia e entenda o que existe; procure algo que já faça o mesmo (`view/padrao.css`, `shared/`, `model/`, `presenter/`) e reutilize.
2. Procure **todos** os usos do que vai mudar (`grep` no projeto inteiro: as três páginas, `presenter/`, `model/`, `shared/`, o Worker, `tests/`, `docs/`): função, campo do banco, texto de situação, id de elemento, nome de filtro.
3. Liste o que depende disso: index, admin, gerentes, Worker, regras do Firebase, dados já gravados.
4. Mudou um **texto de situação ou nome**? Troque em todos os lugares (telas, mensagens, relatórios, testes, docs).
5. Mudou uma **regra de cálculo**? Compare o resultado antes e depois com dados reais (só leitura) e explique qualquer diferença.
6. Dados antigos precisam continuar fazendo sentido: se a regra muda, planeje migração única e idempotente, que nunca descarta dado do usuário.

## 3. Ao implementar
1. Mudança mínima, no ponto certo; reaproveite funções em vez de duplicar.
2. **Limpe o que ficou sem uso** na mesma alteração: função, constante, handler, CSS, texto de ajuda e teste que deixaram de ter função. Procure as referências (`grep`) antes de apagar e **procure de novo depois**: o que ficou órfão por causa da remoção também sai. Código morto antigo que você não tocou: **liste e pergunte**, não apague por conta própria.
3. Não deixe comentário que descreve comportamento antigo.
4. Ação destrutiva sempre com confirmação e caminho claro de desfazer. Nada de `confirm()`, `alert()` ou `prompt()` do navegador: use `UI.confirmar`, `UI.ok`, `UI.erro`.
5. Siga o `docs/PADRAO-VISUAL.md` **sem deixar ajuste de detalhe para depois**: medidas, cores (variáveis), contraste, chips, selos, texto objetivo.
6. Subir `VERSION` e `VERSAO_WORKER` juntos quando o Worker mudar.

## 4. Testes
1. Crie ou atualize teste para **cada regra nova** e para cada regra antiga que mudou. Dados 100% fictícios.
2. Rode a suíte inteira (`node --test tests/*.test.cjs`), não só o teste novo, e `node scripts/versionar.cjs` quando mexer em JS ou CSS ligado às páginas.
3. Teste que falha por mudança **intencional** é reescrito; falha inesperada é bug: investigue antes.
4. Nunca invente teste, resultado ou publicação.

## 5. Verificação honesta
Na entrega, separe com clareza: **observado** (li no código ou nos dados), **sugerido**, **implementado**, **testado por simulação** (Node, DOM falso, captura) e **validado de verdade** (navegador real, Worker publicado, Firebase real). Se a tela não foi vista num navegador real, diga.

## 6. Entrega
1. Trabalhe em branch; registre no `CHANGELOG.md` (entrada "não publicado" até publicar).
2. **Publicar no `main` só depois do "sim" do dono**, pedindo em frase própria, dizendo a ação e o destino. Diga se exige publicar o Worker, as regras do Firebase ou só o site.
3. Mudança visual: mostre o resultado antes de publicar (captura ou prévia).
4. Resposta final em português do Brasil, natural e direta, sem recapitular passo a passo.

## 7. Erros típicos a evitar (já aconteceram)
- Mudar uma situação ou um nome sem procurar todos os usos.
- Filtro que esconde registros em silêncio.
- Corrigir uma das três páginas quando a mesma regra existe nas outras (index, admin, gerentes) ou no Worker.
- Regra de CSS de grade que quebra um componente novo (os chips de Vendedores, por causa da grade dos filtros): **teste o componente dentro do contêiner real**.
- Texto de destaque grande e longo: destaque é cor e peso, e o texto é curto.
- Esquecer teste, `CHANGELOG`, versão ou o `?v=` (`node scripts/versionar.cjs`).
- Deixar função, campo ou CSS órfão depois de substituir um recurso.
- Apagar dado do usuário ou reescrever histórico sem migração e sem pedir.
- Renomear em massa e deixar frase quebrada.

# Regras de trabalho (para qualquer IA ou pessoa que altere este repositório)

Complementam `docs/PADRAO-VISUAL.md`. Foram adaptadas das regras que o dono do projeto usa nos outros sistemas dele.

## Antes de mexer
1. **Ler e entender antes de alterar.** Procure no código algo que já faça o mesmo e reutilize (`view/padrao.css`, `shared/`, `model/`, `presenter/`). Só crie o que não existe.
2. **Só o escopo autorizado.** Mudança mínima. Quando houver várias melhorias, **numere** as sugestões para o dono aprovar uma a uma.
3. **Dúvida sobre regra de negócio ou visual: pergunte antes de alterar.** Não pergunte o que já está documentado.
4. **Nunca sem autorização explícita:** publicar no ambiente oficial, alterar ou apagar dados do banco, mudar regras de segurança, mexer em configuração de produção, trocar serviço externo, migrar banco, ou qualquer mudança que afete todos os usuários de uma vez.
5. Sem credenciais em arquivo público. A chave da conta de serviço do Firebase nunca vai para o chat nem para o GitHub.

## Ao alterar
6. **Checar se a alteração interfere em outras partes** (outras telas, o Worker, os testes, as três páginas). Conferir quem chama o que foi mudado.
7. **Limpar o que ficou sem uso** (funções, estilos, textos antigos) na mesma alteração.
8. **Seguir o padrão visual sempre**, sem deixar ajuste de detalhe para depois: medidas, cores, contraste, chips, selos, texto objetivo. Nada de `confirm()`, `alert()` ou `prompt()` do navegador: use `UI.confirmar`, `UI.ok`, `UI.erro`.
9. Campo de dinheiro com máscara "R$ 0,00" (nunca número cru); botões do padrão do app.
10. Manter 100% gratuito e na série 1.6.x; subir `VERSION` e `VERSAO_WORKER` juntos quando o Worker mudar.

## Ao entregar
11. Rodar `node --test tests/*.test.cjs` e `node scripts/versionar.cjs`; conferir claro/escuro e celular quando for visual (mostrar o resultado antes de publicar).
12. Registrar no `CHANGELOG.md` (entrada "não publicado" até a publicação).
13. **Separar com clareza** o que foi observado, sugerido, implementado, testado por simulação e validado de verdade. Não dizer que está pronto sem teste.
14. Trabalhar em branch; **publicar no `main` só depois do "sim" do dono**, dizendo se exige publicar o Worker, regras do Firebase ou só o site.

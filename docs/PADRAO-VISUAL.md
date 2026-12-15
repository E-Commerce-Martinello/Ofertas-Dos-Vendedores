# Padrão visual dos três portais (index, admin, gerentes)

> **Regra para qualquer IA ou pessoa que altere este repositório:** antes de criar ou mudar qualquer tela, botão, campo, cartão ou função, leia este arquivo e procure no código algo que já faça o mesmo (`view/padrao.css`, `shared/`, `model/`, `presenter/`). Reutilize o que existe; só crie algo novo se não houver. Não crie tamanhos, cores ou espaçamentos fora das listas abaixo.

As regras comuns estão em `view/padrao.css`, carregado por último em cada página (o cache usa `?v=` com a versão).

## Medidas
- **Fonte:** Montserrat em todos os portais.
- **Textos:** 12 (ajuda), 14 (texto, campos, botões), 16 (destaque), 18 (título de cartão), 24 (título de página), 32 (números). 48 só para ícones grandes.
- **Botões e campos:** altura mínima de 44 px (48 px no campo de matrícula e no botão de envio do portal do vendedor). Lado a lado, mesma altura. Use `min-height`, nunca altura fixa, para o texto poder quebrar sem vazar.
- **Cantos:** 8 px em botões e campos, 12 px em cartões e janelas, 999 px só em etiquetas.
- **Espaçamentos:** 4, 8, 12, 16, 24, 32. Toda medida em número par.
- **Celular (até 600 px):** botões ocupam a linha toda; padding dos cartões 16 px; nada de texto cortado.

## Cores
- **Vermelho da marca:** `#d0252a` (ao passar o mouse, `#a01d21`). Sucesso: `#187347`.
- **Claro:** fundo `#f4f4f4`, cartão `#fff`, fundo interno `#f8f8f8`, texto `#242424`, texto de apoio `#666`, linha `#dcdcdc`.
- **Escuro:** fundo `#1a1a1a`, cartão `#2d2d2d`, fundo interno `#363636`, texto `#f2f2f2`, texto de apoio `#bdbdbd`, linha `#4a4a4a`.
- Use as variáveis de `padrao.css` (`--marca`, `--sup`, `--sub`, `--lin`, `--txt`), não valores soltos.

## Janelas
- Nunca usar `confirm()`, `alert()` ou `prompt()` do navegador. Use `await UI.confirmar(texto, {titulo, confirmar, perigo})` e `UI.ok` / `UI.erro`.

## Antes de entregar
1. Conferir claro e escuro, computador e celular (390 px).
2. Rodar `node --test tests/*.test.cjs`.
3. Registrar no `CHANGELOG.md`.

## Destaques
- A escolha do destaque vive em `shared/portal-preferencias.js` (`destaque`, `proximos`). Não crie outra regra de destaque: use essas funções no portal e no painel.

# Padrão visual dos três portais (index, admin, gerentes)

> **Regra para qualquer IA ou pessoa que altere este repositório:** antes de criar ou mudar qualquer tela, botão, campo, cartão ou função, leia este arquivo e procure no código algo que já faça o mesmo (`view/padrao.css`, `shared/`, `model/`, `presenter/`). Reutilize o que existe; só crie algo novo se não houver. Não crie tamanhos, cores ou espaçamentos fora das listas abaixo.

**Regra de ouro:** reutilize o componente que já existe. Não redesenhe filtro, botão, selo, cartão ou janela por página. Se este arquivo conflitar com uma tela antiga, vale este arquivo, e a tela antiga é corrigida quando for tocada.

As regras comuns estão em `view/padrao.css`, carregado por último em cada página (o cache usa `?v=` com a versão).

## Medidas
- **Fonte:** Montserrat em todos os portais.
- **Textos:** 12 (ajuda), 14 (texto, campos, botões), 16 (destaque), 18 (título de cartão), 24 (título de página), 32 (números). 48 só para ícones grandes. Em código novo use os tokens (`--t-ajuda`, `--t-texto`, `--t-destaque`, `--t-cartao`, `--t-pagina`, `--t-numero`) escolhendo pelo papel do texto, nunca `px` solto, tamanho ímpar ou `clamp()`.
- **Botões e campos:** altura mínima de 44 px (48 px no campo de matrícula e no botão de envio do portal do vendedor). Lado a lado, mesma altura. Use `min-height`, nunca altura fixa, para o texto poder quebrar sem vazar.
- **Cantos:** 8 px em botões e campos, 12 px em cartões e janelas, 999 px só em etiquetas.
- **Espaçamentos:** 4, 8, 12, 16, 24, 32. Toda medida em número par.
- **Celular (até 600 px):** botões ocupam a linha toda; padding dos cartões 16 px; nada de texto cortado.

## Cores
- **Vermelho da marca:** `#d0252a` (ao passar o mouse, `#a01d21`). Sucesso: `#187347`.
- **Claro:** fundo `#f4f4f4`, cartão `#fff`, fundo interno `#f8f8f8`, texto `#242424`, texto de apoio `#666`, linha `#dcdcdc`.
- **Escuro:** fundo `#1a1a1a`, cartão `#2d2d2d`, fundo interno `#363636`, texto `#f2f2f2`, texto de apoio `#bdbdbd`, linha `#4a4a4a`.
- Use as variáveis de `padrao.css` (`--marca`, `--sup`, `--sub`, `--lin`, `--txt`, `--mut`, `--ok`, `--al`), não valores soltos. Em componente novo, nada de cor fixa (`#fff`, `#000`, `#d0252a`): o claro e o escuro precisam funcionar. Cor fixa que ainda existe em tela antiga é trocada quando a tela for tocada.

## Texto em destaque e avisos
- Destaque se faz com **cor, peso e posição**, não com tamanho. Aviso, selo e observação ficam em 12 ou 14 px; só título de cartão (18) e número de indicador (32) são maiores.
- **Objetivo:** uma ideia por frase, no máximo duas frases por aviso, começando pelo que a pessoa precisa fazer ("Confira o telefone cadastrado."). Sem repetir o que o selo já diz, sem caixa-alta no texto corrido e sem "ATENÇÃO:" quando a cor e a posição já chamam a atenção.
- Situação curta (cadastrado, fora do grupo, 5 convites) vira **selo**; a explicação vai numa linha de apoio abaixo, em texto de apoio (`--mut`).
- **Contraste:** mínimo de 4,5:1 para texto (WCAG AA) nos dois temas. Texto vermelho sobre fundo claro usa `--marca-txt`; sobre fundo escuro, `--marca-txt` também (já é o tom claro). Não use a cor da marca pura (`--marca`) em texto pequeno. Nunca passe informação só pela cor: o selo sempre tem texto.

## Filtros em chips
- Filtro de página com poucas opções (até uns 8) é **chip**, não lista suspensa. Muitas opções em filtro de filial de página (Vendedores, Links, Painel) viram chips em **uma faixa com rolagem lateral só dentro do bloco** (`data-rolagem`), e a faixa rola até a opção escolhida. Campanha, oferta e a filial de formulários e de Contatos continuam em lista com busca.
- **Sem escolha = todos.** O valor "todos" não vira chip (`data-neutro` no `<select>`); tocar no chip ativo remove só aquele filtro. Quando o valor inicial é outro (Cadastro começa em Ativos), use `data-padrao`.
- **Limpar** aparece dentro do bloco só quando o filtro está diferente do padrão.
- **Filtros conectados:** cada bloco mostra só as opções que têm registro dado os outros filtros; a opção escolhida nunca some (`AdminComponents.chipsDisponiveis`). Uma linha de resumo (`role="status"`) acima da lista diz quantos sobraram e quais filtros estão ativos.
- Um **bloco por filtro**: rótulo curto | divisor | opções (`.chips-filtro` com `.chips-rotulo` e `.chip-filtro`). A opção escolhida tem contorno e fundo suaves na cor da marca; as outras ficam sem borda (no celular ganham borda para parecerem tocáveis). O bloco ocupa a linha toda da grade de filtros.
- Altura mínima do chip: 36 px (exceção ao mínimo de 44 px dos botões, porque o bloco já dá área de toque). Texto 14 px. Contraste conferido: 4,8:1 ou mais nos dois temas.
- Como fazer: no `<select>` (que continua sendo a fonte do valor) ponha `data-rotulo="Nome curto"` e inclua o id na lista de `AdminComponents.init`. O componente esconde o select e o `<label>`, e `select.value = ...` por código já atualiza o chip. **Não** crie CSS de chip fora de `view/padrao.css`.
- Ordenação também é chip (um valor só): "Nº da filial ↑", "Nº da filial ↓", "Mais fora do grupo"...

## Botões
- **Primário** (`.btn-primary`, vermelho da marca): uma ação principal por tela ou por janela. **Secundário** (`.btn-outline`, `.vendor-small-btn`): ações comuns. **Perigo** (confirmar com `perigo: true`): excluir, desfazer, inativar; sempre com confirmação e caminho claro para desfazer.
- Ação que **não se aplica não aparece** (nada de botão que não faz nada ou que contradiz a situação: "Solicitar cadastro" em quem já solicitou).
- Nome do botão = o que ele faz ("Enviar convite do grupo", "Abrir convite e copiar oferta"). Botões relacionados ficam juntos, na mesma linha, com `gap` de 8 px e a mesma altura. Mensagem de conferência vem **depois** dos botões, nunca entre eles.

## Selos de situação
- Situação curta vira selo (`.vendor-badge` no admin, `.badge` no portal do gerente): **verde** = em dia/feito; **laranja** = pendente ou atenção; **vermelho** = problema que pede ação; **neutro** = informativo.
- O selo diz o fato com texto ("Fora do grupo", "5 convites"); nunca só pela cor. Nada de "presumido": toda situação vem de um fato registrado ou de uma marcação de alguém.

## Cartões e listas
- Lista de registros: cartão com nome, linha de detalhe em texto de apoio, selos e ações; o que é secundário não compete com o nome. Lista longa mostra um número limitado e diz quantos existem ("Exibindo 40 de 476").
- Indicador (KPI): caixa com rótulo pequeno em cima e número grande (32).

## Janelas
- Cada janela tem **uma tarefa**. Rodapé com as ações fixo, corpo com rolagem vertical, **sem rolagem lateral**; erro perto do campo. Janela aberta a partir de outra tem "Voltar".
- Seção que só existe em certos casos aparece só neles.

## Textos e nomes
- Português do Brasil, direto, sem jargão técnico. Datas `dd/mm/aaaa`; horário de Cuiabá.
- Cada tela tem **um** título de página; descrições curtas, de uma linha.
- Nome de aba, seção, selo e botão é o mesmo no menu, no título, na ajuda e no relatório. **Mudou um nome? Procure o nome antigo no código inteiro** (telas, ajudas, mensagens do Worker, exportações, testes) e confira frases quebradas depois ("Contas e contas").
- Texto que explica algo fixo some em visões compactas; mensagem que muda conforme o uso (status, erro, aviso) **nunca** pode sumir: dê a ela `id`, `aria-live` ou `role`.

## Responsividade e acessibilidade
- Conferir 320, 390, 900 e 1440 px, nos dois temas. Sem rolagem horizontal na página; rolagem lateral só dentro de uma faixa de chips.
- Botão só com ícone tem `aria-label` e `title`; chip tem `aria-pressed`; grupo de chips tem `role="group"` e `aria-label`. Respeitar `prefers-reduced-motion`.

- Nunca usar `confirm()`, `alert()` ou `prompt()` do navegador. Use `await UI.confirmar(texto, {titulo, confirmar, perigo})` e `UI.ok` / `UI.erro`.

## Antes de entregar
1. Existe um componente igual? Usei ele? Abri o elemento novo ao lado de um parecido que já existe e comparei campo, botão, cantos, cores (só variáveis) e tipografia?
2. Claro e escuro, computador e celular (320 e 390 px).
3. Nomes, selos e botões coerentes entre as três páginas e com o Worker.
4. O padrão novo que surgiu está documentado aqui?
5. Rodei `node --test tests/*.test.cjs` e `node scripts/versionar.cjs`; registrei no `CHANGELOG.md`.
6. **Eu vi a tela num navegador?** Se só testei por simulação ou por captura, digo isso na entrega.

## Destaques
- A escolha do destaque vive em `shared/portal-preferencias.js` (`destaque`, `proximos`). Não crie outra regra de destaque: use essas funções no portal e no painel.

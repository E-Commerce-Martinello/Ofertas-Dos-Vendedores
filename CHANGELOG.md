# Histórico de alterações — Portal OFICIAL

## Modal do cadastro em toda oferta, um clique só, e motivo do erro na verificação de links (Worker 1.6.37, não publicado)
- Cadastro pendente sem pedido aberto: o modal "Sua situação" volta em TODA oferta (inclusive ao recarregar) até o vendedor pedir; "AGORA NÃO, CONTINUAR" continua liberando a oferta. Convite só do grupo e telefone de não ativo continuam no máximo uma vez por dia.
- Quem acabou de ver o modal do cadastro e não pediu não vê também o aviso "sem cadastro no e-commerce": um clique só. Quem pediu recebe a confirmação. Matrícula que não é de vendedor e cadastro não ativo (sem modal) mantêm o aviso.
- Verificação de links: o Worker devolve o `motivo` da falha de rede (ex.: TimeoutError) e a recusa "O site não respondeu" agora lista o código HTTP de cada matrícula e o resultado do teste de controle. O admin registra no console (F12) a tabela de cada lote, um aviso por matrícula com erro ou inconclusiva, as matrículas sem resultado e o contexto completo se o processo parar.
- Testes: modal repete até pedir, convite do grupo uma vez por dia, aviso pulado após o modal, motivo e detalhe no Worker, registro no console.

## Modal "Sua situação" sem as caixas de seleção de cadastro e de grupo (Worker 1.6.36, não publicado)
- Removida a caixa "Solicitar o meu cadastro de parceiro": quem não tem cadastro só pode pedi-lo, então o pedido vai sempre. Quando falta só o cadastro, o botão vira SOLICITAR MEU CADASTRO.
- Removida a caixa "O número está no grupo de ofertas": a situação do grupo vem da lista importada. O portal não envia mais `declaraGrupo` e o Worker não grava mais "Declara estar no grupo" na observação do pedido do vendedor (fica vazia; pedido de troca de número mantém "ALTERAÇÃO de número já validado.").
- Limpeza: HTML, CSS (`.portal-checkbox-grupo`), ids e testes que só serviam às caixas. O portal do gerente e o caminho antigo `solicitarTelefone` continuam como estavam.

## Botão MINHA SITUAÇÃO no portal do vendedor e modal compacto no celular (Worker 1.6.35, não publicado)
- Novo botão no cabeçalho (lado oposto ao ADMIN; só o ícone no celular). Pede a matrícula e abre o mesmo modal "Sua situação": cadastro, telefone com os 4 últimos dígitos do número validado, e grupo. Fora do grupo: botão ENTRAR NO GRUPO DE OFERTAS. Telefone validado: botão ALTERAR MEU NÚMERO. "Consultar outra matrícula" no próprio modal.
- Worker: `consultarMatricula` devolve `foneFinal` (só os 4 últimos dígitos, só com telefone validado; nunca o número inteiro nem o nome). `solicitarRevisao` aceita número novo de telefone já validado apenas com `alterarTelefone=true`: vira pedido de ALTERAÇÃO em Solicitações; o número validado continua valendo até um administrador decidir.
- Modal compacto: textos curtos ("Sem cadastro", "No grupo", "Recusado"), linhas numa só linha no celular, espaçamentos e fontes menores a 480 px; erro vazio não ocupa espaço; aviso do grupo mais curto.
- Na consulta, enviar um pedido não fecha o modal: mostra a confirmação e a situação atualizada.
- Testes: consulta (matrícula inválida, tudo certo, fora da base, troca de número, só final de 4 dígitos) e Worker (final do telefone, pedido de alteração sem alterar o cadastro). `VERSION` 1.6.35.

## Correção: faixa de chips de filial passava da largura do cartão em Links (não publicado)
- O contêiner `.links-ordenacao` crescia até a largura de todas as filiais e criava rolagem lateral na página. Agora ele ocupa a linha abaixo do título, nunca passa do cartão, e a rolagem lateral fica só dentro da faixa de chips (barra fina, nas cores do tema).
- Mesmo limite de largura aplicado a `.dashboard-filtros`, `.vendor-filters` e `.chips-filtro`.

## Chips no padrão do Finance Hub nas demais abas do admin (não publicado)
- Links: "Todos os links" sai dos chips; filial (verificação e dashboard dos links) vira chips com rolagem; filtros conectados (só aparecem categorias e filiais com link) e filtros ativos na linha de resumo "Exibindo X de Y links".
- Painel (vendedores): filial em chips com rolagem; "Todos" sai de Situação; tocar no chip ativo remove o filtro e "Limpar" aparece fora do padrão.
- Solicitações: Origem sem "todas" como chip; Situação começa em Abertas, "Todas" vira o sem-escolha e o Limpar volta para Abertas.
- Levantamento: o `index.html` não tem filtro de página (só o tipo de telefone, que é formulário e continua lista); o `gerentes.html` tem Mês, Campanha e busca. Campanha pode virar chips, mas o componente hoje vive só no admin; fica como proposta.
- Só site; sem Worker nem regras do Firebase.

## Filtros da aba Vendedores no padrão do Finance Hub (não publicado)
- Chips: "todos" deixa de ser chip (tocar no chip ativo remove o filtro); botão "Limpar" no bloco quando o filtro sai do padrão; Cadastro começa em Ativos e o Limpar volta para ele.
- Filtros conectados: cada bloco (Cadastro, Telefone, Grupo, Filial) mostra só as opções com vendedores dado os outros filtros e a busca; a opção escolhida nunca some.
- Filial de Vendedores vira chips em faixa com rolagem lateral só dentro do bloco (rola até a filial escolhida).
- Linha de resumo acima da lista: "X de Y vendedores · filtros ativos".
- Textos dos chips mais curtos (Ativos, Validado, Pendente, Lista não carregada).
- `filtrar()` calcula uma vez as características de cada vendedor e reaproveita para lista e disponibilidade.
- Cores fixas de texto, fundo e borda trocadas por variáveis nas regras `.vendor-*` do `admin.html` (só onde o valor era a cor inteira).
- Testes novos: neutro/limpar/padrão, disponibilidade e filtragem conectada de Vendedores. Só site; sem Worker nem regras do Firebase.

## Documentos de padrão visual e de regras de trabalho adaptados do Finance Hub (não publicado)
- `docs/PADRAO-VISUAL.md`: regra de ouro (reutilizar o componente); tokens de tamanho de texto e cores só por variável; novas seções de botões, selos de situação, cartões e listas, janelas por tarefa, textos e nomes (um título por tela, renomear procurando o nome antigo, mensagem de status nunca some), responsividade e acessibilidade; checklist de entrega com "eu vi a tela num navegador?".
- `docs/REGRAS-DE-TRABALHO.md`: reescrito com análise de impacto, limpeza do que ficou sem uso (incluindo a segunda busca), código morto antigo só listado, regras de teste, verificação honesta (observado, sugerido, implementado, testado por simulação, validado de verdade) e erros típicos do portal.
- Só documentação. Nenhum código muda.

## Cópia da oferta com texto e banner separados (não publicado)
- CONVITE + OFERTA agora copia o texto e o banner da oferta **um de cada vez**, em itens separados na área de transferência (o Windows os mostra separados no histórico, Win+V). O texto é copiado primeiro e o banner por último: Ctrl+V cola o banner e o texto está logo abaixo no histórico. Depois da cópia, abre a conversa com o convite.
- Só o site muda. Não exige Worker nem regras do Firebase.

## Chips no padrão, textos em destaque objetivos e documentos de padrão e de regras (não publicado)
- Chips refeitos no padrão dos chips do Finance Hub (print): um bloco por filtro, com rótulo, divisor e opções; a escolhida com contorno e fundo suaves na cor da marca. Corrigido o layout quebrado em Vendedores (a regra de grade dos filtros tratava os chips como colunas soltas): agora cada bloco ocupa a linha toda. A busca e a filial vêm antes dos blocos. O CSS dos chips vive só em `view/padrao.css` (saiu de `admin.html`); as opções de ofertas (Todas, Com pendência, Ocultas) usam o mesmo estilo. Contraste conferido: 4,8:1 ou mais nos dois temas.
- Portal do gerente: o texto grande em vermelho sobre convites virou selo ("5 convites", vermelho a partir de 3; "Sem convite") com uma linha de apoio curta ("Último em 22/12/2026. Confira o telefone cadastrado."). O aviso do gerente fora do grupo e o aviso do index sobre cadastro pendente ficaram mais curtos, sem "ATENÇÃO:" nem caixa-alta, em 14 px.
- `docs/PADRAO-VISUAL.md`: novas seções "Texto em destaque e avisos" (destaque por cor e peso, não por tamanho; objetivo; contraste mínimo 4,5:1) e "Filtros em chips". Novo `docs/REGRAS-DE-TRABALHO.md` com as regras de trabalho do projeto (ler antes de mexer, escopo mínimo, checar interferência em outras partes, limpar o que ficou sem uso, seguir o padrão visual, o que exige autorização, o que dizer ao entregar).
- Só o site muda. Não exige Worker nem regras do Firebase.

## Convites pelos vendedores abordados, entradas no grupo, convite + oferta num botão só e WhatsApp Web direto (não publicado)
- Os convites passam a ser contados a partir dos vendedores já abordados (toda abordagem leva o convite), sem registro à parte: um convite por vendedor por dia, com todo o histórico de abordagens que já existe. A ação `registrarConviteGrupo` da versão anterior foi removida.
- Admin: no Contatos, a linha do vendedor mostra "Convites já enviados"; em Vendedores, abaixo da situação no grupo, aparecem "N convites enviados", "N convites e continua fora" (3 ou mais) ou "Entrou após N convites".
- Portal do gerente: com 3 convites ou mais e ainda fora, o texto pede para conferir o telefone cadastrado ou falar com o vendedor.
- Entrada no grupo: quando o painel é recalculado com a lista do grupo e um vendedor que estava fora passa a estar dentro, o Worker guarda a data e o número de convites (`base/entradasGrupo`). Na aba Links, dois totais novos: ENTRARAM APÓS CONVITE e MÉDIA DE CONVITES ATÉ ENTRAR. As entradas só passam a ser registradas daqui para a frente.
- Contatos: CONVITE + OFERTA é um botão só. Ele abre a conversa já com o convite (como hoje) e copia o banner e o texto da oferta para colar. Na sequência, os passos viraram 1) abrir o convite e copiar a oferta e 2) enviar, colar a oferta e tirar o print; ficaram COMPARTILHAR, COPIAR BANNER e COPIAR TEXTO como apoio. Saíram OFERTA DIRETA e ABRIR CONVITE.
- Contatos no computador abre direto o WhatsApp Web (reaproveitando a mesma aba); no celular continua o link normal do WhatsApp.
- Worker 1.6.34. Sem mudança nas regras do Firebase. Exige publicar o Worker e o site.

## Convites do grupo contados e botão de convite no portal do gerente (não publicado)
- Contatos (admin): ao abrir o convite do grupo para um vendedor, o Worker registra o convite em `base/convitesGrupo` (quantidade, data e hora, e quem abriu; no máximo um por vendedor por dia, guardando os últimos 30). Se o registro falhar, aparece um aviso.
- Portal do gerente, box de cadastros: cada vendedor fora do grupo mostra "Convite do grupo enviado N vezes • último em dd/mm/aaaa. Ainda fora do grupo." (ou "Nenhum convite do grupo registrado ainda.") e o botão ENVIAR CONVITE DO GRUPO. O botão abre a tela de compartilhar do celular com a mensagem do convite já preenchida (o gerente escolhe o contato; o portal não mostra telefone de vendedor). No computador, copia a mensagem.
- Worker 1.6.33: nova ação `registrarConviteGrupo`; o painel do gerente devolve `convites` dos vendedores fora do grupo e o `convite` (link e modelo da mensagem) quando alguém da filial está fora.
- O registro conta o convite **aberto** pela equipe, não a confirmação de que o vendedor leu. Convites abertos antes desta versão não foram contados.
- Sem mudança nas regras do Firebase (`base/*` continua só do servidor). Exige publicar o Worker e o site.

## Cartão da filial em Links com duas barras (não publicado)
- Cada cartão de filial ficou em dois blocos. Primeiro "sem cadastro" e "cadastrados" e, logo abaixo, a barra (verde, vermelho). Depois "fora do grupo", "no grupo" e "telefone pendente" e, abaixo, a segunda barra na ordem verde (no grupo), amarelo (telefone pendente) e vermelho (fora do grupo).
- Saiu o "pendentes" do cartão. Os vendedores ainda não verificados continuam no total do topo (SEM RESULTADO CONCLUSIVO) e aparecem como o trecho cinza da barra.
- Só o site muda.

## Atualização automática, chips de filtro e grupo na aba Gerentes (não publicado)
- Atualização automática nas três páginas: quando sai versão nova, a página recarrega sozinha, sem aviso na tela. Ela espera enquanto houver algo em andamento. No index: WhatsApp aberto, telefone sendo preenchido ou oferta preparada e ainda não compartilhada. No admin: alterações não salvas, janela aberta, verificação, importação ou salvamento em andamento, ou uso nos últimos 30 s. No portal do gerente: envio de solicitação, janela aberta, consulta em andamento ou uso nos últimos 15 s. O portal do gerente volta já logado, e o admin volta na mesma aba.
- Filtros pequenos do admin viraram chips clicáveis (o select continua por trás, então nada mais mudou): ordem e situação do painel de vendedores do dashboard, ordem dos Links por filial, status do link, situação do cadastro, do telefone e do grupo em Vendedores, WhatsApp e as duas situações das solicitações. Os filtros de filial, campanha e oferta continuam em lista, por terem muitas opções.
- Links por filial: ordenar por Nº da filial ↑ / ↓, Mais fora do grupo, Mais sem cadastro, Menos sem cadastro e Mais telefone pendente.
- Admin, aba Gerentes: ao lado do ATIVO aparece em destaque se o gerente está no grupo (NO GRUPO, FORA DO GRUPO, SEM TELEFONE CADASTRADO ou AGUARDANDO LISTA DO GRUPO). A lista se atualiza quando a lista do grupo é carregada.
- Só o site muda. Não exige Worker nem regras do Firebase.

## Grupo na aba Links, modal da filial e portal do gerente (não publicado)
- Admin, aba Links Martinello: novos totais NO GRUPO e FORA DO GRUPO (vendedores ativos) e, em cada filial, quantos estão fora e dentro do grupo. Sem a lista do grupo importada mostra "—".
- Modal da filial (ao tocar na filial): cada gerente mostra a matrícula, se o número dele está no grupo e o botão PORTAL DO GERENTE, que abre o portal já com a matrícula (entra sozinho). Abaixo, a lista dos vendedores ativos da filial com os selos Cadastro (cadastrado / sem cadastro / não verificado), Telefone (validado / pendente / sem telefone) e Grupo, com quem tem pendência primeiro e um resumo no topo.
- Portal do gerente: aviso fixo quando o número do gerente não está no grupo (com o botão do convite, se configurado) e, em "Cadastros e solicitações", o selo No grupo / Fora do grupo em cada vendedor, com resumo de quantos estão fora. `gerentes.html?matricula=...` preenche e entra, e tira a matrícula do endereço.
- Worker 1.6.32: o recálculo do painel publica `noGrupo` de cada vendedor (em `base/painelFiliais`) e `base/gerentesGrupo`; o painel do gerente devolve `gerente.noGrupo` e o convite só para quem está fora. Gerente sem telefone cadastrado conta como fora do grupo.
- Os dados do grupo só passam a existir depois do próximo recálculo do painel (abrir o admin com a lista do grupo carregada). Antes disso, nenhum aviso de grupo aparece no portal do gerente.
- Sem mudança nas regras do Firebase. Exige publicar o Worker e o site.

## Verificar o link de um só vendedor (não publicado)
- Causa: o Worker recusava a verificação ("o site não respondeu") sempre que TODOS os links do lote voltavam com 404/403/etc. Em lote de 30 isso protege contra o site bloqueando o Worker, mas ao verificar um vendedor só (botão VERIFICAR LINK da solicitação) um vendedor sem cadastro, que devolve 404, derrubava a verificação.
- Worker 1.6.31: nesse caso o Worker consulta um vendedor já verificado como controle. Se o controle responde, o site está no ar e o resultado vale (grava "Sem cadastro"); se o controle também falha, continua recusando sem alterar nada. Sem nenhum vendedor verificado para servir de controle, mantém a recusa.
- A mensagem de erro agora mostra o motivo em vez de só "verificação interrompida".
- Regra da consulta: só o redirecionamento para o cadastro do parceiro vale como "Cadastrado"; qualquer outra resposta do site (página de erro, 404, 2xx sem redirecionar, localhost) fica como "Sem cadastro". Só a falta de resposta do site continua como erro (pendente). Registros antigos "inconclusivo" e "resposta 2xx" também aparecem como "Sem cadastro".
- Exige publicar o Worker e o site.

## "Inconclusivo" passa a se chamar "Sem cadastro" e textos antigos do Sheets (não publicado)
- Na verificação de links, o resultado "Inconclusivo" agora aparece como "Sem cadastro" (selo do vendedor, aba Links, solicitações). Ele entra na contagem e no filtro "Sem cadastro" junto com o que já era "sem cadastro (indício)". Erro na consulta e resposta HTTP 2xx continuam pendentes. Os códigos gravados não mudam, então não exige o Worker novo.
- Textos que ainda citavam Sheets/planilha (aviso de verificação interrompida, Contatos, Campanhas, Configurações, Acessos, importação) agora falam do que acontece de fato.
- Só o site muda; o Worker continua o 1.6.30.

## Modal único no portal e limpeza do admin (não publicado)
- Portal: ao digitar a matrícula, um único modal mostra a situação do vendedor (CADASTRO, TELEFONE e GRUPO DE OFERTAS) e só as opções de que ele precisa. Telefone e cadastro validados: as opções de digitar o número e de solicitar cadastro não aparecem. Telefone pendente: campos do telefone (obrigatório para o vendedor ativo). Cadastro inativo ou sem e-commerce: caixa "Solicitar o meu cadastro de parceiro" (marcada). Fora do grupo: botão ENTRAR NO GRUPO DE OFERTAS com o link do convite configurado em Contatos.
- O telefone e o pedido de cadastro saem juntos em um só pedido. O botão "Solicitar cadastro" do aviso foi removido. Depois de enviar, o aviso aparece em destaque: até o cadastro ser concluído, a oferta sai com o link padrão da Martinello.
- Pedido de cadastro já aberto não é oferecido de novo (marca `base/pedidosCadastro`, apagada quando o administrador conclui ou rejeita). Pendências que não bloqueiam (cadastro e grupo) aparecem no máximo uma vez por dia por aparelho; só o telefone do vendedor ativo continua obrigatório.
- Grupo: o painel publica `g` (telefone validado está na lista do grupo) em `statusVendedor`, junto com `a` e `t`. Sem lista do grupo importada, `g` não é publicado e ninguém é tratado como fora do grupo. O link do grupo só é entregue pela consulta a quem está fora. O `g` só passa a existir depois do próximo recálculo do painel (abrir o admin com a lista do grupo carregada).
- Worker 1.6.30: a consulta da matrícula informa `fone`, `cadastroSolicitado`, `noGrupo` e `linkGrupo`; pedido de cadastro sem digitar o telefone vale também quando o telefone já foi enviado e está em análise; a ação `listarSolicitacoesTelefone` foi retirada (não é mais usada).
- Admin: removido o painel "Solicitações de telefone" da aba Vendedores e o código que só ele usava (lista antiga, recusas locais, consulta própria). O aviso de novas solicitações passou a contar só a aba SOLICITAÇÕES. Pedidos antigos que ainda estivessem só nessa lista antiga deixam de aparecer no admin.
- Sem mudança nas regras do Firebase. Exige publicar o Worker e o site juntos; site novo com Worker antigo não abre o modal (sem `fone`, nada é pedido de novo).

## Solicitação do vendedor, lista única e situação compacta (não publicado)
- Quando o aviso do portal diz que a matrícula está sem cadastro ativo ou sem cadastro no e-commerce, o vendedor pode tocar em SOLICITAR CADASTRO. Se o telefone dele já está validado (ou já foi enviado), o pedido sai com um toque; caso contrário o portal abre a janela do telefone, que é obrigatório: não há pedido de cadastro sem número de contato. Só matrículas que estão na base podem pedir; as demais continuam vendo o aviso de "não vendedor".
- Worker 1.6.29: nova ação `solicitarRevisao` (limite por IP, auditoria `criarSolicitacaoVendedor`), que grava o pedido na mesma lista das solicitações de gerentes (`base/solicitacoes`, origem VENDEDOR, campo `pede` = C cadastro / F telefone). Pedido repetido é unido ao aberto. A consulta da matrícula informa `naBase`. Recusar o telefone de um pedido fecha (ou mantém só como cadastro) a solicitação do vendedor.
- Admin: nova sub-aba Usuários → SOLICITAÇÕES (com contagem de abertas), lista única de vendedores e gerentes com filtro de origem e de situação. Cada pedido mostra três selos compactos e coloridos (CADASTRO, TELEFONE, E-COMMERCE) e o que foi solicitado, no mesmo formato para as duas origens. Botões: REVISAR VENDEDOR (abre o cadastro quando o pedido é só de cadastro), RECUSAR TELEFONE, VERIFICAR LINK, CONCLUIR, REJEITAR. O aviso de solicitações abertas leva para essa sub-aba.
- A lista antiga "Solicitações de telefone" (Usuários → Vendedores) fica só para pedidos antigos ainda abertos; os novos não entram nela. Pode ser removida quando estiver vazia.
- Sem mudança nas regras do Firebase. Exige publicar o Worker e o site juntos.

## Link de parceiros só para vendedor com link verificado (não publicado)
- O portal do vendedor passa a usar o link de parceiros apenas quando a verificação do link no e-commerce deu "verificado" (a página do parceiro redireciona). Vendedor ativo com link inconclusivo, não localizado ou nunca verificado recebe um aviso ("sem cadastro no e-commerce, peça ao seu gerente para solicitar o cadastro") e pode gerar a oferta com o mesmo link padrão das matrículas que não são de vendedor.
- Worker 1.6.28: a consulta da matrícula informa `linkVerificado`, lendo a última verificação (`base/linksStatus`); sem ela, usa a do espelho do cadastro e a guarda. A verificação seguinte manda: quando o e-commerce cadastrar o vendedor e o link for verificado (automática ou pela aba Links), ele volta a usar o link de parceiros.
- O início de compartilhamento continua sendo contado normalmente para esses vendedores.
- Exige publicar o Worker e o site. Site novo com Worker antigo mantém o comportamento anterior.

## Regras do antispam editáveis em Configurações (não publicado)
- Nova área "Antispam" em Configurações: liga ou desliga, limite de ofertas, janela em minutos e tempo do 1º e do 2º bloqueio do dia (o 3º continua até o administrador liberar).
- Vale para o próximo clique de qualquer vendedor (o Worker guarda a regra por até 30 segundos). Desligado, ninguém é bloqueado e os bloqueios em vigor deixam de valer.
- Valores fora da faixa são recusados; a alteração fica na auditoria. O quadro Antispam do Dashboard mostra a regra em vigor.
- Worker 1.6.27: exige publicar o Worker e o site. Não muda as regras do Firebase.

## Dashboard por vendedor e antispam (não publicado)
- Dashboard: nova lista de vendedores ativos com ofertas geradas, ofertas diferentes e última geração. Filtros por filial, situação (já geraram / não geraram nenhuma), ordem (mais, menos, nome) e busca por nome ou matrícula. Segue o período, a campanha e a oferta escolhidos no topo. Toque no vendedor para ver as ofertas dele.
- Dashboard: ranking das ofertas mais geradas na filial escolhida (ou em todas).
- Antispam (Worker 1.6.26): 20 ofertas geradas por matrícula em 10 minutos bloqueiam a matrícula. Bloqueio de 30 min, depois 2 h na reincidência do mesmo dia e, a partir do 3º, só o administrador libera. O início bloqueado não é contado.
- Vendedor bloqueado vê o aviso ao validar a matrícula e no clique seguinte. O envio já em andamento não é interrompido.
- Painel: quadro "Antispam" no Dashboard com matrículas bloqueadas agora, alertas anteriores e botão Liberar. A liberação fica na auditoria.
- Portal: o início passa a ser enviado em modo CORS para poder ler o aviso do servidor.
- Dados novos ficam em `base/bloqueios`, `base/antispam` (apagado todo dia) e `base/alertasSpam` (90 dias). Não exige mudar as regras do Firebase.
- Exige publicar o Worker e o site.

## Dashboard: filial no ranking de vendedores e textos sem Google Sheets (não publicado)
- O ranking de vendedores do Dashboard mostra nome, matrícula e a filial.
- Textos que ainda citavam o Google Sheets (Dashboard, solicitações de telefone, configurações) agora citam o Worker/Firebase. As instruções de colar linhas copiadas de uma planilha foram mantidas.

## Inícios registrados sem janela e sem limite (não publicado)
- Cada vez que o vendedor gera uma oferta o início é contado, mesmo que seja logo depois de outro (antes: um por matrícula e oferta a cada 10 minutos, no navegador e no Worker).
- O limite de 2.000 inícios por dia foi retirado. Acessos ao portal continuam com limite de 4.000 por dia.
- Um reenvio do mesmo clique pela rede (mesmo identificador) continua sendo descartado, para não contar em dobro.
- Exige publicar o Worker e o site.

## Firebase 10.14.1 e conexão mais direta em redes sem WebSocket (não publicado)
- Firebase das páginas atualizado de 9.0.2 para 10.14.1 (mesma API compat). A 9.0.2 não tinha o recurso de forçar o modo alternativo de conexão.
- Se o navegador já registrou falha de WebSocket, o site vai direto ao modo alternativo (long polling) em vez de tentar o WebSocket de novo. Sem falha anterior, o Firebase decide sozinho.
- Admin: a espera pela cópia do cadastro no Firebase subiu de 4 para 10 segundos antes de ler pelo servidor; mensagem antiga "usando a planilha" trocada.
- Ícone de aba nas três páginas (acaba com o 404 do favicon).

## Política de segurança: libera o modo alternativo do Firebase (não publicado)
- Em redes que bloqueiam WebSocket, o Firebase usa "long polling", que carrega scripts de `*.firebaseio.com`. A política bloqueava isso e as ofertas não carregavam (admin vazio, imagens padrão). Liberado `https://*.firebaseio.com` em script-src, com teste.

## Política de segurança: libera Google Fonts e SheetJS (não publicado)
- A política publicada na varredura bloqueava a fonte Montserrat (Google Fonts) e o leitor de planilhas (SheetJS, usado nas importações). Liberados `fonts.googleapis.com`, `fonts.gstatic.com` e `cdn.sheetjs.com`.
- Teste novo confere que todo domínio externo usado nas páginas e nos scripts está liberado na política.

## Imagens: política de segurança aceita também endereços http (não publicado)
- A política de segurança de conteúdo passou a aceitar imagens vindas de endereços `http://` (além de https, data e blob). Ofertas cujo link de imagem ainda use http deixavam de carregar e caíam na imagem padrão "OFERTAS CARREGANDO".

## Varredura: limites, limpeza, segurança das páginas e código morto (não publicado)
- Worker (exige publicar de novo): limite de tentativas por IP — 10 matrículas de gerente erradas por 10 minutos bloqueiam o IP (resposta 429); consultas públicas limitadas a 900 por 10 minutos por IP. Falha aberta se o banco estiver fora. Contadores em `base/tentativas`, apagados na limpeza diária.
- Worker: a liberação de permissão de ofertas passa a valer 10 minutos por instância (antes era para sempre).
- Worker: a limpeza diária também roda pelo Cron; a guarda dos contatos acompanha o prazo de "abordado" (0 = para sempre guarda 400 dias; antes apagava com 90 dias); janela de eventos antigos apagados aumentada.
- Worker: aviso no log quando a cópia do cadastro passa de 1,5 MB; rota aberta `/versao` mostra o número do Worker no ar (VERSAO_WORKER 1.6.24).
- Site: o status de telefone/matrícula do vendedor deixa de ser lido direto do Firebase e passa só pelo Worker (assim o limite de tentativas vale). Regras do Firebase (exigem publicar): `statusVendedor` sem leitura pública e remoção do nó legado `gestaoVendedores`.
- Páginas: política de segurança de conteúdo (bloqueia objetos, `base` externo, scripts de origens não listadas) e `noindex` no admin e no portal. Sem SRI nos scripts de CDN: o cálculo dos hashes precisa de internet.
- Código morto removido: `vendor-management.js` e 10 funções sem uso.
- CI: os testes passam a rodar também a cada envio ao `main`; arquivo renomeado para `validacao.yml`.
- Novo `docs/RECUPERACAO-CONTA-PRINCIPAL.md`; `VERSION` atualizado.

## Versão dos arquivos por conteúdo; teste obsoleto corrigido (não publicado)
- Corrigido um risco real da remoção do Apps Script: vários arquivos mudaram sem trocar o número `?v=` nas páginas, e o navegador podia continuar usando a cópia antiga. Agora `scripts/versionar.cjs` grava em cada página o `?v=` pelo conteúdo do arquivo (e o identificador de build); um teste novo falha se alguém esquecer de rodá-lo.
- Teste "falha de atualização invalida cache" reescrito: testava um caminho (JSONP) que não existe mais; agora cobre a tolerância de 15 minutos e a invalidação do cache.
- Removido o link órfão de "abrir backup" da área de segurança.

## Remoção total do Apps Script (não publicado)
- Site: apagados o código do Apps Script (admin e coletor), seus backups, o workflow de diagnóstico, os scripts de preparação e os testes que só os cobriam. O site não tem mais URL, JSONP, formulário em iframe nem reserva para o Google.
- Worker (exige publicar de novo e é o único servidor): sem proxy para o Apps Script, sem `APPS_SCRIPT_URL`/`COLETOR_APPS_SCRIPT_URL` e sem as chaves `base/ativo`, `base/painel`, `base/leitura`, `base/dashboard`, `base/links`, `base/coletor`, `base/independente`; tudo é atendido pelo Firebase. Sem as filas para a planilha (`pendentes`, `painelPendente`, `configPendente`, `whatsappPendente`, `fila`). Auditoria e limpeza ficam sempre ligadas.
- Removido o botão "Backup da planilha" (a planilha deixou de existir); continuam EXPORTAR e BAIXAR BACKUP COMPLETO.
- Se o banco ou o segredo do Firebase falhar, o Worker responde com mensagem clara em vez de estourar erro.
- Reúne no mesmo Worker a liberação automática de permissão de ofertas e a correção da verificação de link (404 inconclusivo).
- Depois de publicar o Worker, as variáveis `APPS_SCRIPT_URL` e `COLETOR_APPS_SCRIPT_URL` podem ser apagadas do Cloudflare.

## Verificação de link: 404 não vale como "sem cadastro" (não publicado)
- Worker: o site da Martinello responde 404 às consultas que saem do Cloudflare, mesmo com o cadastro certo, e isso gravava vendedores como "sem cadastro". Agora 404/410 viram "inconclusivo", e um lote inteiro de 404 não grava nada. Só o redirecionamento para localhost continua valendo como sem cadastro.
- Para voltar a ter resultado real é preciso liberar a consulta na Wake, ou desligar `base/links` para a consulta manual voltar ao Apps Script.

## Caixas de seleção do painel: digitar leva à opção (não publicado)
- As listas do painel (filiais, ofertas, prazo de abordado, filtros) deixam de ser um campo de texto só de leitura e viram caixa de seleção: sem cursor piscando e sem teclado ao tocar.
- No computador, digitar (com a lista aberta ou fechada) vai para a opção correspondente, sem acento e sem diferenciar maiúsculas; Enter escolhe.
- No celular o teclado não abre sozinho: só ao tocar em "Digitar", dentro da lista.

## Matrícula do gerente sem zero à esquerda (não publicado)
- Portal dos gerentes: o campo da matrícula aceita só números e remove zeros à esquerda ao digitar, colar ou entrar, como no portal do vendedor (ex.: 0123 vira 123).

## Sequência de contatos sobrevive à recarga da página (não publicado)
- Ao voltar do WhatsApp o navegador do celular pode recarregar o painel e a sequência se perdia. Agora ela fica guardada na aba (só matrículas, posição, passo e oferta; nunca nomes ou telefones) e volta no mesmo vendedor e passo. Some ao encerrar, sair do painel, fechar a aba ou passadas 12 horas.

## Administrador liberado para ofertas automaticamente (não publicado)
- Worker: ao entrar no painel, quem está na lista de administradores recebe sozinho a permissão de gravar ofertas no Firebase (`adminUids/<uid>`); ao ser removido na aba Acessos, a permissão é retirada. Não é mais preciso copiar o UID à mão. Regras do Firebase não foram alteradas.

## Grupo do WhatsApp só com números, associados aos cadastros (não publicado)
- Importação (arquivo ou texto): lê apenas o telefone; nomes e demais colunas são descartados no navegador e no Worker. Nomes de importações antigas deixam de ser expostos e somem na próxima importação.
- A aba mostra a contagem de pessoas no grupo: números associados automaticamente a vendedores ativos, gerentes, cadastros inativos e sem associação. As listas de "Sem associação" e "Inativos" são só informativas (sem identificação manual).
- Removidos: identificação manual (tela, ações do Worker e uso nas regras), Rubi no nome do participante como prova de titularidade, "Padronizar números já importados" e código sem uso.
- Regras de telefone: titularidade só vem do cadastro validado e da ausência de outro titular; estar no grupo apenas informa presença. Pedido de telefone presente no grupo e sem outro titular entra como PENDENTE (validação continua com o administrador).
- Worker (exige publicar de novo). As identificações antigas ficam guardadas no banco, sem efeito. Cópias do Apps Script aposentado não foram alteradas.

## Prazo para o vendedor abordado voltar à lista de contatos (não publicado)
- Antes, quem era marcado como abordado ficava fora da lista até sair dos últimos 500 contatos. Agora há o seletor "Abordado fica fora da lista por" (1, 3, 7, 14, 30 dias ou para sempre; padrão 7), salvo no Firebase e igual para todos os administradores.
- Worker (exige publicar de novo): ação salvarConfigAbordagem (com auditoria); a lista de contatos recentes devolve o prazo. Sem o Worker novo o padrão de 7 dias vale e o seletor não salva.

## Aba Links: filial em cartão clicável e telefones pendentes em laranja (não publicado)
- Cada filial do ranking virou um cartão clicável (abre os gerentes), sem sublinhado pontilhado.
- Quando há vendedores sem telefone validado, aparece "N telefones pendentes" em laranja e uma faixa laranja logo abaixo da barra da filial; sem pendentes, nada aparece.

## Gerente da filial na aba Links; listas de seleção sem digitação (não publicado)
- Aba Links Martinello: clicar no nome da filial abre uma janela com os gerentes dela (nome, matrícula, situação e telefone), com botões WHATSAPP e LIGAR.
- Listas de seleção (filiais, ofertas, campanhas): só escolhem entre as opções existentes, sem campo para digitar. Removidos os campos de busca antigos e o código que não servia mais.

## Recusar telefone de vendedor; lista atualiza na hora ao salvar revisão (não publicado)
- Admin, Solicitações de telefone: botão RECUSAR (telefone não encontrado no WhatsApp). O pedido sai da lista; um pedido novo da mesma matrícula volta a aparecer.
- Portal do vendedor: matrícula com telefone recusado volta a pedir o número, com aviso de que o anterior foi recusado por não ser encontrado no WhatsApp. Pedidos antigos guardados no aparelho são conferidos uma vez por visita.
- Worker (exige publicar de novo): nova ação recusarSolicitacaoTelefone (apaga o pedido feito, guarda a recusa, libera reenvio no mesmo dia, registra na auditoria); a consulta pública devolve recusado/motivo.
- Salvar o cadastro de uma revisão atualiza a linha e a lista de solicitações imediatamente, sem esperar a conferência completa.

## Concluir solicitação confere o link; aviso ao gerente; portal dos gerentes atualiza em 1 minuto (não publicado)
- Admin: ao CONCLUIR um pedido de cadastro (não CT), o link do vendedor é conferido na hora, em segundo plano.
- Worker: cada verificação de link guarda a situação do vendedor (base/linksStatus) e o painel dos gerentes usa sempre a verificação mais recente, sem esperar o recálculo da lista da filial.
- Worker: o painel do gerente devolve as solicitações dele resolvidas nos últimos 14 dias; leituras grandes têm memória de 20 s.
- Portal dos gerentes: aviso "Solicitação concluída" (ou "não aceita") com botão ENTENDI, lembrado neste aparelho; atualização automática a cada 1 minuto (antes 5) e ao voltar para a aba.

## Solicitações de gerentes mais claras (não publicado)
- Cada solicitação mostra o que foi pedido (ATUALIZAR TELEFONE, NOVO TELEFONE, VALIDAR TELEFONE, TELEFONE JÁ CADASTRADO ou CT TEMPORÁRIO), o telefone pedido, o que já está no cadastro, a situação do vendedor no e-commerce, a observação do gerente e o que fazer para resolver.
- Avisos no cartão: vendedor inativo ou não localizado, sem cadastro no e-commerce (o link é conferido sozinho depois) e link ainda não verificado. Botão VERIFICAR LINK no cartão.
- Data no horário de Mato Grosso, em formato legível.

## Links Martinello: verificação automática (não publicado)
- Worker: gatilho agendado (Cron) confere sozinho até 30 links por rodada, só de vendedores ativos: primeiro os nunca verificados, depois inativos/erro há mais de 1 dia, depois ativos há mais de 7 dias. Só roda se a verificação de links estiver sob o Worker (base/links ligado). Precisa criar o gatilho Cron no Cloudflare.
- Admin: depois de importar vendedores novos, a verificação dos "não verificados" roda sozinha em segundo plano.
- Admin: botão VERIFICAR em cada vendedor da lista de links.
- Popup: avisa quando um vendedor ativo passa a ter link inativo no e-commerce (a primeira leitura da sessão só serve de referência).

## Popup de avisos no admin: revisão de telefone e solicitações de gerentes (não publicado)
- Admin: aparece um popup quando chegam revisões de telefone de vendedores ou solicitações de gerentes. Ao entrar, avisa o que já está aberto; depois, só o que chegou novo (a conferência acontece na sincronização que o admin já faz).
- O popup tem "Ver telefones" e "Ver gerentes" (abrem a área certa), e "Fechar". Se chegar mais coisa com ele aberto, os números somam.
- Removido o arquivo vazio presenter/pendencias-presenter.js.

## Portal dos gerentes: "Todo o período" calculado pelo Worker, sem Apps Script (não publicado)
- Worker: o painel por contadores (Firebase) aceita mes="todos" e soma todos os meses contados desde o início da contagem. Com isso o "Todo o período" não depende mais do Apps Script, quando os contadores estão ligados.
- O Gerentes.gs com "todos" continua como reserva para quando os contadores estiverem desligados. Cópia anterior do Worker guardada em infrastructure/backup.

## Portal dos gerentes: só vendedores ativos e filtro "Todo o período" (não publicado)
- Gerentes: a lista, o ranking e os totais passam a considerar só vendedores ATIVOS (o card duplicado "Cadastros ativos" saiu; "Vendedores ativos" no lugar).
- Gerentes: o filtro de mês abre em "Todo o período" (opção nova, antes dos meses). Exige atualizar Gerentes.gs no Apps Script ADMIN; até lá, o portal volta sozinho para o mês atual (aviso transitório no código, remover depois).
- Apps Script (Gerentes.gs): aceita mes="todos" e soma todos os eventos lidos (os 12.000 mais recentes por aba, como já era). Cópia anterior guardada em infrastructure/backup.

## Importação de vendedores inativa quem saiu do relatório (não publicado)
- Quem está ativo na base e não aparece no relatório importado passa a ser INATIVADO automaticamente (desligado ou mudou de cargo). A caixa de marcar saiu.
- A prévia mostra quantos serão inativados e lista os casos como "INATIVAR". Se forem mais de 20% da base (e mais de 30), o aviso fica em destaque e a confirmação pede cuidado extra.
- Cadastros feitos manualmente continuam sendo mantidos (regra do Apps Script/Worker, sem mudança).

## Endereço limpo após atualização automática (não publicado)
- Depois que o portal recarrega sozinho para pegar a versão nova, o parâmetro portal_atualizado some da barra de endereço (os demais parâmetros e o # são mantidos).

## Sem aba de rascunhos: importação entra oculta e só exibe sem pendências (não publicado)
- Ofertas: a aba "Rascunhos" saiu. Tudo fica na lista de ofertas; oferta oculta é a "programada/em preparo".
- Importação: as ofertas entram sempre OCULTAS, com as pendências marcadas (título, link, texto, datas, imagem, campanha).
- Oferta com pendência não pode ser exibida. Em "Mostrar" em lote, as prontas são exibidas e as pendentes continuam ocultas e selecionadas, com opção "Corrigir agora" (abre uma por vez).
- Filtros da lista: Todas, Com pendência, Ocultas. Selecionar todas vale para o filtro visível.
- Salvar com "Ocultar" marcado aceita oferta incompleta (só o título é obrigatório).
- Contatos em lote: ofertas com pendência não aparecem para envio.
- Botão temporário "Mover rascunhos antigos" copia rascunhos já existentes para a lista como ocultos (some quando não houver mais).
- Contatos (sequência): passo a passo por vendedor — 1) convite do grupo, 2) oferta, 3) print da conversa e voltar; o botão do passo da vez fica em destaque.
- Removidos: campo rascunho nas regras da vitrine/horário/preferências e funções de rascunho sem uso.

## Contatos em lote: modo sequência e seletores sem teclado (não publicado)
- Contatos: modo sequência. Um vendedor por vez, com "Abrir WhatsApp com a oferta", "Já enviei — próximo" (registra o contato e abre o seguinte), "Pular" e resumo final com os pendentes.
- Contatos: quem já foi abordado sai da lista de seleção (opção "Mostrar já abordados" para ver todos).
- Contatos: com uma única oferta ativa, ela passa a vir selecionada.
- Seletores de filial, oferta e filtros do painel: deixaram de abrir o teclado ao tocar. A busca por texto aparece dentro da lista só quando há mais de 8 opções.

## Aba Gerentes: lista com 10 e solicitações primeiro (não publicado)
- A lista de gerentes cadastrados mostra 10 com rolagem e tem o botão "Expandir" para mostrar todos.
- As solicitações de gerentes passaram para o topo da aba Gerentes.

## Aba Usuários com Vendedores e Gerentes; cadastro de gerentes por colagem (não publicado)
- A aba "Vendedores" passou a se chamar "Usuários" e tem duas abas internas: Vendedores (como era) e Gerentes.
- Gerentes: cadastro de vários de uma vez colando as linhas da planilha (Cadastro, Nome, Cargo, Contato, Email, Código). Mostra uma prévia com novo, atualizar, já cadastrado e erro antes de gravar. O código da filial (F01) identifica a filial. Cargo e e-mail não são gravados.
- O cadastro individual e as solicitações de gerentes saíram das caixas recolhíveis e ficam na aba Gerentes.

## Modo escuro dos gerentes e login do admin (não publicado)
- Portal de gerentes: corrigido o modo escuro, que deixava painéis brancos com texto claro.
- Login do admin: removidos o selo de ambiente e os textos explicativos (ficam só as mensagens de erro) e incluída a opção "Lembrar login neste aparelho".

## Datas no horário do administrador (não publicado)
- Ao cadastrar ou editar ofertas, destaques e horários do rodízio, o painel usa o horário do lugar onde você está (Mato Grosso, por exemplo). O banco e o portal continuam em horário de Brasília: não há migração e as ofertas existentes não mudam.
- Lista, fila de destaques, prévia e importação também são convertidas.

## Ações em massa nas ofertas (não publicado)
- Com ofertas selecionadas: Ocultar, Mostrar, Destacar, Tirar destaque e Excluir (até 100). Tudo ou nada; se alguma oferta mudou em outra sessão, nada é alterado.

## Botão Detalhes no admin (não publicado)
- Ao lado do Tema: esconde ou mostra os textos explicativos fixos. A escolha fica salva no navegador. Mensagens de status e de erro nunca são escondidas.

## Fila de destaques com rodízio (não publicado)
- Várias ofertas destacadas entram numa fila ordenável; o portal mostra uma por vez. Troca a cada X horas ou em horários fixos, na ordem da lista ou embaralhada (cada rodada passa por todas antes de repetir).
- Calculado pelo relógio: nada é gravado a cada troca. Cada oferta mantém o período do seu destaque.
- Prévia dos próximos 7 dias no painel, com aviso de períodos sem destaque.
- Configuração em `vitrineOfertas/rodizio` (leitura pública, escrita só pelo painel; sem mudança nas regras do Firebase).

## Ocultar oferta (não publicado)
- "Manter como rascunho" virou "Ocultar". Oferta ativa pode ficar oculta: continua valendo nas datas, mas não vai para a vitrine nem para a lista do portal. Atalho na lista (olho).

## Janela própria de confirmação (não publicado)
- `UI.confirmar` substitui todas as caixas do navegador (19 pontos). Esc ou clique fora cancela.

## Importar ofertas: área de arquivo padronizada e colar do Sheets (não publicado)
- Mesma caixa de clique/arraste do cadastro; escolher o arquivo já analisa.
- Novo campo para colar as células copiadas do Google Sheets (aceita tabulação).

## Topo do admin (não publicado)
- Portal de ofertas, Portal de gerentes e Sair em linha, abaixo do título (empilhados no celular); selo do portal removido do painel.

## Padrão visual dos três portais (não publicado)
- Seis tamanhos de texto, medidas pares, botões e campos com 44 px, cantos 8/12, cores únicas.
- Filtros de vendedores em grade regular. Regras em `docs/PADRAO-VISUAL.md`.
- Portal do vendedor no celular: campo e botão sem texto cortado. Regra de leitura obrigatória em `docs/PADRAO-VISUAL.md`.

## 1.6.21 — Etapa 6b: desligar o Apps Script (não publicado)

- Worker: ranking, limites diários, auditoria, pedidos de telefone, filiais da importação e limpeza, quando `base/independente` estiver ligado.
- Painel: recalcula telefones associados, indicadores por matrícula e listas das filiais (`model/derivados.js`).
- Apps Script: `Independencia.gs` (`ativarIndependencia` / `desativarIndependencia`).
- Tudo nasce desligado.

## Etapa 6a: backup completo e exportação para Excel (não publicado)
- Botões em Configurações, só para a conta principal. Publicar o Worker antes do site.

## Etapa 5d: portal dos gerentes por contadores (não publicado)
- Worker soma cada compartilhamento e junta com a lista da filial. Ligado por `ativarContadorGerentes`.

## Etapa 5c: verificação de links pelo Worker (não publicado)
- Ligada por `ativarLinksFirebase`; planilha continua recebendo a cópia.

## Etapa 5b (parte 2): dashboard e auditoria pelo Firebase (não publicado)
- Eventos guardados por dia e auditoria espelhada. Ligado por `ativarDashboardFirebase`, depois de Worker e site.

## Etapa 5b (parte 1): login e abertura do painel pelo Firebase (não publicado)
- Worker responde login, capacidades e sincronização do painel. Ligado por `ativarLeiturasFirebase`.

## Etapa 5a: administradores, contatos e solicitações dos gerentes pelo Firebase (não publicado)
- Gravação e lista pelo Worker; planilha vira cópia. Histórico de 90 dias. Ligado por `ativarPainelFirebase`.

## Etapa 4: coletor público pelo Firebase (não publicado)
- Consultas do vendedor respondidas pelo Worker a partir do Firebase; eventos em fila, copiados para a planilha.
- Ligado por `ativarColetorFirebase`. Publicar o Worker ANTES do site (nova rota `/portal-evento`).

## Etapa 3 (parte 1): convite, campanhas e gerentes no Firebase (não publicado)
- O Worker lista e salva; a planilha recebe a cópia a cada 1 minuto.
- Ligado por `ativarConfiguracoesFirebase`.

## Etapa 2: lista na hora e WhatsApp no Firebase (não publicado)
- O Worker atualiza a cópia do painel ao salvar; a lista reflete sem esperar a planilha.
- Lista do grupo e identificações gravadas no Firebase, após `ativarWhatsAppFirebase`.

## Cadastro de vendedores no Firebase (não publicado, desligado por padrão)
- Worker atende salvar e importar funcionários quando `base/ativo` está ligado.
- `BaseFirebase.gs`: ativar, comparar, desativar e copiar para a planilha a cada 1 minuto.
- Nenhuma regra nova do Firebase: `base/` só é acessível pela conta de serviço.

## Vitrine com imagens guardadas no navegador (não publicado)
- O portal do vendedor faz uma única assinatura das ofertas (antes: leitura + assinatura).
- O painel publica `vitrineOfertas` (textos e datas) e `vitrineImagens/{código}`; o portal baixa cada imagem uma vez e guarda no navegador.
- Sem a regra nova ou sem vitrine publicada, o portal continua lendo `ofertasMartinello`.
- Requer aplicar `database.rules.OFICIAL.json` e abrir o painel admin uma vez após publicar.

## 14/12/2026 — imagens antigas e painel de gerentes pelo Worker
- Admin → Configurações → Otimizar imagens (ofertas e rascunhos já gravados).
- `Gerentes.gs` publica os painéis em `painelGerentes` (privado) e o Worker responde a partir dali; exige o segredo `FIREBASE_SERVICE_ACCOUNT`. Sem o segredo, nada muda.

## 14/12/2026 — portal de gerentes mais rápido
- Painel do mês atual preparado a cada 10 min (6h–22h) após executar `ativarPainelGerentesRapido`; gravações descartam o preparado.
- Filtro de eventos por mês sem `Utilities.formatDate` linha a linha. Atualizar `Gerentes.gs` e `Refinamento.gs`.

## 14/12/2026 — portal do vendedor mais rápido
- Matrícula e telefone validado consultados no Firebase (`statusVendedor`: só ativo/validado), com o coletor como reserva.
- Campanha consultada em paralelo; a última obtida vale por até 15 min enquanto atualiza.
- Exige regra nova, `Refinamento.gs` e executar `ativarEspelhoFirebase` outra vez.

## 14/12/2026 — espelho no Firebase (passo A)
- Lista de vendedores abre por uma cópia no Firebase (`cadastroAdmin`, só leitura para administradores); planilha continua sendo a base.
- Exige regra nova, `Refinamento.gs` e executar `ativarEspelhoFirebase`. Volta atrás: `desativarEspelhoFirebase`.

## 14/12/2026 — linha do vendedor imediata
- Após salvar, a lista mostra o dado novo sem esperar a sincronização; leituras anteriores à gravação são descartadas.

## 14/12/2026 — desempenho e imagens
- Imagens novas: até 1000 px e qualidade 80%.
- Painel atualiza logo após salvar (antes podia esperar até 30 s); login com uma consulta a menos.
- Apps Script ADMIN: planilha aberta uma vez por execução e abas lidas uma vez por sincronização (atualizar `Code.gs` e `Refinamento.gs`).

## 14/12/2026 — modal de edição do vendedor
- Correção: número que só existia no histórico volta a aparecer no campo profissional e pode ser apagado (atualizar `Refinamento.gs`).
- Removidos o quadro de telefone histórico e o botão de confirmação manual; número informado fica confirmado ao salvar.
- Para remover um número, basta apagar o campo e salvar (a limpeza do histórico exige atualizar `Refinamento.gs` no Apps Script ADMIN).

## 14/12/2026 — emojis na oferta direta e no convite
- Os links com texto pronto passam a usar api.whatsapp.com/send; o redirecionamento do wa.me corrompia os emojis.

## 14/12/2026 — importação dos participantes do grupo
- Celulares exportados pelo WhatsApp sem o nono dígito (+55 DDD + 8 dígitos) passam a ser completados e aceitos.

## 14/12/2026 — migração do telefone histórico (script; envio ao GitHub não executa nada)
- Novo arquivo `infrastructure/apps-script/admin/MigrarHistoricoValidado.gs`: telefone histórico validado passa a ser o profissional quando não há outro; o mesmo número já preenchido é apenas confirmado.
- Cópia dos códigos anteriores em `infrastructure/backup/2026-12-14/`.
- O envio ao GitHub não atualiza o Apps Script nem a planilha.
- Backup do estado anterior: branch `backup/oficial-antes-migracao-telefone-2026-12-14`.

## 1.6.19-rc.1 (19/11/2026) — integração preparada
- Código importado da homologação `E-Commerce-Martinello/Ofertas-Dos-Vendedores-Teste` no commit `659a67bcf5eddb5fa82c22636787420a5014786c`.
- Portal de Gerentes; cadastro, autorização por matrícula e solicitações filtradas por filial.
- Campanhas geral/individual com `utm_source=grupo_zap`, `utm_campaign` definida e `utm_id=vendedores_zap`, com opções avançadas.
- Sincronização de administração, validação e escrita segura de vendedores/telefones, melhorias de interface e diagnóstico local de uso.
- Arquivos de fonte dos dois Apps Scripts, Worker e testes disponíveis para integração externa.
- **Esta branch não foi implantada na main de produção e não atualizou os serviços externos.** Consulte `docs/IMPLANTACAO-OFICIAL-v1.6.19.md`.

## Base anterior
Commit da main: `78ad21664822f1495d66d2e9137b4bfe09a08c10`.

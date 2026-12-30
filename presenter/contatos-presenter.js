// Martinello 1.6.7 — filas de contato manual. Não envia WhatsApp sem confirmação.
// Cadastro e identificação ficam no Firebase; nenhuma lista pessoal é persistida no navegador.
const ContatosPresenter = {
  selecionados: new Set(),
  seq: null,
  carregando: false,
  registros: [],
  maximo: 20,
  limiteLista: 12,
  contatosRecentes: [],
  abordagemDias: 7,
  // Vendedores abordados dentro do prazo configurado (fora dele voltam para a lista).
  _abordados() { return ContatosSequencia.abordados(this.contatosRecentes, this.abordagemDias); },
  receberAbordagem(dias) {
    if (Number.isInteger(dias) && dias >= 0) this.abordagemDias = dias;
    const sel = document.getElementById('contatosAbordagemDias');
    if (sel) sel.value = String(this.abordagemDias);
  },
  async salvarAbordagem() {
    const sel = document.getElementById('contatosAbordagemDias'), dias = Number(sel.value), antes = this.abordagemDias;
    this.abordagemDias = dias; this.renderizar();
    try {
      AdminSync.exigirEdicao();
      await GoogleSheetsService.salvarConfigAbordagem(dias);
      UI.ok(dias ? `Abordados ficam fora da lista por ${dias} dia(s).` : 'Abordados ficam fora da lista para sempre.');
    } catch (e) {
      this.receberAbordagem(antes); this.renderizar();
      UI.erro('Não foi possível salvar o prazo: ' + (e.message || e));
    }
  },
  contatosCarregados: false,
  bannerCache: null,
  configCarregada: false,
  configCarregando: false,
  mensagemPadrao: '[SAUDACAO] [NOME], temos um grupo para compartilhar ofertas e novidades da Martinello. Gostaríamos de convidar você a participar: [LINK_GRUPO]',
  _statusConfig(msg, erro=false) {
    const el = document.getElementById('contatosConfigStatus');
    if (el) { el.textContent = msg; el.className = erro ? 'contatos-config-status erro' : 'contatos-config-status'; }
  },
  async carregarConfig() {
    if (this.configCarregada || this.configCarregando) return;
    this.configCarregando = true;
    this._statusConfig('Carregando convite salvo…');
    try {
      const dados = await GoogleSheetsService.listarConfigContatos();
      if(EdicaoSegura.sujo('convite'))return;
      this.revision=dados.revision;
      const link = document.getElementById('contatosLinkGrupo');
      const modelo = document.getElementById('contatosConviteModelo');
      if (link) link.value = dados.linkGrupo || '';
      if (modelo) modelo.value = dados.mensagemConvite || this.mensagemPadrao;
      this.configCarregada = true;
      this._statusConfig(dados.linkGrupo ? 'Convite salvo e pronto para usar.' : 'Configure o convite uma vez e salve.');
      this.renderizarFila();
    } catch (erro) {
      this._statusConfig('Não foi possível carregar as configurações: ' + (erro.message || erro), true);
    } finally {this.configCarregando=false;}
  },
  async salvarConfig() {
    const link = document.getElementById('contatosLinkGrupo')?.value.trim() || '';
    const mensagem = document.getElementById('contatosConviteModelo')?.value.trim() || '';
    if (!/^https:\/\/chat\.whatsapp\.com\/[a-zA-Z0-9]+(?:\?[a-zA-Z0-9_=&%-]+)?$/.test(link)) {
      this._statusConfig('Informe o link válido de convite do grupo.', true); return;
    }
    if (mensagem.length < 10 || mensagem.length > 1000 || !mensagem.includes('[LINK_GRUPO]')) {
      this._statusConfig('A mensagem deve conter [LINK_GRUPO] e ter até 1.000 caracteres.', true); return;
    }
    const btn = document.getElementById('btnSalvarConfigContatos');
    if (btn) btn.disabled = true;
    this._statusConfig('Salvando…');
    try {
      AdminSync.exigirEdicao();
      if(EdicaoSegura.conflitos.has('convite'))throw new Error('O convite mudou. Guarde seu texto e recarregue para revisar.');
      const salvo=await GoogleSheetsService.salvarConfigContatos(link, mensagem,this.revision);
      this.revision=salvo.revision;
      if(document.getElementById('contatosLinkGrupo').value.trim()===link&&document.getElementById('contatosConviteModelo').value.trim()===mensagem)EdicaoSegura.limpar('convite');
      this.configCarregada = true;
      this._statusConfig('Convite salvo. Será carregado automaticamente nos próximos acessos.');
      this.renderizarFila();
      UI.ok('Mensagem e link do grupo salvos.');
    } catch (erro) {
      this._statusConfig('Não foi possível salvar: ' + (erro.message || erro), true);
    } finally { if (btn) btn.disabled = false; }
  },

  _esc(v) { return String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c])); },
  _rubi(v) { return String(v ?? '').replace(/\D/g, ''); },
  _status(msg, sucesso=false) {
    const box = document.getElementById('contatosAviso');
    if (!box) return;
    box.className = `vendor-status ${sucesso ? 'ok' : ''}`;
    box.textContent = msg;
  },
  _oferta() {
    const id = document.getElementById('contatosOferta')?.value || '';
    return (AdminPresenter.ofertas || []).find(o => String(o.id) === id && isOfertaAtiva(o, getHorarioBrasilia()) && !OfertasPendencias.de(o).length);
  },
  _candidatos() {
    if (!VendedoresPresenter.grupoCarregado) return [];
    return VendedoresPresenter.registros.filter(v => {
      if (!v.ativo) return false;
      const n = VendedoresPresenter._numeroPreferido(v);
      return n && VendedoresPresenter._situacaoGrupo(v).codigo === 'fora';
    });
  },
  _atualizarOfertas() {
    const select = document.getElementById('contatosOferta');
    const atual = select.value;
    select.replaceChildren(new Option('Selecione uma oferta ativa', ''));
    (AdminPresenter.ofertas || []).filter(o => isOfertaAtiva(o, getHorarioBrasilia()) && !OfertasPendencias.de(o).length)
      .forEach(o => select.add(new Option(o.tituloPagina || `Oferta ${o.id}`, String(o.id))));
    if (this._ofertaPendente && [...select.options].some(op=>op.value === this._ofertaPendente)) { select.value = this._ofertaPendente; this._ofertaPendente = null; }
    else if (atual && [...select.options].some(op=>op.value === atual)) select.value = atual;
    else if (select.options.length === 2) select.selectedIndex = 1;
  },
  _atualizarFiliais() {
    const select = document.getElementById('contatosFilial');
    const atual = select.value;
    const filiais = [...new Set(this._candidatos().map(v => v.filial))].filter(Boolean)
      .sort((a,b) => String(a).localeCompare(String(b),'pt-BR',{numeric:true}));
    FiliaisUI.limparCache('contatosFilial');
    select.replaceChildren(new Option('Todas as filiais', ''));
    filiais.forEach(f=> select.add(new Option(FiliaisUI.nome(f), f)));
    if (filiais.includes(atual)) select.value = atual;
  },
  init() {
    this.carregarConfig();
    if (!this.contatosCarregados && !this.carregando && Auth.usuarioAtual()) {
      this.carregando=true;
      GoogleSheetsService.listarContatosRecentes().then(res => {
        this.contatosRecentes = res.contatos || [];
        this.receberConvites(res);
        this.receberAbordagem(res.abordagemDias);
        this.contatosCarregados=true;
        this.renderizar();
      }).catch(e=>console.warn('Histórico de contatos não disponível:',e))
        .finally(()=>{this.carregando=false;});
    }
    this._atualizarOfertas();
    this._atualizarFiliais();
    this._restaurarSequencia();
    this.renderizar();
  },
  _filtrados() {
    const filial = document.getElementById('contatosFilial').value;
    const termo = document.getElementById('contatosBuscar').value.trim().toLocaleLowerCase('pt-BR');
    const mostrar = !!document.getElementById('contatosMostrarAbordados')?.checked;
    const jaAbordados = mostrar ? new Set() : this._abordados();
    return this._candidatos().filter(v => (!filial || String(v.filial) === filial)
      && !jaAbordados.has(this._rubi(v.matricula))
      && (!termo || (v.nome+' '+v.matricula).toLocaleLowerCase('pt-BR').includes(termo)));
  },
  renderizar() {
    const candidatos = this._candidatos();
    const elegiveis = new Set(candidatos.map(v => this._rubi(v.matricula)));
    [...this.selecionados].forEach(id => { if (!elegiveis.has(id)) this.selecionados.delete(id); });
    const lista = this._filtrados();
    if (!VendedoresPresenter.registros.length) this._status('Aguardando carregar o cadastro de vendedores.');
    else if (!VendedoresPresenter.grupoCarregado) this._status('Aguarde carregar a lista de participantes do WhatsApp. Sem ela, não é seguro identificar quem está fora do grupo.');
    else {
      const ocultos = this.contatosCarregados && !document.getElementById('contatosMostrarAbordados')?.checked
        ? candidatos.filter(v => this._abordados().has(this._rubi(v.matricula))).length : 0;
      this._status(`${candidatos.length - ocultos} vendedores para abordar`
        + (ocultos ? ` · ${ocultos} já abordado(s) fora da lista${this.abordagemDias ? ` (últimos ${this.abordagemDias} dia(s))` : ''}` : '')
        + (this.contatosCarregados ? '.' : ' · carregando o histórico de contatos…'), true);
    }
    document.getElementById('contatosContador').textContent = `${this.selecionados.size} de ${this.maximo} selecionados`;
    const destino = document.getElementById('contatosElegiveis');
    destino.innerHTML = lista.slice(0,this.limiteLista).map(v => {
      const id=this._rubi(v.matricula);
      return `<label class="contatos-linha" role="listitem"><input type="checkbox" data-selecionar="${id}" ${this.selecionados.has(id)?'checked':''}>
        <span class="contatos-conteudo"><strong>${this._esc(v.nome)}</strong><small>Rubi ${this._esc(id)} · ${this._esc(FiliaisUI.nome(v.filial))} · ${this._esc(VendedoresPresenter._exibirTelefone(VendedoresPresenter._numeroPreferido(v)||v.numero))}</small></span></label>`;
    }).join('') || '<p class="vendor-empty">Nenhum vendedor elegível com esse filtro. Revise os telefones e a lista de participantes.</p>';
    const rodape = document.getElementById('contatosListaRodape');
    if (rodape) {
      const exibidos = Math.min(lista.length, this.limiteLista);
      rodape.innerHTML = lista.length > 0
        ? `<span>${exibidos} de ${lista.length} vendedores exibidos</span>` +
          (lista.length > exibidos ? '<button type="button" class="vendor-quiet-btn" onclick="ContatosPresenter.mostrarMais()">Mostrar mais 12</button>' :
            (this.limiteLista > 12 ? '<button type="button" class="vendor-quiet-btn" onclick="ContatosPresenter.recolherLista()">Mostrar menos</button>' : ''))
        : '';
    }
    destino.querySelectorAll('[data-selecionar]').forEach(el=>el.addEventListener('change',()=>{
      if (el.checked && this.selecionados.size >= this.maximo) {
        el.checked = false; UI.erro(`Selecione no máximo ${this.maximo} vendedores por lote.`); return;
      }
      if (el.checked) this.selecionados.add(el.dataset.selecionar);
      else this.selecionados.delete(el.dataset.selecionar);
      this.renderizarFila();
      document.getElementById('contatosContador').textContent = `${this.selecionados.size} de ${this.maximo} selecionados`;
    }));
    this.renderizarFila();
  },
  mostrarMais() { this.limiteLista += 12; this.renderizar(); },
  recolherLista() { this.limiteLista = 12; this.renderizar(); },
  filtrarLista() { this.limiteLista = 12; this.renderizar(); },
  selecionarAte20() {
    for (const v of this._filtrados()) {
      if (this.selecionados.size>=this.maximo) break;
      this.selecionados.add(this._rubi(v.matricula));
    }
    this.renderizar();
  },
  limparSelecao() { this.selecionados.clear(); this.renderizar(); },
  abrirVendedor(rubi) {
    AdminPresenter.mostrarAba('contatos');
    const id = this._rubi(rubi);
    if (this._candidatos().some(v=>this._rubi(v.matricula)===id)) {
      if (this.selecionados.size >= this.maximo && !this.selecionados.has(id)) this.selecionados.delete(this.selecionados.values().next().value);
      this.selecionados.add(id);
      this.renderizar();
      document.getElementById('contatosFila').scrollIntoView({behavior:'smooth',block:'nearest'});
    } else UI.erro('Este vendedor não atende aos critérios de contato seguro. Confira o cadastro e o grupo.');
  },
  atualizarOferta() { this.seq = null; this.renderizarFila(); },
  _linkGrupo() {
    const url = document.getElementById('contatosLinkGrupo').value.trim();
    return /^https:\/\/chat\.whatsapp\.com\/[a-zA-Z0-9]+(?:\?[a-zA-Z0-9_=&%-]+)?$/.test(url) ? url : '';
  },
  _mensagens(v, oferta) {
    const n = VendedoresPresenter._numeroPreferido(v);
    if (!n) return null;
    const link = LinkTrack.urlCompartilhavel(oferta,this._rubi(v.matricula));
    const ofertaTexto = formatarTexto(String(oferta.textoOferta || ''), link, this._rubi(v.matricula));
    const conviteModelo = document.getElementById('contatosConviteModelo').value;
    const grupo = this._linkGrupo();
    const h=Number(new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'America/Cuiaba'}).format(new Date()));
    const saudacao=h>=6 && h<12?'Bom dia!':h>=12 && h<18?'Boa tarde!':'Boa noite!';
    const conviteTexto = conviteModelo.replace(/\[(SAUDACAO|NOME|RUBI|FILIAL|LINK_GRUPO)\]/g, (_,k)=>({
      SAUDACAO:saudacao, NOME:v.nome, RUBI:this._rubi(v.matricula), FILIAL:v.filial, LINK_GRUPO:grupo
    })[k]);
    return { n, ofertaTexto, conviteTexto, grupo, imagem: oferta.urlImagem || 'img/produto.png' };
  },
  _prepararBanner(origem) {
    if (!origem) return;
    if (this.bannerCache?.origem === origem) return;
    const cache = { origem, arquivo:null, copiaPng:null, erro:null };
    this.bannerCache = cache;
    // Carregar antes do clique: navigator.share precisa ser chamado durante o gesto do usuário.
    (async () => {
      const resposta = await fetch(origem);
      if (!resposta.ok) throw new Error('Banner indisponível');
      const blob = await resposta.blob();
      if (!blob.type.startsWith('image/')) throw new Error('O banner não é uma imagem compatível');
      const tipo = ['image/jpeg','image/png','image/webp'].includes(blob.type) ? blob.type : 'image/png';
      if (tipo !== blob.type) throw new Error('Formato não disponível para compartilhamento. Utilize abrir banner.');
      const extensao = tipo==='image/jpeg'?'jpg':tipo==='image/webp'?'webp':'png';
      cache.arquivo = new File([blob], `oferta-martinello.${extensao}`, { type:tipo });
      if (tipo === 'image/png') cache.copiaPng=blob;
      else if (typeof createImageBitmap==='function') {
        try {
          const bitmap=await createImageBitmap(blob);
          const canvas=document.createElement('canvas');
          canvas.width=bitmap.width;canvas.height=bitmap.height;
          canvas.getContext('2d').drawImage(bitmap,0,0);
          cache.copiaPng=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          bitmap.close?.();
        } catch (e) { console.warn('Banner não preparado para cópia PNG:',e); }
      }
    })().catch(e => {cache.erro = e.message || 'Falha ao preparar banner';})
      .finally(() => {if (this.bannerCache===cache) this.renderizarFila();});
  },
  // ---- Modo sequência: um vendedor por vez; "Já enviei" registra o contato e abre o próximo ----
  iniciarSequencia() {
    const oferta = this._oferta();
    if (!oferta) { UI.erro('Selecione uma oferta ativa antes de iniciar.'); return; }
    const fila = [...this.selecionados];
    if (!fila.length) { UI.erro('Selecione vendedores para iniciar.'); return; }
    this.seq = ContatosSequencia.criar(fila);
    this.renderizarFila();
  },
  encerrarSequencia() { this.seq = null; this.renderizar(); },
  // O celular pode recarregar a página ao voltar do WhatsApp. A sequência (só matrículas e a oferta) fica na aba
  // até ser encerrada, e some ao fechar a aba ou sair do painel. Nomes e telefones nunca são guardados.
  _chaveSessao: 'martContatosSequencia',
  _ofertaPendente: null,
  _guardarSequencia() {
    try {
      if (!this.seq) sessionStorage.removeItem(this._chaveSessao);
      else sessionStorage.setItem(this._chaveSessao, JSON.stringify({ seq: this.seq,
        ofertaId: document.getElementById('contatosOferta')?.value || this._ofertaPendente || '', em: Date.now() }));
    } catch (_) {}
  },
  _restaurarSequencia() {
    if (this.seq) return;
    try {
      const salvo = JSON.parse(sessionStorage.getItem(this._chaveSessao) || 'null');
      const ids = a => Array.isArray(a) && a.every(x => /^\d{1,8}$/.test(String(x)));
      const q = salvo?.seq;
      if (!q || !(Date.now() - salvo.em < 12 * 3600000) || !ids(q.fila) || !ids(q.feitos) || !ids(q.pulados) || !ids(q.falhas)
        || !Number.isInteger(q.indice) || q.indice < 0 || q.indice > q.fila.length) { sessionStorage.removeItem(this._chaveSessao); return; }
      this._ofertaPendente = String(salvo.ofertaId || '');
      this._atualizarOfertas();
      this.seq = ContatosSequencia.criar([]);
      Object.assign(this.seq, { fila: q.fila.map(String), indice: q.indice, feitos: q.feitos.map(String),
        pulados: q.pulados.map(String), falhas: q.falhas.map(String), passo: [0, 1, 2].includes(q.passo) ? q.passo : 0 });
      q.fila.slice(q.indice).forEach(id => this.selecionados.add(String(id)));
    } catch (_) { try { sessionStorage.removeItem(this._chaveSessao); } catch (_) {} }
  },
  _vendedor(rubi) { return VendedoresPresenter.registros.find(v => this._rubi(v.matricula) === rubi); },
  _registrarSequencia(rubi, oferta) {
    const seq = this.seq;
    const marca = { matricula: rubi, ofertaId: String(oferta.id), status: 'MARCADO_PELO_OPERADOR', confirmadoEm: new Date().toISOString() };
    this.contatosRecentes.push(marca); // otimista: o vendedor já sai da lista de seleção
    return GoogleSheetsService.registrarContatoRealizado(rubi, String(oferta.id)).then(() => {
      if (seq) ContatosSequencia.registrado(seq, rubi);
    }).catch(e => {
      this.contatosRecentes = this.contatosRecentes.filter(c => c !== marca);
      if (seq) ContatosSequencia.falhou(seq, rubi);
      UI.erro('Não foi possível registrar o contato de ' + (this._vendedor(rubi)?.nome || rubi) + ': ' + (e.message || e));
    }).finally(() => { if (this.seq === seq) this.renderizarFila(); this.renderizar(); });
  },
  async acaoSequencia(acao, rubi) {
    const seq = this.seq, oferta = this._oferta();
    if (!seq || !oferta) return;
    if (acao === 'enviei') {
      const id = ContatosSequencia.enviei(seq);
      if (id === null) return;
      seq.passo = 0;
      this.selecionados.delete(id);
      this._registrarSequencia(id, oferta);
      this.renderizarFila(); return;
    }
    if (acao === 'pular') { ContatosSequencia.pular(seq); seq.passo = 0; this.renderizarFila(); return; }
    if (acao === 'encerrar') { this.encerrarSequencia(); return; }
    if (acao === 'retentar') {
      const ids = [...seq.falhas];
      ids.forEach(id => this._registrarSequencia(id, oferta));
      return;
    }
    if (acao === 'copiarPendentes') {
      const nomes = ContatosSequencia.pendentes(seq).map(id => `${this._vendedor(id)?.nome || id} (Rubi ${id})`).join('\n');
      try { await navigator.clipboard.writeText(nomes); UI.ok('Lista dos pendentes copiada.'); }
      catch (_) { UI.erro('O navegador não permitiu copiar a lista.'); }
      return;
    }
    // convite, oferta, compartilhar e copiar banner reaproveitam as ações da fila
    if (acao === 'abordagem' && !this._linkGrupo()) { UI.erro('Informe o link de convite do grupo (acima) para enviar o convite.'); return; }
    await this.executar({ dataset: { rubi, acao: { abordagem: 'abordagem', nativo: 'nativo', banner: 'imagem', texto: 'copiar' }[acao] } });
    // ordem do envio: 1) abrir o convite e copiar a oferta  2) enviar, colar a oferta, tirar o print e voltar
    if (acao === 'abordagem' || acao === 'nativo') seq.passo = Math.max(seq.passo || 0, 1);
    this.renderizarFila();
  },
  renderizarSequencia(oferta, podeCompartilhar) {
    const el = document.getElementById('contatosSequencia');
    if (!el) return;
    const seq = this.seq;
    if (!seq) {
      el.innerHTML = this.selecionados.size && oferta
        ? `<button type="button" class="btn-primary contatos-seq-iniciar" data-seq="iniciar"><i class="fas fa-play" aria-hidden="true"></i> INICIAR SEQUÊNCIA (${this.selecionados.size})</button>` : '';
    } else if (ContatosSequencia.concluida(seq)) {
      const r = ContatosSequencia.resumo(seq), pend = ContatosSequencia.pendentes(seq);
      el.innerHTML = `<div class="contatos-seq-card"><h3>SEQUÊNCIA CONCLUÍDA</h3>
        <p><strong>${r.feitos}</strong> abordado(s) · <strong>${r.pulados}</strong> pulado(s)${r.semRegistro ? ` · <strong>${r.semRegistro}</strong> sem registro` : ''}</p>
        ${pend.length ? `<p class="contatos-seq-pend">Pendentes: ${pend.map(id => this._esc(this._vendedor(id)?.nome || id)).join(', ')}</p>` : ''}
        <div class="contatos-acoes">
          ${r.semRegistro ? '<button type="button" class="btn-primary" data-seq="retentar">REGISTRAR DE NOVO OS QUE FALHARAM</button>' : ''}
          ${pend.length ? '<button type="button" class="btn-outline" data-seq="copiarPendentes">COPIAR LISTA DOS PENDENTES</button>' : ''}
          <button type="button" class="btn-outline" data-seq="encerrar">FECHAR</button></div></div>`;
    } else {
      const id = ContatosSequencia.atual(seq), v = this._vendedor(id), r = ContatosSequencia.resumo(seq), passo = seq.passo || 0;
      el.innerHTML = `<div class="contatos-seq-card" role="group" aria-label="Sequência de envio">
        <div class="contatos-seq-topo"><strong>VENDEDOR ${r.posicao} DE ${r.total}</strong><span>${r.feitos} abordado(s) · ${r.pulados} pulado(s)</span></div>
        <div class="contatos-seq-barra" aria-hidden="true"><span style="width:${Math.round((seq.indice / r.total) * 100)}%"></span></div>
        <h3>${this._esc(v?.nome || id)}</h3>
        ${this.bannerCache?.erro ? '<p class="contatos-seq-aviso">Banner indisponível: use COPIAR BANNER ou envie só o texto.</p>' : ''}
        <p>Rubi ${this._esc(id)} · ${v ? this._esc(FiliaisUI.nome(v.filial)) : ''} · ${v ? this._esc(VendedoresPresenter._exibirTelefone(VendedoresPresenter._numeroPreferido(v) || v.numero)) : ''}</p>
        <ol class="contatos-seq-passos">
          <li class="${passo === 0 ? 'ativo' : 'feito'}"><span>1. Abrir a conversa com o convite e copiar a oferta${passo >= 1 ? ' ✓' : ''}</span>
            <button type="button" class="${passo === 0 ? 'btn-primary' : 'btn-outline'}" data-seq="abordagem" data-rubi="${id}" ${this._linkGrupo() ? '' : 'disabled'}>ABRIR CONVITE E COPIAR OFERTA</button></li>
          <li class="${passo >= 1 ? 'ativo' : ''}"><span>2. Envie o convite, cole a oferta (Ctrl+V) e envie. Tire o print e volte para o site</span>
            <div class="contatos-acoes">
              ${podeCompartilhar ? `<button type="button" class="btn-outline" data-seq="nativo" data-rubi="${id}">COMPARTILHAR</button>` : ''}
              <button type="button" class="btn-outline" data-seq="banner" data-rubi="${id}">COPIAR BANNER</button>
              <button type="button" class="btn-outline" data-seq="texto" data-rubi="${id}">COPIAR TEXTO</button>
            </div></li>
        </ol>
        <div class="contatos-acoes contatos-seq-fim">
          <button type="button" class="btn-primary contatos-seq-enviei" data-seq="enviei" data-rubi="${id}"><i class="fas fa-check" aria-hidden="true"></i> JÁ ENVIEI — PRÓXIMO</button>
          <button type="button" class="btn-outline" data-seq="pular" data-rubi="${id}">PULAR</button>
          <button type="button" class="btn-outline" data-seq="encerrar" data-rubi="${id}">ENCERRAR</button>
        </div></div>`;
    }
    el.querySelectorAll('[data-seq]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.seq === 'iniciar') this.iniciarSequencia();
      else this.acaoSequencia(b.dataset.seq, b.dataset.rubi);
    }));
  },
  renderizarFila() {
    this._guardarSequencia();
    const destino = document.getElementById('contatosFila');
    const oferta = this._oferta();
    const participantes = [...this.selecionados].map(id => VendedoresPresenter.registros.find(v => this._rubi(v.matricula)===id)).filter(Boolean);
    if (!this.seq && !participantes.length) { this.renderizarSequencia(oferta,false); destino.innerHTML='<p class="vendor-empty">Selecione vendedores para preparar as mensagens.</p>';return; }
    if (!oferta) { this.renderizarSequencia(oferta,false); destino.innerHTML='<p class="vendor-empty">Selecione uma oferta ativa para preparar a fila.</p>';return; }
    this._prepararBanner(oferta.urlImagem || 'img/produto.png');
    let podeCompartilhar = false;
    try { podeCompartilhar = !!(navigator.share && navigator.canShare && this.bannerCache?.arquivo
      && navigator.canShare({files:[this.bannerCache.arquivo]})); }
    catch (_) { podeCompartilhar = false; }
    this.renderizarSequencia(oferta, podeCompartilhar);
    // Durante a sequência a fila completa fica escondida: só o vendedor da vez aparece.
    if (this.seq) { destino.innerHTML=''; return; }
    const avisoEmoji=String(oferta.textoOferta||'').includes('\uFFFD')
      ? '⚠️ O texto salvo desta oferta já contém caracteres substituídos (�). Revise-o no cadastro; não é possível recuperar automaticamente o emoji original.' : '';
    const avisoShare = this.bannerCache?.erro ? 'Banner indisponível: utilize Copiar banner.' :
      this.bannerCache?.arquivo ? (podeCompartilhar ? 'Compartilhe pelo menu nativo e selecione WhatsApp e a conversa.' : 'Seu navegador não oferece compartilhamento de arquivos. Use o envio manual.') : 'Preparando banner para compartilhar…';
    destino.innerHTML = participantes.map(v => {
      const rubi=this._rubi(v.matricula);
      const linkGrupoOk=!!this._linkGrupo();
      const hoje=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      const abordadoHoje = this.contatosRecentes.some(c => c.matricula === rubi && String(c.ofertaId) === String(oferta.id)
        && c.status === 'MARCADO_PELO_OPERADOR' && c.confirmadoEm
        && new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(c.confirmadoEm)) === hoje);
      return `<article class="contatos-linha" role="listitem"><div class="contatos-conteudo"><strong>${this._esc(v.nome)}</strong>
        <small>Rubi ${rubi} · ${this._esc(VendedoresPresenter._exibirTelefone(VendedoresPresenter._numeroPreferido(v)||v.numero))} · ${linkGrupoOk?'Convite configurado':'Informe o link do grupo para habilitar o convite'}${this._textoConvites(rubi)}</small>
        ${avisoEmoji ? `<small style="color:#b3232a">${this._esc(avisoEmoji)}</small>` : ''}<small>${this._esc(avisoShare)} CONVITE + OFERTA abre a conversa com o convite e copia o banner e o texto da oferta para você colar. O WhatsApp não permite anexar a imagem automaticamente em uma conversa aberta por um site.</small></div>
        <div class="contatos-acoes">
          <button type="button" class="btn-outline" data-acao="copiar" data-rubi="${rubi}">COPIAR OFERTA</button>
          <button type="button" class="btn-outline" data-acao="imagem" data-rubi="${rubi}">COPIAR BANNER</button>
          <button type="button" class="btn-primary" data-acao="abordagem" data-rubi="${rubi}" ${linkGrupoOk?'':'disabled'} title="Abre a conversa com o convite e copia o banner e o texto da oferta para você colar">CONVITE + OFERTA</button>
          <button type="button" class="btn-outline" data-acao="nativo" data-rubi="${rubi}" ${podeCompartilhar?'':'disabled'} title="Abre o compartilhamento do aparelho; escolha WhatsApp e o destinatário">OFERTA</button>
          <button type="button" class="btn-outline" data-acao="contato" data-rubi="${rubi}">ABRIR CONTATO</button>
          <button type="button" class="btn-outline" data-acao="registrar" data-rubi="${rubi}" ${abordadoHoje?'disabled':''}>${abordadoHoje?'ABORDADO HOJE':'MARCAR ABORDADO'}</button>
        </div></article>`;
    }).join('');
    destino.querySelectorAll('button[data-acao]').forEach(b => b.addEventListener('click',()=>this.executar(b)));
  },
  // No computador abre direto o WhatsApp Web (reaproveitando a mesma aba); no celular, o link normal do WhatsApp.
  // "· Convites: 2" na linha do vendedor (cada abordagem anterior levou o convite do grupo).
  _textoConvites(rubi) {
    const n = VendedoresPresenter.convites?.['m' + rubi]?.n || 0;
    return n ? ` · Convites já enviados: ${n}` : '';
  },
  receberConvites(res) {
    VendedoresPresenter.convites = res?.convites || {};
    VendedoresPresenter.entradas = res?.entradas || {};
    VendedoresPresenter.renderizarPainelLinks?.();
    if (VendedoresPresenter.registros?.length) VendedoresPresenter.filtrar?.(true);
  },
  _movel() { return navigator.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''); },
  _urlWhatsApp(n, texto) {
    const q = texto ? '&text=' + encodeURIComponent(texto) : '';
    return (this._movel() ? 'https://api.whatsapp.com/send?phone=55' : 'https://web.whatsapp.com/send?phone=55') + n + q;
  },
  _abrirWhatsApp(n, texto) {
    const url = this._urlWhatsApp(n, texto);
    if (this._movel()) { window.open(url, '_blank', 'noopener,noreferrer'); return; }
    const w = window.open(url, 'martinello_whatsapp');
    try { if (w) w.opener = null; } catch (_) {}
  },
  // Texto e banner da oferta copiados um de cada vez, para ficarem separados no histórico da área de transferência (Win+V):
  // o texto primeiro e o banner por último, então Ctrl+V cola o banner e o texto está logo abaixo no histórico.
  // Devolve 'separados', 'imagem', 'texto' ou '' (nada copiado).
  async _copiarOferta(msgs) {
    let texto = false, imagem = false;
    try { await navigator.clipboard.writeText(msgs.ofertaTexto); texto = true; } catch (_) {}
    const png = this.bannerCache?.copiaPng;
    if (png && navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
      if (texto) await new Promise(r => setTimeout(r, 400)); // o Windows registra cada cópia como um item do histórico
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]); imagem = true; } catch (_) {}
    }
    return texto && imagem ? 'separados' : imagem ? 'imagem' : texto ? 'texto' : '';
  },
  async executar(botao) {
    const rubi=botao.dataset.rubi;
    const acao=botao.dataset.acao;
    const v=VendedoresPresenter.registros.find(x=>this._rubi(x.matricula)===rubi);
    const oferta=this._oferta();
    if (!v || !oferta || !this._candidatos().some(x=>this._rubi(x.matricula)===rubi)) {
      UI.erro('Atualize a base e confira a oferta e o telefone antes de continuar.');return;
    }
    let msgs;
    try{
      if(!CampanhasPortal.carregada)throw new Error('Configuração de campanhas ainda não carregada. Confira a campanha geral no administrador.');
      msgs=this._mensagens(v,oferta);
    }catch(e){UI.erro(e.message||'Não foi possível preparar o link de rastreio.');return;}
    if (!msgs) { UI.erro('Telefone não está válido.');return; }
    if (acao==='nativo') {
      const arquivo = this.bannerCache?.arquivo;
      if (!arquivo || !navigator.canShare?.({files:[arquivo]}) || !navigator.share) {
        UI.erro('O compartilhamento de imagem não está disponível neste navegador. Abra o WhatsApp e anexe o banner manualmente.');
        return;
      }
      try {
        await navigator.share({files:[arquivo], text:msgs.ofertaTexto, title:'Oferta Martinello'});
        UI.ok('O compartilhamento foi aberto. Confira a imagem e a legenda no WhatsApp antes de enviar.');
      } catch (e) {
        if (e.name !== 'AbortError') UI.erro('Não foi possível compartilhar. Utilize os botões Copiar oferta e Copiar banner.');
      }
      return;
    }
    if (acao==='abordagem') {
      // Um clique só: copia a oferta (texto e banner, separados) e abre a conversa já com o convite. A cópia vem ANTES de abrir
      // o WhatsApp, enquanto esta página ainda tem o foco (o navegador só deixa copiar nessa hora).
      if (!msgs.grupo) { UI.erro('Informe um link válido de convite do WhatsApp.');return; }
      const como=await this._copiarOferta(msgs);
      this._abrirWhatsApp(msgs.n, msgs.conviteTexto);
      if (como==='separados') UI.ok('Conversa aberta com o convite. Ctrl+V cola o banner; o texto da oferta está no histórico (Win+V).');
      else if (como==='imagem') UI.ok('Conversa aberta com o convite. Só o banner foi copiado: cole-o e use COPIAR OFERTA para o texto.');
      else if (como==='texto') UI.ok('Conversa aberta com o convite. Só o texto foi copiado: o banner precisa de COPIAR BANNER.');
      else UI.erro('Conversa aberta com o convite, mas o navegador não deixou copiar a oferta. Use COPIAR BANNER e COPIAR OFERTA.');
      return;
    }
    if (acao==='contato') {
      this._abrirWhatsApp(msgs.n, '');
      return;
    }
    if (acao==='copiar') {
      try { await navigator.clipboard.writeText(msgs.ofertaTexto); UI.ok('Texto da oferta copiado.'); }
      catch(_) { UI.erro('O navegador não permitiu copiar o texto.'); }
      return;
    }
    if (acao==='abrirImagem') {
      if (msgs.imagem.startsWith('data:')) {
        try {
          const [cab,conteudo]=msgs.imagem.split(',',2);
          const mime=(cab.match(/^data:([^;]+);base64$/)||[])[1];
          if (!mime) throw new Error('Imagem inválida');
          const dados=atob(conteudo);
          const bytes=Uint8Array.from(dados,c=>c.charCodeAt(0));
          const ref=URL.createObjectURL(new Blob([bytes],{type:mime}));
          window.open(ref,'_blank','noopener,noreferrer');
          setTimeout(()=>URL.revokeObjectURL(ref),5*60*1000);
        } catch(e) { UI.erro('Não foi possível abrir o banner.'); }
      } else window.open(msgs.imagem,'_blank','noopener,noreferrer');
      return;
    }
    if (acao==='imagem') {
      try {
        if (!navigator.clipboard?.write || typeof ClipboardItem==='undefined') throw new Error('Clipboard não disponível');
        const r = await fetch(msgs.imagem);
        if (!r.ok) throw new Error('Imagem indisponível');
        let blob=await r.blob();
        if (blob.type!=='image/png') {
          const bitmap=await createImageBitmap(blob);
          const canvas=document.createElement('canvas');canvas.width=bitmap.width;canvas.height=bitmap.height;
          canvas.getContext('2d').drawImage(bitmap,0,0);
          blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
          bitmap.close?.();
        }
        if (!blob) throw new Error('Imagem indisponível');
        await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
        UI.ok('Banner copiado. Cole a imagem na conversa do WhatsApp.');
      } catch (err) {
        // Fallback transparente: abrir a imagem não envia nada automaticamente.
        UI.erro('Não foi possível copiar a imagem neste navegador. Use OFERTA no celular e escolha a conversa manualmente.');
      }
      return;
    }
    if (acao==='registrar') {
      if (!await UI.confirmar(`Você já realizou o contato manual com ${v.nome}? Registrar essa confirmação?`)) return;
      botao.disabled=true;
      try {
        const result = await GoogleSheetsService.registrarContatoRealizado(rubi, String(oferta.id));
        if (result.duplicado) UI.ok('Esse contato já foi marcado hoje.');
        else UI.ok('Contato marcado manualmente e registrado em Historico_Contatos.');
        this.contatosRecentes.push({ matricula:rubi, ofertaId:String(oferta.id), status:'MARCADO_PELO_OPERADOR', confirmadoEm:new Date().toISOString() });
        this.renderizarFila();
      } catch(e) { botao.disabled=false;UI.erro(e.message||'Não foi possível registrar o contato.'); }
    }
  },
  limpar() {
    this.selecionados.clear();
    this.seq=null;
    try{sessionStorage.removeItem(this._chaveSessao);}catch(_){}
    this.limiteLista=12;
    this.contatosRecentes=[];
    this.contatosCarregados=false;
    this.bannerCache=null;
    const a=document.getElementById('contatosLinkGrupo');if(a)a.value='';
    const m=document.getElementById('contatosConviteModelo');if(m)m.value=this.mensagemPadrao;
    this.configCarregada=false;this.configCarregando=false;
    const b=document.getElementById('contatosBuscar');if(b)b.value='';
  }
};

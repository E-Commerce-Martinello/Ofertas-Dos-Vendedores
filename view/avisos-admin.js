/* Aviso (popup) dentro do admin quando chegam solicitações novas: revisão de telefone dos vendedores
   e solicitações dos gerentes. Só avisa o que ainda não foi avisado nesta sessão. */
const AvisosAdmin = {
  vistosLinks: null, // matrículas com link inativo já conhecidas (null = primeira leitura, sem avisar)
  vistos: null, // chaves já avisadas; null = primeira consulta da sessão (avisa o que já está aberto)
  _chaveTelefone: p => 'tel:' + String(p.matricula) + ':' + String(p.telefone || '') + ':' + String(p.criadoEm || ''),
  _chaveGerente: p => 'ger:' + String(p.id),
  // Separa o que é novo. Sem efeitos: recebe e devolve dados (testável).
  separar(vistos, telefones, gerentes) {
    const nao = (lista, chave) => lista.filter(p => !vistos || !vistos.has(chave(p)));
    return { telefones: nao(telefones, this._chaveTelefone), gerentes: nao(gerentes, this._chaveGerente) };
  },
  verificar(telefonesAbertos, gerentesAbertos) {
    // gerentesAbertos indefinido = esta sincronização não trouxe essa lista: mantém o que já foi visto.
    const telefones = telefonesAbertos || [], gerentes = gerentesAbertos || [];
    const novos = this.separar(this.vistos, telefones, gerentes);
    const antigosGerentes = gerentesAbertos === undefined && this.vistos ? [...this.vistos].filter(k => k.startsWith('ger:')) : [];
    this.vistos = new Set([...telefones.map(p => this._chaveTelefone(p)), ...gerentes.map(p => this._chaveGerente(p)), ...antigosGerentes]);
    if (novos.telefones.length || novos.gerentes.length) this.mostrar(novos.telefones.length, novos.gerentes.length);
  },
  // Links: avisa só quando um vendedor ativo passa a ter link inativo (a primeira leitura é só a referência).
  verificarLinks(inativos) {
    const atuais = new Set((inativos || []).map(String));
    const novos = this.vistosLinks ? [...atuais].filter(m => !this.vistosLinks.has(m)) : [];
    this.vistosLinks = atuais;
    if (novos.length) this.mostrar(0, 0, novos.length);
  },
  reiniciar() { this.vistos = null; this.vistosLinks = null; this.fechar(); },
  _texto(n, singular, plural) { return n + ' ' + (n === 1 ? singular : plural); },
  mostrar(telefones, gerentes, links = 0) {
    let caixa = document.getElementById('avisoAdmin');
    if (caixa) { // já aberto: soma ao que ainda não foi visto
      telefones += Number(caixa.dataset.tel || 0); gerentes += Number(caixa.dataset.ger || 0); links += Number(caixa.dataset.lnk || 0);
      caixa.remove();
    }
    caixa = document.createElement('div');
    caixa.id = 'avisoAdmin'; caixa.className = 'aviso-admin';
    caixa.setAttribute('role', 'status'); caixa.setAttribute('aria-live', 'polite');
    caixa.dataset.tel = telefones; caixa.dataset.ger = gerentes; caixa.dataset.lnk = links;
    const titulo = document.createElement('strong'); titulo.textContent = 'NOVAS SOLICITAÇÕES';
    caixa.appendChild(titulo);
    const linha = texto => { const p = document.createElement('p'); p.textContent = texto; caixa.appendChild(p); };
    if (telefones) linha(this._texto(telefones, 'revisão de telefone de vendedor', 'revisões de telefone de vendedores'));
    if (gerentes) linha(this._texto(gerentes, 'solicitação de vendedor ou gerente', 'solicitações de vendedores ou gerentes'));
    if (links) linha(this._texto(links, 'vendedor ativo com link inativo no e-commerce', 'vendedores ativos com link inativo no e-commerce'));
    const acoes = document.createElement('div'); acoes.className = 'aviso-admin-acoes';
    const botao = (texto, classe, acao) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = classe; b.textContent = texto;
      b.addEventListener('click', acao); acoes.appendChild(b);
    };
    if (telefones) botao('VER TELEFONES', 'btn-primary', () => { this.fechar(); this.irParaTelefones(); });
    if (gerentes) botao('VER SOLICITAÇÕES', telefones ? 'btn-outline' : 'btn-primary', () => { this.fechar(); this.irParaGerentes(); });
    if (links) botao('VER LINKS', telefones || gerentes ? 'btn-outline' : 'btn-primary', () => { this.fechar(); this.irParaLinks(); });
    botao('FECHAR', 'btn-outline', () => this.fechar());
    caixa.appendChild(acoes);
    document.body.appendChild(caixa);
  },
  fechar() { document.getElementById('avisoAdmin')?.remove(); },
  irParaTelefones() {
    AdminPresenter.mostrarAba('vendedores');
    AdminPresenter.mostrarSubUsuarios('vendedores');
    const painel = document.getElementById('painelPedidosTelefone');
    if (painel) { painel.open = true; painel.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  },
  irParaLinks() {
    AdminPresenter.mostrarAba('links');
    const filtro = document.getElementById('filtroLinkGeral');
    if (filtro) { filtro.value = 'inativo'; VendedoresPresenter.filtrarLinks(); }
  },
  irParaGerentes() {
    AdminPresenter.mostrarAba('vendedores');
    AdminPresenter.mostrarSubUsuarios('solicitacoes');
    const filtro = document.getElementById('solicitacoesGerentesFiltro');
    if (filtro) { filtro.value = 'ABERTAS'; GerentesSolicitacoesPresenter.renderizar(); }
    document.getElementById('solicitacoesGerentesLista')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

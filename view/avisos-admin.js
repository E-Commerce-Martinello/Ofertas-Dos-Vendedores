/* Aviso (popup) dentro do admin quando chegam solicitações novas (de vendedores e de gerentes) ou vendedor ativo
   com link inativo. Só avisa o que ainda não foi avisado nesta sessão. */
const AvisosAdmin = {
  vistosLinks: null, // matrículas com link inativo já conhecidas (null = primeira leitura, sem avisar)
  vistos: null, // ids já avisados; null = primeira consulta da sessão (avisa o que já está aberto)
  _chave: p => 'sol:' + String(p.id),
  // Separa o que é novo. Sem efeitos: recebe e devolve dados (testável).
  separar(vistos, solicitacoes) {
    return solicitacoes.filter(p => !vistos || !vistos.has(this._chave(p)));
  },
  verificar(solicitacoesAbertas) {
    // indefinido = esta sincronização não trouxe a lista: mantém o que já foi visto.
    const abertas = solicitacoesAbertas || [];
    const novas = this.separar(this.vistos, abertas);
    const antigas = solicitacoesAbertas === undefined && this.vistos ? [...this.vistos] : [];
    this.vistos = new Set([...abertas.map(p => this._chave(p)), ...antigas]);
    if (novas.length) this.mostrar(novas.length);
  },
  // Links: avisa só quando um vendedor ativo passa a ter link inativo (a primeira leitura é só a referência).
  verificarLinks(inativos) {
    const atuais = new Set((inativos || []).map(String));
    const novos = this.vistosLinks ? [...atuais].filter(m => !this.vistosLinks.has(m)) : [];
    this.vistosLinks = atuais;
    if (novos.length) this.mostrar(0, novos.length);
  },
  reiniciar() { this.vistos = null; this.vistosLinks = null; this.fechar(); },
  _texto(n, singular, plural) { return n + ' ' + (n === 1 ? singular : plural); },
  mostrar(solicitacoes, links = 0) {
    let caixa = document.getElementById('avisoAdmin');
    if (caixa) { // já aberto: soma ao que ainda não foi visto
      solicitacoes += Number(caixa.dataset.sol || 0); links += Number(caixa.dataset.lnk || 0);
      caixa.remove();
    }
    caixa = document.createElement('div');
    caixa.id = 'avisoAdmin'; caixa.className = 'aviso-admin';
    caixa.setAttribute('role', 'status'); caixa.setAttribute('aria-live', 'polite');
    caixa.dataset.sol = solicitacoes; caixa.dataset.lnk = links;
    const titulo = document.createElement('strong'); titulo.textContent = 'NOVAS SOLICITAÇÕES';
    caixa.appendChild(titulo);
    const linha = texto => { const p = document.createElement('p'); p.textContent = texto; caixa.appendChild(p); };
    if (solicitacoes) linha(this._texto(solicitacoes, 'solicitação de vendedor ou gerente', 'solicitações de vendedores ou gerentes'));
    if (links) linha(this._texto(links, 'vendedor ativo com link inativo no e-commerce', 'vendedores ativos com link inativo no e-commerce'));
    const acoes = document.createElement('div'); acoes.className = 'aviso-admin-acoes';
    const botao = (texto, classe, acao) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = classe; b.textContent = texto;
      b.addEventListener('click', acao); acoes.appendChild(b);
    };
    if (solicitacoes) botao('VER SOLICITAÇÕES', 'btn-primary', () => { this.fechar(); this.irParaSolicitacoes(); });
    if (links) botao('VER LINKS', solicitacoes ? 'btn-outline' : 'btn-primary', () => { this.fechar(); this.irParaLinks(); });
    botao('FECHAR', 'btn-outline', () => this.fechar());
    caixa.appendChild(acoes);
    document.body.appendChild(caixa);
  },
  fechar() { document.getElementById('avisoAdmin')?.remove(); },
  irParaLinks() {
    AdminPresenter.mostrarAba('links');
    const filtro = document.getElementById('filtroLinkGeral');
    if (filtro) { filtro.value = 'inativo'; VendedoresPresenter.filtrarLinks(); }
  },
  irParaSolicitacoes() {
    AdminPresenter.mostrarAba('vendedores');
    AdminPresenter.mostrarSubUsuarios('solicitacoes');
    const filtro = document.getElementById('solicitacoesGerentesFiltro');
    if (filtro) { filtro.value = 'ABERTAS'; GerentesSolicitacoesPresenter.renderizar(); }
    document.getElementById('solicitacoesGerentesLista')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
};

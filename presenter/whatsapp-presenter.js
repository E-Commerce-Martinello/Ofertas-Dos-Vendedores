const WhatsAppPresenter = {
  participantes: [], previa: null, tipoPrevia:'colar',
  arquivo:null, importando:false, origemPrevia:'',
  pagina:1, porPagina:15, carregando:false, grupoCarregado:false, gerentes:[],
  _esc(v) { return VendedoresPresenter._escapar(v); },
  _status(txt,tipo='') { const e=document.getElementById('whatsappStatus'); if(e){e.className='vendor-status '+tipo; e.textContent=txt;} },
  async carregar(preservar=false) {
    if (this.carregando) return;
    this.carregando=true; this._status('Consultando os números do grupo...');
    try {
      if (!VendedoresPresenter.registros.length && !VendedoresPresenter.carregando) await VendedoresPresenter.atualizar();
      const [dados,gerentes]=await Promise.all([GoogleSheetsService.listarWhatsApp(),this._carregarGerentes()]);
      this.participantes=dados.participantes||[];
      this.grupoCarregado = dados.disponivel!==false;
      this.gerentes=gerentes;
      if(!preservar)this.pagina=1;
      this.renderizar();
      VendedoresPresenter.atualizarGrupo();
      this._status(`${this.participantes.length} números na última lista importada. Não é uma consulta em tempo real ao WhatsApp.`, 'ok');
    } catch(e) { this._status(e.message,'error');if(preservar)throw e; }
    finally {this.carregando=false;}
  },
  async _carregarGerentes() {
    try {
      const r=await GoogleSheetsService._post('listarCadastroGerentes');
      return Array.isArray(r.resultado?.gerentes)?r.resultado.gerentes:(CadastroGerentesPresenter.gerentes||[]);
    } catch(_) { return CadastroGerentesPresenter.gerentes||[]; }
  },
  agendarBusca() {
    clearTimeout(this._timerBusca);
    this._timerBusca=setTimeout(()=>{this.pagina=1;this.renderizar();},160);
  },
  selecionarArquivo(input) {
    this.arquivo = input?.files?.[0] || null;
    this.previa = null;
    document.getElementById('whatsappPrevia').hidden = true;
    const info = document.getElementById('whatsappArquivoInfo');
    if (info) info.textContent = this.arquivo
      ? `${this.arquivo.name} — ${(this.arquivo.size / 1024).toFixed(1)} KB`
      : 'Nenhum arquivo selecionado.';
    this._status(this.arquivo ? 'Arquivo selecionado. Clique em ANALISAR ARQUIVO.' : 'Selecione o relatório exportado do WhatsApp.');
  },
  async preverArquivo() {
    if (!this.arquivo) { this._status('Selecione o arquivo de participantes primeiro.', 'error'); return; }
    if (this.arquivo.size > 8 * 1024 * 1024) { this._status('O arquivo excede 8 MB.', 'error'); return; }
    const botao = document.getElementById('whatsappAnalisarArquivo');
    if (botao) botao.disabled=true;
    this._status('Lendo o arquivo no navegador, sem enviar a planilha inteira...');
    try {
      await PlanilhaLoader.garantir();
      const bytes = await this.arquivo.arrayBuffer();
      const workbook = XLSX.read(bytes, { type:'array', cellText:true, cellFormula:false, cellHTML:false });
      const resultado = GrupoWhatsAppModel.analisarWorkbook(workbook);
      if (!resultado.registros.length) throw new Error('Nenhum telefone válido encontrado no arquivo.');
      if (resultado.registros.length > 1500) throw new Error('A importação aceita até 1.500 números por vez.');
      this.previa=resultado.registros;
      this.tipoPrevia='arquivo';
      this.origemPrevia=`Arquivo ${this.arquivo.name}`;
      this._mostrarPrevia(resultado.registros.length, resultado.ignorados + resultado.duplicados, this.origemPrevia);
      if (resultado.avisos.length) {
        const nota = document.getElementById('whatsappPreviaAvisos');
        if (nota) nota.textContent = `${resultado.avisos.length} linha(s) sem telefone válido foram ignoradas. Ex.: ${resultado.avisos.slice(0,3).join(' | ')}`;
      }
    } catch(e) {
      this.previa=null;
      document.getElementById('whatsappPrevia').hidden=true;
      this._status(e.message || 'Não foi possível ler o arquivo.', 'error');
    } finally { if (botao) botao.disabled=false; }
  },
  preverTexto() {
    const texto=document.getElementById('whatsappColar').value;
    const r=GrupoWhatsAppModel.analisarTexto(texto);
    if (!r.registros.length || r.erros.length) {
      this.previa=null;
      this._status(r.erros.length?`Existem ${r.erros.length} linhas inválidas. ${r.erros.slice(0,3).join(' ')}`:'Cole ao menos um número por linha.','error');
      document.getElementById('whatsappPrevia').hidden=true;
      return;
    }
    this.previa=r.registros; this.tipoPrevia='colar'; this.origemPrevia='Texto colado'; this._mostrarPrevia(r.registros.length,r.duplicados, 'Texto colado');
  },
  _mostrarPrevia(total, ignorados, origem) {
    const p=document.getElementById('whatsappPrevia'); p.hidden=false;
    document.getElementById('whatsappPreviaTexto').textContent=`${origem}: ${total} números únicos; ${ignorados} linhas ignoradas ou repetidas. A lista anterior será substituída. Cadastros de vendedores e gerentes não são alterados.`;
    const nota=document.getElementById('whatsappPreviaAvisos'); if (nota) nota.textContent='';
    const amostra=document.getElementById('whatsappPreviaAmostra');
    if (amostra) {
      const a=GrupoWhatsAppModel.associar(this.previa,VendedoresPresenter.registros||[],this.gerentes);
      amostra.textContent=`Pela associação com os cadastros: ${a.vendedor} vendedores, ${a.gerente} gerentes, ${a.inativo} inativos e ${a.sem} sem associação.`;
    }
    this._status('Prévia pronta. Confira a quantidade antes de substituir.');
  },
  async importar() {
    if (!this.previa?.length || this.importando) return;
    const anteriores=this.participantes.length;
    const reducao=anteriores>=20 && this.previa.length<anteriores*0.7;
    const detalhe=reducao?' ATENÇÃO: a nova lista é mais de 30% menor do que a anterior.':'';
    if (!await UI.confirmar(`Substituir a lista atual (${anteriores}) por ${this.previa.length} números?${detalhe}\nOs cadastros de vendedores e gerentes NÃO serão alterados.`)) return;
    if (reducao && !await UI.confirmar('Confirma novamente a redução significativa da lista do grupo?')) return;
    this.importando=true;
    const btn=document.getElementById('whatsappConfirmarImportacao');
    if (btn) btn.disabled=true;
    this._status('Atualizando a lista do grupo...');
    try {
      const resposta=await GoogleSheetsService.importarWhatsApp({
        origem:'colar',
        registros:this.previa.map(r=>({telefone:r.telefone,telefoneOriginal:r.telefoneOriginal})),
        confirmado:true, aceitarReducao:reducao
      });
      if (!Number.isInteger(Number(resposta.total)) || Number(resposta.total)!==this.previa.length) {
        throw new Error('A API não confirmou a quantidade esperada. Confira a lista antes de repetir.');
      }
      this.previa=null;
      document.getElementById('whatsappPrevia').hidden=true;
      await this.carregar();
      this._status(`${resposta.total} números gravados. Telefones dos vendedores preservados.`, 'ok');
    } catch(e) {this._status(e.message,'error');}
    finally { this.importando=false; if (btn) btn.disabled=false; }
  },
  _associados() { return GrupoWhatsAppModel.associar(this.participantes, VendedoresPresenter.registros||[], this.gerentes); },
  renderizar() {
    const a=this._associados();
    for (const [id,n] of [['whatsappTotal',a.total],['whatsappVendedores',a.vendedor],['whatsappGerentes',a.gerente],['whatsappInativos',a.inativo],['whatsappDesconhecidos',a.sem]]) {
      const el = document.getElementById(id); if (el) el.textContent = String(n);
    }
    // Só informativo: números sem associação e números de cadastros inativos.
    const estado = document.getElementById('whatsappFiltro')?.value || 'sem';
    const busca = (document.getElementById('whatsappBusca')?.value || '').toLocaleLowerCase('pt-BR').trim();
    const digitos = busca.replace(/\D/g,'');
    const vistos = a.lista.filter(p => p.situacao === estado && (!busca
      || (digitos && p.telefone.includes(digitos))
      || [p.pessoa?.nome,p.pessoa?.matricula].some(v => String(v || '').toLocaleLowerCase('pt-BR').includes(busca))));
    const paginas = Math.max(1, Math.ceil(vistos.length / this.porPagina));
    this.pagina = Math.min(Math.max(this.pagina,1),paginas);
    const atual = vistos.slice(0,this.pagina*this.porPagina);
    const corpo = document.getElementById('whatsappLinhas');
    corpo.innerHTML = atual.map(p => `<article class="vendor-entry" role="listitem">
        <div class="vendor-entry-field"><span class="field-label">Telefone do grupo</span><strong>${this._esc(VendedoresPresenter._exibirTelefone(p.telefone))}</strong></div>
        ${p.pessoa?`<div class="vendor-entry-field"><span class="field-label">Cadastro inativo</span><small>${this._esc(p.pessoa.nome)} · ${this._esc(p.tipo==='gerente'?'Gerente':'Matrícula '+p.pessoa.matricula)}</small></div>`
          :'<div class="vendor-entry-field"><span class="field-label">Situação</span><small>Sem associação com nenhum cadastro</small></div>'}
      </article>`).join('') || '<p class="vendor-empty">Nenhum número nesta situação.</p>';
    document.getElementById('whatsappPagina').textContent = `Exibindo ${atual.length} de ${vistos.length} números`;
    document.getElementById('whatsappAnterior').disabled = this.pagina <= 1;
    document.getElementById('whatsappProxima').disabled = this.pagina >= paginas;
  },
  mover(n) {this.pagina=Math.max(1,this.pagina+n);this.renderizar();if(n<0)document.getElementById('whatsappLinhas')?.scrollIntoView({block:'start',behavior:'smooth'});}
};

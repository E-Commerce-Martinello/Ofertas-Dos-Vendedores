/* Fila administrativa de solicitações recebidas de gerentes. */
const GerentesSolicitacoesPresenter={
  pedidos:[],carregando:false,processando:new Set(),
  el(id){return document.getElementById(id);},
  esc(v){return String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));},
  formatar(v){return Telefones.formato(String(v||''));},
  abertas(){return this.pedidos.filter(p=>['PENDENTE','CT_TEMPORARIO','EM_ANALISE'].includes(p.status));},
  definir(dados){
    if(!Array.isArray(dados?.pedidos))return;
    this.pedidos=dados.pedidos;
    this.atualizarContagem();
    if(AdminPresenter.solicitacoesVisivel())this.renderizar();
  },
  async carregar(){
    if(this.carregando)return;
    this.carregando=true;
    const status=this.el('solicitacoesGerentesStatus');
    if(status)status.textContent='Consultando solicitações dos gerentes…';
    try{
      const resposta=await GoogleSheetsService._post('listarSolicitacoesGerentes');
      this.definir(resposta.resultado||{pedidos:[]});
      this.renderizar();
    }catch(e){if(status)status.textContent='Não foi possível consultar: '+e.message;}
    finally{this.carregando=false;}
  },
  // Número de pedidos abertos no rótulo da sub-aba.
  atualizarContagem(){
    const el=this.el('subUsuariosSolicitacoesQtd');
    if(!el)return;
    const n=this.abertas().length;
    el.textContent=String(n);el.hidden=!n;
  },
  renderizar(){
    const lista=this.el('solicitacoesGerentesLista'),status=this.el('solicitacoesGerentesStatus');
    if(!lista)return;
    const filtro=this.el('solicitacoesGerentesFiltro')?.value||'ABERTAS',origem=this.el('solicitacoesGerentesOrigem')?.value||'';
    const abertos=['PENDENTE','CT_TEMPORARIO','EM_ANALISE'];
    const exibidos=this.pedidos.filter(p=>(!origem||(p.origem||'GERENTE')===origem)&&
      (filtro==='TODAS'||(filtro==='ABERTAS'&&abertos.includes(p.status))||p.status===filtro));
    if(status)status.textContent=exibidos.length+' solicitações exibidas • '+this.pedidos.length+' recebidas';
    const chip=p=>p.status==='CT_TEMPORARIO'?'CT TEMPORÁRIO':String(p.status||'PENDENTE').replace(/_/g,' ');
    lista.innerHTML=exibidos.length?exibidos.map(p=>{
      const ct=p.contratoTemporario||p.status==='CT_TEMPORARIO';
      const estado=abertos.includes(p.status);
      const ctx=this.contexto(p),info=SolicitacoesGerentes.analisar(p,ctx.dados);
      const vend=p.origem==='VENDEDOR',temFone=!!String(p.telefone||'').replace(/\D/g,''),pedeC=vend&&String(p.pede||'').includes('C');
      const linha=(rotulo,valor)=>'<div class="sol-linha"><span>'+rotulo+'</span><b>'+valor+'</b></div>';
      const pedido=ct?'Sem telefone: funcionário temporário'
        :(pedeC?'Revisão do cadastro'+(temFone?' + ':' '):'')+(temFone?'Telefone '+this.esc(p.tipo||'')+': '+this.esc(this.formatar(p.telefone)):pedeC?'(telefone já enviado ou validado)':'');
      const selos=SolicitacoesGerentes.situacao(p,ctx.dados).map(s=>'<div class="sol-selo '+s.tom+'"><span>'+s.rotulo+'</span><b>'+this.esc(s.valor)+'</b></div>').join('');
      return '<article class="vendor-link-row sol-cartao"><div style="flex:1;min-width:220px">'+
        '<span class="vendor-badge '+(vend?'':'unknown')+' sol-origem">'+(vend?'VENDEDOR':'GERENTE')+'</span>'+
        '<span class="vendor-badge '+(ct?'unknown':'')+' sol-tipo">'+this.esc(info.rotulo)+'</span>'+
        (estado?'':'<span class="vendor-badge">'+this.esc(chip(p))+'</span>')+
        '<strong>'+this.esc(p.nome)+' · Rubi '+this.esc(p.matricula)+'</strong>'+
        '<small>Filial '+this.esc(p.filial)+' · '+(vend?'Pedido do próprio vendedor':'Gerente '+this.esc(p.gerenteMatricula))+' · '+this.esc(this.data(p.criadoEm))+'</small>'+
        '<div class="sol-situacao" aria-label="Situação atual do vendedor">'+selos+'</div>'+
        '<div class="sol-detalhes">'+linha('Solicitado',pedido)+
        (ct?'':linha('Hoje no cadastro',ctx.atual?this.esc(ctx.atual):'sem telefone'))+
        linha('E-commerce',ctx.linkHtml)+
        (p.observacao?linha(vend?'Informado pelo vendedor':'Observação do gerente',this.esc(p.observacao)):'')+'</div>'+
        info.alertas.map(a=>'<p class="sol-alerta">⚠ '+this.esc(a)+'</p>').join('')+
        (estado?'<p class="sol-resolver"><b>Como resolver:</b> '+this.esc(info.resolver)+'</p>':'')+'</div>'+
        (estado?'<div class="vendor-actions" style="align-items:center;flex-wrap:wrap">'+
        (ct?'':'<button type="button" class="vendor-small-btn" data-abrir="'+this.esc(p.id)+'">REVISAR VENDEDOR</button>')+
        (vend&&temFone?'<button type="button" class="vendor-small-btn" data-recusar-fone="'+this.esc(p.id)+'">RECUSAR TELEFONE</button>':'')+
        (ctx.dados&&ctx.dados.link!=='redirecionamento'&&!ct?'<button type="button" class="vendor-small-btn" data-link="'+this.esc(p.matricula)+'">VERIFICAR LINK</button>':'')+
        '<button type="button" class="vendor-small-btn" data-concluir="'+this.esc(p.id)+'">CONCLUIR</button>'+
        '<button type="button" class="vendor-small-btn" data-rejeitar="'+this.esc(p.id)+'">REJEITAR</button>'+
        '</div>':'')+'</article>';
    }).join(''):'<p class="vendor-empty">Nenhuma solicitação nesta situação.</p>';
    for(const btn of lista.querySelectorAll('[data-abrir]')){
      btn.addEventListener('click',()=>this.abrir(btn.dataset.abrir));
    }
    for(const btn of lista.querySelectorAll('[data-recusar-fone]')){
      btn.addEventListener('click',()=>this.recusarTelefone(btn.dataset.recusarFone));
    }
    for(const btn of lista.querySelectorAll('[data-link]')){
      btn.addEventListener('click',()=>VendedoresPresenter.verificarUmLink(btn.dataset.link).then(()=>this.renderizar()));
    }
    for(const btn of lista.querySelectorAll('[data-concluir]')){
      btn.addEventListener('click',()=>this.atualizar(btn.dataset.concluir,'CONCLUIDO'));
    }
    for(const btn of lista.querySelectorAll('[data-rejeitar]')){
      btn.addEventListener('click',()=>this.atualizar(btn.dataset.rejeitar,'REJEITADO'));
    }
  },
  // Data legível no horário de Mato Grosso (o servidor guarda em UTC).
  data(iso){
    const d=new Date(iso);
    return isNaN(d)?String(iso||''):new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Cuiaba',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).format(d);
  },
  // O que já sabemos do vendedor para entender o pedido (cadastro, telefones e link do e-commerce).
  contexto(p){
    const v=VendedoresPresenter.registros.find(x=>String(x.matricula)===String(p.matricula))||null;
    const numeros=v?Telefones.campos(v).filter(f=>f.numero).map(f=>({numero:f.numero,validado:VendedoresPresenter._fonesValidados(v).some(o=>o.numero===f.numero)})):[];
    const link=v?.linkStatus?.status||null;
    const preferido=v?VendedoresPresenter._exibirTelefone(VendedoresPresenter._numeroPreferido(v)||v.numero||''):'';
    return {dados:{vendedor:v,numeros,link},atual:preferido,linkHtml:v?VendedoresPresenter._statusLink(v.linkStatus):'<span class="vendor-badge unknown">Vendedor não localizado</span>'};
  },
  abrir(id){
    const p=this.pedidos.find(x=>x.id===id);if(!p)return;
    if(p.contratoTemporario||p.status==='CT_TEMPORARIO'){
      UI.ok('Contrato temporário: não é necessário cadastrar telefone. Conclua ou rejeite a solicitação.');return;
    }
    if(!VendedoresPresenter.registros.some(v=>v.matricula===p.matricula)){
      UI.erro('Vendedor não localizado na base atual. Confira matrícula e filial.');return;
    }
    // Pedido sem telefone novo (só cadastro): abre o cadastro do vendedor para conferir e ativar.
    if(!String(p.telefone||'').replace(/\D/g,'')){VendedoresPresenter.abrirEdicao(p.matricula);return;}
    VendedoresPresenter.abrirSolicitacaoTelefone(p.matricula,p.telefone,p.tipo,String(p.observacao||'').includes('grupo: SIM'));
  },
  // O telefone do pedido não existe no WhatsApp: o vendedor é avisado no portal e pedirá outro número.
  async recusarTelefone(id){
    const p=this.pedidos.find(x=>x.id===id);
    if(!p)return;
    await VendedoresPresenter.recusarSolicitacaoTelefone(p.matricula,p.telefone);
    await this.carregar();
  },
  async atualizar(id,status){
    const p=this.pedidos.find(x=>x.id===id);
    if(!p||this.processando.has(id))return;
    if(!await UI.confirmar((status==='CONCLUIDO'?'Confirma que o cadastro foi revisado e deseja concluir':'Deseja rejeitar')+
      ' esta solicitação do gerente? A ação não altera automaticamente os dados do vendedor.'))return;
    this.processando.add(id);
    try{
      await GoogleSheetsService._post('atualizarSolicitacaoGerente',{id,revision:p.revision,status});
      UI.ok('Situação da solicitação atualizada.');
      // Concluiu um pedido de cadastro: confere o link do vendedor agora, para o gerente já ver o e-commerce em dia.
      const v=VendedoresPresenter.registros.find(x=>String(x.matricula)===String(p.matricula));
      if(status==='CONCLUIDO'&&!(p.contratoTemporario||p.status==='CT_TEMPORARIO')&&v&&v.ativo&&v.linkStatus?.status!=='redirecionamento')
        VendedoresPresenter.verificarUmLink(p.matricula);
      await this.carregar();
      AdminSync.coordenador?.sinal();
    }catch(e){UI.erro(e.message||'Não foi possível atualizar a solicitação.');}
    finally{this.processando.delete(id);}
  }
};

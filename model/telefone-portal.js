// Modal único do portal: mostra a situação da matrícula (cadastro, telefone, grupo) e só as opções de que ela precisa.
// A consulta pública não expõe dados pessoais. Telefone e cadastro são PEDIDOS de revisão, sem alterar o cadastro oficial.
const TelefonePortal = {
  _resolucao:null,
  numero(v){return Telefones.normalizar(v);},
  valido(v){return Telefones.valido(v);},
  formato(v){return Telefones.formato(v);},
  formatarCampo() {
    const campo = document.getElementById('portalTelefoneNumero');
    if (campo) campo.value = this.formato(campo.value);
    this._erro('');
  },
  _erro(msg) {
    const el = document.getElementById('portalTelefoneErro');
    if (el) el.textContent = msg;
  },
  // Situação da matrícula, lida do Worker na consulta da matrícula (uma só chamada).
  bloqueadoAte:0,
  linkVerificado:true,
  naBase:false,
  fone:'',            // validado | solicitado | recusado | pendente ('' = servidor antigo, sem informação)
  cadastroSolicitado:false,
  noGrupo:null,       // true | false | null (lista do grupo desconhecida)
  linkGrupo:'',
  foneFinal:'',       // 4 últimos dígitos do número validado (nunca o número inteiro)
  enviou:{telefone:false,cadastro:false},
  modalCadastroMostrado:false, // o modal acabou de oferecer o pedido de cadastro: o aviso de não vendedor não repete o assunto
  async consultarMatricula(rubi) {
    if(typeof ColetorPublico==='undefined')return null;
    const dados=await ColetorPublico.consultar('consultarMatricula',{matricula:rubi});
    // Antispam: o servidor informa até quando esta matrícula está bloqueada.
    this.bloqueadoAte=Number(dados?.bloqueadoAte||0);
    // Só o link de parceiros verificado atribui a venda. Servidor antigo (sem o campo) não muda o comportamento.
    this.linkVerificado=dados?.linkVerificado!==false;
    // Só quem está na base pode pedir revisão do cadastro pelo portal.
    this.naBase=dados?.naBase===true;
    this.fone=['validado','solicitado','recusado','pendente'].includes(dados?.fone)?dados.fone:'';
    this.cadastroSolicitado=dados?.cadastroSolicitado===true||this.revisaoRecente(rubi);
    this.noGrupo=typeof dados?.noGrupo==='boolean'?dados.noGrupo:null;
    this.linkGrupo=/^https:\/\/chat\.whatsapp\.com\//.test(String(dados?.linkGrupo||''))?String(dados.linkGrupo):'';
    this.foneFinal=/^\d{4}$/.test(String(dados?.foneFinal||''))?String(dados.foneFinal):'';
    this.enviou={telefone:false,cadastro:false};
    // Sem resposta: não presumir cadastro ativo.
    return dados?.disponivel===true&&typeof dados.ativo==='boolean'?dados.ativo:null;
  },
  // O que falta para esta matrícula, a partir da última consulta.
  pendencias(ativo) {
    const semEcommerce=ativo===true&&this.linkVerificado===false;
    const cadastro=this.naBase&&(ativo===false||semEcommerce);
    return {
      semEcommerce,cadastro,
      pedirCadastro:cadastro&&!this.cadastroSolicitado,
      // Telefone: sem informação do servidor (versão antiga) nunca autoriza pedir de novo.
      pedirTelefone:this.naBase&&['pendente','recusado'].includes(this.fone),
      grupo:this.fone==='validado'&&this.noGrupo===false
    };
  },
  _hoje(){return new Date().toISOString().slice(0,10);},
  _chaveModal(rubi){return `martModal_${CONFIG.environment}_${rubi}`;},
  _jaMostradoHoje(rubi){try{return localStorage.getItem(this._chaveModal(rubi))===this._hoje();}catch(_){return false;}},
  _marcarMostrado(rubi){try{localStorage.setItem(this._chaveModal(rubi),this._hoje());}catch(_){}},
  // Mostra o modal de situação quando há pendência. Devolve false só se o vendedor ativo precisa do telefone e cancelou.
  async conferir(matricula,ativo) {
    const rubi=String(matricula||'').replace(/\D/g,''),p=this.pendencias(ativo);
    this.modalCadastroMostrado=false;
    if(!(p.pedirTelefone||p.pedirCadastro||p.grupo))return true;
    // Só o telefone de vendedor ativo impede de continuar. Cadastro pendente sem pedido aparece em TODA oferta,
    // até o vendedor pedir. O resto (convite do grupo, telefone de não ativo) no máximo uma vez por dia neste aparelho.
    const bloqueante=ativo===true&&p.pedirTelefone;
    if(!bloqueante&&!p.pedirCadastro){
      if(this._jaMostradoHoje(rubi))return true;
      this._marcarMostrado(rubi);
    }
    this.modalCadastroMostrado=p.pedirCadastro===true;
    return this.abrir(rubi,ativo,p,bloqueante);
  },
  // Pedido de revisão (telefone e/ou cadastro) enviado ao Worker; devolve a resposta ou null se não chegou.
  async _postRevisao(campos) {
    const url=ColetorPublico.endpointEventos();
    if(!url)return null;
    const dados=new URLSearchParams({action:'solicitarRevisao',origem:location.origin,...campos});
    try{
      const res=await fetch(url,{method:'POST',mode:'cors',credentials:'omit',cache:'no-store',
        headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},body:dados.toString()});
      return await res.json();
    }catch(_){return null;}
  },
  _chaveRevisao(rubi){return `martRevisao_${CONFIG.environment}_${rubi}`;},
  _marcarRevisao(rubi){try{localStorage.setItem(this._chaveRevisao(rubi),String(Date.now()));}catch(_){}},
  // Pedido de cadastro enviado nos últimos 3 dias neste aparelho: não oferece de novo.
  revisaoRecente(rubi){
    try{return Date.now()-Number(localStorage.getItem(this._chaveRevisao(rubi))||0)<3*86400000;}catch(_){return false;}
  },
  _linhaSituacao(rotulo,valor,tom){
    return `<li class="sit ${tom}"><span>${rotulo}</span><b>${valor}</b></li>`;
  },
  // Textos curtos de propósito: cada linha cabe numa só linha no celular.
  _situacaoHtml(ativo,p) {
    const l=[];
    const cad=!this.naBase?['Não encontrado','ruim']:!p.cadastro?['Ativo','bom']
      :this.cadastroSolicitado?['Pedido em análise','neutro']
      :[ativo===false?'Não ativo':'Sem cadastro','ruim'];
    l.push(this._linhaSituacao('CADASTRO',cad[0],cad[1]));
    const tel={validado:[this.foneFinal?`Validado · final ${this.foneFinal}`:'Validado','bom'],solicitado:['Em análise','neutro'],recusado:['Recusado','ruim'],pendente:['Não informado','ruim']}[this.fone];
    if(tel)l.push(this._linhaSituacao('TELEFONE',tel[0],tel[1]));
    if(this.fone==='validado'&&this.noGrupo!==null)
      l.push(this._linhaSituacao('GRUPO',this.noGrupo?'No grupo':'Fora do grupo',this.noGrupo?'bom':'ruim'));
    return l.join('');
  },
  _mostrar(id,v){const x=document.getElementById(id);if(x)x.hidden=!v;},
  // Botão "Minha situação": pede a matrícula e mostra o mesmo modal, sem depender de ter uma oferta aberta.
  abrirConsulta() {
    if(this._resolucao&&!this._resolucao.consulta)return;
    const el=document.getElementById('portalTelefoneModal');if(!el)return;
    this._resolucao={resolve:()=>{},consulta:true,bloqueante:false,rubi:'',p:{}};
    document.getElementById('portalSituacao').innerHTML='';
    for(const id of ['portalTelefoneIntro','portalTelefoneRecusado','portalBlocoTelefone','portalGrupoNota','portalGrupoLink','portalTelefoneSalvar','portalAlterarNumero','portalTelefoneOk','portalConsultaOutra'])this._mostrar(id,false);
    this._mostrar('portalConsulta',true);
    const campo=document.getElementById('portalConsultaMatricula');
    const sugerida=String(document.getElementById('cod')?.value||'').replace(/\D/g,'')||(typeof Storage!=='undefined'&&Storage.carregarUltimaMatricula?Storage.carregarUltimaMatricula():'');
    campo.value=sugerida.slice(0,5);
    document.getElementById('portalTelefoneCancelar').textContent='FECHAR';
    this._erro('');el.hidden=false;campo.focus();
  },
  async consultar() {
    const rubi=String(document.getElementById('portalConsultaMatricula')?.value||'').replace(/\D/g,'');
    if(!/^\d{3,5}$/.test(rubi)){this._erro('Informe a sua matrícula (3 a 5 números).');return;}
    const botao=document.getElementById('portalConsultaBotao'),rotulo=botao.textContent;
    botao.disabled=true;botao.textContent='CONSULTANDO...';this._erro('');
    try{
      const ativo=await this.consultarMatricula(rubi);
      if(this.bloqueadoAte>Date.now()){this._erro('Muitas tentativas com esta matrícula. Tente novamente mais tarde.');return;}
      if(ativo!==true&&ativo!==false){this._erro('Não foi possível consultar agora. Confira sua conexão e tente novamente.');return;}
      this._resolucao=null;
      this.abrir(rubi,ativo,this.pendencias(ativo),false,true);
    }catch(_){this._erro('Não foi possível consultar agora. Confira sua conexão e tente novamente.');}
    finally{botao.disabled=false;botao.textContent=rotulo;}
  },
  // Troca de número de quem já tem telefone validado: vira pedido de alteração, revisado por um administrador.
  alterarNumero() {
    if(!this._resolucao)return;
    this._resolucao.p={...this._resolucao.p,pedirTelefone:true,alteracao:true};
    for(const id of ['portalTelefoneNumero','portalTelefoneTipo'])document.getElementById(id).value='';
    this._mostrar('portalBlocoTelefone',true);this._mostrar('portalAlteracaoAviso',true);this._mostrar('portalGrupoNota',false);
    this._mostrar('portalAlterarNumero',false);this._mostrar('portalTelefoneSalvar',true);
    document.getElementById('portalTelefoneSalvar').textContent='ENVIAR PEDIDO DE TROCA';
    this._erro('');document.getElementById('portalTelefoneNumero').focus();
  },
  // Abre o modal único: mostra a situação e só as opções de que a matrícula precisa.
  abrir(rubi,ativo,p,bloqueante,consulta=false) {
    if (this._resolucao) return Promise.resolve(false);
    return new Promise(resolve=>{
      this._resolucao={resolve,rubi,ativo,p,bloqueante,consulta};
      const el=document.getElementById('portalTelefoneModal');
      if (!el) {this.fechar(false);return;}
      const mostrar=(id,v)=>{const x=document.getElementById(id);if(x)x.hidden=!v;};
      document.getElementById('portalSituacao').innerHTML=this._situacaoHtml(ativo,p);
      document.getElementById('portalTelefoneRubi').textContent=rubi;
      mostrar('portalConsulta',false);mostrar('portalTelefoneIntro',true);mostrar('portalTelefoneOk',false);mostrar('portalAlteracaoAviso',false);
      const pendente=p.pedirTelefone||p.pedirCadastro||p.grupo;
      document.getElementById('portalTelefoneIntroTexto').textContent=!consulta||pendente?'Confira abaixo o que está pendente.'
        :!this.naBase?'Não encontramos esta matrícula. Fale com o seu gerente.':'Está tudo certo.';
      mostrar('portalConsultaOutra',consulta);
      mostrar('portalAlterarNumero',consulta&&this.naBase&&this.fone==='validado');
      document.getElementById('portalTelefoneSalvar').textContent=p.pedirCadastro&&!p.pedirTelefone?'SOLICITAR MEU CADASTRO':'ENVIAR PARA ANÁLISE E CONTINUAR';
      document.getElementById('portalTelefoneNumero').value='';
      document.getElementById('portalTelefoneTipo').value='';
      mostrar('portalBlocoTelefone',p.pedirTelefone);
      mostrar('portalTelefoneRecusado',p.pedirTelefone&&this.fone==='recusado');
      mostrar('portalTelefoneSalvar',p.pedirTelefone||p.pedirCadastro);
      const link=document.getElementById('portalGrupoLink');
      if(link){link.hidden=!(p.grupo&&this.linkGrupo);if(p.grupo&&this.linkGrupo)link.href=this.linkGrupo;}
      mostrar('portalGrupoNota',p.grupo);
      const cancelar=document.getElementById('portalTelefoneCancelar');
      if(cancelar)cancelar.textContent=consulta?'FECHAR':bloqueante?'CANCELAR':(p.pedirTelefone||p.pedirCadastro)?'AGORA NÃO, CONTINUAR':'CONTINUAR';
      this._erro('');el.hidden=false;
      if(p.pedirTelefone&&!consulta)document.getElementById('portalTelefoneNumero').focus();
    });
  },
  // Na consulta, o pedido enviado não fecha o modal: mostra a confirmação e a situação atualizada.
  _confirmarNaConsulta(p,quer) {
    const {ativo}=this._resolucao,novo=this.pendencias(ativo);
    document.getElementById('portalSituacao').innerHTML=this._situacaoHtml(ativo,novo);
    for(const id of ['portalBlocoTelefone','portalTelefoneRecusado','portalTelefoneSalvar','portalAlterarNumero','portalGrupoNota'])this._mostrar(id,false);
    this._mostrar('portalAlteracaoAviso',false);
    const ok=document.getElementById('portalTelefoneOk');
    ok.textContent=p.alteracao?'Pedido de troca enviado. O número atual continua valendo até um administrador aprovar.':'Pedido enviado. Um administrador vai revisar.';
    ok.hidden=false;this._erro('');
  },
  fechar(sucesso=false) {
    const modal=document.getElementById('portalTelefoneModal');if (modal) modal.hidden=true;
    const anterior=this._resolucao;this._resolucao=null;
    if (anterior) anterior.resolve(sucesso);
  },
  // Fechar sem enviar: só o vendedor ativo sem telefone fica impedido de continuar.
  dispensar() {this.fechar(!(this._resolucao?.bloqueante));},
  async enviar() {
    if (!this._resolucao) return;
    const {rubi,p}=this._resolucao;
    // Quem não tem cadastro de parceiro no e-commerce só pode pedi-lo: o pedido vai sempre junto.
    const quer=p.pedirCadastro===true;
    if(!p.pedirTelefone&&!quer){this._erro('Não há nada para enviar.');return;}
    let campos={matricula:rubi,pedeCadastro:String(quer)};
    if(p.pedirTelefone){
      const numero=this.numero(document.getElementById('portalTelefoneNumero')?.value);
      if (!this.valido(numero)) {this._erro('Informe os 11 dígitos: DDD brasileiro válido + 9 + 8 dígitos.');return;}
      const tipo=document.getElementById('portalTelefoneTipo')?.value;
      if(!['pessoal','profissional'].includes(tipo)){this._erro('Selecione o tipo do telefone.');return;}
      // Ausência da marcação significa que o número não participa do grupo.
      campos={...campos,telefone:numero,tipoTelefone:tipo,...(p.alteracao?{alterarTelefone:'true'}:{})};
    }
    if(!ColetorPublico.endpointEventos()) {this._erro('Servidor não configurado; avise o administrador.');return;}
    const botao=document.getElementById('portalTelefoneSalvar'),rotulo=botao?.textContent;
    if (botao) {botao.disabled=true;botao.textContent='ENVIANDO...';}
    try {
      const r=await this._postRevisao(campos);
      if(r?.ok!==true){this._erro(r?.erro||'Não foi possível encaminhar o pedido. Confira sua conexão e tente novamente.');return;}
      this.enviou={telefone:p.pedirTelefone,cadastro:quer};
      if(quer){this._marcarRevisao(rubi);this.cadastroSolicitado=true;}
      if(p.pedirTelefone&&!p.alteracao)this.fone='solicitado';
      if(this._resolucao.consulta){this._confirmarNaConsulta(p,quer);return;}
      this.fechar(true);
    } catch(e) {
      this._erro('Não foi possível encaminhar o pedido. Confira sua conexão e tente novamente.');
    } finally {if(botao){botao.disabled=false;botao.textContent=rotulo||'ENVIAR PARA ANÁLISE E CONTINUAR';}}
  }
};

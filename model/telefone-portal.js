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
  enviou:{telefone:false,cadastro:false},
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
    if(!(p.pedirTelefone||p.pedirCadastro||p.grupo))return true;
    // Só o telefone de vendedor ativo impede de continuar. O resto aparece no máximo uma vez por dia neste aparelho.
    const bloqueante=ativo===true&&p.pedirTelefone;
    if(!bloqueante&&this._jaMostradoHoje(rubi))return true;
    if(!bloqueante)this._marcarMostrado(rubi);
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
  _situacaoHtml(ativo,p) {
    const l=[];
    const cad=!this.naBase?['Não encontrado','ruim']:!p.cadastro?['Ativo','bom']
      :this.cadastroSolicitado?['Pedido em análise','neutro']
      :[ativo===false?'Não ativo':'Sem cadastro no e-commerce','ruim'];
    l.push(this._linhaSituacao('CADASTRO',cad[0],cad[1]));
    const tel={validado:['Validado','bom'],solicitado:['Em análise','neutro'],recusado:['Recusado, informe outro','ruim'],pendente:['Não informado','ruim']}[this.fone];
    if(tel)l.push(this._linhaSituacao('TELEFONE',tel[0],tel[1]));
    if(this.fone==='validado'&&this.noGrupo!==null)
      l.push(this._linhaSituacao('GRUPO DE OFERTAS',this.noGrupo?'Você está no grupo':'Fora do grupo',this.noGrupo?'bom':'ruim'));
    return l.join('');
  },
  // Abre o modal único: mostra a situação e só as opções de que a matrícula precisa.
  abrir(rubi,ativo,p,bloqueante) {
    if (this._resolucao) return Promise.resolve(false);
    return new Promise(resolve=>{
      this._resolucao={resolve,rubi,ativo,p,bloqueante};
      const el=document.getElementById('portalTelefoneModal');
      if (!el) {this.fechar(false);return;}
      const mostrar=(id,v)=>{const x=document.getElementById(id);if(x)x.hidden=!v;};
      document.getElementById('portalSituacao').innerHTML=this._situacaoHtml(ativo,p);
      document.getElementById('portalTelefoneRubi').textContent=rubi;
      document.getElementById('portalTelefoneNumero').value='';
      document.getElementById('portalTelefoneTipo').value='';
      document.getElementById('portalTelefoneGrupo').checked=false;
      document.getElementById('portalSolicitarCadastro').checked=true;
      mostrar('portalBlocoTelefone',p.pedirTelefone);
      mostrar('portalBlocoCadastro',p.pedirCadastro);
      mostrar('portalTelefoneRecusado',p.pedirTelefone&&this.fone==='recusado');
      mostrar('portalTelefoneSalvar',p.pedirTelefone||p.pedirCadastro);
      const link=document.getElementById('portalGrupoLink');
      if(link){link.hidden=!(p.grupo&&this.linkGrupo);if(p.grupo&&this.linkGrupo)link.href=this.linkGrupo;}
      mostrar('portalGrupoNota',p.grupo);
      const cancelar=document.getElementById('portalTelefoneCancelar');
      if(cancelar)cancelar.textContent=bloqueante?'CANCELAR':(p.pedirTelefone||p.pedirCadastro)?'AGORA NÃO, CONTINUAR':'CONTINUAR';
      this._erro('');el.hidden=false;
      if(p.pedirTelefone)document.getElementById('portalTelefoneNumero').focus();
    });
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
    const quer=p.pedirCadastro&&document.getElementById('portalSolicitarCadastro')?.checked===true;
    if(!p.pedirTelefone&&!quer){this._erro('Marque "Solicitar cadastro" ou toque em continuar.');return;}
    let campos={matricula:rubi,pedeCadastro:String(quer)};
    if(p.pedirTelefone){
      const numero=this.numero(document.getElementById('portalTelefoneNumero')?.value);
      if (!this.valido(numero)) {this._erro('Informe os 11 dígitos: DDD brasileiro válido + 9 + 8 dígitos.');return;}
      const tipo=document.getElementById('portalTelefoneTipo')?.value;
      if(!['pessoal','profissional'].includes(tipo)){this._erro('Selecione o tipo do telefone.');return;}
      // Ausência da marcação significa que o número não participa do grupo.
      campos={...campos,telefone:numero,tipoTelefone:tipo,declaraGrupo:String(document.getElementById('portalTelefoneGrupo')?.checked===true)};
    }
    if(!ColetorPublico.endpointEventos()) {this._erro('Servidor não configurado; avise o administrador.');return;}
    const botao=document.getElementById('portalTelefoneSalvar'),rotulo=botao?.textContent;
    if (botao) {botao.disabled=true;botao.textContent='ENVIANDO...';}
    try {
      const r=await this._postRevisao(campos);
      if(r?.ok!==true){this._erro(r?.erro||'Não foi possível encaminhar o pedido. Confira sua conexão e tente novamente.');return;}
      this.enviou={telefone:p.pedirTelefone,cadastro:quer};
      if(quer){this._marcarRevisao(rubi);this.cadastroSolicitado=true;}
      if(p.pedirTelefone)this.fone='solicitado';
      this.fechar(true);
    } catch(e) {
      this._erro('Não foi possível encaminhar o pedido. Confira sua conexão e tente novamente.');
    } finally {if(botao){botao.disabled=false;botao.textContent=rotulo||'ENVIAR PARA ANÁLISE E CONTINUAR';}}
  }
};

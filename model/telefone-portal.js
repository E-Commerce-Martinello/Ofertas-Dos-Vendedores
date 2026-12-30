// Portal 1.6.13 — consulta leve e opcional de cadastro validado.
// A consulta pública devolve apenas true/false; não expõe dados pessoais.
// Novos números são PEDIDOS de revisão, sem alterar o cadastro oficial.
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
  _cache(rubi) {
    try {
      const dados=JSON.parse(localStorage.getItem(`martTelefoneStatus_${CONFIG.environment}_${rubi}`)||'null');
      if (dados && ['validado','solicitado'].includes(dados.tipo) &&
          Date.now()-dados.quando < (dados.tipo==='validado' ? 7*86400000 : 90*86400000)) return dados.tipo;
    } catch(_) {}
    return '';
  },
  _limpar(rubi) {
    try { localStorage.removeItem(`martTelefoneStatus_${CONFIG.environment}_${rubi}`); }catch(_){}
  },
  _marcar(rubi,tipo) {
    try { localStorage.setItem(`martTelefoneStatus_${CONFIG.environment}_${rubi}`,JSON.stringify({tipo,quando:Date.now()})); }catch(_){}
  },
  // Consulta pelo Worker (sem cookies do Google). Sem resposta: null.
  async consultar(rubi) {
    if(typeof ColetorPublico==='undefined')return null;
    const dados=await ColetorPublico.consultar('consultarTelefone',{matricula:rubi});
    if(dados?.disponivel===true && typeof dados.validado==='boolean')
      return {validado:dados.validado,solicitado:typeof dados.solicitado==='boolean'?dados.solicitado:null,recusado:dados.recusado===true};
    return null;
  },
  _conferidos:new Set(),
  bloqueadoAte:0,
  linkVerificado:true,
  naBase:false,
  async consultarMatricula(rubi) {
    if(typeof ColetorPublico==='undefined')return null;
    const dados=await ColetorPublico.consultar('consultarMatricula',{matricula:rubi});
    // Antispam: o servidor informa até quando esta matrícula está bloqueada.
    this.bloqueadoAte=Number(dados?.bloqueadoAte||0);
    // Só o link de parceiros verificado atribui a venda. Servidor antigo (sem o campo) não muda o comportamento.
    this.linkVerificado=dados?.linkVerificado!==false;
    // Só quem está na base pode pedir revisão do cadastro pelo portal.
    this.naBase=dados?.naBase===true;
    // Sem resposta: não presumir cadastro ativo.
    return dados?.disponivel===true&&typeof dados.ativo==='boolean'?dados.ativo:null;
  },
  async garantir(matricula) {
    const rubi=String(matricula||'').replace(/\D/g,'');
    const cache=this._cache(rubi);
    if(cache==='validado')return true;
    if(cache==='solicitado'){
      // Pedido enviado: só confere, uma vez por visita, se o administrador o recusou.
      if(this._conferidos.has(rubi))return true;
      this._conferidos.add(rubi);
      const estado=await this.consultar(rubi).catch(()=>null);
      if(estado?.recusado!==true||estado.validado===true)return true;
      this._limpar(rubi);
      return this.solicitar(rubi,{recusado:true});
    }
    const estado=await this.consultar(rubi);
    if(estado?.validado===true){this._marcar(rubi,'validado');return true;}
    if(estado?.recusado===true)return this.solicitar(rubi,{recusado:true});
    if(estado?.solicitado===true){
      // Pedido já recebido no coletor: nunca solicitar telefone novamente.
      this._marcar(rubi,'solicitado');return true;
    }
    if(estado===null||estado.solicitado===null){
      // Falha de rede ou coletor antigo não autoriza solicitar o mesmo telefone de novo.
      console.warn('Status do telefone indisponível; pedido não será repetido.');
      return true;
    }
    return this.solicitar(rubi);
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
  // Pede a revisão do cadastro. Telefone já validado (ou já enviado): um toque. Senão, o telefone é obrigatório.
  async pedirCadastro(rubi) {
    const estado=await this.consultar(rubi).catch(()=>null);
    if(estado?.validado===true||estado?.solicitado===true){
      const r=await this._postRevisao({matricula:rubi,pedeCadastro:'true'});
      if(r?.ok===true){this._marcarRevisao(rubi);return {ok:true};}
      return {ok:false,erro:r?.erro||'Não foi possível enviar agora. Confira sua conexão e tente novamente.'};
    }
    const enviado=await this.solicitar(rubi,{cadastro:true,recusado:estado?.recusado===true});
    if(enviado)this._marcarRevisao(rubi);
    return enviado?{ok:true}:{ok:false,cancelado:true};
  },
  solicitar(rubi,{recusado=false,cadastro=false}={}) {
    if (this._resolucao) return Promise.resolve(false);
    return new Promise(resolve=>{
      this._resolucao={resolve,rubi,cadastro};
      const titulo=document.getElementById('portalTelefoneTitulo'),intro=document.getElementById('portalTelefoneIntro'),salvar=document.getElementById('portalTelefoneSalvar');
      if(titulo)titulo.innerHTML=cadastro?'<i class="fas fa-user-check"></i> Solicitar cadastro':'<i class="fab fa-whatsapp"></i> Confirme seu WhatsApp';
      if(intro)intro.innerHTML=cadastro
        ?'Para a matrícula <strong id="portalTelefoneRubi"></strong>, informe o seu telefone de contato para pedir a revisão do cadastro. Sem o número não é possível enviar o pedido.'
        :'Para a matrícula <strong id="portalTelefoneRubi"></strong>, informe um telefone pessoal ou profissional para análise. Os contatos já validados serão preservados.';
      if(salvar)salvar.textContent=cadastro?'SOLICITAR CADASTRO':'ENVIAR PARA ANÁLISE E CONTINUAR';
      const el=document.getElementById('portalTelefoneModal');
      if (!el) {this.fechar(false);return;}
      document.getElementById('portalTelefoneNumero').value='';
      document.getElementById('portalTelefoneTipo').value='';
      document.getElementById('portalTelefoneGrupo').checked=false;
      document.getElementById('portalTelefoneRubi').textContent=rubi;
      const aviso=document.getElementById('portalTelefoneRecusado');if(aviso)aviso.hidden=!recusado;
      this._erro('');el.hidden=false;
      document.getElementById('portalTelefoneNumero').focus();
    });
  },
  fechar(sucesso=false) {
    const modal=document.getElementById('portalTelefoneModal');if (modal) modal.hidden=true;
    const anterior=this._resolucao;this._resolucao=null;
    if (anterior) anterior.resolve(sucesso);
  },
  async enviar() {
    if (!this._resolucao) return;
    const rubi=this._resolucao.rubi;
    const numero=this.numero(document.getElementById('portalTelefoneNumero')?.value);
    if (!this.valido(numero)) {
      this._erro('Informe os 11 dígitos: DDD brasileiro válido + 9 + 8 dígitos.');return;
    }
    if(!ColetorPublico.endpointEventos()) {this._erro('Servidor não configurado; avise o administrador.');return;}
    const botao=document.getElementById('portalTelefoneSalvar'),rotulo=botao?.textContent;
    if (botao) {botao.disabled=true;botao.textContent='ENVIANDO...';}
    try {
      const tipo=document.getElementById('portalTelefoneTipo')?.value;
      if(!['pessoal','profissional'].includes(tipo)){this._erro('Selecione o tipo do telefone.');return;}
      // Ausência da marcação significa que o número não participa do grupo.
      const declaraGrupo=document.getElementById('portalTelefoneGrupo')?.checked===true;
      const cadastro=this._resolucao.cadastro===true;
      const r=await this._postRevisao({matricula:rubi,telefone:numero,tipoTelefone:tipo,declaraGrupo:String(declaraGrupo),pedeCadastro:String(cadastro)});
      if(r?.ok!==true){this._erro(r?.erro||'Não foi possível encaminhar o pedido. Confira sua conexão e tente novamente.');return;}
      this._marcar(rubi,'solicitado');
      this.fechar(true);
    } catch(e) {
      this._erro('Não foi possível encaminhar o pedido. Confira sua conexão e tente novamente.');
    } finally {if(botao){botao.disabled=false;botao.textContent=rotulo||'ENVIAR PARA ANÁLISE E CONTINUAR';}}
  }
};

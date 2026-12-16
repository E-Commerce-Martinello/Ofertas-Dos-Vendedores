// Portal 1.6.13 — consulta leve e opcional de cadastro validado.
// A consulta pública devolve apenas true/false; não expõe dados pessoais.
// Novos números são PEDIDOS de revisão, sem alterar o cadastro oficial.
const TelefonePortal = {
  _pending:new Map(), _resolucao:null,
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
  _endpoint() {
    const url=String(CONFIG.portalEventsApiUrl||'').trim();
    return /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) ? url : '';
  },
  // Primeiro usa o Worker (sem cookies do Google, evitando erro no Chrome mobile).
  // Se ele ainda não foi atualizado, continua tentando o JSONP antigo.
  async consultar(rubi) {
    if(typeof ColetorPublico!=='undefined') {
      const dados=await ColetorPublico.consultar('consultarTelefone',{matricula:rubi});
      if(dados?.disponivel===true && typeof dados.validado==='boolean')
        return {validado:dados.validado,solicitado:typeof dados.solicitado==='boolean'?dados.solicitado:null,recusado:dados.recusado===true};
      if(dados?.disponivel===false)return null;
    }
    return this._consultarTelefoneJsonp(rubi);
  },
  _consultarTelefoneJsonp(rubi) {
    const url=this._endpoint();if(!url)return Promise.resolve(null);
    const requestId=`q_${Date.now()}_${Math.random().toString(36).slice(2,12)}`;
    return new Promise(resolve=>{
      let concluido=false;
      const script=document.createElement('script');script.async=true;
      const finalizar=v=>{
        if(concluido)return;
        concluido=true;clearTimeout(timer);this._pending.delete(requestId);
        script.remove();resolve(v);
      };
      const timer=setTimeout(()=>finalizar(null),9000);
      this._pending.set(requestId,finalizar);
      script.onerror=()=>finalizar(null);
      script.src=`${url}?${new URLSearchParams({action:'consultarTelefone',matricula:rubi,requestId})}`;
      document.head.appendChild(script);
    });
  },
  _matriculasPendentes:new Map(),_conferidos:new Set(),
  // Consulta rápida no Firebase. Sem registro, sem permissão ou lenta: null (usa o coletor).
  async statusRapido(rubi) {
    if(typeof database==='undefined'||!/^\d{3,5}$/.test(rubi))return null;
    let limite;
    try {
      const snap=await Promise.race([
        database.ref(`statusVendedor${typeof sufixoAmbiente==='string'?sufixoAmbiente:''}/m${rubi}`).once('value'),
        new Promise((_,falhar)=>{limite=setTimeout(()=>falhar(new Error('LENTO')),2500);})]);
      const v=snap.val();
      return v&&typeof v.a==='boolean'?{ativo:v.a,fone:v.t===true}:null;
    } catch(_) {return null;} finally {clearTimeout(limite);}
  },
  async consultarMatricula(rubi) {
    const rapido=await this.statusRapido(rubi);
    if(rapido)return rapido.ativo;
    if(typeof ColetorPublico!=='undefined') {
      const dados=await ColetorPublico.consultar('consultarMatricula',{matricula:rubi});
      if(dados?.disponivel===true&&typeof dados.ativo==='boolean')return dados.ativo;
      if(dados?.disponivel===false)return null;
    }
    // Contingência para browser ainda sem proxy; não presumir cadastro ativo.
    const url=this._endpoint();if(!url)return null;
    for(let i=0;i<2;i++){
      const resultado=await this._consultarMatriculaUmaVez(rubi,url);
      if(resultado!==null)return resultado;
      if(i===0)await new Promise(resolve=>setTimeout(resolve,450));
    }
    return null;
  },
  _consultarMatriculaUmaVez(rubi,url) {
    const requestId=`ma_${Date.now()}_${Math.random().toString(36).slice(2,13)}`;
    return new Promise(resolve=>{
      let finalizado=false;
      const script=document.createElement('script');script.async=true;
      const concluir=d=>{
        if(finalizado)return;
        finalizado=true;clearTimeout(timer);this._matriculasPendentes.delete(requestId);
        script.remove();resolve(d);
      };
      const timer=setTimeout(()=>concluir(null),12000);
      this._matriculasPendentes.set(requestId,concluir);
      script.onerror=()=>concluir(null);
      script.src=`${url}?${new URLSearchParams({action:'consultarMatricula',matricula:rubi,requestId})}`;
      document.head.appendChild(script);
    });
  },
  receberMatricula(dados) {
    const resolver=this._matriculasPendentes.get(String(dados?.requestId||''));
    if(resolver)resolver(dados.disponivel===true ? dados.ativo===true : null);
  },
  receber(dados) {
    const resolve=this._pending.get(String(dados?.requestId||''));
    if(resolve)resolve(dados.disponivel===false?null:{validado:dados.validado===true,
      solicitado:typeof dados.solicitado==='boolean'?dados.solicitado:null,recusado:dados.recusado===true});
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
    if((await this.statusRapido(rubi))?.fone){this._marcar(rubi,'validado');return true;}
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
  async cadastrarOutroTelefone() {
    const rubi=String(document.getElementById('cod')?.value||'').replace(/\D/g,'');
    if(!/^\d{3,5}$/.test(rubi)) {this._erro('');UI.erro('Informe primeiro a matrícula do vendedor.');return;}
    const ativo=await this.consultarMatricula(rubi);
    if(ativo!==true) {UI.erro('Somente vendedores ativos podem solicitar cadastro de telefone.');return;}
    await this.solicitar(rubi);
  },
  solicitar(rubi,{recusado=false}={}) {
    if (this._resolucao) return Promise.resolve(false);
    return new Promise(resolve=>{
      this._resolucao={resolve,rubi};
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
    const url=this._endpoint();
    if(!url) {this._erro('Coletor não configurado; avise o administrador.');return;}
    const botao=document.getElementById('portalTelefoneSalvar');
    if (botao) {botao.disabled=true;botao.textContent='ENVIANDO...';}
    try {
      const tipo=document.getElementById('portalTelefoneTipo')?.value;
      if(!['pessoal','profissional'].includes(tipo)){this._erro('Selecione o tipo do telefone.');return;}
      // Ausência da marcação significa que o número não participa do grupo.
      const declaraGrupo=document.getElementById('portalTelefoneGrupo')?.checked===true;
      const campos=new URLSearchParams({action:'solicitarTelefone',matricula:rubi,telefone:numero,tipoTelefone:tipo,declaraGrupo:String(declaraGrupo),
        origem:location.origin,requestId:`fone_${Date.now()}_${Math.random().toString(36).slice(2,9)}`});
      // Sem CORS: resposta opaca indica despacho, não prova de gravação.
      await fetch(ColetorPublico.endpointEventos()||url,{method:'POST',mode:'no-cors',headers:{'Content-Type':'application/x-www-form-urlencoded;charset=UTF-8'},
        body:campos.toString(),keepalive:true,cache:'no-store'});
      // POST sem CORS não confirma a gravação. Confirmação local temporária.
      this._marcar(rubi,'solicitado');
      this.fechar(true);
    } catch(e) {
      this._erro('Não foi possível encaminhar o pedido. Confira sua conexão e tente novamente.');
    } finally {if(botao){botao.disabled=false;botao.textContent='ENVIAR PARA ANÁLISE E CONTINUAR';}}
  }
};
window.MartinelloTelefoneReceber = dados => TelefonePortal.receber(dados);
window.MartinelloMatriculaReceber = dados => TelefonePortal.receberMatricula(dados);

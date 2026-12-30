/* Portal de Gerentes: identificação por matrícula cadastrada; dados limitados à filial no servidor. */
const GerentesPresenter = {
  matricula:'',dados:null,ocupado:false,pendente:false,enviando:false,refresh:null,selecionado:null,aba:'resultados',
  el(id){return document.getElementById(id);},
  texto(v){return String(v==null?'':v);},
  escapar(v){return this.texto(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));},
  status(id,mensagem,tipo=''){
    const el=this.el(id);if(!el)return;
    el.textContent=mensagem||'';el.hidden=!mensagem;
    el.className='status'+(tipo?' '+tipo:'');
  },
  mesBrasilia(){
    const d=new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'}).formatToParts(new Date());
    const m=Object.fromEntries(d.map(x=>[x.type,x.value]));
    return m.year+'-'+m.month;
  },
  // Mesma logo pública da vitrine, com fallback para o arquivo usado no admin.
  async carregarLogo(){
    const img=this.el('logoGerentes');
    if(!img)return;
    const base=String(CONFIG.firebaseConfig?.databaseURL||'').replace(/\/$/,'');
    if(!/^https:\/\/[a-z0-9-]+(?:-default-rtdb)?\.firebaseio\.com$/i.test(base))
      return;
    const sufixo=CONFIG.environment==='TESTE'?'_TESTE':'';
    const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),5000);
    try{
      const resposta=await fetch(base+'/aparenciaPortal'+sufixo+'/logo.json',{
        method:'GET',cache:'no-store',credentials:'omit',signal:ctl.signal
      });
      if(!resposta.ok)return;
      const logo=await resposta.json();
      if(logo==='img/logo.png'||(
        typeof logo==='string'&&logo.length<=180000&&
        /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(logo)
      ))img.src=logo;
    }catch(_){/* A logo estática do admin permanece visível. */}
    finally{clearTimeout(timer);}
  },
  iniciarTema(){
    let tema='light';
    try{tema=localStorage.getItem('tema')==='dark'?'dark':'light';}catch(_){}
    this.aplicarTema(tema);
    this.el('gerenteTema')?.addEventListener('click',()=>{
      const escuro=document.documentElement.classList.contains('dark-mode');
      this.aplicarTema(escuro?'light':'dark');
      try{localStorage.setItem('tema',escuro?'light':'dark');}catch(_){}
    });
  },
  aplicarTema(tema){
    const escuro=tema==='dark';
    document.documentElement.classList.toggle('dark-mode',escuro);
    const botao=this.el('gerenteTema');
    if(botao){botao.textContent=escuro?'☀ Tema claro':'☾ Tema escuro';
      botao.setAttribute('aria-label',escuro?'Ativar tema claro':'Ativar tema escuro');}
  },
  atualizarContratoTemporario(){
    const ct=this.el('gerenteCT').checked;
    const campos=this.el('gerenteCamposCadastro'),aviso=this.el('gerenteCTOrientacao');
    campos.hidden=ct;aviso.hidden=!ct;
    for(const id of ['gerenteTelefone','gerenteTipo']){
      const campo=this.el(id);campo.required=!ct;campo.disabled=ct;
      if(ct)campo.value='';
    }
    const observacao=this.el('gerenteObservacao');observacao.disabled=ct;
    if(ct)observacao.value='';
    this.el('gerenteErroTelefone').textContent='';
    this.status('gerenteSolicitacaoStatus','');
    this.el('gerenteEnviar').textContent=ct?'REGISTRAR CT TEMPORÁRIO':'ENVIAR SOLICITAÇÃO';
  },
  iniciarMeses(){
    const mes=this.mesBrasilia(),y=Number(mes.slice(0,4)),m=Number(mes.slice(5,7));
    const sel=this.el('gerenteMes');
    sel.add(new Option('Todo o período','todos'));
    for(let i=0;i<=12;i++){
      const dt=new Date(Date.UTC(y,m-1-i,2,12));
      const value=dt.toISOString().slice(0,7);
      const titulo=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',month:'long',year:'numeric'}).format(dt);
      sel.add(new Option(titulo.charAt(0).toUpperCase()+titulo.slice(1),value));
    }
  },
  atualizarAmbiente(){
    const badge=this.el('gerentesAmbiente');
    if(badge)badge.hidden=CONFIG.environment!=='TESTE';
  },
  async init(){
    this.atualizarAmbiente();
    this.carregarLogo();
    this.iniciarTema();
    this.iniciarMeses();
    this.el('formLoginGerente').addEventListener('submit',e=>{e.preventDefault();this.entrar();});
    this.el('gerenteSair').addEventListener('click',()=>this.sair());
    this.el('gerenteMes').addEventListener('change',()=>{this.el('gerenteCampanha').value='';this.carregar();});
    this.el('gerenteCampanha').addEventListener('change',()=>this.carregar());
    this.el('gerenteBusca').addEventListener('input',()=>this.renderizarListas());
    // Igual ao portal do vendedor: só números, sem zero à esquerda.
    this.el('gerenteMatricula').addEventListener('input',e=>{e.target.value=e.target.value.replace(/\D/g,'').replace(/^0+/,'').slice(0,8);});
    for(const botao of document.querySelectorAll('[data-aba]')){
      botao.addEventListener('click',()=>this.abrirAba(botao.dataset.aba));
    }
    this.el('gerenteCancelar').addEventListener('click',()=>this.el('gerenteDialogo').close());
    this.el('gerenteFormSolicitacao').addEventListener('submit',e=>{e.preventDefault();this.enviarSolicitacao();});
    this.el('gerenteCT').addEventListener('change',()=>this.atualizarContratoTemporario());
    this.el('gerenteTelefone').addEventListener('input',e=>{
      e.target.value=Telefones.formato(e.target.value);
      this.el('gerenteErroTelefone').textContent='';
    });
    // Atualiza sozinho a cada minuto (aba visível) e na hora em que a aba volta a ser vista.
    const atualizarSilencioso=()=>{
      if(!document.hidden&&this.matricula&&this.dados&&!this.ocupado&&!this.enviando&&!this.el('gerenteDialogo').open)
        this.carregar(true);
    };
    this.refresh=setInterval(atualizarSilencioso,60000);
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)atualizarSilencioso();});
    // Link vindo do admin (gerentes.html?matricula=123): já entra com a matrícula e tira o dado do endereço.
    const pedida=new URLSearchParams(location.search).get('matricula');
    if(/^\d{3,8}$/.test(pedida||'')){
      this.el('gerenteMatricula').value=pedida.replace(/^0+/,'');
      try{history.replaceState(null,'',location.pathname);}catch(_){}
      this.entrar();
    }
  },
  async entrar(){
    const matricula=this.el('gerenteMatricula').value.replace(/\D/g,'').replace(/^0+/,'');
    if(!/^\d{3,8}$/.test(matricula)){this.status('gerenteLoginStatus','Informe uma matrícula válida.','error');return;}
    const btn=this.el('gerenteEntrar');btn.disabled=true;
    this.status('gerenteLoginStatus','Localizando os dados da filial...');
    try{
      // Apenas a matrícula cadastrada identifica a filial. Não há autenticação.
      this.matricula=matricula;
      await this.carregar();
      this.el('gerentesLogin').hidden=true;this.el('gerentesPainel').hidden=false;
      this.status('gerenteLoginStatus','');
    }catch(e){
      this.matricula='';this.dados=null;
      this.status('gerenteLoginStatus',e.message||'Acesso não autorizado.','error');
      this.el('gerentesPainel').hidden=true;this.el('gerentesLogin').hidden=false;
    this.el('gerenteAvisos')?.replaceChildren();
    }finally{btn.disabled=false;}
  },
  limparDados(){
    this.matricula='';this.dados=null;this.selecionado=null;this.pendente=false;
    this.el('gerentesPainel').hidden=true;this.el('gerentesLogin').hidden=false;
    this.el('gerenteRanking').replaceChildren();
    this.el('gerenteListaCadastros').replaceChildren();
    const avisoGrupo=this.el('gerenteAvisoGrupo');if(avisoGrupo){avisoGrupo.replaceChildren();avisoGrupo.hidden=true;}
    this.el('gerenteNome').textContent='Painel da filial';
    this.el('gerenteFilial').textContent='Filial';
    for(const id of ['gerenteTotal','gerenteUsando','gerenteInicios','gerenteOfertas'])
      this.el(id).textContent='—';
    this.status('gerenteStatus','');
    // O Portal de Gerentes usa GerentesAPI; não compartilha cache da administração.
  },
  async sair(){
    this.limparDados();
    this.el('gerenteMatricula').value='';this.el('gerenteBusca').value='';
  },
  async carregar(silencioso=false){
    if(!this.matricula)return;
    if(this.ocupado){this.pendente=true;return;}
    this.ocupado=true;
    if(!silencioso)this.status('gerenteStatus','Conferindo dados atualizados da sua filial...');
    const identidade=this.matricula,mes=this.el('gerenteMes').value,
      campanha=this.el('gerenteCampanha').value;
    try{
      const resposta=await GerentesAPI.executar('consultarPainelGerente',{matriculaGerente:identidade,mes,campanha});
      if(identidade!==this.matricula)return;
      // Requisições antigas não podem substituir novos filtros selecionados.
      if(mes!==this.el('gerenteMes').value||campanha!==this.el('gerenteCampanha').value){
        this.pendente=true;return;
      }
      const dados=resposta.resultado;
      if(!dados||dados.gerente?.matricula!==identidade||!Array.isArray(dados.vendedores))
        throw new Error('A API não confirmou a filial autorizada.');
      this.dados=dados;
      this.atualizarCampanhas();
      this.renderizar();
      this.status('gerenteStatus',dados.truncado
        ? 'Alguns eventos antigos estão fora do limite de consulta. Os indicadores podem estar incompletos.':'',
        dados.truncado?'error':'');
    }catch(e){
      if(identidade!==this.matricula)return;
      const mensagem=e.message||'Não foi possível atualizar os dados.';
      if(/matrícula não cadastrada|matrícula.*desativada|filial do gerente não configurada|excedeu o limite de consulta/i.test(mensagem)){
        this.limparDados();
        this.status('gerenteLoginStatus','Matrícula não disponível. Consulte a equipe administrativa.','error');
      }else this.status('gerenteStatus',mensagem,'error');
      if(!silencioso)throw e;
    }finally{
      this.ocupado=false;
      if(this.pendente&&this.matricula){
        this.pendente=false;
        await this.carregar(true);
      }
    }
  },
  atualizarCampanhas(){
    const sel=this.el('gerenteCampanha'),antigo=sel.value;
    sel.replaceChildren(new Option('Todas as campanhas',''),new Option('Sem campanha','__sem__'));
    for(const c of this.dados.campanhas||[])sel.add(new Option(c,c));
    if([...sel.options].some(o=>o.value===antigo))sel.value=antigo;
  },
  abrirAba(aba){
    this.aba=aba==='cadastros'?'cadastros':'resultados';
    for(const valor of ['resultados','cadastros']){
      const ativa=valor===this.aba;
      const botao=this.el(valor==='resultados'?'gerenteAbaResultados':'gerenteAbaCadastros');
      botao.setAttribute('aria-selected',ativa?'true':'false');
      this.el(valor==='resultados'?'gerenteResultados':'gerenteCadastros').hidden=!ativa;
    }
  },
  fmt(n){return (Number(n)||0).toLocaleString('pt-BR');},
  data(ts){
    const n=Number(ts);
    return n>0?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo',
      day:'2-digit',month:'2-digit',year:'numeric'}).format(new Date(n)):'—';
  },
  filtrados(){
    const busca=this.el('gerenteBusca').value.trim().toLocaleLowerCase('pt-BR');
    const digitos=busca.replace(/\D/g,'');
    return (this.dados?.vendedores||[]).filter(v=>v.ativo!==false).filter(v=>!busca||
      String(v.nome||'').toLocaleLowerCase('pt-BR').includes(busca)||
      (digitos&&String(v.matricula||'').includes(digitos)));
  },
  // ---- Avisos de solicitações resolvidas pelo administrador ----
  chaveAvisos(){return 'martGerAvisos_'+this.matricula;},
  avisosVistos(){try{return new Set(JSON.parse(localStorage.getItem(this.chaveAvisos())||'[]'));}catch(_){return new Set();}},
  // Pura: quais solicitações resolvidas ainda não foram mostradas (mesma solicitação com outra situação conta como nova).
  novasSolicitacoes(lista,vistos){return (Array.isArray(lista)?lista:[]).filter(s=>s&&!vistos.has(s.id+':'+s.status));},
  avisarSolicitacoes(){
    const area=this.el('gerenteAvisos');if(!area)return;
    const lista=this.dados?.solicitacoes;if(!Array.isArray(lista))return;
    const novas=this.novasSolicitacoes(lista,this.avisosVistos());
    area.replaceChildren();
    if(!novas.length){area.hidden=true;return;}
    for(const s of novas){
      const ok=s.status==='CONCLUIDO',div=document.createElement('div');
      div.className='aviso-solicitacao '+(ok?'ok':'recusada');div.setAttribute('role','status');
      const nome=s.nome||'Vendedor',rubi=s.matricula?' (Rubi '+s.matricula+')':'';
      div.textContent=ok
        ?'✅ Solicitação concluída: '+nome+rubi+(s.ct?' — contrato temporário registrado.':'. O cadastro foi tratado pela equipe administrativa.')
        :'⚠ Solicitação não aceita: '+nome+rubi+'. Procure a equipe administrativa para entender o motivo.';
      area.appendChild(div);
    }
    const botao=document.createElement('button');botao.type='button';botao.className='btn btn-quiet';botao.textContent='ENTENDI';
    botao.addEventListener('click',()=>{
      const vistos=this.avisosVistos();for(const s of novas)vistos.add(s.id+':'+s.status);
      try{localStorage.setItem(this.chaveAvisos(),JSON.stringify([...vistos].slice(-200)));}catch(_){}
      area.replaceChildren();area.hidden=true;
    });
    area.appendChild(botao);area.hidden=false;
  },
  // Pura: o convite só vale se for link de convite do WhatsApp.
  conviteGrupo(link){return /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+(?:\?[A-Za-z0-9_=&%-]+)?$/.test(String(link||''))?String(link):'';},
  // Pura: o que o gerente lê sobre os convites já abertos pela equipe para um vendedor fora do grupo.
  textoConvites(c){
    const n=Number(c?.n)||0;
    if(!n)return 'Nenhum convite do grupo registrado ainda.';
    const quando=c.ultimo?' • último em '+new Date(c.ultimo).toLocaleDateString('pt-BR',{timeZone:'America/Cuiaba'}):'';
    const base='Convite do grupo enviado '+n+(n===1?' vez':' vezes')+quando+'. Ainda fora do grupo.';
    return n>=3?base+' Já recebeu '+n+' convites: confira se o telefone cadastrado está certo ou fale com o vendedor.':base;
  },
  // Pura: mensagem do convite (modelo salvo no admin, ou a padrão) com os dados do vendedor.
  mensagemConvite(v,convite){
    const h=Number(new Intl.DateTimeFormat('en-GB',{hour:'2-digit',hourCycle:'h23',timeZone:'America/Cuiaba'}).format(new Date()));
    const saudacao=h>=6&&h<12?'Bom dia!':h>=12&&h<18?'Boa tarde!':'Boa noite!';
    const modelo=convite?.mensagem||'[SAUDACAO] [NOME], temos um grupo para compartilhar ofertas e novidades da Martinello. Gostaríamos de convidar você a participar: [LINK_GRUPO]';
    return modelo.replace(/\[(SAUDACAO|NOME|RUBI|FILIAL|LINK_GRUPO)\]/g,(_,k)=>({SAUDACAO:saudacao,NOME:v.nome,RUBI:v.matricula,FILIAL:this.dados?.gerente?.filial||'',LINK_GRUPO:convite?.link||''})[k]);
  },
  // O gerente escolhe o contato na própria tela de compartilhar (o portal não mostra telefone de vendedor).
  async enviarConvite(matricula){
    const v=this.dados?.vendedores?.find(x=>x.matricula===matricula),convite=this.dados?.convite;
    if(!v||!this.conviteGrupo(convite?.link))return;
    const texto=this.mensagemConvite(v,convite);
    try{
      if(navigator.share){await navigator.share({text:texto});this.status('gerenteStatus','Convite pronto. Escolha o contato de '+v.nome+' no WhatsApp.');}
      else{await navigator.clipboard.writeText(texto);this.status('gerenteStatus','Convite copiado. Cole na conversa com '+v.nome+'.');}
    }catch(e){if(e?.name!=='AbortError')this.status('gerenteStatus','Não foi possível abrir o compartilhamento. Tente de novo.','error');}
  },
  // Aviso fixo (sem "entendi"): o número do próprio gerente não está no grupo de ofertas.
  avisarGrupo(){
    const area=this.el('gerenteAvisoGrupo');if(!area)return;
    const ger=this.dados?.gerente||{};
    area.replaceChildren();
    if(ger.noGrupo!==false){area.hidden=true;return;}
    const div=document.createElement('div');div.className='aviso-solicitacao recusada';div.setAttribute('role','alert');
    div.textContent='⚠ Seu número não está no grupo de ofertas. Entre no grupo para receber as ofertas e as novidades junto com a sua equipe. Se você já entrou, o seu número pode estar diferente do cadastrado: peça à equipe administrativa para conferir o seu cadastro.';
    area.appendChild(div);
    const convite=this.conviteGrupo(ger.linkGrupo);
    if(convite){
      const a=document.createElement('a');a.className='btn btn-primary';a.href=convite;a.target='_blank';a.rel='noopener noreferrer';
      a.textContent='ENTRAR NO GRUPO DE OFERTAS';area.appendChild(a);
    }
    area.hidden=false;
  },
  renderizar(){
    if(!this.dados)return;
    const dados=this.dados,ger=dados.gerente||{},t=dados.totais||{};
    this.el('gerenteNome').textContent=ger.nome?'Olá, '+ger.nome:'Resultados da sua filial';
    this.el('gerenteFilial').textContent='Filial '+ger.filial+(ger.localidade?' • '+ger.localidade:'');
    this.el('gerenteAtualizadoEm').textContent='Última consulta '+this.data(Date.parse(dados.atualizadoEm));
    const ativos=(dados.vendedores||[]).filter(v=>v.ativo!==false);
    const ids={gerenteTotal:ativos.length,gerenteUsando:ativos.filter(v=>v.compartilhamentos>0).length,
      gerenteInicios:ativos.reduce((n,v)=>n+(Number(v.compartilhamentos)||0),0),gerenteOfertas:t.ofertas};
    for(const [id,n] of Object.entries(ids))this.el(id).textContent=this.fmt(n);
    this.renderizarListas();
    this.avisarGrupo();
    this.avisarSolicitacoes();
  },
  renderizarListas(){
    const lista=this.filtrados();
    const cadastros=(this.dados?.vendedores||[]).filter(v=>v.ativo!==false);
    this.el('gerenteRankingResumo').textContent=this.fmt(lista.length)+' vendedores';
    this.el('gerenteRanking').innerHTML=lista.length
      ? lista.map((v,i)=>'<tr class="ranking-vendedor"><td data-label="Vendedor"><strong>'+this.escapar(v.nome)+'</strong><small>'+(i+1)+'º na lista</small></td>'+
        '<td data-label="Matrícula">'+this.escapar(v.matricula)+'</td><td data-label="Compartilhamentos"><strong>'+this.fmt(v.compartilhamentos)+'</strong></td>'+
        '<td data-label="Última atividade">'+this.data(v.ultimaAtividade)+'</td></tr>').join('')
      : '<tr class="ranking-vazio"><td colspan="4">Nenhum vendedor encontrado.</td></tr>';
    const ec={LINK_VERIFICADO:['Link verificado','good'],LINK_NAO_LOCALIZADO:['Link não localizado','bad'],
      INCONCLUSIVO:['Sem cadastro e-commerce','bad']};
    const tel={VALIDADO:['Telefone validado','good'],CONFLITO:['Telefone em conflito','bad'],
      TITULARIDADE_PENDENTE:['Titularidade pendente','warn'],PENDENTE:['Telefone pendente','warn'],
      NAO_ENCONTRADO_NO_RELATORIO:['Sem telefone','warn']};
    const area=this.el('gerenteListaCadastros');
    // Grupo: só quando o painel já conhece a lista do grupo (noGrupo ausente = sem informação).
    const grupo={true:['No grupo','good'],false:['Fora do grupo','bad']};
    const fora=cadastros.filter(v=>v.noGrupo===false).length,conhecidos=cadastros.filter(v=>typeof v.noGrupo==='boolean').length;
    const resumo=this.el('gerenteResumoGrupo');
    if(resumo){
      resumo.hidden=!conhecidos;
      resumo.textContent=conhecidos?(fora?fora+' de '+cadastros.length+' vendedores estão fora do grupo de ofertas.':'Todos os vendedores com telefone validado estão no grupo de ofertas.'):'';
    }
    area.innerHTML=cadastros.length?cadastros.map(v=>{
      const a=ec[v.eCommerce]||ec.INCONCLUSIVO,b=tel[v.statusTelefone]||tel.PENDENTE,g=grupo[v.noGrupo];
      return '<article class="seller-card"><h3>'+this.escapar(v.nome)+'</h3>'+
        '<p class="info">Matrícula '+this.escapar(v.matricula)+' • '+(v.ativo?'Ativo':'Inativo')+
        ' • '+this.escapar(String(v.situacaoFuncional||'').toUpperCase()==='NAO_ENCONTRADO_NO_RELATORIO'?'Sem telefone':(v.situacaoFuncional||'Situação não informada'))+'</p>'+
        '<div class="indicators"><span class="badge '+a[1]+'">'+a[0]+'</span>'+
        '<span class="badge '+b[1]+'">'+b[0]+'</span>'+(g?'<span class="badge '+g[1]+'">'+g[0]+'</span>':'')+'</div>'+
        (v.noGrupo===false?'<p class="info convite-grupo">'+this.escapar(this.textoConvites(v.convites))+'</p>'+
          (this.conviteGrupo(this.dados?.convite?.link)?'<button type="button" class="btn btn-full" data-convite="'+this.escapar(v.matricula)+'">Enviar convite do grupo</button>':''):'')+
        '<button type="button" class="btn btn-primary btn-full" data-solicitar="'+this.escapar(v.matricula)+'">Solicitar cadastro / revisão</button></article>';
    }).join(''):'<div class="empty">Nenhum vendedor encontrado.</div>';
    for(const botao of area.querySelectorAll('[data-convite]'))botao.addEventListener('click',()=>this.enviarConvite(botao.dataset.convite));
    for(const botao of area.querySelectorAll('[data-solicitar]')){
      botao.addEventListener('click',()=>this.abrirSolicitacao(botao.dataset.solicitar));
    }
  },
  abrirSolicitacao(matricula){
    const v=this.dados?.vendedores?.find(x=>x.matricula===matricula);
    if(!v)return;
    this.selecionado=v;
    this.el('gerenteFormSolicitacao').reset();
    this.el('gerenteEnviar').disabled=false;
    this.el('gerenteSolicitacaoVendedor').textContent=v.nome+' • matrícula '+v.matricula;
    this.el('gerenteErroTelefone').textContent='';
    this.status('gerenteSolicitacaoStatus','');
    this.atualizarContratoTemporario();
    this.el('gerenteDialogo').showModal();
    this.el('gerenteCT').focus();
  },
  async enviarSolicitacao(){
    if(this.enviando||!this.selecionado||!this.matricula)return;
    const ct=this.el('gerenteCT').checked;
    const raw=ct?'':this.el('gerenteTelefone').value;
    if(!ct){
      const erro=Telefones.erro(raw,false);
      if(erro){this.el('gerenteErroTelefone').textContent=erro;return;}
    }
    const tipo=ct?'':this.el('gerenteTipo').value;
    if(!ct&&!['pessoal','profissional'].includes(tipo)){
      this.status('gerenteSolicitacaoStatus','Selecione o tipo de telefone.','error');return;
    }
    this.enviando=true;this.el('gerenteEnviar').disabled=true;
    let concluido=false;
    this.status('gerenteSolicitacaoStatus','Registrando solicitação para a equipe administrativa...');
    try{
      const resposta=await GerentesAPI.executar('criarSolicitacaoGerente',{
        matriculaGerente:this.matricula,matriculaVendedor:this.selecionado.matricula,
        telefone:ct?'':Telefones.numero(raw),tipo,contratoTemporario:ct,
        observacao:ct?'':this.el('gerenteObservacao').value.trim()
      });
      const r=resposta.resultado||{};
      this.status('gerenteSolicitacaoStatus',r.duplicado
        ? 'Essa solicitação já está pendente na equipe administrativa.'
        : 'Solicitação registrada! A equipe administrativa fará a revisão.','success');
      concluido=true;
    }catch(e){this.status('gerenteSolicitacaoStatus',e.message||'Não foi possível registrar.','error');}
    finally{this.enviando=false;this.el('gerenteEnviar').disabled=concluido;}
  }
};
document.addEventListener('DOMContentLoaded',()=>GerentesPresenter.init());

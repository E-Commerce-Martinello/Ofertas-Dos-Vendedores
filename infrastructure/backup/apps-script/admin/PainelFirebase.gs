// Administradores, contatos realizados e solicitações dos gerentes pelo Firebase (etapa 5a).
// O Worker grava; aqui se copia para a planilha e se registra a auditoria.
const MART23_DIAS=90;
function mart23_ligado_(){return mart21_ligada_()&&PropertiesService.getScriptProperties().getProperty('MART_BASE_PAINEL')==='true';}
function mart23_valores_(caminho){return Object.values(mart21_chamar_(caminho).valor||{});}

function mart23_contatos_(){
  return mart23_valores_('base/contatos').sort((a,b)=>a.confirmadoEm<b.confirmadoEm?-1:1).slice(-500)
    .map(c=>({matricula:c.matricula,ofertaId:c.ofertaId,status:c.status,confirmadoEm:c.confirmadoEm}));
}
function mart23_solicitacoes_(){
  const linhas=mart23_valores_('base/solicitacoes').map(v=>JSON.parse(v)).sort((a,b)=>a[1]<b[1]?-1:1);
  return {pedidos:linhas.slice(-250).reverse().map(r=>({id:r[0],criadoEm:r[1],gerenteMatricula:r[2],filial:r[4],matricula:r[5],
    nome:r[6],telefone:r[7],tipo:r[8],contratoTemporario:r[9]==='SIM',status:r[10],observacao:r[11],revision:r[12]}))};
}
function mart23_admins_(){return mart23_valores_('base/admins');}

function mart23_gravarAdmins_(){
  const props=PropertiesService.getScriptProperties(),lista=mart23_admins_();
  props.setProperty(MART_V161_ADMIN_LIST_PROP,JSON.stringify(lista));
  const uids=obterUidsAdministradoresV169_(),principal=String(props.getProperty('MART_V153_ADMIN_EMAIL')||'').trim().toLowerCase();
  Object.keys(uids).forEach(e=>{if(e!==principal&&lista.indexOf(e)<0)delete uids[e];});
  props.setProperty(MART_V169_ADMIN_UIDS_PROP,JSON.stringify(uids));
}
// UIDs são descobertos no login, pelo Apps Script; o Worker só os exibe.
function mart23_publicarUids_(){
  const props=PropertiesService.getScriptProperties(),marca=JSON.stringify(obterUidsAdministradoresV169_());
  if(props.getProperty('MART23_UIDS')===marca)return;
  mart21_chamar_('base/adminUidsVistos','put',marca);
  props.setProperty('MART23_UIDS',marca);
}
function mart23_linha_(sh,id,linha){
  const n=sh.getLastRow()-1;
  const i=n>0?sh.getRange(2,1,n,1).getDisplayValues().findIndex(r=>r[0]===id):-1;
  sh.getRange(i>=0?i+2:sh.getLastRow()+1,1,1,linha.length).setNumberFormat('@').setValues([linha]);
}
// Remove do Firebase o que passou de 90 dias; a planilha continua com tudo.
function mart23_limpar_(){
  const corte=new Date(Date.now()-MART23_DIAS*86400000).toISOString(),contatos={},pedidos={};
  Object.entries(mart21_chamar_('base/contatos').valor||{}).forEach(([k,c])=>{if(c.confirmadoEm<corte)contatos[k]=null;});
  Object.entries(mart21_chamar_('base/solicitacoes').valor||{}).forEach(([k,v])=>{
    const r=JSON.parse(v);if(r[12]<corte&&['CONCLUIDO','REJEITADO'].indexOf(r[10])>=0)pedidos[k]=null;
  });
  // Eventos são guardados por dia: apaga os dias que passaram do prazo.
  const eventos={},auditoria={};
  for(let d=MART23_DIAS+1;d<=MART23_DIAS+30;d++)eventos[mart23_dia_(Date.now()-d*86400000)]=null;
  mart21_chamar_('base/eventos','patch',eventos);
  Object.entries(mart21_chamar_('base/auditoria').valor||{}).forEach(([k,r])=>{if(r.data<corte)auditoria[k]=null;});
  if(Object.keys(auditoria).length)mart21_chamar_('base/auditoria','patch',auditoria);
  if(Object.keys(contatos).length)mart21_chamar_('base/contatos','patch',contatos);
  if(Object.keys(pedidos).length)mart21_chamar_('base/solicitacoes','patch',pedidos);
}
// Avisa o painel (pelo Worker) de que uma área mudou.
function mart23_marcar_(area){
  if(PropertiesService.getScriptProperties().getProperty('MART_LEITURA')!=='true')return;
  try{mart21_chamar_('base/revisao/'+area,'put',String(Date.now()));}catch(e){console.warn('Marca não gravada: '+area);}
}
// Refaz a cópia que o painel lê. Só quando algo mudou na planilha.
function mart23_publicarCopia_(){
  if(PropertiesService.getScriptProperties().getProperty('MART_LEITURA')!=='true')return;
  mart19_snapshot_({},{proprietario:false});
}
function mart23_sincronizarPainel_(){
  if(!mart23_ligado_())return;
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return;
  const auditar=[];
  let copiados=0,links=false;
  try{
    mart23_publicarUids_();
    for(const chave of Object.keys(mart21_chamar_('base/painelPendente').valor||{}).slice(0,200)){
      const marca=mart21_chamar_('base/painelPendente/'+chave,'get',undefined,{'X-Firebase-ETag':'true'}),m=marca.valor;
      if(!m)continue;
      if(m.tipo==='admins')mart23_gravarAdmins_();
      if(m.tipo==='links'){mart167_salvarLinks_(JSON.parse(m.resultados),m.ator);links=true;}
      if(m.tipo==='contato'){
        const c=mart21_chamar_('base/contatos/'+m.id).valor;
        if(c)mart23_linha_(mart167_aba_('Historico_Contatos',MART167_CONTATO_HEADERS),m.id,[m.id,c.matricula,c.telefone,c.ofertaId,c.status,
          '','',c.confirmadoEm,'Confirmacao manual. Envio no WhatsApp nao verificado pelo sistema.',c.ator]);
      }
      if(m.tipo==='solicitacao'){
        const v=mart21_chamar_('base/solicitacoes/'+m.id).valor;
        if(v)mart23_linha_(mart20_aba_('Solicitacoes_Gerentes',MART20_SOLICITACOES_CAB,true),m.id,JSON.parse(v));
      }
      SpreadsheetApp.flush();
      mart21_chamar_('base/painelPendente/'+chave,'delete',undefined,{'if-match':marca.etag});
      copiados++;
      if(m.acao)auditar.push(m);
    }
    const dia=Utilities.formatDate(new Date(),'America/Cuiaba','yyyyMMdd'),props=PropertiesService.getScriptProperties();
    if(props.getProperty('MART23_LIMPEZA')!==dia){mart23_limpar_();props.setProperty('MART23_LIMPEZA',dia);}
    if(copiados)mart19_depoisEscrita_();
    if(links)mart23_publicarCopia_();
  }finally{lock.releaseLock();}
  for(const m of auditar){
    try{mart1615_gravarAuditoria_(m.ator||'','PAINEL',m.acao,m.alvo,m.resumo,'base_'+m.t);}
    catch(e){console.warn('AUDITORIA_1615_INDISPONIVEL');}
  }
}
// Executar depois de publicar o Worker: a verificação de links passa a ser feita por ele.
function ativarLinksFirebase(){
  if(PropertiesService.getScriptProperties().getProperty('MART_LEITURA')!=='true')throw new Error('Ligue as leituras antes (ativarLeiturasFirebase).');
  mart21_chamar_('base/links','put',true);
  console.log('Verificação de links pelo Worker ligada.');
}
function desativarLinksFirebase(){
  mart21_chamar_('base/links','put',false);
  console.log('Verificação de links voltou ao Apps Script.');
}

// Espelha cada registro de auditoria para a tela do painel.
function mart23_auditoria_(registro){
  if(PropertiesService.getScriptProperties().getProperty('MART_DASHBOARD')!=='true')return;
  try{mart21_chamar_('base/auditoria','post',registro);}catch(e){console.warn('Auditoria não espelhada.');}
}
function mart23_dia_(ts){return 'd'+Utilities.formatDate(new Date(ts),'America/Cuiaba','yyyyMMdd');}
// Executar depois de publicar o Worker e o site: traz 90 dias de eventos e a auditoria.
function ativarDashboardFirebase(){
  if(!mart22_ligado_())throw new Error('Ligue o coletor antes (ativarColetorFirebase).');
  if(PropertiesService.getScriptProperties().getProperty('MART_LEITURA')!=='true')throw new Error('Ligue as leituras antes (ativarLeiturasFirebase).');
  // O que o Worker já gravou desde a publicação não é copiado de novo.
  const existentes=new Set();
  Object.values(mart21_chamar_('base/eventos').valor||{}).forEach(dia=>Object.values(dia).forEach(e=>existentes.add(e.tipo+'|'+e.iniciadoEm)));
  const dias={};let total=0;
  listarEventosPortalV1632_({periodo:'90'}).eventos.forEach((e,i)=>{
    if(existentes.has(e.tipo+'|'+e.iniciadoEm))return;
    const dia=mart23_dia_(e.iniciadoEm);
    (dias[dia]=dias[dia]||{})[String(e.id||'h'+i).replace(/[.#$\/\[\]]/g,'_')]=e;total++;
  });
  Object.keys(dias).forEach(dia=>mart21_chamar_('base/eventos/'+dia,'patch',dias[dia]));
  const auditoria={};
  mart1615_listarAuditoria_().eventos.forEach((r,i)=>auditoria['h'+i]=r);
  mart21_chamar_('base/auditoria','patch',auditoria);
  PropertiesService.getScriptProperties().setProperty('MART_DASHBOARD','true');
  mart21_chamar_('base/dashboard','put',true);
  mart23_marcar_('dashboard');mart23_marcar_('auditoria');
  console.log('Dashboard no Firebase: '+total+' eventos e '+Object.keys(auditoria).length+' registros de auditoria.');
}
function desativarDashboardFirebase(){
  mart21_chamar_('base/dashboard','put',false);
  PropertiesService.getScriptProperties().setProperty('MART_DASHBOARD','false');
  console.log('Dashboard voltou a ler a planilha.');
}

// Executar depois de publicar o Worker: o painel passa a abrir sem passar pelo Apps Script.
function ativarLeiturasFirebase(){
  if(!mart23_ligado_())throw new Error('Ligue o painel antes (ativarPainelFirebase).');
  if(!mart19_espelhoAtivo_())throw new Error('Ative o espelho antes (ativarEspelhoFirebase).');
  const props=PropertiesService.getScriptProperties();
  props.setProperty('MART_LEITURA','true');
  props.deleteProperty('MART_ESPELHO_REV');
  mart19_invalidar_();
  mart23_publicarCopia_();
  if(!mart21_chamar_('cadastroAdmin/revision').valor)throw new Error('A cópia do painel não foi publicada. Nada foi ligado.');
  mart21_chamar_('base/leitura','put',true);
  console.log('Painel abrindo pelo Firebase.');
}
function desativarLeiturasFirebase(){
  mart21_chamar_('base/leitura','put',false);
  PropertiesService.getScriptProperties().setProperty('MART_LEITURA','false');
  console.log('Painel voltou a abrir pelo Apps Script.');
}
// Executar uma vez no editor, depois de publicar o Worker da etapa 5a.
function ativarPainelFirebase(){
  if(!mart21_configLigada_())throw new Error('Ligue as configurações antes (ativarConfiguracoesFirebase).');
  const corte=Date.now()-MART23_DIAS*86400000,contatos={},pedidos={};
  const c=mart167_aba_('Historico_Contatos',MART167_CONTATO_HEADERS);
  if(c.getLastRow()>1)c.getRange(2,1,c.getLastRow()-1,10).getValues().forEach(r=>{
    const quando=r[7] instanceof Date?r[7]:new Date(r[7]),m=String(r[1]).replace(/\D/g,''),oferta=String(r[3]);
    if(!m||!/^[A-Za-z0-9_-]{1,100}$/.test(oferta)||!(quando.getTime()>=corte))return;
    contatos[m+'_'+oferta+'_'+Utilities.formatDate(quando,'America/Cuiaba','yyyyMMdd')]={matricula:m,telefone:String(r[2]),
      ofertaId:oferta,status:String(r[4]),confirmadoEm:quando.toISOString(),ator:String(r[9])};
  });
  const s=mart20_aba_('Solicitacoes_Gerentes',MART20_SOLICITACOES_CAB,true);
  if(s.getLastRow()>1)s.getRange(2,1,s.getLastRow()-1,MART20_SOLICITACOES_CAB.length).getDisplayValues().forEach(r=>{
    const aberta=['PENDENTE','CT_TEMPORARIO','EM_ANALISE'].indexOf(r[10])>=0;
    if(/^[A-Za-z0-9-]{10,50}$/.test(r[0])&&(aberta||!(new Date(r[1]).getTime()<corte)))pedidos[r[0]]=JSON.stringify(r);
  });
  mart21_chamar_('base/contatos','put',contatos);
  mart21_chamar_('base/solicitacoes','put',pedidos);
  mart21_chamar_('base/admins','put',obterAdministradoresV161_());
  mart23_publicarUids_();
  PropertiesService.getScriptProperties().setProperty('MART_BASE_PAINEL','true');
  mart21_chamar_('base/painel','put',true);
  console.log('Painel no Firebase ligado: '+Object.keys(contatos).length+' contatos e '+Object.keys(pedidos).length+' solicitações.');
}
function desativarPainelFirebase(){
  desativarLinksFirebase();
  desativarDashboardFirebase();
  desativarLeiturasFirebase();
  mart21_chamar_('base/painel','put',false);
  Utilities.sleep(5000);
  mart23_sincronizarPainel_();
  if(mart21_chamar_('base/painelPendente').valor)throw new Error('Ainda há itens para copiar. Execute novamente.');
  mart23_gravarAdmins_();
  PropertiesService.getScriptProperties().deleteProperty('MART21_ADMINS');
  PropertiesService.getScriptProperties().setProperty('MART_BASE_PAINEL','false');
  console.log('Painel no Firebase desligado.');
}

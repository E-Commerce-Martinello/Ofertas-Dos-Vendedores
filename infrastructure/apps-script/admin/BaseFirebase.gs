// Cadastro de vendedores no Firebase; a planilha vira cópia (ponte até o fim do Apps Script).
// O Worker grava em base/; este arquivo liga/desliga e copia as mudanças para a planilha.
function mart21_ligada_(){return PropertiesService.getScriptProperties().getProperty('MART_BASE_FIREBASE')==='true';}

function mart21_chamar_(caminho,metodo,corpo,cabecalhos){
  const ambiente=PropertiesService.getScriptProperties().getProperty('MART_AMBIENTE');
  if(!MART19_BANCOS[ambiente])throw new Error('MART_AMBIENTE inválido.');
  const opcoes={method:metodo||'get',muteHttpExceptions:true,
    headers:Object.assign({Authorization:'Bearer '+ScriptApp.getOAuthToken()},cabecalhos||{})};
  if(corpo!==undefined){opcoes.contentType='application/json';opcoes.payload=JSON.stringify(corpo);}
  const r=UrlFetchApp.fetch(MART19_BANCOS[ambiente]+'/'+caminho+'.json',opcoes);
  const codigo=r.getResponseCode();
  if(codigo!==200&&codigo!==412)throw new Error('Firebase recusou a base (HTTP '+codigo+').');
  const h=r.getAllHeaders();
  return {codigo,valor:JSON.parse(r.getContentText()||'null'),etag:h.ETag||h.Etag||h.etag};
}
function mart21_tabela_(sh,colunas){
  return sh.getLastRow()>1?sh.getRange(2,1,sh.getLastRow()-1,colunas).getDisplayValues():[];
}
function mart21_daPlanilha_(){
  const ss=obterPlanilhaVendedoresV153_(),fs=ss.getSheetByName(MART1618_FONES_ABA);
  if(!fs)throw new Error('A aba Telefones_Vendedores não existe.');
  const extras=new Map();
  for(const f of mart21_tabela_(fs,8)){
    if(!f[0])continue;
    if(extras.has(f[0]))throw new Error('Telefones duplicados para a matrícula '+f[0]+'. Corrija antes de ativar.');
    extras.set(f[0],f);
  }
  const base={};
  for(const l of mart21_tabela_(obterAbaVendedoresV153_(ss),13)){
    if(!l[0])continue;
    if(!/^\d{1,10}$/.test(l[0]))throw new Error('Matrícula com caractere inválido na planilha: '+l[0]);
    if(base['m'+l[0]])throw new Error('Matrícula duplicada na planilha: '+l[0]);
    const f=extras.get(l[0]);
    base['m'+l[0]]=f?{l:JSON.stringify(l),f:JSON.stringify(f)}:{l:JSON.stringify(l)};
  }
  return base;
}
function mart21_publicarAdmins_(){
  const props=PropertiesService.getScriptProperties();
  const lista=obterAdministradoresV161_(),marca=JSON.stringify(lista);
  if(props.getProperty('MART21_ADMINS')===marca)return;
  mart21_chamar_('base/admins','put',lista);
  props.setProperty('MART21_ADMINS',marca);
}

// Pode rodar a qualquer momento: mostra quantos cadastros diferem entre os dois.
function compararBaseFirebase(){
  const planilha=mart21_daPlanilha_(),banco=mart21_chamar_('base/vendedores').valor||{};
  const chaves=[...new Set(Object.keys(planilha).concat(Object.keys(banco)))];
  const igual=(a,b)=>!!a&&!!b&&a.l===b.l&&(a.f||'')===(b.f||'');
  const diferentes=chaves.filter(k=>!igual(planilha[k],banco[k]));
  console.log('Cadastros: '+Object.keys(planilha).length+' na planilha, '+Object.keys(banco).length+
    ' no Firebase, '+diferentes.length+' diferentes. '+diferentes.slice(0,20).join(', '));
  return diferentes.length;
}

// Executar no editor depois de publicar o Worker e com o espelho ativo.
function ativarBaseFirebase(){
  if(!mart19_espelhoAtivo_())throw new Error('Ative o espelho antes (ativarEspelhoFirebase).');
  const props=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();
  lock.waitLock(30000);
  try{
    if(mart21_ligada_())throw new Error('A base no Firebase já está ligada.');
    mart21_chamar_('base','put',{ativo:false,vendedores:mart21_daPlanilha_()});
    props.deleteProperty('MART21_ADMINS');mart21_publicarAdmins_();
    if(compararBaseFirebase())throw new Error('Cópia diferente da planilha. Nada foi ligado.');
    props.setProperty('MART_BASE_FIREBASE','true');
    mart21_chamar_('base/ativo','put',true);
  }finally{lock.releaseLock();}
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='sincronizarPlanilhaDoFirebase').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarPlanilhaDoFirebase').timeBased().everyMinutes(1).create();
  console.log('Base no Firebase ligada.');
}
// Volta atrás: para o Worker, copia o que faltar para a planilha e volta ao modo anterior.
function desativarBaseFirebase(){
  mart21_chamar_('base/ativo','put',false);
  Utilities.sleep(5000);
  sincronizarPlanilhaDoFirebase();
  if(mart21_chamar_('base/pendentes').valor)throw new Error('Ainda há cadastros para copiar. Execute novamente.');
  PropertiesService.getScriptProperties().setProperty('MART_BASE_FIREBASE','false');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='sincronizarPlanilhaDoFirebase').forEach(t=>ScriptApp.deleteTrigger(t));
  console.log('Base no Firebase desligada; a planilha voltou a ser a base.');
}

function mart21_gravarLinha_(sh,posicoes,chave,valores){
  let linha=posicoes.get(chave);
  if(!linha){linha=sh.getLastRow()+1;posicoes.set(chave,linha);
    if(linha>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),1);}
  sh.getRange(linha,1,1,valores.length).setNumberFormat('@').setValues([valores.map(v=>String(v==null?'':v))]);
}
function mart21_posicoes_(sh){
  return new Map(mart21_tabela_(sh,1).map((r,i)=>[r[0],i+2]).filter(x=>x[0]));
}
// Acionador de 1 minuto. Sem pendências, faz uma leitura pequena e termina.
function sincronizarPlanilhaDoFirebase(){
  if(!mart21_ligada_())return;
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return;
  let copiados=0;
  try{
    mart21_publicarAdmins_();
    const pendentes=Object.keys(mart21_chamar_('base/pendentes').valor||{});
    const filiais=mart21_chamar_('base/filiaisPendentes','get',undefined,{'X-Firebase-ETag':'true'});
    if(!pendentes.length&&!filiais.valor)return;
    const ss=obterPlanilhaVendedoresV153_(),sh=obterAbaVendedoresV153_(ss),fs=ss.getSheetByName(MART1618_FONES_ABA);
    const linhas=mart21_posicoes_(sh),fones=mart21_posicoes_(fs),feitos=[],importacoes=new Map();
    const inicio=Date.now();
    for(const chave of pendentes){
      // Importações grandes continuam no próximo minuto.
      if(Date.now()-inicio>240000)break;
      const marca=mart21_chamar_('base/pendentes/'+chave,'get',undefined,{'X-Firebase-ETag':'true'});
      const no=mart21_chamar_('base/vendedores/'+chave).valor;
      if(no){
        const l=JSON.parse(no.l);
        mart21_gravarLinha_(sh,linhas,l[0],l);
        if(no.f)mart21_gravarLinha_(fs,fones,l[0],JSON.parse(no.f));
      }
      feitos.push({chave,etag:marca.etag,m:marca.valor||{}});
    }
    if(filiais.valor)sincronizarFiliaisV153_(ss,JSON.parse(filiais.valor));
    SpreadsheetApp.flush();
    if(filiais.valor)mart21_chamar_('base/filiaisPendentes','delete',undefined,{'if-match':filiais.etag});
    for(const x of feitos){
      // Se o cadastro mudou de novo, a marca fica para o próximo minuto.
      mart21_chamar_('base/pendentes/'+x.chave,'delete',undefined,{'if-match':x.etag});
      copiados++;
    }
    mart19_depoisEscrita_();
  }finally{lock.releaseLock();}
  // Fora da trava: a auditoria usa a própria trava, e a sincronização publica as cópias.
  mart21_auditar_(feitos);
  if(copiados){mart19_snapshot_({},{proprietario:false});console.log('Copiados para a planilha: '+copiados);}
}
function mart21_auditar_(feitos){
  const importacoes=new Map(),registrar=(ator,acao,alvo,resumo,t)=>{
    try{mart1615_gravarAuditoria_(ator||'','PAINEL',acao,alvo,resumo,'base_'+t);}
    catch(e){console.warn('AUDITORIA_1615_INDISPONIVEL');}
  };
  for(const x of feitos){
    if(x.m.acao!=='importarFuncionarios'){registrar(x.m.ator,'cadastro_e_telefones_editados',x.chave.slice(1),'Cadastro salvo pelo Firebase',x.m.t);continue;}
    importacoes.set(x.m.t,{ator:x.m.ator,n:(importacoes.get(x.m.t)?.n||0)+1});
  }
  for(const [t,i] of importacoes)registrar(i.ator,'vendedores_importados','importacao',i.n+' cadastros alterados',t);
}

// Cadastro de vendedores no Firebase; a planilha vira cópia (ponte até o fim do Apps Script).
// O Worker grava em base/; este arquivo liga/desliga e copia as mudanças para a planilha.
function mart21_ligada_(){return PropertiesService.getScriptProperties().getProperty('MART_BASE_FIREBASE')==='true';}

function mart21_whatsappLigado_(){return mart21_ligada_()&&PropertiesService.getScriptProperties().getProperty('MART_BASE_WHATSAPP')==='true';}
// Troca, no que foi lido da planilha, o que já está mais novo no Firebase.
function mart21_sobrepor_(base,extras,grupo){
  if(!mart21_ligada_())return;
  const nos=mart21_chamar_('base/vendedores').valor||{};
  const trocar=(tabela,indice)=>{
    const posicoes=new Map(tabela.map((r,i)=>[String(r[0]),i]));
    for(const no of Object.values(nos)){
      if(!no[indice])continue;
      const linha=JSON.parse(no[indice]),i=posicoes.get(String(linha[0]));
      if(i>0)tabela[i]=linha;else tabela.push(linha);
    }
  };
  trocar(base,'l');trocar(extras,'f');
  if(!mart21_whatsappLigado_())return;
  grupo.participantes=JSON.parse(mart21_chamar_('base/grupo').valor||'[]')
    .map(r=>({telefone:r[0],nome:r[1],telefoneOriginal:r[2]||r[0],importadoEm:r[3]}));
  grupo.identificacoes=JSON.parse(mart21_chamar_('base/identificacoes').valor||'[]')
    .map(r=>({telefone:r[0],nome:r[1],tipo:r[2],matricula:r[3],observacao:r[4],atualizadoEm:r[7]}));
  grupo.disponivel=grupo.participantes.length>0;
}
function mart21_abaWhatsApp_(){
  const ss=obterPlanilhaVendedoresV153_();
  return {grupo:mart164_aba_(ss,MART164_GRUPO_ABA,MART164_GRUPO_HEADERS,true),
    manuais:mart164_aba_(ss,MART164_MANUAL_ABA,MART164_MANUAL_HEADERS,true)};
}
// Executar uma vez no editor, depois de publicar o Worker da etapa 2.
function ativarWhatsAppFirebase(){
  if(!mart21_ligada_())throw new Error('Ligue a base antes (ativarBaseFirebase).');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    if(mart21_whatsappLigado_())throw new Error('A lista do WhatsApp já está no Firebase.');
    const abas=mart21_abaWhatsApp_();
    const limpar=(sh,colunas)=>mart21_tabela_(sh,colunas).map(r=>[Telefones.numero(r[0])].concat(r.slice(1))).filter(r=>r[0]);
    const grupo=limpar(abas.grupo,5),ids=limpar(abas.manuais,8);
    mart21_chamar_('base/grupo','put',JSON.stringify(grupo));
    mart21_chamar_('base/identificacoes','put',JSON.stringify(ids));
    PropertiesService.getScriptProperties().setProperty('MART_BASE_WHATSAPP','true');
    mart21_chamar_('base/whatsapp','put',true);
    console.log('WhatsApp no Firebase ligado: '+grupo.length+' participantes e '+ids.length+' identificações.');
  }finally{lock.releaseLock();}
}
// Copia a lista e as identificações para a planilha quando houver mudança. Chamar dentro da trava.
function mart21_copiarWhatsApp_(){
  if(!mart21_whatsappLigado_())return null;
  const marca=mart21_chamar_('base/whatsappPendente','get',undefined,{'X-Firebase-ETag':'true'});
  if(!marca.valor)return null;
  const abas=mart21_abaWhatsApp_();
  const substituir=(sh,colunas,linhas)=>{
    const antes=Math.max(0,sh.getLastRow()-1),total=Math.max(antes,linhas.length);
    if(!total)return;
    if(total+1>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),total+1-sh.getMaxRows());
    const matriz=Array.from({length:total},(_,i)=>Array.from({length:colunas},(_,j)=>String(linhas[i]?.[j]??'')));
    sh.getRange(2,1,total,colunas).setNumberFormat('@').setValues(matriz);
  };
  substituir(abas.grupo,5,JSON.parse(mart21_chamar_('base/grupo').valor||'[]'));
  substituir(abas.manuais,8,JSON.parse(mart21_chamar_('base/identificacoes').valor||'[]'));
  SpreadsheetApp.flush();
  mart21_chamar_('base/whatsappPendente','delete',undefined,{'if-match':marca.etag});
  return marca.valor;
}

let MART21_SO_PLANILHA=false; // ligada enquanto se copia do Firebase para a planilha
function mart21_configLigada_(){return mart21_ligada_()&&PropertiesService.getScriptProperties().getProperty('MART_BASE_CONFIG')==='true';}
// Configuração que está no Firebase, ou null para ler da planilha.
function mart21_config_(nome){
  if(MART21_SO_PLANILHA||!mart21_configLigada_())return null;
  return mart21_chamar_('base/config/'+nome).valor;
}
function mart21_filiais_(){
  return JSON.stringify(listarFiliaisV153_(obterPlanilhaVendedoresV153_()).map(r=>mart20_filial_(r[0])).filter(Boolean));
}
// Executar uma vez no editor, depois de publicar o Worker da etapa 3.
function ativarConfiguracoesFirebase(){
  if(!mart21_ligada_())throw new Error('Ligue a base antes (ativarBaseFirebase).');
  const lock=LockService.getScriptLock();lock.waitLock(30000);
  try{
    if(mart21_configLigada_())throw new Error('As configurações já estão no Firebase.');
    const gerentes=mart20_listarCadastroGerentes_().gerentes
      .map(g=>[g.matricula,g.nome,g.filial,g.ativo?'ATIVO':'INATIVO',g.revision,g.telefone]);
    const contatos=mart169_listarConfigContatos_(),campanhas=mart1614_listarCampanhas_();
    delete contatos.revision;delete campanhas.revision;
    mart21_chamar_('base/config','put',{ativo:false,contatos,campanhas,gerentes:JSON.stringify(gerentes),filiais:mart21_filiais_()});
    PropertiesService.getScriptProperties().setProperty('MART_BASE_CONFIG','true');
    mart21_chamar_('base/config/ativo','put',true);
    console.log('Configurações no Firebase ligadas: '+gerentes.length+' gerentes, convite e campanhas.');
  }finally{lock.releaseLock();}
}
// Copia para a planilha o que mudou. Devolve as marcas para a auditoria.
function mart21_copiarConfig_(){
  if(!mart21_configLigada_())return [];
  const nomes=Object.keys(mart21_chamar_('base/configPendente').valor||{}),feitos=[];
  for(const nome of nomes){
    const marca=mart21_chamar_('base/configPendente/'+nome,'get',undefined,{'X-Firebase-ETag':'true'});
    const valor=mart21_chamar_('base/config/'+nome).valor;
    MART21_SO_PLANILHA=true;
    try{
      // Reaproveita a gravação de sempre, informando a versão atual da planilha.
      if(nome==='contatos')mart169_salvarConfigContatos_(Object.assign({},valor,{revision:mart169_listarConfigContatos_().revision}),marca.valor.ator);
      else if(nome==='campanhas')mart1614_salvarCampanhas_(Object.assign({},valor,{revision:mart1614_listarCampanhas_().revision}),marca.valor.ator);
      else if(nome==='gerentes'){
        const sh=mart20_aba_('Gerentes_Autorizados',MART20_GERENTES_CAB,false),linhas=JSON.parse(valor);
        if(linhas.length+1>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),linhas.length+1-sh.getMaxRows());
        if(linhas.length)sh.getRange(2,1,linhas.length,6).setNumberFormat('@').setValues(linhas);
      }
    }finally{MART21_SO_PLANILHA=false;}
    SpreadsheetApp.flush();
    mart21_chamar_('base/configPendente/'+nome,'delete',undefined,{'if-match':marca.etag});
    feitos.push(marca.valor);
  }
  return feitos;
}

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
  // Com o painel no Firebase, a lista de lá é a que vale.
  if(mart23_ligado_())return;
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
  if(mart23_ligado_())desativarPainelFirebase();
  if(mart22_ligado_())desativarColetorFirebase();
  mart21_chamar_('base/ativo','put',false);
  Utilities.sleep(5000);
  sincronizarPlanilhaDoFirebase();
  if(mart21_chamar_('base/pendentes').valor)throw new Error('Ainda há cadastros para copiar. Execute novamente.');
  if(mart21_chamar_('base/whatsappPendente').valor)throw new Error('Ainda há a lista do WhatsApp para copiar. Execute novamente.');
  if(mart21_chamar_('base/configPendente').valor)throw new Error('Ainda há configurações para copiar. Execute novamente.');
  mart21_chamar_('base/config/ativo','put',false);
  PropertiesService.getScriptProperties().setProperty('MART_BASE_CONFIG','false');
  mart21_chamar_('base/whatsapp','put',false);
  PropertiesService.getScriptProperties().setProperty('MART_BASE_WHATSAPP','false');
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
  // O coletor roda à parte: um erro nele não atrasa o cadastro.
  try{mart22_sincronizarColetor_();}catch(e){console.warn('Coletor não copiado: '+e.message);}
  try{mart23_sincronizarPainel_();}catch(e){console.warn('Painel não copiado: '+e.message);}
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return;
  let copiados=0,whatsapp=null;
  const feitos=[];
  let semNada=false;
  try{
    mart21_publicarAdmins_();
    whatsapp=mart21_copiarWhatsApp_();
    if(whatsapp)mart19_invalidar_();
    const pendentes=Object.keys(mart21_chamar_('base/pendentes').valor||{});
    const filiais=mart21_chamar_('base/filiaisPendentes','get',undefined,{'X-Firebase-ETag':'true'});
    semNada=!pendentes.length&&!filiais.valor&&!whatsapp;
    if(!semNada){
    const ss=obterPlanilhaVendedoresV153_(),sh=obterAbaVendedoresV153_(ss),fs=ss.getSheetByName(MART1618_FONES_ABA);
    const linhas=mart21_posicoes_(sh),fones=mart21_posicoes_(fs);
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
    if(filiais.valor&&mart21_configLigada_())mart21_chamar_('base/config/filiais','put',mart21_filiais_());
    mart19_depoisEscrita_();
    }
  }finally{lock.releaseLock();}
  // Fora da trava: a auditoria usa a própria trava, e a sincronização publica as cópias.
  mart21_auditar_(feitos);
  const config=mart21_copiarConfig_();
  for(const m of config){
    try{mart1615_gravarAuditoria_(m.ator||'','PAINEL',m.acao,m.alvo,m.resumo,'base_'+m.t);}
    catch(e){console.warn('AUDITORIA_1615_INDISPONIVEL');}
  }
  if(config.length){mart19_depoisEscrita_();mart19_snapshot_({},{proprietario:false});console.log('Configurações copiadas: '+config.length);}
  if(whatsapp){
    try{mart1615_gravarAuditoria_(whatsapp.ator||'','PAINEL',whatsapp.acao,whatsapp.alvo,whatsapp.resumo,'base_'+whatsapp.t);}
    catch(e){console.warn('AUDITORIA_1615_INDISPONIVEL');}
    if(!copiados)mart19_snapshot_({},{proprietario:false});
  }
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

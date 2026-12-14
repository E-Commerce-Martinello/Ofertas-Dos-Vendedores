// Coletor público pelo Firebase (etapa 4). O Worker enfileira; aqui se copia para a planilha,
// para o painel e o portal dos gerentes continuarem mostrando os números.
const MART22_LIMITES={inicio_compartilhamento:2000,acesso_portal:4000,clique_link:4000,pedido_telefone:250};
function mart22_ligado_(){return mart21_ligada_()&&PropertiesService.getScriptProperties().getProperty('MART_BASE_COLETOR')==='true';}
function mart22_texto_(v){const s=String(v||'').replace(/[\x00-\x1f]+/g,' ').slice(0,100);return /^[=+\-@]/.test(s)?"'"+s:s;}

function mart22_anexar_(sh,linhas){
  if(!linhas.length)return;
  const inicio=sh.getLastRow()+1,fim=inicio+linhas.length-1;
  if(fim>sh.getMaxRows())sh.insertRowsAfter(sh.getMaxRows(),fim-sh.getMaxRows());
  sh.getRange(inicio,1,linhas.length,linhas[0].length).setValues(linhas);
}
function mart22_aba_(ss,nome){
  const sh=ss.getSheetByName(nome);
  if(!sh)throw new Error('Aba ausente: '+nome);
  return sh;
}
// Oferta mais compartilhada nos últimos 30 dias (mesma regra do coletor).
function mart22_publicarRanking_(ss){
  const sh=mart22_aba_(ss,'Eventos_Portal'),totais={},agora=Date.now(),corte=agora-30*86400000;
  for(let fim=sh.getLastRow();fim>=2;){
    const inicio=Math.max(2,fim-1999),linhas=sh.getRange(inicio,3,fim-inicio+1,5).getValues();
    let antigo=false;
    for(let i=linhas.length-1;i>=0;i--){
      const ts=Number(linhas[i][0]),id=String(linhas[i][1]||'');
      if(ts>0&&ts<corte){antigo=true;break;}
      if(ts<=agora&&linhas[i][4]==='inicio_compartilhamento'&&/^[A-Za-z0-9_-]{1,40}$/.test(id))totais['o'+id]=(totais['o'+id]||0)+1;
    }
    if(antigo)break;
    fim=inicio-1;
  }
  mart21_chamar_('base/ranking','put',totais);
}

function mart22_copiarEventos_(){
  const fila=mart21_chamar_('base/fila').valor||{},chaves=Object.keys(fila).sort((a,b)=>fila[a].ts-fila[b].ts).slice(0,1500);
  if(!chaves.length)return 0;
  const props=PropertiesService.getScriptProperties();
  const dia=Utilities.formatDate(new Date(),'America/Cuiaba','yyyyMMdd');
  let total=JSON.parse(props.getProperty('MART22_TOTAIS')||'{}');
  if(total.dia!==dia)total={dia};
  const eventos=[],campanhas=[],pedidos=[],cheios={},limpar={};
  for(const chave of chaves){
    const e=fila[chave],limite=MART22_LIMITES[e.tipo];
    limpar[chave]=null;
    if(!limite)continue;
    total[e.tipo]=(total[e.tipo]||0)+1;
    if(total[e.tipo]>=limite)cheios[e.tipo]=true;
    if(total[e.tipo]>limite)continue;
    const quando=new Date(e.ts),id=Utilities.getUuid(),rubi=e.rubi?"'"+e.rubi:'';
    if(e.tipo==='pedido_telefone'){
      pedidos.push([id,quando,rubi,"'"+e.telefone,'PENDENTE','portal',e.tipoTelefone,e.declaraGrupo]);continue;
    }
    if(e.tipo==='inicio_compartilhamento')eventos.push([id,quando,e.ts,e.oferta,mart22_texto_(e.titulo),rubi,e.tipo]);
    if(e.tipo==='acesso_portal')eventos.push([id,quando,e.ts,e.sessao,e.origem,'',e.tipo]);
    campanhas.push([id,quando,e.ts,e.tipo,mart22_texto_(e.oferta),rubi,e.campanha||'',e.origem||'',mart22_texto_(e.titulo)]);
  }
  const ss=obterPlanilhaVendedoresV153_();
  mart22_anexar_(mart22_aba_(ss,'Eventos_Portal'),eventos);
  mart22_anexar_(mart22_aba_(ss,'Eventos_Campanhas'),campanhas);
  mart22_anexar_(mart22_aba_(ss,'Solicitacoes_Telefone'),pedidos);
  SpreadsheetApp.flush();
  mart21_chamar_('base/fila','patch',limpar);
  props.setProperty('MART22_TOTAIS',JSON.stringify(total));
  if(Object.keys(cheios).length)mart21_chamar_('base/cheio/'+dia,'patch',cheios);
  mart23_marcar_('dashboard');
  if(pedidos.length){mart19_depoisEscrita_();mart23_publicarCopia_();}
  return chaves.length;
}
// Chamada pelo acionador de 1 minuto, mas copia só a cada 5 para poupar a cota diária do Google.
function mart22_sincronizarColetor_(agora){
  if(!mart22_ligado_())return;
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(1000))return;
  try{
    const props=PropertiesService.getScriptProperties();
    if(!agora&&Date.now()-Number(props.getProperty('MART22_COPIA')||0)<290000)return;
    props.setProperty('MART22_COPIA',String(Date.now()));
    mart22_copiarEventos_();
    if(Date.now()-Number(props.getProperty('MART22_RANKING')||0)>900000){
      mart22_publicarRanking_(obterPlanilhaVendedoresV153_());
      props.setProperty('MART22_RANKING',String(Date.now()));
    }
    const dia=Utilities.formatDate(new Date(),'America/Cuiaba','yyyyMMdd');
    if(props.getProperty('MART22_LIMPEZA')!==dia){
      mart21_chamar_('base/eventosVistos','delete');
      props.setProperty('MART22_LIMPEZA',dia);
    }
  }finally{lock.releaseLock();}
}
// Executar uma vez no editor, depois de publicar o Worker e o site da etapa 4.
function ativarColetorFirebase(){
  if(!mart21_configLigada_())throw new Error('Ligue as configurações antes (ativarConfiguracoesFirebase).');
  const ss=obterPlanilhaVendedoresV153_();
  ['Eventos_Portal','Eventos_Campanhas','Solicitacoes_Telefone'].forEach(n=>mart22_aba_(ss,n));
  if(!mart21_chamar_('statusVendedor').valor)throw new Error('Os indicadores públicos (statusVendedor) não estão publicados. Nada foi ligado.');
  const pedidos={};
  mart21_tabela_(mart22_aba_(ss,'Solicitacoes_Telefone'),3).forEach(r=>{
    const m=String(r[2]||'').replace(/\D/g,'');if(m)pedidos['m'+m]=true;
  });
  mart21_chamar_('base/pedidosFeitos','put',pedidos);
  mart22_publicarRanking_(ss);
  PropertiesService.getScriptProperties().setProperty('MART_BASE_COLETOR','true');
  mart21_chamar_('base/coletor','put',true);
  console.log('Coletor no Firebase ligado: '+Object.keys(pedidos).length+' matrículas com pedido de telefone.');
}
function desativarColetorFirebase(){
  mart21_chamar_('base/coletor','put',false);
  Utilities.sleep(5000);
  mart22_sincronizarColetor_(true);
  if(mart21_chamar_('base/fila').valor)throw new Error('Ainda há eventos na fila. Execute novamente.');
  PropertiesService.getScriptProperties().setProperty('MART_BASE_COLETOR','false');
  console.log('Coletor no Firebase desligado.');
}

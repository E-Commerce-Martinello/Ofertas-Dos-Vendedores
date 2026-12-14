// Última etapa (6b): desliga o trabalho automático do Apps Script. O Worker e o painel assumem.
function mart26_independente_(){return PropertiesService.getScriptProperties().getProperty('MART_INDEPENDENTE')==='true';}

// Contadores diários do ranking, a partir dos compartilhamentos já guardados no Firebase.
function mart26_rankingDia_(){
  const corte=mart23_dia_(Date.now()-30*86400000),dias={};
  Object.entries(mart21_chamar_('base/eventos').valor||{}).forEach(([dia,eventos])=>{
    if(dia<corte)return;
    Object.values(eventos).forEach(e=>{
      if(e.tipo!=='inicio_compartilhamento'||!/^[A-Za-z0-9_-]{1,40}$/.test(String(e.ofertaId||'')))return;
      const d=dias[dia]=dias[dia]||{};d['o'+e.ofertaId]=(d['o'+e.ofertaId]||0)+1;
    });
  });
  return dias;
}
function mart26_pedidosTelefone_(ss){
  const saida={};
  mart21_tabela_(mart22_aba_(ss,'Solicitacoes_Telefone'),8).forEach(r=>{
    const m=String(r[2]||'').replace(/\D/g,''),fone=String(r[3]||'').replace(/\D/g,''),tipo=String(r[6]||'').toLowerCase();
    if(m&&fone&&(tipo==='pessoal'||tipo==='profissional'))saida['fone_'+m+'_'+fone]=[m,fone,tipo];
  });
  return saida;
}
// Executar uma vez no editor, depois de publicar o Worker e o site desta etapa.
function ativarIndependencia(){
  const props=PropertiesService.getScriptProperties();
  if(mart26_independente_())throw new Error('O Apps Script já está desligado.');
  if(props.getProperty('MART_CONTADOR')!=='true')throw new Error('Ligue os contadores antes (ativarContadorGerentes).');
  // Última cópia completa para a planilha, que passa a ser só arquivo.
  mart22_sincronizarColetor_(true);
  sincronizarPlanilhaDoFirebase();
  if(mart21_chamar_('base/pendentes').valor||mart21_chamar_('base/fila').valor)throw new Error('Ainda há itens para copiar. Execute novamente em um minuto.');
  const pedidos=mart26_pedidosTelefone_(obterPlanilhaVendedoresV153_());
  mart21_chamar_('base/pedidosTelefone','put',pedidos);
  mart21_chamar_('base/rankingDia','put',mart26_rankingDia_());
  props.setProperty('MART_INDEPENDENTE','true');
  mart21_chamar_('base/independente','put',true);
  ScriptApp.getProjectTriggers().forEach(t=>ScriptApp.deleteTrigger(t));
  // O que chegou entre a cópia e a virada ainda vai para a planilha.
  try{Utilities.sleep(5000);mart22_sincronizarColetor_(true);}catch(e){console.warn('Última cópia: '+e.message);}
  console.log('Apps Script desligado: '+Object.keys(pedidos).length+' pedidos de telefone levados. Abra o painel administrativo uma vez.');
}
// Volta atrás: o Apps Script reassume. Eventos do período desligado não vão para a planilha.
function desativarIndependencia(){
  mart21_chamar_('base/independente','put',false);
  const props=PropertiesService.getScriptProperties();
  props.setProperty('MART_INDEPENDENTE','false');
  ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='sincronizarPlanilhaDoFirebase').forEach(t=>ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sincronizarPlanilhaDoFirebase').timeBased().everyMinutes(1).create();
  mart22_publicarRanking_(obterPlanilhaVendedoresV153_());
  sincronizarPlanilhaDoFirebase();
  props.deleteProperty('MART_ESPELHO_REV');
  mart19_invalidar_();
  mart23_publicarCopia_();
  console.log('Apps Script religado.');
}

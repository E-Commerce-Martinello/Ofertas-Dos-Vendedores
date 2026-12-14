// Portal dos gerentes por contadores prontos (etapa 5d).
// Aqui se publica a lista de cada filial; o Worker soma os compartilhamentos.
function mart25_filiais_(core){
  const linhas=(core.linhas||[]).slice(1).filter(r=>r[0]),extras=new Map((core.extras||[]).map(r=>[String(r[0]),r]));
  const grupo=core.grupo||{},participantes=grupo.participantes||[],identificacoes=grupo.identificacoes||[];
  const registros=linhas.map(r=>{const f=extras.get(String(r[0]))||[];
    return {matricula:String(r[0]),numero:r[4],statusTelefone:r[12],
      telefonesExtras:{pessoal:f[1]||'',statusPessoal:f[2],profissional:f[4]||'',statusProfissional:f[5]}};});
  const porMatricula=new Map(registros.map(v=>[v.matricula,v]));
  const indice=Telefones.criarIndice(registros,participantes,identificacoes);
  const links=new Map((core.links||[]).map(l=>[String(l.matricula),l.status]));
  const filiais={},vistos=new Set();
  for(const r of linhas){
    const m=String(r[0]),filial=mart20_filial_(r[2]);
    if(!/^\d{3,8}$/.test(m)||!filial||vistos.has(m))continue;
    vistos.add(m);
    const fones=Telefones.avaliar(porMatricula.get(m),registros,participantes,identificacoes,participantes.length>0,indice);
    const link=links.get(m)||'';
    (filiais[filial]=filiais[filial]||[]).push({matricula:m,nome:String(r[1]||'').slice(0,160),
      ativo:String(r[7]||'').toUpperCase()!=='INATIVO',situacaoFuncional:String(r[6]||'').slice(0,80),
      eCommerce:link==='redirecionamento'?'LINK_VERIFICADO':link==='inativo'?'LINK_NAO_LOCALIZADO':'INCONCLUSIVO',
      statusTelefone:fones.some(f=>f.conflito)?'CONFLITO':fones.some(f=>f.validado)?'VALIDADO':
        fones.some(f=>f.estado==='titularidade_pendente')?'TITULARIDADE_PENDENTE':'PENDENTE'});
  }
  const saida={};
  Object.keys(filiais).forEach(f=>{
    const local=(core.filiais||[]).find(x=>mart20_filial_(x[0])===f);
    saida['f'+f]=JSON.stringify({localidade:String((local&&(local[2]||local[1]))||''),vendedores:filiais[f]});
  });
  return saida;
}
function mart25_publicarFiliais_(core){
  if(PropertiesService.getScriptProperties().getProperty('MART_CONTADOR')!=='true')return;
  try{mart21_chamar_('base/painelFiliais','put',mart25_filiais_(core));}
  catch(e){console.warn('Listas das filiais não publicadas: '+e.message);}
}
// Conta, a partir da planilha, os compartilhamentos de cada vendedor por mês e campanha.
function mart25_contar_(ss){
  const meta=mart20_lerEventos_(ss,'Eventos_Campanhas',9),portal=mart20_lerEventos_(ss,'Eventos_Portal',7),campanhas=new Map();
  for(const r of meta.linhas)if(r[3]==='inicio_compartilhamento')campanhas.set(String(r[0]),mart1614_slug_(r[6]));
  const meses={};
  let maisAntigo=Date.now();
  for(const r of portal.linhas){
    const ts=Number(r[2]),m=String(r[5]||'').replace(/\D/g,''),oferta=String(r[3]||'');
    if(!(ts>0))continue;
    maisAntigo=Math.min(maisAntigo,ts);
    if(r[6]!=='inicio_compartilhamento'||!/^\d{3,5}$/.test(m)||!/^[A-Za-z0-9_-]{1,40}$/.test(oferta))continue;
    const mes=mart20_mesDoEvento_(ts),campo=campanhas.get(String(r[0]))||'_sem';
    const vendedor=((meses[mes]=meses[mes]||{})['m'+m]=meses[mes]['m'+m]||{});
    const c=vendedor[campo]=vendedor[campo]||{n:0,u:0,o:{}};
    c.n++;c.u=Math.max(c.u,ts);c.o[oferta]=true;
  }
  // Com histórico cortado, o mês mais antigo fica incompleto: começa no seguinte.
  const hoje=mart20_mesDoEvento_(Date.now()),ano=Number(hoje.slice(0,4))-1;
  let desde=ano+hoje.slice(4);
  if(portal.truncado||meta.truncado){
    const d=new Date(maisAntigo);
    desde=mart20_mesDoEvento_(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,15));
  }
  return {meses,desde};
}
// Executar depois de publicar o Worker.
function ativarContadorGerentes(){
  const props=PropertiesService.getScriptProperties();
  if(props.getProperty('MART_DASHBOARD')!=='true')throw new Error('Ligue o dashboard antes (ativarDashboardFirebase).');
  mart22_sincronizarColetor_(true);
  const contagem=mart25_contar_(obterPlanilhaVendedoresV153_());
  props.setProperty('MART_CONTADOR','true');
  props.deleteProperty('MART_ESPELHO_REV');
  mart19_invalidar_();
  mart23_publicarCopia_();
  const filiais=Object.keys(mart21_chamar_('base/painelFiliais').valor||{}).length;
  if(!filiais)throw new Error('As listas das filiais não foram publicadas. Nada foi ligado.');
  mart21_chamar_('base/contagem','put',contagem.meses);
  mart21_chamar_('base/contagemDesde','put',contagem.desde);
  // O preparo antigo dos painéis deixa de ser necessário e libera cota diária.
  desativarPainelGerentesRapido();
  console.log('Contadores ligados: '+filiais+' filiais, meses desde '+contagem.desde+'.');
}
function desativarContadorGerentes(){
  mart21_chamar_('base/contagemDesde','delete');
  PropertiesService.getScriptProperties().setProperty('MART_CONTADOR','false');
  ativarPainelGerentesRapido();
  console.log('Contadores desligados.');
}

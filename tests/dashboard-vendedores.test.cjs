const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

function montar(){
  const els={};
  const el=id=>els[id]??={id,value:'',textContent:'',innerHTML:'',hidden:false,options:[],
    replaceChildren(...o){this.options=o;if(this.value&&!o.some(x=>x.value===this.value))this.value='';}};
  const ctx=vm.createContext({console,Intl,Date,Set,Map,Number,String,Math,
    Option:class{constructor(t,v){this.text=t;this.value=v===undefined?t:v;}},
    document:{getElementById:el},
    FiliaisUI:{nome:f=>'Filial '+f+' • Cidade'},
    AdminPresenter:{ofertas:[{id:'1',tituloPagina:'TV 50'},{id:'2',tituloPagina:'Geladeira'}]},
    VendedoresPresenter:{registros:[
      {matricula:'100',nome:'Ana',filial:'7',ativo:true},{matricula:'101',nome:'Bia',filial:'7',ativo:true},
      {matricula:'102',nome:'Caio',filial:'8',ativo:true},{matricula:'103',nome:'Duda',filial:'8',ativo:false}]},
    GoogleSheetsService:{},UI:{},CONFIG:{}});
  vm.runInContext(fs.readFileSync('presenter/dashboard-presenter.js','utf8')+';this.D=DashboardPresenter',ctx);
  return {D:ctx.D,el,ctx};
}
const ev=(matricula,ofertaId,iniciadoEm=Date.now())=>({tipo:'inicio_compartilhamento',matricula,ofertaId,iniciadoEm,tituloOferta:'x'});

test('lista de vendedores: ordem, filial, quem não gerou e ofertas por filial',()=>{
  const {D,el}=montar();
  D.eventos=[ev('100','1'),ev('100','1'),ev('100','2'),ev('101','2'),ev('102','1'),ev('103','1')];
  D.renderizar();
  const nomes=()=>Array.from(D._linhasVendedores,l=>l.nome);
  assert.deepEqual(nomes(),['Ana','Bia','Caio'],'só vendedores ativos; mais ofertas primeiro');
  assert.equal(D._linhasVendedores[0].total,3);assert.equal(D._linhasVendedores[0].diferentes,2);
  assert.match(el('dashVendCorpo').innerHTML,/Ana/);assert.doesNotMatch(el('dashVendCorpo').innerHTML,/Duda/);
  el('dashVendOrdem').value='menos';D.renderizar();assert.deepEqual(nomes(),['Bia','Caio','Ana'],'menos ofertas primeiro; empate por nome');
  el('dashVendFilial').value='8';D.renderizar();assert.deepEqual(nomes(),['Caio']);
  assert.match(el('dashTituloOfertasFilial').textContent,/FILIAL 8/);
  assert.match(el('dashRankingOfertasFilial').innerHTML,/TV 50/);assert.doesNotMatch(el('dashRankingOfertasFilial').innerHTML,/Geladeira/);
  el('dashVendFilial').value='';el('dashVendSituacao').value='zero';D.renderizar();assert.deepEqual(nomes(),[],'todos geraram');
  D.eventos=[ev('100','1')];D.renderizar();assert.deepEqual(nomes(),['Bia','Caio']);
  el('dashVendSituacao').value='';el('dashVendBusca').value='101';D.renderizar();assert.deepEqual(nomes(),['Bia']);
  assert.match(el('dashVendResumo').textContent,/3 vendedor\(es\) ativo\(s\) · 1 geraram ofertas · 2 sem nenhuma/);
});
test('detalhe do vendedor abre ao tocar e o nome da filial aparece no ranking',()=>{
  const {D,el}=montar();
  D.eventos=[ev('100','1'),ev('100','2'),ev('100','2')];D.renderizar();
  assert.doesNotMatch(el('dashVendCorpo').innerHTML,/Geladeira/);
  D.alternarVendedor('100');assert.match(el('dashVendCorpo').innerHTML,/Geladeira: <b>2<\/b>/);
  D.alternarVendedor('100');assert.doesNotMatch(el('dashVendCorpo').innerHTML,/dashboard-detalhe/);
  assert.match(el('dashRankingVendedores').innerHTML,/Ana · 100 · Filial 7/);
});
test('mostrar mais amplia a lista de 50 em 50',()=>{
  const {D,el,ctx}=montar();
  ctx.VendedoresPresenter.registros=Array.from({length:120},(_,i)=>({matricula:String(200+i),nome:'V'+String(i).padStart(3,'0'),filial:'7',ativo:true}));
  D.eventos=[];D.renderizar();
  assert.equal((el('dashVendCorpo').innerHTML.match(/dashboard-linha-clicavel/g)||[]).length,50);assert.equal(el('dashVendMais').hidden,false);
  D.mostrarMaisVendedores();D.mostrarMaisVendedores();
  assert.equal((el('dashVendCorpo').innerHTML.match(/dashboard-linha-clicavel/g)||[]).length,120);assert.equal(el('dashVendMais').hidden,true);
});
test('antispam no painel: lista bloqueados com nome e filial e libera pelo botão',async()=>{
  const {D,el,ctx}=montar();let liberada=null;
  ctx.UI.confirmar=async()=>true;ctx.UI.ok=()=>{};
  ctx.GoogleSheetsService.desbloquearVendedor=async m=>{liberada=m;};
  ctx.GoogleSheetsService.listarBloqueios=async()=>({ativos:[],alertas:[{matricula:'100',em:Date.now(),nivel:1,n:20}],limite:{max:20,minutos:10}});
  D.bloqueios={ativos:[{matricula:'100',ate:Date.now()+1800000,nivel:1,n:20,em:Date.now()}],alertas:[{matricula:'100',em:Date.now(),nivel:1,n:20}],limite:{ativo:true,max:20,minutos:10,bloqueio1Min:30,bloqueio2Min:120}};
  D.renderizarBloqueios();
  assert.match(el('dashAntispamLista').innerHTML,/1 MATRÍCULA\(S\) BLOQUEADA\(S\) AGORA/);assert.match(el('dashAntispamLista').innerHTML,/Ana · 100 · Filial 7/);
  assert.match(el('dashAntispamRegra').textContent,/20 ofertas geradas em 10 minutos bloqueiam a matrícula \(30 minutos no 1º bloqueio do dia, 2 horas no 2º/);
  await D.liberar('100');assert.equal(liberada,'100');
  assert.match(el('dashAntispamLista').innerHTML,/Nenhuma matrícula bloqueada no momento/);
});

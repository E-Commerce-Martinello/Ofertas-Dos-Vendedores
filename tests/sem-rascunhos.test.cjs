const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ler=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const P=new Function(ler('shared/ofertas-pendencias.js')+';return OfertasPendencias;')();
const ok={tituloPagina:'Geladeira',linkProduto:'https://www.martinello.com.br/geladeira',textoOferta:'Oferta',dataInicio:'2026-11-19T09:00',dataFim:'2026-11-30T23:00',urlImagem:'data:,x'};
test('oferta completa não tem pendências',()=>{assert.deepEqual(P.de(ok),[]);});
test('cada campo faltante vira uma pendência',()=>{
  assert.deepEqual(P.de({}).sort(),['datas','imagem','link HTTPS da Martinello','texto','título']);
  assert.deepEqual(P.de({...ok,urlImagem:''}),['imagem']);
  assert.deepEqual(P.de({...ok,linkProduto:'https://exemplo.com/x'}),['link HTTPS da Martinello']);
  assert.deepEqual(P.de({...ok,dataFim:'2026-11-01T09:00'}),['datas']);
  assert.deepEqual(P.de({...ok,tituloPagina:'Revisar título - linha 7'}),['título']);
  assert.deepEqual(P.de({...ok,campanha:'Inválida!'}),['campanha']);
  assert.deepEqual(P.de({...ok,textoOferta:'x�'}),['texto']);
  assert.deepEqual(P.de({...ok,pendenciasImportacao:['Mesmo texto em produtos diferentes']}),['conferir texto repetido']);
});
// ---- Storage: criação em lote e migração dos rascunhos antigos ----
const fonte=ler('model/horario.js')+'\n'+ler('model/storage.js');
function ambiente(ofertas,rascunhos){
  let banco=structuredClone(ofertas),rasc=structuredClone(rascunhos||{});
  const ofertasRef={transaction:async f=>{const novo=f(structuredClone(banco));const ok=novo!==undefined;if(ok)banco=structuredClone(novo);return {committed:ok,snapshot:{val:()=>structuredClone(banco)}};}};
  const database={ref:()=>({once:async()=>({val:()=>structuredClone(rasc)}),update:async o=>{for(const [k,v] of Object.entries(o))if(v===null)delete rasc[k];}})};
  const S=new Function('ofertasRef','database','sufixoAmbiente','CONFIG','localStorage','DiagnosticoUso',fonte+';return Storage;')(
    ofertasRef,database,'',{environment:'OFICIAL'},{setItem(){},getItem(){return null;},removeItem(){}},undefined);
  return {S,ofertas:()=>banco,rascunhos:()=>rasc};
}
test('criarOfertasEmMassa grava todas de uma vez e recusa id repetido sem gravar nada',async()=>{
  const {S,ofertas}=ambiente([{id:'a'}]);
  assert.equal((await S.criarOfertasEmMassa([{id:'b'},{id:'c'}])).ok,true);
  assert.deepEqual(ofertas().map(o=>o.id),['a','b','c']);
  const r=await S.criarOfertasEmMassa([{id:'d'},{id:'a'}]);
  assert.equal(r.ok,false);assert.equal(r.motivo,'duplicado');assert.deepEqual(ofertas().map(o=>o.id),['a','b','c']);
  assert.equal((await S.criarOfertasEmMassa([])).motivo,'quantidade');
});
test('migrarRascunhos: copia como ocultas, tira o campo rascunho e esvazia a área antiga',async()=>{
  const {S,ofertas,rascunhos}=ambiente([{id:'a'}],{r1:{id:'r1',rascunho:true,tituloPagina:'R1'},r2:{id:'r2',rascunho:true,tituloPagina:'R2'}});
  const r=await S.migrarRascunhos();
  assert.equal(r.ok,true);assert.equal(r.total,2);
  assert.deepEqual(ofertas().map(o=>o.id),['a','r1','r2']);
  assert.equal(ofertas()[1].oculta,true);assert.equal('rascunho' in ofertas()[1],false);assert.equal(ofertas()[1].tituloPagina,'R1');
  assert.deepEqual(rascunhos(),{});
});
test('migrarRascunhos repetido não duplica (id já existe nas ofertas) e sem rascunhos não faz nada',async()=>{
  const {S,ofertas,rascunhos}=ambiente([{id:'r1',oculta:true}],{r1:{id:'r1',rascunho:true}});
  assert.equal((await S.migrarRascunhos()).ok,true);
  assert.deepEqual(ofertas().map(o=>o.id),['r1']);assert.deepEqual(rascunhos(),{});
  assert.deepEqual(await S.migrarRascunhos(),{ok:true,total:0});
});

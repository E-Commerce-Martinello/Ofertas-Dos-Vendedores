const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const lerArq=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const fonte=lerArq('model/horario.js')+'\n'+lerArq('model/storage.js');
function ambiente(inicial){
  let banco=structuredClone(inicial);
  const ofertasRef={transaction:async f=>{const novo=f(structuredClone(banco));const ok=novo!==undefined;if(ok)banco=structuredClone(novo);return {committed:ok,snapshot:{val:()=>structuredClone(banco)}};}};
  const S=new Function('ofertasRef','database','sufixoAmbiente','CONFIG','localStorage','DiagnosticoUso',fonte+';return Storage;')(
    ofertasRef,{},'',{environment:'OFICIAL'},{setItem(){},getItem(){return null;},removeItem(){}},undefined);
  return {S,ler:()=>banco};
}
const base=[{id:'a',x:1},{id:'b',x:2},{id:'c',x:3}];
test('altera os campos só das ofertas selecionadas',async()=>{
  const {S,ler}=ambiente(base);
  const r=await S.editarOfertasEmMassa([{id:'a',base:S.assinaturaOferta(base[0])},{id:'c',base:S.assinaturaOferta(base[2])}],{oculta:true});
  assert.equal(r.ok,true);
  assert.deepEqual(ler().map(o=>!!o.oculta),[true,false,true]);assert.equal(ler()[0].x,1);
});
test('se uma oferta mudou em outra sessão, nada é alterado',async()=>{
  const {S,ler}=ambiente(base);
  const r=await S.editarOfertasEmMassa([{id:'a',base:S.assinaturaOferta(base[0])},{id:'b',base:'antiga'}],{destaqueDia:true});
  assert.equal(r.ok,false);assert.equal(r.motivo,'conflito');assert.deepEqual(ler(),base);
});
test('recusa lote vazio, duplicado ou acima de 100',async()=>{
  const {S}=ambiente(base);
  assert.equal((await S.editarOfertasEmMassa([],{})).ok,false);
  assert.equal((await S.editarOfertasEmMassa([{id:'a',base:''},{id:'a',base:''}],{})).motivo,'duplicados');
  assert.equal((await S.editarOfertasEmMassa(Array.from({length:101},(_,i)=>({id:String(i),base:''})),{})).motivo,'quantidade');
});

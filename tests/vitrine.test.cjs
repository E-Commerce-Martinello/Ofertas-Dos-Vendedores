const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const fonte=fs.readFileSync(path.join(__dirname,'..','model/vitrine.js'),'utf8');

function ambiente(){
  const banco=new Map(),leituras=[],ouvintes=new Map(),guardado=new Map(),antigo={ligado:0,desligado:0};
  const ler=c=>{leituras.push(c);return {val:()=>banco.has(c)?structuredClone(banco.get(c)):null};};
  const database={ref:c=>({
    once:async()=>ler(c),
    on:(_,ok,erro)=>{ouvintes.set(c,{ok,erro});},off:()=>ouvintes.delete(c),
    update:async t=>{for(const [k,v] of Object.entries(t)){const [raiz,...resto]=k.split('/');
      if(!resto.length||raiz!=='vitrineOfertas'){v===null?banco.delete(k):banco.set(k,structuredClone(v));continue;}
      const no=banco.get(raiz)||{};no[resto.join('/')]=structuredClone(v);banco.set(raiz,no);}}
  })};
  const caches={open:async()=>({
    match:async u=>guardado.has(u)?new Response(guardado.get(u)):undefined,
    put:async(u,r)=>guardado.set(u,await r.text()),
    keys:async()=>[...guardado.keys()].map(url=>({url})),delete:async r=>guardado.delete(r.url)})};
  const Storage={assinaturaOferta:o=>JSON.stringify(o,Object.keys(o).sort()),_cacheOfertas(){},
    escutarOfertas:()=>{antigo.ligado++;return ()=>antigo.desligado++;}};
  const criar=()=>new Function('database','sufixoAmbiente','Storage','caches','location',fonte+';return Vitrine;')(
    database,'',Storage,caches,{href:'https://exemplo.test/portal/'});
  return {banco,leituras,ouvintes,guardado,antigo,criar};
}
const oferta=(id,img,fim='2099-01-01T00:00')=>({id,dataInicio:'2026-01-01T00:00',dataFim:fim,urlImagem:'data:image/jpeg;base64,'+img});
const esperar=()=>new Promise(r=>setTimeout(r,30));

test('vitrine separa imagens, ignora vencidas e remove imagem trocada',async()=>{
  const a=ambiente(),v=a.criar();
  await v.publicar([oferta('1','AAAA'),oferta('2','BBBB','2020-01-01T00:00')]);
  const lista=a.banco.get('vitrineOfertas').ofertas;
  assert.equal(lista.length,1);assert.equal(lista[0].urlImagem,undefined);
  const antiga='vitrineImagens/'+lista[0].imgRef;
  assert.ok(a.banco.has(antiga));
  await v.publicar([oferta('1','CCCC')]);
  assert.ok(!a.banco.has(antiga));
  assert.equal([...a.banco.keys()].filter(k=>k.startsWith('vitrineImagens/')).length,1);
});
test('cada imagem é baixada uma vez, também após reabrir o portal',async()=>{
  const a=ambiente();await a.criar().publicar([oferta('1','AAAA')]);
  const snap={val:()=>a.banco.get('vitrineOfertas')};
  a.leituras.length=0;
  const recebidas=[];
  for(let abertura=0;abertura<2;abertura++){
    const v=a.criar();v.escutar(o=>recebidas.push(o));
    a.ouvintes.get('vitrineOfertas').ok(snap);await esperar();
  }
  assert.equal(recebidas.length,2);
  assert.equal(recebidas[1][0].urlImagem,'data:image/jpeg;base64,AAAA');
  assert.equal(a.leituras.filter(c=>c.startsWith('vitrineImagens/')).length,1);
  assert.equal(a.antigo.ligado,0);
});
test('sem vitrine, sem permissão ou com imagem ausente usa a leitura completa',async()=>{
  for(const caso of ['vazia','negada','ausente']){
    const a=ambiente(),v=a.criar();v.escutar(()=>assert.fail('não deveria entregar'));
    const o=a.ouvintes.get('vitrineOfertas');
    if(caso==='negada')o.erro(new Error('PERMISSION_DENIED'));
    else o.ok({val:()=>caso==='vazia'?null:{versao:1,ofertas:[{id:'1',imgRef:'abc'}]}});
    await esperar();
    assert.equal(a.antigo.ligado,1,caso);
  }
});

test('oferta oculta não vai para a vitrine pública e continua nas demais',async()=>{
  const {criar}=ambiente();const V=criar();
  const {lista}=await V.montar([oferta('a','AAA'),{...oferta('b','BBB'),oculta:true},oferta('c','CCC')]);
  assert.deepEqual(lista.map(o=>o.id),['a','c']);
});

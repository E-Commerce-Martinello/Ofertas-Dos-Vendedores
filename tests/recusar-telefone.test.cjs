const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=f=>fs.readFileSync(f,'utf8');
function portal(estado,cache){
  const local=new Map(cache?[['martTelefoneStatus_OFICIAL_100',JSON.stringify(cache)]]:[]);
  const storage={getItem:k=>local.get(k)||null,setItem:(k,v)=>local.set(k,v),removeItem:k=>local.delete(k)};
  const win={};
  const doc={createElement:()=>({remove(){}}),head:{appendChild(el){
    const requestId=new URL(el.src).searchParams.get('requestId');
    queueMicrotask(()=>win.MartinelloTelefoneReceber({requestId,disponivel:true,...estado}));
  }}};
  const p=new Function('window','document','CONFIG','localStorage','setTimeout','clearTimeout',
    source('model/telefone-portal.js')+';return TelefonePortal;')(win,doc,
    {environment:'OFICIAL',portalEventsApiUrl:'https://script.google.com/macros/s/EXEMPLO/exec'},storage,setTimeout,clearTimeout);
  const chamadas=[];p.solicitar=(rubi,opcoes)=>{chamadas.push(opcoes||{});return Promise.resolve(false);};
  return {p,chamadas,local};
}
test('vendedor com pedido recusado volta a ser solicitado, com aviso',async()=>{
  const a=portal({validado:false,solicitado:false,recusado:true});
  assert.equal(await a.p.garantir('100'),false);
  assert.deepEqual(a.chamadas,[{recusado:true}]);
});
test('pedido antigo guardado no aparelho é conferido uma vez e reabre se recusado',async()=>{
  const a=portal({validado:false,solicitado:false,recusado:true},{tipo:'solicitado',quando:Date.now()});
  assert.equal(await a.p.garantir('100'),false);
  assert.equal(a.chamadas.length,1);assert.equal(a.local.size,0);
  const b=portal({validado:false,solicitado:true},{tipo:'solicitado',quando:Date.now()});
  assert.equal(await b.p.garantir('100'),true);assert.equal(b.chamadas.length,0);
  // Segunda chamada na mesma visita não consulta de novo.
  assert.equal(await b.p.garantir('100'),true);
});
test('admin: recusado sai da lista; pedido novo volta',()=>{
  const fonte=source('presenter/vendors-presenter.js');
  const trecho=fonte.slice(fonte.indexOf('recusas:(()=>'),fonte.indexOf('async carregarSolicitacoesTelefone'));
  const V=new Function('Telefones','localStorage',`return {registros:[],_fonesValidados:()=>[],${trecho}}`)(
    {numero:v=>String(v).replace(/\D/g,'')},{getItem:()=>null,setItem(){}});
  const antigo={matricula:'100',telefone:'65992223344',criadoEm:'2026-12-16T10:00:00.000Z'};
  assert.equal(V.pedidosTelefoneAbertos([antigo]).length,1);
  V.receberRecusas({'100_65992223344':Date.parse('2026-12-16T11:00:00.000Z')});
  assert.equal(V.pedidosTelefoneAbertos([antigo]).length,0);
  assert.equal(V.pedidosTelefoneAbertos([{...antigo,criadoEm:'2026-12-16T12:00:00.000Z'}]).length,1);
  // Data sem fuso (planilha): não dá para comparar, continua recusado.
  assert.equal(V.pedidosTelefoneAbertos([{...antigo,criadoEm:'2026-12-16 12:00:00'}]).length,0);
});

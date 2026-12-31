const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=f=>fs.readFileSync(f,'utf8');
// Modelo do portal com a consulta da matrícula simulada; o modal (abrir) é substituído para registrar o que seria mostrado.
function portal(resposta,{hoje='2026-12-30',guardado={}}={}){
  const local=new Map(Object.entries(guardado));
  const storage={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,String(v)),removeItem:k=>local.delete(k)};
  const Coletor={consultar:async()=>({disponivel:true,...resposta})};
  const p=new Function('window','document','CONFIG','localStorage','ColetorPublico',
    source('model/telefone-portal.js')+';return TelefonePortal;')({}, {}, {environment:'OFICIAL'},storage,Coletor);
  p._hoje=()=>hoje;
  const abertos=[];p.abrir=(rubi,ativo,pend,bloqueante)=>{abertos.push({rubi,ativo,pend,bloqueante});return Promise.resolve(!bloqueante);};
  return {p,abertos,local};
}
const ativo={ativo:true,naBase:true,linkVerificado:true};
test('telefone validado, cadastro e e-commerce ok, no grupo: nenhuma opção, nenhum modal',async()=>{
  const a=portal({...ativo,fone:'validado',noGrupo:true,cadastroSolicitado:false});
  assert.equal(await a.p.consultarMatricula('100'),true);
  assert.equal(await a.p.conferir('100',true),true);assert.equal(a.abertos.length,0);
});
test('vendedor ativo sem telefone: modal com o telefone, que é obrigatório (cancelar não continua)',async()=>{
  const a=portal({...ativo,fone:'pendente'});await a.p.consultarMatricula('100');
  assert.equal(await a.p.conferir('100',true),false);
  assert.equal(a.abertos.length,1);assert.equal(a.abertos[0].bloqueante,true);
  assert.equal(a.abertos[0].pend.pedirTelefone,true);assert.equal(a.abertos[0].pend.pedirCadastro,false);assert.equal(a.abertos[0].pend.grupo,false);
});
test('pedido recusado volta a pedir o telefone; pedido em análise ou servidor antigo nunca pedem de novo',async()=>{
  const a=portal({...ativo,fone:'recusado'});await a.p.consultarMatricula('100');await a.p.conferir('100',true);
  assert.equal(a.abertos[0].pend.pedirTelefone,true);
  for(const resp of [{...ativo,fone:'solicitado'},{...ativo}]){
    const b=portal(resp);await b.p.consultarMatricula('100');
    assert.equal(await b.p.conferir('100',true),true);assert.equal(b.abertos.length,0);
  }
});
test('cadastro pendente com telefone validado: só o pedido de cadastro, em toda oferta até pedir, sem bloquear',async()=>{
  const a=portal({ativo:true,naBase:true,linkVerificado:false,fone:'validado',noGrupo:true});await a.p.consultarMatricula('100');
  assert.equal(await a.p.conferir('100',true),true);
  assert.equal(a.abertos.length,1);
  const p=a.abertos[0].pend;assert.deepEqual([p.pedirTelefone,p.pedirCadastro,p.grupo,p.semEcommerce],[false,true,false,true]);assert.equal(a.abertos[0].bloqueante,false);
  await a.p.conferir('100',true);assert.equal(a.abertos.length,2,'cadastro pendente sem pedido: repete em toda oferta, mesmo no mesmo dia');
  a.p._hoje=()=>'2026-12-31';await a.p.conferir('100',true);assert.equal(a.abertos.length,3);
});
test('pedido de cadastro já aberto: não oferece de novo',async()=>{
  const a=portal({ativo:false,naBase:true,linkVerificado:false,fone:'solicitado',cadastroSolicitado:true});await a.p.consultarMatricula('100');
  assert.equal(await a.p.conferir('100',false),true);assert.equal(a.abertos.length,0);
  // lembrança local (3 dias) cobre servidor antigo
  const b=portal({ativo:false,naBase:true,linkVerificado:false,fone:'validado'},{guardado:{}});b.p._marcarRevisao('100');
  await b.p.consultarMatricula('100');await b.p.conferir('100',false);assert.equal(b.abertos.length,0);
});
test('vendedor fora do grupo, com telefone e cadastro validados: modal com o link do grupo',async()=>{
  const a=portal({...ativo,fone:'validado',noGrupo:false,linkGrupo:'https://chat.whatsapp.com/ABC123'});await a.p.consultarMatricula('100');
  assert.equal(a.p.linkGrupo,'https://chat.whatsapp.com/ABC123');
  assert.equal(await a.p.conferir('100',true),true);
  const p=a.abertos[0].pend;assert.deepEqual([p.pedirTelefone,p.pedirCadastro,p.grupo],[false,false,true]);
  // link que não é de convite do WhatsApp é ignorado
  const b=portal({...ativo,fone:'validado',noGrupo:false,linkGrupo:'https://exemplo.com/x'});await b.p.consultarMatricula('100');assert.equal(b.p.linkGrupo,'');
  // lista do grupo desconhecida (sem noGrupo): ninguém é tratado como fora do grupo
  const c=portal({...ativo,fone:'validado'});await c.p.consultarMatricula('100');await c.p.conferir('100',true);assert.equal(c.abertos.length,0);
});
test('matrícula fora da base não abre modal (só o aviso de não vendedor)',async()=>{
  const a=portal({ativo:false,naBase:false});await a.p.consultarMatricula('999');
  assert.equal(await a.p.conferir('999',false),true);assert.equal(a.abertos.length,0);
});
test('pendências e telefone juntos: telefone + cadastro no mesmo modal',async()=>{
  const a=portal({ativo:true,naBase:true,linkVerificado:false,fone:'pendente'});await a.p.consultarMatricula('100');await a.p.conferir('100',true);
  const p=a.abertos[0].pend;assert.deepEqual([p.pedirTelefone,p.pedirCadastro],[true,true]);assert.equal(a.abertos[0].bloqueante,true);
});

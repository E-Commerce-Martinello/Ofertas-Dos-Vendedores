const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const S=new Function(fs.readFileSync(path.join(__dirname,'..','shared/contatos-sequencia.js'),'utf8')+';return ContatosSequencia;')();
test('abordados: só os marcados pelo operador, de qualquer oferta',()=>{
  const a=S.abordados([{matricula:'10',status:'MARCADO_PELO_OPERADOR',ofertaId:'a'},{matricula:'11',status:'OUTRO'},{matricula:12,status:'MARCADO_PELO_OPERADOR',ofertaId:'b'},null]);
  assert.deepEqual([...a].sort(),['10','12']);assert.equal(S.abordados(undefined).size,0);
});
test('sequência avança com enviei e pular e termina com resumo',()=>{
  const s=S.criar(['1','2','3','2']);
  assert.deepEqual(s.fila,['1','2','3']);assert.equal(S.atual(s),'1');
  assert.equal(S.enviei(s),'1');assert.equal(S.pular(s),'2');assert.equal(S.atual(s),'3');assert.equal(S.concluida(s),false);
  S.enviei(s);assert.equal(S.concluida(s),true);assert.equal(S.atual(s),null);assert.equal(S.enviei(s),null);
  assert.deepEqual(S.resumo(s),{total:3,feitos:2,pulados:1,semRegistro:0,restantes:0,posicao:3});
});
test('falha de registro vira pendência e some quando registrado de novo',()=>{
  const s=S.criar(['1','2']);S.enviei(s);S.pular(s);S.falhou(s,'1');S.falhou(s,'1');
  assert.deepEqual(S.pendentes(s),['2','1']);assert.equal(S.resumo(s).semRegistro,1);
  S.registrado(s,'1');assert.deepEqual(S.pendentes(s),['2']);
});
test('fila vazia já nasce concluída',()=>{assert.equal(S.concluida(S.criar([])),true);});

test('abordados: só vale dentro do prazo configurado; 0 mantém para sempre',()=>{
  const agora=Date.parse('2026-12-21T12:00:00Z'),dia=86400000;
  const c=[{matricula:'1',status:'MARCADO_PELO_OPERADOR',confirmadoEm:new Date(agora-2*dia).toISOString()},
    {matricula:'2',status:'MARCADO_PELO_OPERADOR',confirmadoEm:new Date(agora-10*dia).toISOString()},
    {matricula:'3',status:'MARCADO_PELO_OPERADOR',confirmadoEm:''}];
  assert.deepEqual([...S.abordados(c,3,agora)].sort(),['1','3']);
  assert.deepEqual([...S.abordados(c,7,agora)].sort(),['1','3']);
  assert.deepEqual([...S.abordados(c,30,agora)].sort(),['1','2','3']);
  assert.deepEqual([...S.abordados(c,0,agora)].sort(),['1','2','3']);
});

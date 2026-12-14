const {test}=require('node:test'),assert=require('node:assert/strict');
const Sync=require('../model/admin-sync.js');
function fixture(o={}){let jobs=[],status=[];const sync=new Sync({ler:async()=>({revisions:{core:'1'},verificadoEm:'agora'}),aplicar:()=>{},status:(...s)=>status.push(s),agendar:(fn,ms)=>{const job={fn,ms};jobs.push(job);return job;},cancelar:j=>{jobs=jobs.filter(x=>x!==j);},agora:()=>100000,aleatorio:()=>0,...o});return {sync,status,jobs:()=>jobs};}
test('uma leitura em voo e sinais agrupados',async()=>{let done,calls=0,applied=0;const f=fixture({ler:()=>{calls++;return new Promise(r=>done=r);},aplicar:()=>applied++});const p=f.sync.iniciar();f.sync.sinal();f.sync.sinal();f.sync.verificar();assert.equal(calls,1);done({revisions:{core:'1'}});await p;assert.equal(applied,1);assert.equal(f.jobs().length,1);assert.equal(f.jobs()[0].ms,30000);f.sync.parar();});
test('aba oculta pausa; erro usa backoff sem descartar revisão',async()=>{const f=fixture({ativo:()=>false});await f.sync.iniciar();assert.equal(f.status[0][0],'pausado');f.sync.ativo=()=>true;f.sync.revisions={core:'old'};f.sync.ler=async()=>{throw Error('offline');};await f.sync.verificar();assert.equal(f.jobs()[0].ms,180000);assert.equal(f.sync.revisions.core,'old');f.sync.parar();});
test('logout invalida resposta atrasada',async()=>{let done,applied=0;const f=fixture({ler:()=>new Promise(r=>done=r),aplicar:()=>applied++});const p=f.sync.iniciar();f.sync.parar();done({revisions:{core:'1'}});await p;assert.equal(applied,0);assert.equal(f.jobs().length,0);});
test('falha ao aplicar não avança revisão e sucesso limita consultas',async()=>{const f=fixture({aplicar:()=>{throw Error('render');}});await f.sync.iniciar();assert.deepEqual(f.sync.revisions,{});f.sync.aplicar=()=>{};await f.sync.verificar();assert.equal(f.sync.revisions.core,'1');assert.equal(f.jobs()[0].ms,90000);f.sync.parar();});
test('depois de gravar, a conferência não espera os 30 segundos',async()=>{
  const f=fixture();await f.sync.iniciar();
  f.sync.gravou();f.sync.sinal();assert.equal(f.jobs().at(-1).ms,300);
  await f.sync.verificar();f.sync.sinal();assert.equal(f.jobs().at(-1).ms,30000);
});
test('leitura iniciada antes de uma gravação é descartada',async()=>{
  let solta,aplicadas=0;
  const sync=new (require('../model/admin-sync.js'))({ler:()=>new Promise(r=>solta=r),aplicar:()=>aplicadas++,agendar:()=>1,cancelar:()=>{}});
  const p=sync.iniciar();sync.gravou();solta({revisions:{core:'velha'}});await p;
  assert.equal(aplicadas,0);assert.deepEqual(sync.revisions,{});
});

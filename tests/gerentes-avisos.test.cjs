const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','presenter/gerentes-presenter.js'),'utf8');
const P=new Function('CONFIG','document',src+';return GerentesPresenter;')({environment:'OFICIAL'},{addEventListener(){},getElementById:()=>null});
test('só avisa solicitações ainda não vistas; outra situação da mesma solicitação conta como nova',()=>{
  const lista=[{id:'a',status:'CONCLUIDO'},{id:'b',status:'REJEITADO'}];
  assert.equal(P.novasSolicitacoes(lista,new Set()).length,2);
  assert.deepEqual(P.novasSolicitacoes(lista,new Set(['a:CONCLUIDO'])).map(s=>s.id),['b']);
  assert.equal(P.novasSolicitacoes(lista,new Set(['a:CONCLUIDO','b:REJEITADO'])).length,0);
  assert.equal(P.novasSolicitacoes(undefined,new Set()).length,0);
  assert.equal(P.novasSolicitacoes([{id:'a',status:'REJEITADO'}],new Set(['a:CONCLUIDO'])).length,1);
});

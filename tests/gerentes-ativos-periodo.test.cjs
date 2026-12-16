const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const fonte=fs.readFileSync(path.join(__dirname,'..','presenter/gerentes-presenter.js'),'utf8');
function criar(dados){
  const sel={opts:[],add(o){this.opts.push(o);},value:''};
  const busca={value:''};
  const els={gerenteMes:sel,gerenteBusca:busca};
  global.Option=function(t,v){this.text=t;this.value=v;};
  const P=new Function('CONFIG','document',fonte+';return GerentesPresenter;')({environment:'OFICIAL'},{addEventListener(){},getElementById:id=>els[id]});
  P.el=id=>els[id];P.dados=dados;P.mesBrasilia=()=>'2026-12';
  return {P,sel};
}
test('o filtro de mês começa em "Todo o período" e depois lista o mês atual e os 12 anteriores',()=>{
  const {P,sel}=criar({});P.iniciarMeses();
  assert.equal(sel.opts[0].value,'todos');assert.equal(sel.opts[0].text,'Todo o período');
  assert.equal(sel.opts[1].value,'2026-12');assert.equal(sel.opts.length,14);
});
test('portal dos gerentes lista só vendedores ativos (inativos ficam de fora, inclusive na busca)',()=>{
  const {P}=criar({vendedores:[{matricula:'1',nome:'Ana',ativo:true},{matricula:'2',nome:'Ana Antiga',ativo:false},{matricula:'3',nome:'Caio'}]});
  assert.deepEqual(P.filtrados().map(v=>v.matricula),['1','3']);
  P.el('gerenteBusca').value='ana';assert.deepEqual(P.filtrados().map(v=>v.matricula),['1']);
});

const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const vm=require('node:vm');
// Simula a recarga da página: a sequência guardada na aba volta com o mesmo ponto e a mesma oferta.
function pagina(sessao){
  const opcoes=[];const select={value:'',options:opcoes,replaceChildren(...o){opcoes.length=0;opcoes.push(...o);},add(o){opcoes.push(o);},
    get selectedIndex(){return 0;},set selectedIndex(i){this.value=opcoes[i].value;}};
  const c=vm.createContext({console,sessionStorage:{getItem:k=>sessao[k]??null,setItem:(k,v)=>{sessao[k]=v;},removeItem:k=>{delete sessao[k];}},
    Option:function(t,v){this.text=t;this.value=v;},Date,JSON,Set,Number,String,Array,Object,
    document:{getElementById:id=>id==='contatosOferta'?select:null},
    ContatosSequencia:new Function(fs.readFileSync('shared/contatos-sequencia.js','utf8')+';return ContatosSequencia;')(),
    AdminPresenter:{ofertas:[{id:'7'},{id:'8'}]},isOfertaAtiva:()=>true,getHorarioBrasilia:()=>0,OfertasPendencias:{de:()=>[]}});
  vm.runInContext(fs.readFileSync('presenter/contatos-presenter.js','utf8')+';this.P=ContatosPresenter;',c);
  return {P:c.P,select};
}
test('sequência volta depois de recarregar a página, no mesmo vendedor e oferta',()=>{
  const sessao={},a=pagina(sessao);
  a.P._atualizarOfertas();a.select.value='8';
  const S=new Function(fs.readFileSync('shared/contatos-sequencia.js','utf8')+';return ContatosSequencia;')();
  a.P.seq=S.criar(['10','11','12']);S.enviei(a.P.seq);a.P.seq.passo=1;
  a.P._guardarSequencia();
  const b=pagina(sessao);
  b.P._restaurarSequencia();
  assert.equal(b.P.seq.indice,1);assert.equal(b.P.seq.passo,1);assert.equal(b.P.seq.feitos.join(),'10');
  assert.equal(b.select.value,'8');assert.equal([...b.P.selecionados].join(),'11,12');
  b.P.seq=null;b.P._guardarSequencia();assert.equal(sessao.martContatosSequencia,undefined);
});
test('dado guardado inválido ou velho é descartado',()=>{
  for(const ruim of ['{"seq":{"fila":["a"],"feitos":[],"pulados":[],"falhas":[],"indice":0},"em":'+Date.now()+'}',
    JSON.stringify({seq:{fila:['1'],feitos:[],pulados:[],falhas:[],indice:0},em:Date.now()-13*3600000}),'lixo']){
    const sessao={martContatosSequencia:ruim},p=pagina(sessao);p.P._restaurarSequencia();
    assert.equal(p.P.seq,null);assert.equal(sessao.martContatosSequencia,undefined);
  }
});

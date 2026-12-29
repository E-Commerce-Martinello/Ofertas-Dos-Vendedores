const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function painel(valor){
  const c=vm.createContext({console,setTimeout,clearTimeout,sufixoAmbiente:'',database:{ref:()=>({once:async()=>{if(valor instanceof Error)throw valor;return{val:()=>valor};}})}});
  vm.runInContext(fs.readFileSync('model/admin-sync.js','utf8')+';this.A=AdminSync;',c);
  const aplicados=[];c.A.aplicar=async r=>aplicados.push(r);c.A.coordenador={revisions:{}};return{A:c.A,aplicados};
}
test('painel abre pela cópia e informa a revisão ao servidor',async()=>{
  const {A,aplicados}=painel({revision:'r1',json:'{"linhas":[]}'});
  assert.equal(await A._abrirEspelho(),true);assert.equal(aplicados.length,1);assert.equal(A.coordenador.revisions.core,'r1');
});
test('sem cópia ou sem permissão, segue pela planilha',async()=>{
  for(const v of [null,new Error('PERMISSION_DENIED')]){const {A,aplicados}=painel(v);assert.equal(await A._abrirEspelho(),false);assert.equal(aplicados.length,0);}
});
test('portal do vendedor usa o Firebase e cai no coletor quando não há registro',async()=>{
  for(const [valor,esperado,chamadas] of [[{a:false,t:false},false,0],[null,true,1]]){
    let coletor=0;
    const c=vm.createContext({window:{},console,setTimeout,clearTimeout,sufixoAmbiente:'',database:{ref:()=>({once:async()=>({val:()=>valor})})},
      ColetorPublico:{consultar:async()=>{coletor++;return{disponivel:true,ativo:true};}}});
    vm.runInContext(fs.readFileSync('model/telefone-portal.js','utf8')+';this.T=TelefonePortal;',c);
    assert.equal(await c.T.consultarMatricula('100'),esperado);assert.equal(coletor,chamadas);
  }
});

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('troca só a imagem que encolhe e preserva os demais campos',async()=>{
  const grande='data:image/jpeg;base64,'+'A'.repeat(1000),pequena='data:image/jpeg;base64,'+'B'.repeat(100);
  let dados=[{id:1,titulo:'x',urlImagem:grande},{id:2,urlImagem:pequena},{id:3,urlImagem:'https://exemplo/img.png'}];
  const ref={once:async()=>({val:()=>dados}),transaction:async f=>{dados=f(dados);return{committed:true};}};
  const c=vm.createContext({console,sufixoAmbiente:'',ofertasRef:ref,database:{ref:()=>({once:async()=>({val:()=>null})})}});
  vm.runInContext(fs.readFileSync('model/otimizar-imagens.js','utf8')+';this.O=OtimizarImagens;',c);
  const planos=await c.O.analisar(async u=>u.slice(0,200));
  assert.equal(c.O.resumo(planos).quantidade,1);await c.O.aplicar(planos);
  assert.equal(dados[0].urlImagem.length,200);assert.equal(dados[0].titulo,'x');assert.equal(dados[1].urlImagem,pequena);assert.equal(dados[2].urlImagem,'https://exemplo/img.png');
});

const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const S=new Function(fs.readFileSync(path.join(__dirname,'..','shared/solicitacoes-gerentes.js'),'utf8')+';return SolicitacoesGerentes;')();
const ped=o=>({telefone:'(65) 9 9634-0603',tipo:'profissional',status:'PENDENTE',...o});
const ok={ativo:true};
test('CT temporário: sem telefone nem e-commerce',()=>{
  const r=S.analisar(ped({contratoTemporario:true}),{vendedor:ok,numeros:[],link:'inativo'});
  assert.equal(r.tipo,'CT');assert.deepEqual(r.alertas,[]);
});
test('vendedor sem telefone: novo telefone',()=>{assert.equal(S.analisar(ped(),{vendedor:ok,numeros:[],link:'redirecionamento'}).tipo,'NOVO');});
test('vendedor com outro telefone: atualização',()=>{
  assert.equal(S.analisar(ped(),{vendedor:ok,numeros:[{numero:'65988887777',validado:true}],link:'redirecionamento'}).tipo,'ATUALIZAR');
});
test('mesmo número validado: já cadastrado; não validado: validar (aceita 55 na frente)',()=>{
  const n=[{numero:'65996340603',validado:true}];
  assert.equal(S.analisar(ped(),{vendedor:ok,numeros:n,link:'redirecionamento'}).tipo,'JA_CADASTRADO');
  assert.equal(S.analisar(ped({telefone:'5565996340603'}),{vendedor:ok,numeros:[{numero:'65996340603',validado:false}],link:'redirecionamento'}).tipo,'VALIDAR');
});
test('alertas: inativo, não localizado, sem e-commerce e link não verificado',()=>{
  assert.match(S.analisar(ped(),{vendedor:{ativo:false},numeros:[],link:'redirecionamento'}).alertas[0],/INATIVO/);
  assert.match(S.analisar(ped(),{vendedor:null,numeros:[],link:null}).alertas[0],/não localizado/);
  assert.ok(S.analisar(ped(),{vendedor:ok,numeros:[],link:'inativo'}).alertas.some(a=>/e-commerce/.test(a)));
  assert.ok(S.analisar(ped(),{vendedor:ok,numeros:[],link:null}).alertas.some(a=>/não verificado/.test(a)));
  assert.deepEqual(S.analisar(ped(),{vendedor:ok,numeros:[],link:'redirecionamento'}).alertas,[]);
});

const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const fonte=fs.readFileSync(path.join(__dirname,'..','view/avisos-admin.js'),'utf8');
function criar(){
  const chamadas=[];
  const A=new Function('document','AdminPresenter','GerentesSolicitacoesPresenter',fonte+';return AvisosAdmin;')({getElementById:()=>null},{},{});
  A.mostrar=(t,g,l)=>chamadas.push(l===undefined?[t,g]:[t,g,l]);
  return {A,chamadas};
}
const tel=(m,t,c)=>({matricula:m,telefone:t,criadoEm:c||'2026-12-16'});
const ger=id=>({id});
test('primeira consulta da sessão avisa o que já está aberto',()=>{
  const {A,chamadas}=criar();A.verificar([tel('1','65999111111')],[ger('a'),ger('b')]);
  assert.deepEqual(chamadas,[[1,2]]);
});
test('sem novidade não avisa; só o que chegou depois é avisado',()=>{
  const {A,chamadas}=criar();
  A.verificar([tel('1','65999111111')],[ger('a')]);chamadas.length=0;
  A.verificar([tel('1','65999111111')],[ger('a')]);assert.deepEqual(chamadas,[]);
  A.verificar([tel('1','65999111111'),tel('2','65999222222')],[ger('a'),ger('c')]);
  assert.deepEqual(chamadas,[[1,1]]);
  A.verificar([tel('1','65999111111'),tel('2','65999222222')],[ger('a'),ger('c')]);assert.equal(chamadas.length,1);
});
test('nada aberto não mostra popup; pedido resolvido some sem avisar',()=>{
  const {A,chamadas}=criar();A.verificar([],[]);assert.deepEqual(chamadas,[]);
  A.verificar([tel('1','65999111111')],[]);chamadas.length=0;A.verificar([],[]);assert.deepEqual(chamadas,[]);
});
test('sincronização sem a lista de gerentes não reavisa os já vistos',()=>{
  const {A,chamadas}=criar();A.verificar([],[ger('a')]);chamadas.length=0;
  A.verificar([],undefined);A.verificar([],[ger('a')]);assert.deepEqual(chamadas,[]);
});
test('mesmo telefone novo pedido em outra data conta como novo; reiniciar (sair) refaz o aviso inicial',()=>{
  const {A,chamadas}=criar();A.verificar([tel('1','65999111111','d1')],[]);chamadas.length=0;
  A.verificar([tel('1','65999111111','d1'),tel('1','65999111111','d2')],[]);assert.deepEqual(chamadas,[[1,0]]);
  A.fechar=()=>{};A.reiniciar();chamadas.length=0;A.verificar([tel('1','65999111111','d1')],[]);assert.deepEqual(chamadas,[[1,0]]);
});

test('links: a primeira leitura só serve de referência; depois avisa quem passou a ter link inativo',()=>{
  const {A,chamadas}=criar();
  A.verificarLinks(['101','102']);assert.deepEqual(chamadas,[]);
  A.verificarLinks(['101','102']);assert.deepEqual(chamadas,[]);
  A.verificarLinks(['101','102','103']);assert.deepEqual(chamadas,[[0,0,1]]);
  A.verificarLinks(['103']);assert.equal(chamadas.length,1); // regularizados não avisam
  A.fechar=()=>{};A.reiniciar();A.verificarLinks(['101']);assert.equal(chamadas.length,1);
});

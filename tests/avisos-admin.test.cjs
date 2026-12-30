const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const fonte=fs.readFileSync(path.join(__dirname,'..','view/avisos-admin.js'),'utf8');
function criar(){
  const chamadas=[];
  const A=new Function('document','AdminPresenter','GerentesSolicitacoesPresenter',fonte+';return AvisosAdmin;')({getElementById:()=>null},{},{});
  A.mostrar=(s,l)=>chamadas.push(l===undefined?[s]:[s,l]);
  return {A,chamadas};
}
const sol=id=>({id});
test('primeira consulta da sessão avisa o que já está aberto',()=>{
  const {A,chamadas}=criar();A.verificar([sol('a'),sol('b')]);
  assert.deepEqual(chamadas,[[2]]);
});
test('sem novidade não avisa; só o que chegou depois é avisado',()=>{
  const {A,chamadas}=criar();
  A.verificar([sol('a')]);chamadas.length=0;
  A.verificar([sol('a')]);assert.deepEqual(chamadas,[]);
  A.verificar([sol('a'),sol('c')]);assert.deepEqual(chamadas,[[1]]);
  A.verificar([sol('a'),sol('c')]);assert.equal(chamadas.length,1);
});
test('nada aberto não mostra popup; pedido resolvido some sem avisar',()=>{
  const {A,chamadas}=criar();A.verificar([]);assert.deepEqual(chamadas,[]);
  A.verificar([sol('a')]);chamadas.length=0;A.verificar([]);assert.deepEqual(chamadas,[]);
});
test('sincronização sem a lista não reavisa os já vistos; reiniciar (sair) refaz o aviso inicial',()=>{
  const {A,chamadas}=criar();A.verificar([sol('a')]);chamadas.length=0;
  A.verificar(undefined);A.verificar([sol('a')]);assert.deepEqual(chamadas,[]);
  A.fechar=()=>{};A.reiniciar();A.verificar([sol('a')]);assert.deepEqual(chamadas,[[1]]);
});

test('links: a primeira leitura só serve de referência; depois avisa quem passou a ter link inativo',()=>{
  const {A,chamadas}=criar();
  A.verificarLinks(['101','102']);assert.deepEqual(chamadas,[]);
  A.verificarLinks(['101','102']);assert.deepEqual(chamadas,[]);
  A.verificarLinks(['101','102','103']);assert.deepEqual(chamadas,[[0,1]]);
  A.verificarLinks(['103']);assert.equal(chamadas.length,1); // regularizados não avisam
  A.fechar=()=>{};A.reiniciar();A.verificarLinks(['101']);assert.equal(chamadas.length,1);
});

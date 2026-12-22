const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Telefones=require('../shared/telefones.js');
const ctx=vm.createContext({Telefones});
vm.runInContext(fs.readFileSync('model/whatsapp.js','utf8')+';this.M=GrupoWhatsAppModel;',ctx);
const M=ctx.M;
test('texto colado: só números; nome é descartado; repetidos e inválidos',()=>{
  const r=M.analisarTexto('65991112233\nBia (200);(65) 99222-3344\n65991112233\n');
  assert.equal(r.registros.map(x=>x.telefone).join(),['65991112233','65992223344'].join());
  assert.equal(r.duplicados,1);assert.ok(!JSON.stringify(r.registros).includes('Bia'));
  assert.equal(M.analisarTexto('abc').erros.length,1);
});
test('planilha: lê só a coluna do telefone',()=>{
  const XLSX={utils:{sheet_to_json:()=>[['displayName','mobile','email'],['Ana Secreta','+55 65 99111-2233','a@x'],['Beto','','b@x'],['Cia','65992223344','']]}};
  const c=vm.createContext({Telefones,XLSX});vm.runInContext(fs.readFileSync('model/whatsapp.js','utf8')+';this.M=GrupoWhatsAppModel;',c);
  const r=c.M.analisarWorkbook({SheetNames:['a'],Sheets:{a:{}}});
  assert.equal(r.registros.map(x=>x.telefone).join(),['65991112233','65992223344'].join());
  assert.equal(r.ignorados,1);assert.ok(!JSON.stringify(r).includes('Ana'));
  assert.throws(()=>c.M.analisarWorkbook({SheetNames:[],Sheets:{}}));
});
test('associação por telefone: vendedor ativo, gerente, inativo e sem associação',()=>{
  const vendedores=[
    {matricula:'100',nome:'Ana',ativo:true,numero:'65991112233'},
    {matricula:'101',nome:'Bia',ativo:true,numero:'',telefonesExtras:{profissional:'65992223344'}},
    {matricula:'102',nome:'Caio',ativo:false,numero:'65993334455'},
    {matricula:'103',nome:'Duda',ativo:true,numero:'65995556677'}];
  const gerentes=[{matricula:'900',nome:'Gil',telefone:'(65) 9 9444-5566',ativo:true}];
  const grupo=['65991112233','65992223344','65993334455','65994445566','65998887766'].map(telefone=>({telefone}));
  const a=M.associar(grupo,vendedores,gerentes);
  assert.deepEqual([a.total,a.vendedor,a.gerente,a.inativo,a.sem],[5,2,1,1,1]);
  assert.equal(a.lista.find(x=>x.telefone==='65993334455').pessoa.nome,'Caio');
  assert.equal(a.lista.find(x=>x.telefone==='65998887766').situacao,'sem');
  // O mesmo número em vendedor ativo e em inativo conta como vendedor, uma vez só.
  const b=M.associar([{telefone:'65991112233'}],[...vendedores,{matricula:'104',ativo:false,numero:'65991112233'}],[]);
  assert.deepEqual([b.total,b.vendedor,b.inativo],[1,1,0]);
});

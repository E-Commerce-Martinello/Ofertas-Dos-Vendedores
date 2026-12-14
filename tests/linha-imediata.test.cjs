const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function carregar(){
  const avisos=[],c=vm.createContext({CONFIG:{},Telefones:require('../shared/telefones.js'),FiliaisUI:{nome:f=>'Filial '+f},UI:{ok:m=>avisos.push(m)},console});
  vm.runInContext(fs.readFileSync('presenter/vendors-presenter.js','utf8')+';this.P=VendedoresPresenter;',c);
  const P=c.P;P.filtrar=()=>{};
  P.registros=[{matricula:'100',nome:'A',filial:'1',ativo:true,numero:'65981234670',statusTelefone:'VALIDADO',telefonesExtras:null},
    {matricula:'200',nome:'B',filial:'1',ativo:true,numero:'',telefonesExtras:null}];
  const base={matricula:'100',nome:'Novo',filial:'02',ativo:true,observacoes:'',telefonePessoal:'',confirmarPessoal:false,telefoneProfissional:'65981234670',confirmarProfissional:true};
  return {P,base,avisos};
}
test('linha recebe o dado salvo na hora e só o cadastro salvo fica em conferência',()=>{
  const {P,base,avisos}=carregar(),antes=P.registros;P._aplicarSalvo(base);
  assert.notEqual(P.registros,antes);assert.equal(P.registros[0].nome,'Novo');assert.equal(P.registros[0].filial,'2');
  assert.equal(P._emConferencia('100'),true);assert.equal(P._emConferencia('200'),false);assert.equal(avisos.length,1);
});
test('telefone trocado limpa o histórico e segura a edição de todos; novo cadastro entra na lista',()=>{
  const {P,base}=carregar();P._aplicarSalvo({...base,telefoneProfissional:'65991112233'});
  assert.equal(P.registros[0].numero,'');assert.equal(P._emConferencia('200'),true);
  P._aplicarSalvo({...base,matricula:'300'});assert.equal(P.registros.length,3);
});

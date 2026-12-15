const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const ler=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
const G=new Function(ler('shared/telefones.js')+';'+ler('shared/gerentes-colar.js')+';return GerentesColar;')();
const filiais={'1':'Matriz','2':'Filial 2','12':'Filial 12'};
const cab='Cadastro\tNome\tCargo\tContato\tEmail\tCódigo\n';
test('linha de exemplo da planilha com cabeçalho',()=>{
  const {linhas,cabecalho}=G.analisar(cab+'1643\tGeorge Andre Felicio Franzin\tGerente de Loja Jr\t(65) 99942-8438\tlucas1@martinello.com.br\tF01',filiais);
  assert.equal(cabecalho,true);assert.equal(linhas.length,1);
  const r=linhas[0];assert.equal(r.matricula,'1643');assert.equal(r.nome,'George Andre Felicio Franzin');
  assert.equal(r.filial,'1');assert.equal(r.telefone,'65999428438');assert.equal(r.situacao,'novo');assert.equal(r.erro,'');
});
test('sem cabeçalho usa a ordem Cadastro, Nome, Cargo, Contato, Email, Código',()=>{
  const {linhas,cabecalho}=G.analisar('1643\tAna Souza\tGerente\t(65) 99942-8438\ta@b.com\tF12',filiais);
  assert.equal(cabecalho,false);assert.equal(linhas[0].filial,'12');assert.equal(linhas[0].matricula,'1643');
});
test('colunas em outra ordem são achadas pelo nome do cabeçalho',()=>{
  const {linhas}=G.analisar('Código\tNome\tCadastro\nF02\tBia Lima\t555',filiais);
  assert.equal(linhas[0].matricula,'555');assert.equal(linhas[0].filial,'2');
});
test('erros: matrícula, nome, filial inexistente, repetida',()=>{
  const {linhas}=G.analisar(cab+'12\tAna\t\t\t\tF01\n1000\tA\t\t\t\tF01\n1001\tBia Lima\t\t\t\tF99\n1002\tCarla Dias\t\t\t\tF01\n1002\tCarla Dias\t\t\t\tF01\n1003\tDaniel Rocha\t\t\t\t',filiais);
  assert.deepEqual(linhas.map(l=>l.situacao),['erro','erro','erro','novo','erro','erro']);
  assert.match(linhas[2].erro,/não encontrada/);assert.match(linhas[4].erro,/repetida/);
});
test('telefone inválido vira aviso e o cadastro segue sem telefone; vazio é permitido',()=>{
  const {linhas}=G.analisar(cab+'1700\tEli Costa\t\t123\t\tF01\n1701\tFlávia Reis\t\t\t\tF01',filiais);
  assert.equal(linhas[0].situacao,'novo');assert.equal(linhas[0].telefone,'');assert.equal(linhas[0].avisos.length,1);
  assert.equal(linhas[1].avisos.length,0);
});
test('gerente já cadastrado: atualiza, mantém ativo/revisão e não apaga telefone antigo; igual é ignorado',()=>{
  const ex={'1643':{nome:'George Franzin',filial:'1',telefone:'65999428438',ativo:false,revision:'R1'},'1700':{nome:'Eli Costa',filial:'1',telefone:'',ativo:true,revision:'R2'}};
  const {linhas}=G.analisar(cab+'1643\tGeorge Andre Felicio Franzin\t\t\t\tF01\n1700\tEli Costa\t\t\t\tF01',filiais,ex);
  assert.equal(linhas[0].situacao,'atualizar');assert.equal(linhas[0].ativo,false);assert.equal(linhas[0].revision,'R1');assert.equal(linhas[0].telefone,'65999428438');
  assert.equal(linhas[1].situacao,'igual');
});
test('aceita aspas, CRLF e linhas vazias',()=>{
  const {linhas}=G.analisar('Cadastro\tNome\tCódigo\r\n"1800"\t"Gil Prado"\tF01\r\n\r\n',filiais);
  assert.equal(linhas.length,1);assert.equal(linhas[0].nome,'Gil Prado');
});

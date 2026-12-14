const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('exportação monta uma aba por assunto',()=>{
  const c=vm.createContext({});
  vm.runInContext(fs.readFileSync('presenter/seguranca-presenter.js','utf8')+';this.S=SegurancaPresenter',c);
  const abas=c.S._abas({base:{eventos:{d1:{a:{tipo:'inicio_compartilhamento',iniciadoEm:1,matricula:'100'}}},grupo:'[["65","A"]]',config:{gerentes:'[["900"]]'},solicitacoes:{x:'["id1"]'}},
    cadastroAdmin:{json:JSON.stringify({linhas:[['matricula'],['100']],extras:[['100','65']]})}});
  assert.equal(Object.keys(abas).length,8);
  assert.equal(abas['Vendedores'].length,2);assert.equal(abas['Visitas e envios'][1][2],'100');assert.equal(abas['Solicitacoes gerentes'][1][0],'id1');
  assert.ok(Object.keys(abas).every(n=>n.length<=31));
});

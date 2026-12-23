const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
test('login do gerente: campo aceita só números e tira zero à esquerda, como o portal do vendedor',()=>{
  const fonte=fs.readFileSync('presenter/gerentes-presenter.js','utf8');
  const m=fonte.match(/gerenteMatricula'\)\.addEventListener\('input',e=>\{(.*?)\}\);/);
  assert.ok(m,'tratamento do campo não encontrado');
  const tratar=new Function('e',m[1]);
  for(const [digitado,esperado] of [['0123','123'],['00456','456'],['12a3','123'],[' 0 789 ','789'],['123456789','12345678']]){
    const e={target:{value:digitado}};tratar(e);assert.equal(e.target.value,esperado);
  }
  assert.match(fonte,/gerenteMatricula'\)\.value\.replace\(\/\\D\/g,''\)\.replace\(\/\^0\+\/,''\)/);
});

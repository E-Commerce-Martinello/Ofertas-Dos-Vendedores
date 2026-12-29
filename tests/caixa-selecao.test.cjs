const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const fonte=fs.readFileSync('view/admin-components.js','utf8');
test('caixa de seleção: botão sem cursor de texto, digitar leva à opção e teclado só abre ao pedir',()=>{
  assert.doesNotMatch(fonte,/readOnly=true/);
  assert.match(fonte,/createElement\('button'\)[\s\S]*admin-combo-campo/);
  assert.match(fonte,/startsWith\(t\)/);
  assert.match(fonte,/tecla\.hidden=!toque/);
  assert.match(fonte,/digitar\.hidden=true/);
});

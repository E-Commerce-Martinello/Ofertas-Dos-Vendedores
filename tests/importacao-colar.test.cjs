const test=require('node:test'),assert=require('node:assert'),fs=require('fs'),path=require('path');
const src=fs.readFileSync(path.join(__dirname,'..','presenter','ofertas-import-presenter.js'),'utf8')+';module.exports=OfertasImportPresenter;';
const m={exports:{}};new Function('module','exports','document','AdminPresenter',src)(m,m.exports,{getElementById:()=>null},{});
const O=m.exports;
test('texto colado do Google Sheets (tabulação, aspas e quebra de linha na célula)',()=>{
  const r=O._csv('titulo\turl\ttexto\n"Fogão"\thttps://www.martinello.com.br/fogao-123456\t"A ""b""\nC"');
  assert.equal(r.length,2);assert.equal(r[1][2],'A "b"\nC');
});
test('CSV com vírgula ou ponto e vírgula continua funcionando',()=>{
  assert.deepEqual(O._csv('a,b\n1,2'),[['a','b'],['1','2']]);
  assert.deepEqual(O._csv('a;b\n1;2'),[['a','b'],['1','2']]);
});

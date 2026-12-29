const test=require('node:test'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
test('?v= das páginas bate com o conteúdo dos arquivos (senão o navegador serve JS velho)',()=>{
  const r=spawnSync(process.execPath,['scripts/versionar.cjs','--conferir'],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr);
});

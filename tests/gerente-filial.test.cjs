const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('modal da filial lista gerentes com WhatsApp e ligar; combos sem campo de digitação',async()=>{
  const fonte=fs.readFileSync('presenter/vendors-presenter.js','utf8');
  const ini=fonte.indexOf('async abrirGerenteFilial'),fim=fonte.indexOf('agendarBuscaLinks() {');
  const el={},get=id=>el[id]??={style:{},textContent:'',innerHTML:'',replaceChildren(){this.innerHTML='';}};
  const V=new Function('document','FiliaisUI','CadastroGerentesPresenter','GoogleSheetsService','Telefones',
    `return {_escapar:s=>String(s),${fonte.slice(ini,fim)}}`)(
    {getElementById:get},{nome:f=>f+' • Sorriso'},{gerentes:[]},
    {_post:async()=>({resultado:{gerentes:[{matricula:'9',nome:'Ana',filial:'12',telefone:'65992223344',ativo:true},{matricula:'8',nome:'Outro',filial:'13',telefone:'',ativo:true}]}})},
    {numero:v=>String(v).replace(/\D/g,''),formato:v=>v});
  await V.abrirGerenteFilial('12');
  assert.equal(el.modalGerenteFilial.style.display,'flex');
  assert.match(el.gerenteFilialLista.innerHTML,/wa\.me\/5565992223344/);
  assert.match(el.gerenteFilialLista.innerHTML,/tel:\+5565992223344/);
  assert.doesNotMatch(el.gerenteFilialLista.innerHTML,/Outro/);
  await V.abrirGerenteFilial('99');
  assert.match(el.gerenteFilialStatus.textContent,/Nenhum gerente/);
  V.fecharGerenteFilial();assert.equal(el.modalGerenteFilial.style.display,'none');
  assert.doesNotMatch(fs.readFileSync('view/admin-components.js','utf8'),/admin-combo-busca/);
});

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('modal da filial lista gerentes (matrícula, grupo, portal) e os vendedores com cadastro, telefone e grupo',async()=>{
  const fonte=fs.readFileSync('presenter/vendors-presenter.js','utf8');
  const ini=fonte.indexOf('_urlPortalGerente('),fim=fonte.indexOf('agendarBuscaLinks() {');
  const el={},get=id=>el[id]??={style:{},textContent:'',innerHTML:'',replaceChildren(){this.innerHTML='';}};
  const vend=(m,nome,filial,extra={})=>({matricula:m,nome,filial,ativo:true,...extra});
  const registros=[vend('101','Bia','12',{c:'ok'}),vend('102','Caio','12',{c:'sem'}),vend('103','Duda','13'),vend('104','Eva','12',{ativo:false})];
  const V=new Function('document','FiliaisUI','CadastroGerentesPresenter','GoogleSheetsService','Telefones','REGISTROS',
    `return {registros:REGISTROS,grupoCarregado:true,grupoTelefones:new Set(['65992223344']),_escapar:s=>String(s),_matricula:m=>String(m),
      _categoriaLink:v=>v.c==='ok'?'redirecionamento':v.c==='sem'?'inativo':'sem-link',
      _fonesValidados:v=>v.c==='ok'?[{}]:[],
      _situacaoGrupo:v=>v.c==='ok'?{codigo:'grupo',texto:'No grupo',classe:'in'}:v.c==='sem'?{codigo:'fora',texto:'Fora do grupo',classe:'out'}:{codigo:'pendente',texto:'Telefones pendentes',classe:'review'},
      ${fonte.slice(ini,fim)}}`)(
    {getElementById:get},{nome:f=>f+' • Sorriso'},{gerentes:[]},
    {_post:async()=>({resultado:{gerentes:[{matricula:'9',nome:'Ana',filial:'12',telefone:'65992223344',ativo:true},
      {matricula:'7',nome:'Beto',filial:'12',telefone:'65991110000',ativo:true},{matricula:'8',nome:'Outro',filial:'13',telefone:'',ativo:true}]}})},
    {numero:v=>String(v).replace(/\D/g,''),formato:v=>v,campos:v=>v.c==='sem'?[{numero:'65991112222'}]:[]},registros);
  await V.abrirGerenteFilial('12');
  const h=el.gerenteFilialLista.innerHTML;
  assert.equal(el.modalGerenteFilial.style.display,'flex');
  assert.match(h,/wa\.me\/5565992223344/);assert.match(h,/tel:\+5565992223344/);
  assert.match(h,/Matrícula 9/);assert.match(h,/href="gerentes\.html\?matricula=9"[^>]*>PORTAL DO GERENTE/);
  assert.match(h,/vendor-badge success">No grupo/,'Ana está no grupo');assert.match(h,/vendor-badge out">Fora do grupo/,'Beto está fora');
  assert.doesNotMatch(h,/Outro/);
  assert.match(h,/2 ativos · 1 sem cadastro · 1 sem telefone validado · 1 fora do grupo/);
  assert.ok(h.indexOf('Caio')<h.indexOf('Bia'),'quem tem pendência vem primeiro');
  assert.match(h,/Cadastro: Sem cadastro/);assert.match(h,/Telefone: Pendente de validação/);assert.match(h,/Grupo: Fora do grupo/);
  assert.doesNotMatch(h,/Eva|Duda/,'só vendedores ativos desta filial');
  await V.abrirGerenteFilial('99');
  assert.match(el.gerenteFilialStatus.textContent,/Nenhum gerente/);
  V.fecharGerenteFilial();assert.equal(el.modalGerenteFilial.style.display,'none');
  assert.doesNotMatch(fs.readFileSync('view/admin-components.js','utf8'),/admin-combo-busca/);
});

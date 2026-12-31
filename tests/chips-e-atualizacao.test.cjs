const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
// --- ordenação dos cartões de filial em Links
test('Links por filial: ordenação por número (↑ ↓), fora do grupo, sem cadastro e telefone pendente',()=>{
  const fonte=fs.readFileSync('presenter/vendors-presenter.js','utf8');
  const ini=fonte.indexOf('_resumoFiliaisLinks('),fim=fonte.indexOf('renderizarPainelLinks() {');
  const corpo=fonte.slice(ini,fim).trim().replace(/,\s*$/,'');
  const V=new Function('REG',`return {registros:REG,
    _fonesValidados:v=>v.tel?[{}]:[],_situacaoGrupo:v=>({codigo:v.g}),_categoriaLink:v=>v.c,${corpo}};`)([
    {ativo:true,filial:'2',g:'fora',c:'inativo',tel:false},{ativo:true,filial:'2',g:'fora',c:'inativo',tel:false},
    {ativo:true,filial:'10',g:'grupo',c:'redirecionamento',tel:true},{ativo:true,filial:'5',g:'fora',c:'inativo',tel:true},
    {ativo:true,filial:'7',g:'grupo',c:'redirecionamento',tel:false},{ativo:false,filial:'99',g:'fora',c:'inativo',tel:false}]);
  const ordem=o=>V._resumoFiliaisLinks('',o).map(x=>x.filial).join();
  assert.equal(ordem('numero'),'2,5,7,10');assert.equal(ordem('numero-desc'),'10,7,5,2');
  assert.equal(ordem('fora-grupo'),'2,5,7,10');assert.equal(ordem('mais-sem'),'2,5,7,10');
  assert.equal(ordem('fone-pendente'),'2,7,5,10');assert.equal(ordem('menos-sem'),'7,10,5,2');
  const html=fs.readFileSync('admin.html','utf8');
  for(const v of ['numero','numero-desc','fora-grupo','mais-sem','menos-sem','fone-pendente'])assert.match(html,new RegExp('<option value="'+v+'">'));
});
// --- chips que substituem selects pequenos
function ambienteChips(){
  const mk=(tag)=>({tag,children:[],dataset:{},attrs:{},classList:{_s:new Set(),contains(c){return this._s.has(c);},toggle(c,on){on?this._s.add(c):this._s.delete(c);},add(c){this._s.add(c);}},listeners:{},
    setAttribute(k,v){this.attrs[k]=v;},appendChild(n){this.children.push(n);},addEventListener(e,f){this.listeners[e]=f;},remove(){this.removido=true;},querySelectorAll(){return this.children;},before(){},get className(){return this._c||'';},set className(v){this._c=v;}});
  const select=mk('select');let valor='a';
  select.id='filtro';select.options=[{value:'a',textContent:'Um'},{value:'b',textContent:'Dois'}];select.getAttribute=()=>null;
  select.dispatchEvent=e=>{select.disparado=(select.disparado||0)+1;};select.before=g=>{select.grupo=g;};
  const proto=function(){};Object.defineProperty(proto.prototype,'value',{get(){return valor;},set(v){valor=v;},configurable:true});
  Object.setPrototypeOf(select,proto.prototype);
  const fonte=fs.readFileSync('view/admin-components.js','utf8');
  const ini=fonte.indexOf('chipsGrupos:new Map(),'),fim=fonte.indexOf('  init(){',ini);
  const A=new Function('document','HTMLSelectElement','Event',`return {${fonte.slice(ini,fim).trim().replace(/,\s*$/,'')}};`)(
    {createElement:mk,querySelector:()=>null,querySelectorAll:()=>[]},{prototype:proto.prototype},function Event(){});
  return {select,A,valor:()=>valor};
}
test('chips: refletem o select, clicar muda o valor e dispara o change, valor gravado por código também atualiza',()=>{
  const {select,A}=ambienteChips();A.chips(select);
  assert.equal(select.hidden,true);const [a,b]=select.grupo.children[0].children;
  assert.equal(a.attrs['aria-pressed'],'true');assert.equal(b.attrs['aria-pressed'],'false');
  b.listeners.click();assert.equal(select.value,'b');assert.equal(select.disparado,1);assert.equal(b.attrs['aria-pressed'],'true');
  select.value='a';assert.equal(a.attrs['aria-pressed'],'true');assert.equal(b.attrs['aria-pressed'],'false');
  b.listeners.click();a.listeners.click();assert.equal(select.disparado,3);
  a.listeners.click();assert.equal(select.disparado,3,'sem data-neutro, tocar no ativo não repete nem limpa');
});
test('chips com data-neutro: o valor neutro não vira chip, tocar no ativo limpa e o Limpar volta ao padrão',()=>{
  const {select,A}=ambienteChips();select.dataset.neutro='a';select.dataset.padrao='a';A.chips(select);
  const [faixa,limpar]=select.grupo.children;assert.equal(faixa.children.length,1,'só a opção b vira chip');
  assert.equal(limpar.hidden,true);const [b]=faixa.children;
  b.listeners.click();assert.equal(select.value,'b');assert.equal(limpar.hidden,false);
  b.listeners.click();assert.equal(select.value,'a','tocar no chip ativo volta ao neutro');assert.equal(limpar.hidden,true);
  b.listeners.click();limpar.listeners.click();assert.equal(select.value,'a');assert.equal(limpar.hidden,true);
});
test('chips com padrão diferente do neutro: Limpar aparece fora do padrão',()=>{
  const {select,A}=ambienteChips();select.dataset.neutro='a';select.dataset.padrao='b';select.value='b';A.chips(select);
  const [faixa,limpar]=select.grupo.children;assert.equal(limpar.hidden,true,'no padrão não mostra Limpar');
  faixa.children[0].listeners.click();assert.equal(select.value,'a');assert.equal(limpar.hidden,false);
  limpar.listeners.click();assert.equal(select.value,'b');
});
test('filtros conectados: chipsDisponiveis esconde opções sem registro, mas a escolhida nunca some',()=>{
  const {select,A}=ambienteChips();select.dataset.neutro='';A.chips(select);
  const [,b]=select.grupo.children[0].children;
  A.chipsDisponiveis('filtro',new Set([]));assert.equal(b.hidden,true);
  select.value='b';assert.equal(b.hidden,false,'a opção escolhida continua visível');
  select.value='a';A.chipsDisponiveis('filtro',new Set(['b']));assert.equal(b.hidden,false);
  A.chipsDisponiveis('filtro',null);assert.equal(b.hidden,false);
});
test('os filtros pequenos do admin viram chips; filial de Vendedores é chip com rolagem e as outras continuam lista',()=>{
  const js=fs.readFileSync('view/admin-components.js','utf8');
  const lista=js.match(/for\(const id of \[('dashVendFilial'[^\]]*)\]\)/)[1];
  for(const id of ['dashVendOrdem','linksOrdemFiliais','filtroLinkGeral','filtroEmpresaVendedor','filtroStatusVendedor','filtroGrupoVendedor','whatsappFiltro','solicitacoesGerentesFiltro','solicitacoesGerentesOrigem'])assert.match(lista,new RegExp(id));
  assert.match(lista,/filtroFilialVendedor/);assert.doesNotMatch(lista,/Campanha|Oferta'|contatosFilial|editarFilial/);for(const id of ['dashVendFilial','filtroFilialLinks','linksDashboardFilial'])assert.match(lista,new RegExp(id));
  const html=fs.readFileSync('admin.html','utf8');
  for(const id of lista.replace(/'/g,'').split(','))assert.match(html,new RegExp('<select id="'+id+'"'),id);
});
// --- selo de grupo ao lado de ATIVO na aba Gerentes
test('aba Gerentes (admin): gerente ativo mostra se está no grupo ao lado do ATIVO; inativo não',()=>{
  const fonte=fs.readFileSync('presenter/gerentes-cadastro-presenter.js','utf8');
  assert.match(fonte,/linha\.appendChild\(status\)/);assert.match(fonte,/if\(g\.ativo&&typeof VendedoresPresenter/);
  assert.match(fonte,/_seloGerenteGrupo\(g\)/);
  assert.match(fs.readFileSync('presenter/vendors-presenter.js','utf8'),/CadastroGerentesPresenter\.renderizar\(\)/);
});
// --- atualização automática
function paginaAtualizacao(pagina,globais={},ocioso=true){
  const chamadas={replace:[],timers:[]};
  const doc={querySelectorAll:()=>[],querySelector:()=>null,getElementById:id=>globais.dom?.[id]||null,addEventListener(){},hidden:false,body:{}};
  const ctx={document:doc,location:{pathname:'/'+pagina,href:'https://x.test/'+pagina,replace:u=>chamadas.replace.push(u)},history:{state:null,replaceState(){}},
    sessionStorage:{setItem(){},getItem:()=>null,removeItem(){}},URL,Date:class extends Date{static now(){return ctx.agora;}},setTimeout:(f)=>{chamadas.timers.push(f);return 1;},setInterval(){},
    fetch:async()=>({ok:true,text:async()=>''}),DOMParser:class{parseFromString(){return {querySelectorAll:()=>[],querySelector:()=>null};}},console,window:{},agora:Date.now(),...globais.vars};
  ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync('shared/auto-update.js','utf8'),ctx);
  if(ocioso)ctx.agora+=60000;
  return {ctx,chamadas};
}
function tenta(p){ // simula "versão nova": o código pede para recarregar quando for seguro
  p.ctx.MartinelloAtualizacao.atualizar();return p.chamadas.replace.at(-1);
}
test('atualização: sem aviso na tela e a página recarrega sozinha',()=>{
  const fonte=fs.readFileSync('shared/auto-update.js','utf8');
  assert.doesNotMatch(fonte,/martAtualizacaoAviso|ATUALIZAR PORTAL|function banner/);
  assert.match(fonte,/function aguardarMomento/);
});
test('atualização do portal do gerente volta já logado (matrícula no endereço)',()=>{
  const p=paginaAtualizacao('gerentes.html',{vars:{GerentesPresenter:{matricula:'12345'}}});
  assert.match(tenta(p),/matricula=12345/);assert.match(tenta(p),/portal_atualizado=/);
  const deslogado=paginaAtualizacao('gerentes.html');assert.doesNotMatch(tenta(deslogado),/matricula=/);
});
test('atualização do admin espera: alterações não salvas, janela aberta, operação em andamento ou uso recente',()=>{
  const fonte=fs.readFileSync('shared/auto-update.js','utf8');
  for(const trecho of ['EdicaoSegura.alterados.size','AdminComponents.modalAtual','VendedoresPresenter.verificandoLinks','CadastroGerentesPresenter.importando','OfertasImportPresenter.importando','paradoHa(30000)'])assert.ok(fonte.includes(trecho),trecho);
});
test('cartão da filial: linha de cadastro + barra (verde, vermelho) e linha de grupo/telefone + barra (verde, amarelo, vermelho), sem "pendentes"',()=>{
  const f=fs.readFileSync('presenter/vendors-presenter.js','utf8');
  const c=f.slice(f.indexOf('class="links-ranking-item links-ranking-card"'),f.indexOf("}).join('')",f.indexOf('class="links-ranking-item links-ranking-card"')));
  assert.doesNotMatch(c,/pendentes<\/span>\s*\n?\s*\$\{this\.grupoCarregado/);assert.doesNotMatch(c,/item\.pendentes/);
  const pos=t=>c.indexOf(t);
  assert.ok(pos('sem cadastro</span>')<pos('cadastrados</span>')&&pos('cadastrados</span>')<pos('class="links-bar"'));
  assert.ok(pos('class="links-bar"')<pos('fora do grupo')&&pos('fora do grupo')<c.lastIndexOf('<div class="links-bar"'));
  const barra2=c.slice(c.lastIndexOf('<div class="links-bar"'));
  assert.ok(barra2.indexOf('class="ok"')<barra2.indexOf('class="fone"')&&barra2.indexOf('class="fone"')<barra2.indexOf('class="off"'));
  assert.doesNotMatch(fs.readFileSync('admin.html','utf8'),/links-bar-fone/);
});
test('chips seguem o padrão: bloco com rótulo, linha inteira nas grades de filtro, CSS só no padrao.css e rótulos nos selects',()=>{
  const css=fs.readFileSync('view/padrao.css','utf8'),html=fs.readFileSync('admin.html','utf8'),js=fs.readFileSync('view/admin-components.js','utf8');
  assert.match(css,/\.chips-filtro\{display:flex;flex-wrap:wrap/);assert.match(css,/\.chips-rotulo\{/);
  assert.match(css,/vendor-filters:not\(\[style\]\)>\.chips-filtro[^{]*\{grid-column:1\/-1!important/);
  assert.doesNotMatch(html,/\.chip-filtro *\{|\.chips-filtro *\{/,'o CSS dos chips vive só em view/padrao.css');
  const ids=js.match(/for\(const id of \[('dashVendFilial'[^\]]*)\]\)/)[1].replace(/'/g,'').split(',');
  for(const id of ids)assert.match(html,new RegExp('<select id="'+id+'" data-rotulo="[^"]+"'),id);
  assert.match(js,/chips-rotulo/);assert.match(js,/label\[for=/);
  // a busca e a filial vêm antes dos blocos de chips em Vendedores
  assert.ok(html.indexOf('id="buscaVendedor"')<html.indexOf('id="filtroFilialVendedor"')&&html.indexOf('id="filtroFilialVendedor"')<html.indexOf('id="filtroEmpresaVendedor"'));
});

// --- filtros conectados e resumo na aba Vendedores
test('Vendedores: filtrar() calcula a disponibilidade de cada chip pelos outros filtros e escreve o resumo',()=>{
  const fonte=fs.readFileSync('presenter/vendors-presenter.js','utf8');
  const ini=fonte.indexOf('    filtrar(preservar=false) {'),fim=fonte.indexOf('    limparFiltros() {');
  const corpo=fonte.slice(ini,fim).trim().replace(/,\s*$/,'');
  const vals={buscaVendedor:'',filtroEmpresaVendedor:'ativos',filtroStatusVendedor:'todos',filtroFilialVendedor:'',filtroGrupoVendedor:''};
  const sels={};for(const id of Object.keys(vals))sels[id]={get value(){return vals[id];},dataset:{rotulo:id,neutro:id==='filtroEmpresaVendedor'?'todos':id==='filtroStatusVendedor'?'todos':''},selectedOptions:[{textContent:vals[id]}]};
  const resumo={textContent:''};const disp={};
  const doc={getElementById:id=>id==='resumoFiltrosVendedor'?resumo:sels[id]||null};
  const P=new Function('document','AdminComponents','Telefones',`const o={${corpo}};return o;`)(doc,{chipsDisponiveis:(id,s)=>{disp[id]=s;}},{campos:v=>v.tel?[{original:v.tel,numero:v.tel}]:[]});
  Object.assign(P,{_texto:x=>String(x??'').trim(),_digitos:x=>String(x).replace(/\D/g,''),_fonesValidados:v=>v.tel&&v.ok?[{numero:v.tel}]:[],
    _situacaoGrupo:v=>({codigo:v.g}),_renderizarResumo(){},_renderizarTabela(){},pagina:1,
    registros:[{nome:'A',matricula:'1',filial:'1',ativo:true,tel:'65',ok:true,g:'grupo'},{nome:'B',matricula:'2',filial:'2',ativo:true,tel:'',g:'fora'},{nome:'C',matricula:'3',filial:'2',ativo:false,tel:'66',ok:true,g:'inativo'}]});
  P.filtrar();
  assert.equal(P.filtrados.length,2);assert.equal(resumo.textContent.startsWith('2 de 3 vendedores'),true);
  assert.deepEqual([...disp.filtroEmpresaVendedor].sort(),['ativos','inativos'],'Cadastro ignora o próprio filtro');
  assert.deepEqual([...disp.filtroGrupoVendedor].sort(),['fora','grupo'],'Grupo só mostra o que existe entre os ativos');
  vals.filtroFilialVendedor='2';sels.filtroFilialVendedor.selectedOptions=[{textContent:'2'}];P.filtrar();
  assert.deepEqual(P.filtrados.map(v=>v.nome),['B']);
  assert.deepEqual([...disp.filtroGrupoVendedor],['fora']);
  assert.deepEqual([...disp.filtroFilialVendedor].sort(),['1','2'],'Filial ignora o próprio filtro');
  assert.match(resumo.textContent,/1 de 3 vendedores · .*filtroFilialVendedor: 2/);
  vals.filtroStatusVendedor='sem-telefone';P.filtrar();assert.deepEqual(P.filtrados.map(v=>v.nome),['B']);
  assert.ok(disp.filtroStatusVendedor.has('sem-telefone')&&disp.filtroStatusVendedor.has('pendente'));
});

test('verificação de links registra no console cada lote, as falhas com motivo e as matrículas sem resultado',()=>{
  const fonte=fs.readFileSync('presenter/vendors-presenter.js','utf8');
  const ini=fonte.indexOf('    _registrarNoConsole(lote, resultados) {'),fim=fonte.indexOf('\n    },',ini)+7;
  const saidas=[];const con={groupCollapsed:t=>saidas.push(['grupo',t]),table:l=>saidas.push(['tabela',l]),groupEnd(){},warn:(...a)=>saidas.push(['aviso',a.join(' ')]),error:(...a)=>saidas.push(['erro',a.join(' ')])};
  const P=new Function('console',`return {${fonte.slice(ini,fim).trim().replace(/,\s*$/,'')}};`)(con);
  P._registrarNoConsole([{matricula:'1'},{matricula:'2'},{matricula:'3'}],[{matricula:'1',status:'redirecionamento',httpCode:302},{matricula:'2',status:'erro',httpCode:'',motivo:'TimeoutError: timed out'}]);
  assert.equal(saidas[0][0],'grupo');assert.equal(saidas[1][1].length,2);
  assert.ok(saidas.some(s=>s[0]==='aviso'&&/matrícula 2: erro — TimeoutError/.test(s[1])));
  assert.ok(saidas.some(s=>s[0]==='aviso'&&/sem resultado para: 3/.test(s[1])));
  assert.equal(saidas.some(s=>/matrícula 1:/.test(s[1]||'')),false,'sucesso não gera aviso');
});

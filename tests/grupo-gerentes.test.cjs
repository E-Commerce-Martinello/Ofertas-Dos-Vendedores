const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const Telefones=require('../shared/telefones.js'),Derivados=require('../model/derivados.js');
const linha=(m,n,filial,numero='',status='PENDENTE')=>[m,n,filial,'',numero,'','OK','ATIVO','','','t0','',status];
function cenario(participantes){
  const linhas=[[],linha('100','Ana','7','65992223344','VALIDADO'),linha('101','Bia','7','65993334455','VALIDADO'),linha('102','Caio','7')];
  return {core:{linhas,filiais:[['7','x','Cuiabá']],links:[],grupo:{participantes,identificacoes:[]}},vendedores:{},pedidos:{},
    gerentes:JSON.stringify([['900','Ger','7','ATIVO','r','65991110000'],['901','Outra','7','ATIVO','r','65994445566'],['902','Sem fone','7','ATIVO','r','']])};
}
test('derivados: vendedor e gerente no grupo; sem lista do grupo nada é publicado como "fora"',()=>{
  const c=cenario([{telefone:'65992223344',nome:'Ana'},{telefone:'65991110000',nome:'Ger'}]);
  const s=Derivados.calcular(c,Telefones),lista=JSON.parse(s.filiais.f7).vendedores,por=m=>lista.find(v=>v.matricula===m);
  assert.equal(por('100').noGrupo,true);assert.equal(por('101').noGrupo,false,'validado, mas fora da lista');assert.equal(por('102').noGrupo,false,'sem telefone não está no grupo');
  assert.deepEqual(s.gerentesGrupo,{m900:true,m901:false,m902:false});
  const sem=Derivados.calcular(cenario([]),Telefones);
  assert.equal('noGrupo' in JSON.parse(sem.filiais.f7).vendedores[0],false);assert.deepEqual(sem.gerentesGrupo,{});
});
function ambiente(db){
  const c=vm.createContext({console:{warn(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,fetch:async(url,o={})=>{
    url=String(url);const ok=v=>({ok:true,status:200,json:async()=>structuredClone(v),text:async()=>JSON.stringify(v),headers:{get:()=>'e'}});
    if(url.includes('oauth2'))return ok({access_token:'t'});
    const caminho=new URL(url).pathname.slice(1).replace('.json','').split('/');let pai=db;for(const k of caminho.slice(0,-1))pai=pai[k]??={};
    const k=caminho.at(-1);if((o.method||'GET')==='PUT'){pai[k]=JSON.parse(o.body);return ok(null);}
    if(o.method==='PATCH'){pai[k]={...(pai[k]||{}),...JSON.parse(o.body)};return ok(null);}return ok(pai[k]??null);}});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  return {c,env:{FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})}};
}
test('painel do gerente informa se o gerente está no grupo (com o convite só para quem está fora) e o grupo de cada vendedor',async()=>{
  const db={base:{contagemDesde:'2000-01',contagem:{},config:{gerentes:JSON.stringify([['900','Ger','7','ATIVO','r',''],['901','Outra','7','ATIVO','r','']]),
    contatos:{linkGrupo:'https://chat.whatsapp.com/ABC123',mensagemConvite:'x'}},
    painelFiliais:{f7:JSON.stringify({localidade:'Cuiabá',vendedores:[{matricula:'100',nome:'Ana',ativo:true,noGrupo:true},{matricula:'101',nome:'Bia',ativo:true,noGrupo:false}]})},
    gerentesGrupo:{m900:false,m901:true}}};
  const {c,env}=ambiente(db),pedir=m=>vm.runInContext('painelContado',c)({matriculaGerente:m,mes:'todos'},env);
  const fora=await pedir('900');
  assert.equal(fora.gerente.noGrupo,false);assert.equal(fora.gerente.linkGrupo,'https://chat.whatsapp.com/ABC123');
  assert.equal(fora.vendedores.find(v=>v.matricula==='101').noGrupo,false);assert.equal(fora.vendedores.find(v=>v.matricula==='100').noGrupo,true);
  const dentro=await pedir('901');assert.equal(dentro.gerente.noGrupo,true);assert.equal('linkGrupo' in dentro.gerente,false);
  delete db.base.gerentesGrupo;
  assert.equal('noGrupo' in (await pedir('900')).gerente,false,'sem informação do grupo não há aviso');
});
test('publicarDerivados guarda os gerentes no grupo e recusa valor inválido',async()=>{
  const {c,env}=ambiente({base:{}});
  const publicar=vm.runInContext('publicarDerivados',c);
  const base={extras:[],status:{m100:{a:true,t:true}},filiais:{f7:'{}'}};
  await assert.rejects(publicar({...base,gerentesGrupo:{m900:'sim'}},'a@x',env),/inválido/);
  await assert.rejects(publicar({...base,gerentesGrupo:{x:true}},'a@x',env),/inválido/);
});
function portalGerente(dados){
  const els={},el=id=>els[id]??={id,hidden:false,textContent:'',innerHTML:'',value:'',children:[],
    replaceChildren(...n){this.children=n;this.innerHTML='';},appendChild(n){this.children.push(n);},querySelectorAll:()=>[],addEventListener(){}};
  const doc={getElementById:el,createElement:t=>({tag:t,className:'',children:[],attrs:{},setAttribute(k,v){this.attrs[k]=v;},appendChild(n){this.children.push(n);}})};
  const G=new Function('document','CONFIG','localStorage',fs.readFileSync('presenter/gerentes-presenter.js','utf8').replace(/document\.addEventListener\('DOMContentLoaded'.*$/m,'')+';return GerentesPresenter;')(doc,{environment:'OFICIAL'},{getItem:()=>null,setItem(){}});
  G.dados=dados;return {G,el};
}
test('portal do gerente: aviso fixo quando o gerente está fora do grupo, com o convite validado',()=>{
  const a=portalGerente({gerente:{noGrupo:false,linkGrupo:'https://chat.whatsapp.com/ABC123'},vendedores:[]});a.G.avisarGrupo();
  const area=a.el('gerenteAvisoGrupo');assert.equal(area.hidden,false);
  assert.match(area.children[0].textContent,/Seu número não está no grupo de ofertas/);
  assert.equal(area.children[1].href,'https://chat.whatsapp.com/ABC123');
  const b=portalGerente({gerente:{noGrupo:false,linkGrupo:'https://exemplo.com/x'},vendedores:[]});b.G.avisarGrupo();
  assert.equal(b.el('gerenteAvisoGrupo').children.length,1,'convite que não é do WhatsApp não vira botão');
  for(const g of [{noGrupo:true},{}]){const c=portalGerente({gerente:g,vendedores:[]});c.G.avisarGrupo();assert.equal(c.el('gerenteAvisoGrupo').hidden,true);}
});
test('portal do gerente: cada vendedor mostra o grupo e há resumo de quem está fora',()=>{
  const v=(m,ng)=>({matricula:m,nome:'V'+m,ativo:true,eCommerce:'LINK_VERIFICADO',statusTelefone:'VALIDADO',noGrupo:ng});
  const a=portalGerente({gerente:{},vendedores:[v('1',true),v('2',false),v('3',false)]});
  a.el('gerenteBusca').value='';a.G.renderizarListas();
  const h=a.el('gerenteListaCadastros').innerHTML;
  assert.equal((h.match(/badge bad">Fora do grupo/g)||[]).length,2);assert.equal((h.match(/badge good">No grupo/g)||[]).length,1);
  assert.equal(a.el('gerenteResumoGrupo').textContent,'2 de 3 vendedores estão fora do grupo de ofertas.');
  const b=portalGerente({gerente:{},vendedores:[{...v('1'),noGrupo:undefined}]});b.el('gerenteBusca').value='';b.G.renderizarListas();
  assert.doesNotMatch(b.el('gerenteListaCadastros').innerHTML,/grupo/i);assert.equal(b.el('gerenteResumoGrupo').hidden,true);
});
test('portal do gerente: a matrícula vinda do admin entra sozinha e sai do endereço',()=>{
  const fonte=fs.readFileSync('presenter/gerentes-presenter.js','utf8');
  assert.match(fonte,/new URLSearchParams\(location\.search\)\.get\('matricula'\)/);
  assert.match(fonte,/history\.replaceState\(null,'',location\.pathname\)/);
});

test('painel do gerente: convites = dias em que o vendedor fora do grupo foi abordado; o convite sai para o gerente mesmo no grupo',async()=>{
  const db={base:{contagemDesde:'2000-01',contagem:{},config:{gerentes:JSON.stringify([['900','Ger','7','ATIVO','r','']]),
    contatos:{linkGrupo:'https://chat.whatsapp.com/ABC123',mensagemConvite:'[NOME], entre: [LINK_GRUPO]'}},
    painelFiliais:{f7:JSON.stringify({localidade:'Cuiabá',vendedores:[{matricula:'100',nome:'Ana',ativo:true,noGrupo:true},
      {matricula:'101',nome:'Bia',ativo:true,noGrupo:false},{matricula:'102',nome:'Caio',ativo:true,noGrupo:false}]})},
    gerentesGrupo:{m900:true},contatos:{
      '101_a_20261227':{matricula:'101',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-27T15:00:00.000Z'},
      '101_b_20261227':{matricula:'101',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-27T18:00:00.000Z'}, // outra oferta no mesmo dia: o mesmo convite
      '101_a_20261228':{matricula:'101',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-28T15:00:00.000Z'},
      '101_a_20261229':{matricula:'101',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-29T15:00:00.000Z'},
      '100_a_20261229':{matricula:'100',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-29T15:00:00.000Z'},
      '102_a_20261229':{matricula:'102',status:'OUTRO',confirmadoEm:'2026-12-29T15:00:00.000Z'}}}};
  const {c,env}=ambiente(db),r=await vm.runInContext('painelContado',c)({matriculaGerente:'900',mes:'todos'},env);
  const v=m=>r.vendedores.find(x=>x.matricula===m);
  assert.deepEqual(JSON.parse(JSON.stringify(v('101').convites)),{n:3,ultimo:'2026-12-29T15:00:00.000Z'});
  assert.equal(v('102').convites.n,0);assert.equal('convites' in v('100'),false,'quem está no grupo não mostra convites');
  assert.equal(r.convite.link,'https://chat.whatsapp.com/ABC123');assert.equal(r.convite.mensagem,'[NOME], entre: [LINK_GRUPO]');
  assert.equal('linkGrupo' in r.gerente,false);
  delete db.base.painelFiliais.f7;db.base.painelFiliais.f7=JSON.stringify({localidade:'Cuiabá',vendedores:[{matricula:'100',nome:'Ana',ativo:true,noGrupo:true}]});
  assert.equal('convite' in (await vm.runInContext('painelContado',c)({matriculaGerente:'900',mes:'todos'},env)),false,'ninguém fora: sem convite');
});
test('portal do gerente: contagem de convites, botão de enviar convite e mensagem preenchida',async()=>{
  const v=(m,n,c)=>({matricula:m,nome:n,ativo:true,eCommerce:'LINK_VERIFICADO',statusTelefone:'VALIDADO',noGrupo:false,convites:c});
  const dados={gerente:{filial:'7'},convite:{link:'https://chat.whatsapp.com/ABC123',mensagem:'[NOME] ([RUBI]) entre: [LINK_GRUPO]'},
    vendedores:[v('1','Ana',{n:2,ultimo:'2026-12-29T15:00:00.000Z'}),v('2','Bia',{n:0,ultimo:''}),{...v('3','Caio'),noGrupo:true}]};
  const a=portalGerente(dados);a.el('gerenteBusca').value='';a.G.renderizarListas();
  const h=a.el('gerenteListaCadastros').innerHTML;
  assert.match(h,/badge warn">2 convites<\/span>/);assert.match(h,/Último em 29\/12\/2026\./);
  assert.match(h,/badge warn">Sem convite<\/span>/);assert.match(h,/Nenhum convite enviado ainda\./);
  assert.equal((h.match(/data-convite=/g)||[]).length,2,'só quem está fora do grupo ganha o botão');
  assert.match(a.G.mensagemConvite(dados.vendedores[0],dados.convite),/^Ana \(1\) entre: https:\/\/chat\.whatsapp\.com\/ABC123$/);
  assert.equal(a.G.resumoConvites({n:1,ultimo:''}).selo,'1 convite');
  // sem link de convite configurado não há botão
  const b=portalGerente({...dados,convite:undefined});b.el('gerenteBusca').value='';b.G.renderizarListas();
  assert.doesNotMatch(b.el('gerenteListaCadastros').innerHTML,/data-convite=/);
  // compartilhar abre a tela do celular; sem ela, copia
  let compartilhado=null;const nav=o=>Object.defineProperty(globalThis,'navigator',{value:o,configurable:true,writable:true});nav({share:async o=>{compartilhado=o.text;}});
  a.G.status=()=>{};await a.G.enviarConvite('1');assert.match(compartilhado,/^Ana \(1\) entre:/);
  let copiado=null;nav({clipboard:{writeText:async t=>{copiado=t;}}});await a.G.enviarConvite('2');assert.match(copiado,/^Bia \(2\)/);
});
test('listarContatosRecentes devolve os convites por vendedor e as entradas no grupo',async()=>{
  const db={base:{config:{abordagem:{dias:2}},entradasGrupo:{m100:{em:'2026-12-30T10:00:00.000Z',n:2}},
    contatos:{a:{matricula:'100',ofertaId:'o',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-28T15:00:00.000Z'},
      b:{matricula:'100',ofertaId:'p',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-29T15:00:00.000Z'}}}};
  const {c,env}=ambiente(db),r=await vm.runInContext('listarContatosRecentes',c)({},'a@x',env);
  assert.equal(r.convites.m100.n,2);assert.equal(r.convites.m100.ultimo,'2026-12-29T15:00:00.000Z');
  assert.equal(r.entradas.m100.n,2);assert.equal(r.contatos.length,2);
});
test('publicarDerivados registra quem entrou no grupo (estava fora, agora está dentro) com o número de convites',async()=>{
  const linha=m=>[m,'N','7','','','','OK','ATIVO'];
  const db={statusVendedor:{m100:{a:true,t:true,g:false},m101:{a:true,t:true,g:false},m102:{a:true,t:true},m103:{a:true,t:true,g:true}},
    cadastroAdmin:{json:JSON.stringify({linhas:[[],linha('100'),linha('101'),linha('102'),linha('103')],filiais:[],links:[]}),revision:'r'},
    base:{contatos:{
      '100_a_20261228':{matricula:'100',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-28T15:00:00.000Z'},
      '100_a_20261229':{matricula:'100',status:'MARCADO_PELO_OPERADOR',confirmadoEm:'2026-12-29T15:00:00.000Z'}}}};
  const {c,env}=ambiente(db);
  const status={m100:{a:true,t:true,g:true},m101:{a:true,t:true,g:false},m102:{a:true,t:true,g:true},m103:{a:true,t:true,g:true}};
  try{await vm.runInContext('publicarDerivados',c)({extras:[],status,filiais:{f7:'{}'}},'a@x',env);}catch(e){assert.fail(String(e.message));}
  assert.deepEqual(Object.keys(db.base.entradasGrupo),['m100'],'m102 não tinha informação antes, m103 já estava dentro');
  assert.equal(db.base.entradasGrupo.m100.n,2);assert.ok(Date.parse(db.base.entradasGrupo.m100.em));
  assert.equal(db.statusVendedor.m100.g,true);
});

function contatosPresenter(extra={}){
  const fonte=fs.readFileSync('presenter/contatos-presenter.js','utf8');
  const ini=fonte.indexOf('  // No computador abre direto o WhatsApp Web'),fim=fonte.indexOf('  async executar(botao) {');
  const chamadas={abriu:[],copiou:[]};
  const win={opener:'x'};
  const nav=extra.nav||{userAgent:'Mozilla/5.0 (Windows NT 10.0) Chrome/120',clipboard:{write:async i=>{chamadas.copiou.push(i);},writeText:async t=>{chamadas.copiou.push(t);}}};
  const P=new Function('navigator','window','ClipboardItem','Blob',`return {bannerCache:{copiaPng:'PNG'},${fonte.slice(ini,fim).trim().replace(/,\s*$/,'')}};`)(
    nav,{open:(...a)=>{chamadas.abriu.push(a);return win;}},class{constructor(o){this.o=o;}},Blob);
  return {P,chamadas,win};
}
test('Contatos: no computador abre direto o WhatsApp Web na mesma aba; no celular usa o link normal',()=>{
  const d=contatosPresenter();
  assert.equal(d.P._urlWhatsApp('65999990000','Oi a b'),'https://web.whatsapp.com/send?phone=5565999990000&text=Oi%20a%20b');
  d.P._abrirWhatsApp('65999990000','Oi');
  assert.equal(d.chamadas.abriu[0][1],'martinello_whatsapp');assert.equal(d.win.opener,null);
  const m=contatosPresenter({nav:{userAgent:'iPhone',userAgentData:undefined}});
  assert.match(m.P._urlWhatsApp('65999990000',''),/^https:\/\/api\.whatsapp\.com\/send\?phone=5565999990000$/);
  m.P._abrirWhatsApp('65999990000','');assert.deepEqual(m.chamadas.abriu[0].slice(1),['_blank','noopener,noreferrer']);
});
test('Contatos: texto e banner são copiados separados (texto primeiro, banner por último); falhas parciais são informadas',async()=>{
  const d=contatosPresenter();
  assert.equal(await d.P._copiarOferta({ofertaTexto:'Oferta!'}),'separados');
  assert.deepEqual(d.chamadas.copiou.length,2);assert.equal(d.chamadas.copiou[0],'Oferta!','o texto vai primeiro');
  assert.deepEqual(Object.keys(d.chamadas.copiou[1][0].o),['image/png'],'o banner vai por último, sozinho');
  d.P.bannerCache={};d.chamadas.copiou.length=0;assert.equal(await d.P._copiarOferta({ofertaTexto:'Oferta!'}),'texto');
  const semTexto=contatosPresenter({nav:{userAgent:'x',clipboard:{write:async()=>{},writeText:async()=>{throw new Error('x');}}}});
  assert.equal(await semTexto.P._copiarOferta({ofertaTexto:'x'}),'imagem');
  const sem=contatosPresenter({nav:{userAgent:'x',clipboard:{write:async()=>{throw new Error('foco');},writeText:async()=>{throw new Error('foco');}}}});
  assert.equal(await sem.P._copiarOferta({ofertaTexto:'x'}),'');
});
test('Contatos: um botão só (convite + oferta) na fila e na sequência, e a abordagem copia antes de abrir o WhatsApp',()=>{
  const f=fs.readFileSync('presenter/contatos-presenter.js','utf8');
  assert.match(f,/data-acao="abordagem"/);assert.match(f,/data-seq="abordagem"/);
  assert.doesNotMatch(f,/data-acao="convite"|data-acao="direta"|data-seq="convite"|data-seq="abrir"|OFERTA DIRETA/);
  const ramo=f.slice(f.indexOf("if (acao==='abordagem') {"));
  assert.ok(ramo.indexOf('await this._copiarOferta(msgs)')<ramo.indexOf('this._abrirWhatsApp(msgs.n, msgs.conviteTexto)'));
});
test('portal do gerente: três convites ou mais sem entrar pedem conferir o telefone (selo vermelho); admin mostra convites e entrada',()=>{
  const a=portalGerente({gerente:{},vendedores:[]});
  const tres=a.G.resumoConvites({n:3,ultimo:'2026-12-29T15:00:00.000Z'});
  assert.equal(tres.classe,'bad');assert.equal(tres.selo,'3 convites');assert.match(tres.detalhe,/Confira o telefone cadastrado\./);
  assert.doesNotMatch(a.G.resumoConvites({n:2,ultimo:''}).detalhe,/Confira/);assert.equal(a.G.resumoConvites({n:2,ultimo:''}).classe,'warn');
  const fonte=fs.readFileSync('presenter/vendors-presenter.js','utf8');
  const ini=fonte.indexOf('_notaConvites(v, grupo) {'),fim=fonte.indexOf('_renderizarGestaoExtra() {');
  const V=new Function(`return {convites:{m100:{n:1},m101:{n:4}},entradas:{m102:{n:2}},${fonte.slice(ini,fim).trim().replace(/,\s*$/,'')}};`)();
  assert.match(V._notaConvites({matricula:'100',ativo:true},{codigo:'fora'}),/1 convite enviado/);
  assert.match(V._notaConvites({matricula:'101',ativo:true},{codigo:'fora'}),/4 convites e continua fora/);
  assert.match(V._notaConvites({matricula:'103',ativo:true},{codigo:'fora'}),/Nenhum convite enviado/);
  assert.match(V._notaConvites({matricula:'102',ativo:true},{codigo:'grupo'}),/Entrou após 2 convites/);
  assert.equal(V._notaConvites({matricula:'109',ativo:true},{codigo:'grupo'}),'');
  assert.match(fs.readFileSync('admin.html','utf8'),/id="linksTotalEntraram"[\s\S]*id="linksMediaConvites"/);
});

const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const Telefones=require('../shared/telefones.js'),Derivados=require('../model/derivados.js');
const G='infrastructure/apps-script/admin/',ORIGEM='https://e-commerce-martinello.github.io',GOOGLE='https://script.google.com/macros/s/abc/exec';

const linha=(m,n,filial,numero='',situacao='OK',ativo='ATIVO',status='PENDENTE')=>[m,n,filial,'',numero,'',situacao,ativo,'','','t0','',status];
function cenario(){
  const linhas=[[],linha('100','Ana','7','65992223344','OK','ATIVO','VALIDADO'),linha('101','Bia','7'),linha('102','Caio','8','','DESLIGADO','INATIVO'),
    linha('103','Duda','8'),linha('104','Eva','8')];
  const vendedores={
    m103:{l:JSON.stringify(linhas[4]),f:JSON.stringify(['103','65993334455','VALIDADO','NAO','','PENDENTE','NAO',''])},
    m104:{l:JSON.stringify(linhas[5]),f:JSON.stringify(['104','65993334455','PENDENTE','NAO','','PENDENTE','NAO',''])}};
  const core={linhas,filiais:[['7','x','Cuiabá'],['8','Sinop','']],links:[{matricula:'100',status:'redirecionamento'}],
    grupo:{participantes:[{telefone:'65994445566',nome:'Bia (101)'}],identificacoes:[]}};
  return {core,vendedores,pedidos:{fone_101_65994445566:['101','65994445566','profissional']}};
}

test('cálculo no navegador dá o mesmo resultado das regras do Apps Script',()=>{
  const {core,vendedores,pedidos}=cenario(),saida=Derivados.calcular({core,vendedores,pedidos},Telefones);
  const gs=vm.createContext({console,Telefones,mart20_filial_:v=>/^\d+$/.test(v)&&Number(v)>0?String(Number(v)):''});
  vm.runInContext(fs.readFileSync(G+'Refinamento.gs','utf8')+fs.readFileSync(G+'ContadorGerentes.gs','utf8'),gs);
  const comExtras={...core,extras:saida.extras};
  const simples=v=>JSON.parse(JSON.stringify(v));
  assert.deepEqual(saida.status,simples(gs.mart19_statusPublico_(comExtras)));
  assert.deepEqual(saida.filiais,simples(gs.mart25_filiais_(comExtras)));
  const extra=m=>saida.extras.find(r=>r[0]===m);
  assert.equal(extra('101')[4],'65994445566','pedido comprovado pelo grupo é associado ao campo vazio');
  assert.deepEqual(saida.status.m101,{a:true,t:true});
  assert.equal(saida.status.m102.a,false);
  assert.equal(saida.status.m104.t,false,'número repetido não conta como validado');
});

function ambiente(extra={}){
  const {core,vendedores}=cenario(),hoje='d'+new Date(Date.now()-4*3600000).toISOString().slice(0,10).replace(/-/g,'');
  const db={base:{ativo:true,leitura:true,coletor:true,independente:true,vendedores,ranking:{o1:99},rankingDia:{[hoje]:{o1:1,o2:3}},
    config:{campanhas:{campanhaGeral:'natal',utmSource:'s',utmId:'i'},gerentes:JSON.stringify([['900','Ger','7','ATIVO','r','']]),filiais:'["7"]'},...extra},
    cadastroAdmin:{revision:'r1',json:JSON.stringify(core)},statusVendedor:{m100:{a:true,t:true}}};
  const google=[];
  const c=vm.createContext({console:{warn(){},log(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,Response,Request,setTimeout,AbortSignal,
    fetch:async(url,o={})=>{
      url=String(url);const ok=v=>({ok:true,status:200,json:async()=>structuredClone(v),text:async()=>JSON.stringify(v),headers:{get:()=>'e'}});
      if(url.includes('oauth2'))return ok({access_token:'t'});
      if(url.includes('identitytoolkit'))return ok({users:[{email:'loan.martinello@gmail.com',emailVerified:true,providerUserInfo:[{providerId:'google.com'}]}]});
      if(url.startsWith('https://script.google')){google.push(url);return ok(null);}
      const caminho=new URL(url).pathname.slice(1).replace('.json','').split('/');
      let pai=db;for(const k of caminho.slice(0,-1))pai=pai[k]??={};const k=caminho.at(-1),metodo=o.method||'GET';
      const valor=(v,antes)=>v&&v['.sv']?.increment?(antes||0)+v['.sv'].increment:v;
      if(metodo==='PUT'){if(o.headers['if-match']==='null_etag'&&k in pai)return{ok:false,status:412};pai[k]=valor(JSON.parse(o.body),pai[k]);return ok(null);}
      if(metodo==='PATCH'){const alvo=pai[k]??={};for(const [c2,v] of Object.entries(JSON.parse(o.body))){
        if(v===null)delete alvo[c2];else alvo[c2]=valor(v,alvo[c2]);}return ok(null);}
      if(metodo==='POST'){(pai[k]??={})['p'+Object.keys(pai[k]).length]=JSON.parse(o.body);return ok(null);}
      return ok(pai[k]??null);
    }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey}),COLETOR_APPS_SCRIPT_URL:GOOGLE,APPS_SCRIPT_URL:GOOGLE};
  const pedir=async(caminho,init)=>(await c.W.fetch(new Request('https://w.test'+caminho,{...init,headers:{Origin:ORIGEM}}),env)).json();
  const api=(action,payload={},token='x'.repeat(250))=>pedir('/',{method:'POST',body:JSON.stringify({action,payload,firebaseIdToken:token,requestId:'req_1'})});
  return {db,google,api,core:()=>JSON.parse(db.cadastroAdmin.json),
    evento:d=>pedir('/portal-evento',{method:'POST',body:new URLSearchParams(d).toString()}),consulta:q=>pedir('/portal-status?'+q)};
}

test('compartilhamento e pedido de telefone sem fila nem Google',async()=>{
  const a=ambiente();
  assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'100'})).gravado,true);
  assert.equal(a.db.base.fila,undefined);
  assert.equal((await a.consulta('action=rankingOfertas&requestId=rk_12345678&ids=1,2')).ofertaId,'2');
  for(let i=0;i<3;i++)await a.evento({action:'registrar',ofertaId:'1',matricula:String(101+i)});
  assert.equal((await a.consulta('action=rankingOfertas&requestId=rk_12345678&ids=1,2')).ofertaId,'1');
  assert.equal((await a.evento({action:'solicitarTelefone',matricula:'103',telefone:'65995556677',tipoTelefone:'pessoal'})).gravado,true);
  assert.equal(a.core().pedidos[0].telefone,'65995556677');
  assert.ok(a.core().derivarEm>0);
  assert.equal(a.google.length,0);
});
test('limite diário é contado no Firebase',async()=>{
  const dia=new Date(Date.now()-4*3600000).toISOString().slice(0,10).replace(/-/g,'');
  const a=ambiente({limite:{[dia]:{inicio_compartilhamento:2000}}});
  assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'100'})).gravado,false);
});
test('matrícula ainda sem indicador é decidida pelo cadastro, sem chamar o Google',async()=>{
  const a=ambiente();
  assert.equal((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=103')).ativo,true);
  assert.equal((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=999')).ativo,false);
  assert.equal(a.google.length,0);
});
test('painel busca os dados, publica o recálculo e limpa a marca',async()=>{
  const a=ambiente();
  const core=a.core();core.derivarEm=50;a.db.cadastroAdmin.json=JSON.stringify(core);
  const r=(await a.api('consultarParaDerivar')).resultado;
  const saida=Derivados.calcular({core:JSON.parse(r.copia.json),vendedores:r.vendedores,pedidos:r.pedidos},Telefones);
  const res=await a.api('publicarDerivados',{...saida,marca:50});
  assert.equal(res.ok,true,res.erro);
  assert.equal(a.core().derivarEm,undefined);
  assert.equal(a.db.statusVendedor.m100.t,true);
  assert.ok(a.db.base.painelFiliais.f7);
  // Alteração posterior à leitura mantém a marca.
  const novo=a.core();novo.derivarEm=80;a.db.cadastroAdmin.json=JSON.stringify(novo);
  await a.api('publicarDerivados',{...saida,marca:50});
  assert.equal(a.core().derivarEm,80);
  const ruim=await a.api('publicarDerivados',{extras:[],status:{},filiais:{},marca:80});
  assert.equal(ruim.ok,false);assert.equal(a.db.statusVendedor.m100.t,true);
});
test('auditoria, funções antigas e gerente sem retorno ao Apps Script',async()=>{
  const a=ambiente();
  assert.equal((await a.api('registrarAuditoriaFirebase',{tipo:'aparencia',alvo:'portal',campos:['titulo']})).ok,true);
  assert.equal(Object.values(a.db.base.auditoria)[0].acao,'evento_firebase_declarado');
  assert.match((await a.api('criarBackupPlanilha')).erro,/BAIXAR BACKUP/);
  assert.equal((await a.api('listarTelefonesExtras')).ok,true);
  assert.equal((await a.api('funcaoQualquer')).ok,false);
  const g=await a.api('consultarPainelGerente',{matriculaGerente:'111',mes:'2026-01'},'');
  assert.match(g.erro,/não cadastrada/);
  assert.equal(a.google.length,0);
});
test('limpeza diária apaga só o que passou do prazo',async()=>{
  const velho=new Date(Date.now()-200*86400000).toISOString(),novo=new Date().toISOString();
  const a=ambiente({contatos:{a:{confirmadoEm:velho},b:{confirmadoEm:novo}},revisao:{}});
  await a.api('sincronizarAdmin',{revisions:{core:'r1',contatos:'1',campanhas:'1',dashboard:'1',auditoria:'1',acessos:'1'}});
  assert.deepEqual(Object.keys(a.db.base.contatos),['b']);assert.ok(a.db.base.limpeza);
});
test('com a chave desligada, as funções novas seguem para o Apps Script como antes',async()=>{
  const a=ambiente({independente:false});
  await a.api('criarBackupPlanilha').catch(()=>{});
  assert.ok(a.google.length>0);
});

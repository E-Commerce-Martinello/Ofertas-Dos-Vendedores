const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const G='infrastructure/apps-script/admin/';
test('contagem da planilha + lista da filial formam o painel do gerente',async()=>{
  const agora=Date.now(),mes=new Date(agora-3*3600000).toISOString().slice(0,7);
  const gs=vm.createContext({console});
  vm.runInContext(fs.readFileSync('shared/telefones.js','utf8')+fs.readFileSync(G+'ContadorGerentes.gs','utf8'),gs);
  Object.assign(gs,{mart20_filial_:v=>/^\d+$/.test(v)?String(Number(v)):'',mart20_mesDoEvento_:t=>new Date(t-3*3600000).toISOString().slice(0,7),
    mart1614_slug_:v=>String(v||''),mart20_lerEventos_:(ss,n)=>({truncado:false,linhas:n==='Eventos_Portal'
      ?[['e1','',agora,'7','t','100','inicio_compartilhamento'],['e2','',agora,'8','t','100','inicio_compartilhamento']]
      :[['e1','',agora,'inicio_compartilhamento','7','100','natal']]})});
  const linha=(m,n)=>[m,n,'7','','65992223344','','OK','ATIVO','','','','','VALIDADO'];
  const filiais=gs.mart25_filiais_({linhas:[[],linha('100','Ana'),linha('101','Bia')],extras:[],filiais:[['7','x','Cuiabá']],links:[{matricula:'100',status:'redirecionamento'}]});
  const {meses}=gs.mart25_contar_({});
  const db={base:{contagemDesde:'2000-01',config:{gerentes:JSON.stringify([['900','Ger','7','ATIVO','r','']])},painelFiliais:filiais,contagem:meses}};
  const c=vm.createContext({console:{warn(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,fetch:async url=>{
    url=String(url);const ok=v=>({ok:true,status:200,json:async()=>v,headers:{get:()=>'e'}});
    if(url.includes('oauth2'))return ok({access_token:'t'});
    let o=db;for(const k of new URL(url).pathname.slice(1).replace('.json','').split('/'))o=o?.[k];return ok(o??null);
  }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
  const pedir=campanha=>vm.runInContext('painelContado',c)({matriculaGerente:'900',mes,campanha},env);
  const tudo=await pedir('');
  assert.equal(tudo.totais.compartilhamentos,2);assert.equal(tudo.totais.ofertas,2);assert.equal(tudo.vendedores[0].eCommerce,'LINK_VERIFICADO');
  assert.equal((await pedir('natal')).totais.compartilhamentos,1);assert.equal((await pedir('__sem__')).totais.compartilhamentos,1);
  assert.equal(await vm.runInContext('painelContado',c)({matriculaGerente:'111',mes},env),null);
});

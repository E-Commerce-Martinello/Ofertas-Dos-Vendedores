const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const conta=JSON.stringify({client_email:'robo@exemplo.iam.gserviceaccount.com',private_key:privateKey});
function carregar(banco){
  const pedidos=[];
  const c=vm.createContext({console,crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,Response,setTimeout,
    fetch:async url=>{pedidos.push(String(url));
      if(String(url).includes('oauth2'))return{ok:true,json:async()=>({access_token:'t'})};
      const caminho=String(url).split('/painelGerentes/')[1].replace('.json','').split('/');
      const v=caminho.reduce((o,k)=>o?.[k],banco);return{ok:true,json:async()=>v??null};}});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W=')+';this.rapido=painelRapido;',c);
  return{rapido:c.rapido,pedidos};
}
const banco=()=>({mes:'2026-12',geradoEm:Date.now(),gerentes:{m12345:{nome:'G',filial:'1'}},filiais:{f1:'{"localidadeFilial":"Cidade","vendedores":[]}'}});
const pedido={matriculaGerente:'12345',mes:'2026-12',campanha:''};
test('painel recente responde pelo Firebase, só com a filial do gerente',async()=>{
  const r=await carregar(banco()).rapido(pedido,{FIREBASE_SERVICE_ACCOUNT:conta});
  assert.equal(r.gerente.matricula,'12345');assert.equal(r.gerente.localidade,'Cidade');
});
test('sem segredo, gerente desconhecido, filtro, outro mês ou cópia velha: o Worker responde pelo banco',async()=>{
  const env={FIREBASE_SERVICE_ACCOUNT:conta};
  assert.equal(await carregar(banco()).rapido(pedido,{}),null);
  for(const p of [{...pedido,matriculaGerente:'99999'},{...pedido,campanha:'x'},{...pedido,mes:'2026-11'},{...pedido,matriculaGerente:'1/../x'}])
    assert.equal(await carregar(banco()).rapido(p,env),null);
  assert.equal(await carregar({...banco(),geradoEm:Date.now()-3600000}).rapido(pedido,env),null);
});

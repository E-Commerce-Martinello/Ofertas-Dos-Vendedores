const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const ORIGEM='https://e-commerce-martinello.github.io',GOOGLE='https://script.google.com/macros/s/abc/exec';
function ambiente(ligado=true){
  const db={base:{coletor:ligado,ranking:{o1:2,o2:5},config:{campanhas:{campanhaGeral:'natal',utmSource:'s',utmId:'i'}}},statusVendedor:{m100:{a:true,t:false}}},google=[];
  const c=vm.createContext({console:{warn(){},log(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,Response,Request,setTimeout,
    fetch:async(url,o={})=>{
      url=String(url);const ok=v=>({ok:true,status:200,json:async()=>v,headers:{get:()=>'e'}});
      if(url.includes('oauth2'))return ok({access_token:'t'});
      if(url.startsWith(GOOGLE)){google.push(o.body);return ok(null);}
      const caminho=new URL(url).pathname.slice(1).replace('.json','').split('/');
      let pai=db;for(const k of caminho.slice(0,-1))pai=pai[k]??={};const k=caminho.at(-1);
      if(o.method==='PUT'){if(o.headers['if-match']==='null_etag'&&k in pai)return{ok:false,status:412};pai[k]=JSON.parse(o.body);return ok(null);}
      if(o.method==='DELETE'){delete pai[k];return ok(null);}
      return ok(pai[k]??null);
    }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey}),COLETOR_APPS_SCRIPT_URL:GOOGLE};
  const pedir=async(caminho,init)=>(await c.W.fetch(new Request('https://w.test'+caminho,{...init,headers:{Origin:ORIGEM}}),env)).json();
  return {db,google,c,env,evento:dados=>pedir('/portal-evento',{method:'POST',body:new URLSearchParams(dados).toString()}),
    consulta:q=>pedir('/portal-status?'+q)};
}
test('consultas saem do Firebase',async()=>{
  const a=ambiente();
  assert.equal((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=100')).ativo,true);
  assert.equal((await a.consulta('action=consultarTelefone&requestId=q_12345678&matricula=100')).validado,false);
  assert.equal((await a.consulta('action=rankingOfertas&requestId=rk_12345678&ids=1,2')).ofertaId,'2');
  assert.equal((await a.consulta('action=consultarCampanha&requestId=cp_12345678')).campanha,'natal');
});
test('evento entra na fila uma vez, com a campanha geral',async()=>{
  const a=ambiente(),dados={action:'registrar',ofertaId:'1',matricula:'100'};
  assert.equal((await a.evento(dados)).gravado,true);
  assert.equal((await a.evento(dados)).repetido,true);
  const fila=Object.values(a.db.base.fila);
  assert.equal(fila.length,1);assert.equal(fila[0].campanha,'natal');
  const [dia]=Object.values(a.db.base.eventos),[salvo]=Object.values(dia);
  assert.equal(salvo.matricula,'100');assert.equal(salvo.ofertaId,'1');assert.equal(salvo.iniciadoEm,fila[0].ts);
  assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'x'})).ok,false);
});
test('pedido de telefone marca a matrícula; desligado repassa ao coletor atual',async()=>{
  const a=ambiente();
  await a.evento({action:'solicitarTelefone',matricula:'100',telefone:'65992223344',tipoTelefone:'pessoal'});
  assert.equal(a.db.base.pedidosFeitos.m100,true);
  const b=ambiente(false);await b.evento({action:'registrarVisita',sessionId:'vis_123456789'});
  assert.equal(b.google.length,1);assert.equal(b.db.base.fila,undefined);
});

test('telefone recusado: consulta avisa o vendedor até ele enviar outro número',async()=>{
  const a=ambiente();
  a.db.base.pedidosFeitos={m100:true};
  a.db.base.pedidosRecusados={m100:{t:'65992223344',em:1,m:'sem_whatsapp'}};
  // Com pedido registrado, a recusa antiga não aparece.
  let r=await a.consulta('action=consultarTelefone&requestId=q_12345678&matricula=100');
  assert.equal(r.recusado,undefined);
  delete a.db.base.pedidosFeitos.m100;
  r=await a.consulta('action=consultarTelefone&requestId=q_12345678&matricula=100');
  assert.equal(r.solicitado,false);assert.equal(r.recusado,true);assert.equal(r.motivoRecusa,'sem_whatsapp');
  // Novo pedido limpa a recusa.
  await a.evento({action:'solicitarTelefone',matricula:'100',telefone:'65981112233',tipoTelefone:'pessoal'});
  assert.equal(a.db.base.pedidosRecusados.m100,undefined);
  r=await a.consulta('action=consultarTelefone&requestId=q_12345678&matricula=100');
  assert.equal(r.solicitado,true);assert.equal(r.recusado,undefined);
});

test('recusar solicitação libera o reenvio e deixa a recusa guardada',async()=>{
  const a=ambiente();
  await a.evento({action:'solicitarTelefone',matricula:'100',telefone:'65992223344',tipoTelefone:'pessoal'});
  assert.equal(a.db.base.pedidosFeitos.m100,true);
  const r=await a.c.recusarSolicitacaoTelefone({matricula:'100',telefone:'(65) 99222-3344'},'adm',a.env);
  assert.equal(r.recusado,true);
  assert.equal(a.db.base.pedidosFeitos.m100,undefined);
  assert.equal(a.db.base.pedidosRecusados.m100.m,'sem_whatsapp');
  assert.equal(a.db.base.pedidosRecusados.m100.t,'65992223344');
  // Mesmo número no mesmo dia já pode ser enviado de novo.
  assert.equal((await a.evento({action:'solicitarTelefone',matricula:'100',telefone:'65992223344',tipoTelefone:'pessoal'})).gravado,true);
  await assert.rejects(()=>a.c.recusarSolicitacaoTelefone({matricula:'x',telefone:'1'},'adm',a.env));
});

test('prazo de abordagem: salva, valida e volta na lista de contatos',async()=>{
  const a=ambiente();
  assert.equal((await a.c.listarContatosRecentes({},'adm',a.env)).abordagemDias,undefined);
  const r=await a.c.salvarConfigAbordagem({dias:3},'adm',a.env);
  assert.equal(r.abordagemDias,3);
  assert.equal((await a.c.listarContatosRecentes({},'adm',a.env)).abordagemDias,3);
  assert.equal((await a.c.salvarConfigAbordagem({dias:0},'adm',a.env)).abordagemDias,0);
  await assert.rejects(()=>a.c.salvarConfigAbordagem({dias:-1},'adm',a.env));
  await assert.rejects(()=>a.c.salvarConfigAbordagem({dias:2.5},'adm',a.env));
});

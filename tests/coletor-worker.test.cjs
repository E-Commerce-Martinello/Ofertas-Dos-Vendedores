const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const ORIGEM='https://e-commerce-martinello.github.io';
function ambiente(){
  const db={base:{rankingDia:{d99999999:{o1:2,o2:5}},config:{campanhas:{campanhaGeral:'natal',utmSource:'s',utmId:'i'}}},statusVendedor:{m100:{a:true,t:false}}};
  const c=vm.createContext({console:{warn(){},log(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,Response,Request,setTimeout,
    fetch:async(url,o={})=>{
      url=String(url);const ok=v=>({ok:true,status:200,json:async()=>v,headers:{get:()=>'e'}});
      if(url.includes('oauth2'))return ok({access_token:'t'});
      const caminho=new URL(url).pathname.slice(1).replace('.json','').split('/');
      let pai=db;for(const k of caminho.slice(0,-1))pai=pai[k]??={};const k=caminho.at(-1);
      if(o.method==='PUT'){if(o.headers['if-match']==='null_etag'&&k in pai)return{ok:false,status:412};const v=JSON.parse(o.body);pai[k]=v&&v['.sv']?.increment?(Number(pai[k])||0)+v['.sv'].increment:v;return ok(null);}
      if(o.method==='DELETE'){delete pai[k];return ok(null);}
      return ok(pai[k]??null);
    }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
  const pedir=async(caminho,init)=>(await c.W.fetch(new Request('https://w.test'+caminho,{...init,headers:{Origin:ORIGEM}}),env)).json();
  return {db,c,env,evento:dados=>pedir('/portal-evento',{method:'POST',body:new URLSearchParams(dados).toString()}),
    consulta:q=>pedir('/portal-status?'+q)};
}
test('consultas saem do Firebase',async()=>{
  const a=ambiente();
  assert.equal((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=100')).ativo,true);
  assert.equal((await a.consulta('action=consultarTelefone&requestId=q_12345678&matricula=100')).validado,false);
  assert.equal((await a.consulta('action=rankingOfertas&requestId=rk_12345678&ids=1,2')).ofertaId,'2');
  assert.equal((await a.consulta('action=consultarCampanha&requestId=cp_12345678')).campanha,'natal');
});
test('todo início conta (mesmo seguidos); só o mesmo identificador reenviado é descartado',async()=>{
  const a=ambiente(),dados={action:'registrar',ofertaId:'1',matricula:'100'};
  assert.equal((await a.evento(dados)).gravado,true);
  assert.equal((await a.evento(dados)).gravado,true,'segundo clique seguido também conta');
  const comId={...dados,requestId:'ev_1700000000_abcdef12'};
  assert.equal((await a.evento(comId)).gravado,true);
  assert.equal((await a.evento(comId)).repetido,true,'reenvio do mesmo clique não duplica');
  assert.equal(a.db.base.fila,undefined,'não há mais fila para planilha');
  const [dia]=Object.values(a.db.base.eventos),salvos=Object.values(dia);
  assert.equal(salvos.length,3);const [salvo]=salvos;
  assert.equal(salvo.matricula,'100');assert.equal(salvo.ofertaId,'1');assert.equal(salvo.campanha,'natal');
  assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'x'})).ok,false);
});
test('pedido de telefone marca a matrícula',async()=>{
  const a=ambiente();
  await a.evento({action:'solicitarTelefone',matricula:'100',telefone:'65992223344',tipoTelefone:'pessoal'});
  assert.equal(a.db.base.pedidosFeitos.m100,true);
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

test('limite de tentativas: gerente bloqueado após 10 matrículas erradas; consulta pública limitada; /versao aberto',async()=>{
  const a=ambiente();a.db.base.config.gerentes=JSON.stringify([['900','Ana','1','ATIVO']]);
  const pedir=(matricula)=>a.c.W.fetch(new Request('https://w.test/',{method:'POST',headers:{Origin:ORIGEM,'CF-Connecting-IP':'1.2.3.4','Content-Type':'application/json'},
    body:JSON.stringify({action:'consultarPainelGerente',firebaseIdToken:'',requestId:'req_abc12345',payload:{matriculaGerente:matricula,mes:'2026-12'}})}),a.env).then(async r=>({status:r.status,corpo:await r.json()}));
  for(let i=0;i<10;i++)assert.match((await pedir('111'+i)).corpo.erro,/não cadastrada/);
  const bloqueado=await pedir('999');
  assert.equal(bloqueado.status,429);assert.match(bloqueado.corpo.erro,/Muitas tentativas/);
  // outro IP não é afetado
  const outro=await a.c.W.fetch(new Request('https://w.test/',{method:'POST',headers:{Origin:ORIGEM,'CF-Connecting-IP':'5.6.7.8','Content-Type':'application/json'},
    body:JSON.stringify({action:'consultarPainelGerente',firebaseIdToken:'',requestId:'req_abc12345',payload:{matriculaGerente:'111',mes:'2026-12'}})}),a.env);
  assert.equal(outro.status,200);
  const v=await a.c.W.fetch(new Request('https://w.test/versao'),a.env);
  assert.equal(v.status,200);assert.match((await v.json()).worker,/^\d+\.\d+\.\d+/);
});
test('consulta pública: passa a ser recusada quando o IP excede o limite da janela',async()=>{
  const a=ambiente(),janela=Math.floor(Date.now()/600000);
  const h=require('node:crypto').createHash('sha256').update('9.9.9.9').digest('hex').slice(0,16);
  a.db.base.tentativas={consulta:{['j'+janela]:{['i'+h]:900}}};
  const r=await a.c.W.fetch(new Request('https://w.test/portal-status?action=consultarMatricula&requestId=ma_12345678&matricula=100',{headers:{Origin:ORIGEM,'CF-Connecting-IP':'9.9.9.9'}}),a.env);
  assert.equal(r.status,429);
});

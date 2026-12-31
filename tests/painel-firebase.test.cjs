const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const DONO='loan.martinello@gmail.com';
function ambiente(){
  const linha=(m,filial)=>({l:JSON.stringify([m,'Fulano',filial,'',m==='100'?'65992223344':'65993334455','','OK','ATIVO','x','','','','VALIDADO'])});
  const db={base:{vendedores:{m100:linha('100','7'),m200:linha('200','8')},config:{gerentes:JSON.stringify([['900','Ger','7','ATIVO','r','']])},admins:['a@x.com']},
    cadastroAdmin:{json:JSON.stringify({extras:[],linhas:[],grupo:{participantes:[{telefone:'65999998888',nome:'Outro'}],identificacoes:[]}})}};
  const c=vm.createContext({console:{warn(){},log(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,Response,Request,setTimeout,
    fetch:async(url,o={})=>{
      url=String(url);const ok=v=>({ok:true,status:200,json:async()=>v,headers:{get:()=>'e'}});
      if(url.includes('oauth2'))return ok({access_token:'t'});
      const caminho=new URL(url).pathname.slice(1).replace('.json','').split('/');
      let pai=db;for(const k of caminho.slice(0,-1))pai=pai[k]??={};const k=caminho.at(-1);
      if(o.method==='PUT'){if(o.headers['if-match']==='null_etag'&&k in pai)return{ok:false,status:412};pai[k]=JSON.parse(o.body);return ok(null);}
      if(o.method==='DELETE'){delete pai[k];return ok(null);}
      return ok(pai[k]??null);
    }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
  const chamar=(nome,p,ator=DONO)=>vm.runInContext(nome,c)(p,ator,env);
  return {db,c,env,chamar};
}
test('contato realizado é marcado uma vez por dia',async()=>{
  const a=ambiente(),p={matricula:'100',ofertaId:'5'};
  assert.equal((await a.chamar('registrarContatoRealizado',p)).registrado,true);
  assert.equal((await a.chamar('registrarContatoRealizado',p)).duplicado,true);
  assert.equal((await a.chamar('listarContatosRecentes',{})).contatos.length,1);
});
test('gerente só cria para a própria filial, sem repetir, e o admin processa',async()=>{
  const a=ambiente(),pedir=m=>vm.runInContext('criarSolicitacao',a.c)({matriculaGerente:'900',matriculaVendedor:m,telefone:'65991112222',tipo:'pessoal'},a.env);
  await assert.rejects(pedir('200'),/filial/);
  const novo=await pedir('100');assert.equal(novo.registrado,true);
  assert.equal((await pedir('100')).duplicado,true);
  const [item]=(await a.chamar('listarSolicitacoesGerentes',{})).pedidos;
  assert.equal(JSON.parse(a.db.cadastroAdmin.json).solicitacoesGerentes.pedidos.length,1);
  await a.chamar('atualizarSolicitacaoGerente',{id:item.id,revision:item.revision,status:'CONCLUIDO'});
  await assert.rejects(a.chamar('atualizarSolicitacaoGerente',{id:item.id,revision:item.revision,status:'REJEITADO'}),/CONFLITO/);
});
test('somente o dono muda administradores',async()=>{
  const a=ambiente();
  await assert.rejects(a.chamar('adicionarAdministrador',{email:'b@x.com'},'a@x.com'),/principal/);
  assert.equal((await a.chamar('adicionarAdministrador',{email:'b@x.com'})).administradores.length,3);
  assert.equal((await a.chamar('removerAdministrador',{email:'a@x.com'})).administradores.length,2);
});

test('administrador liberado para ofertas ao entrar e bloqueado ao ser removido',async()=>{
  const a=ambiente(),uid='UidDoAmigo123';
  await vm.runInContext('liberarOfertas',a.c)(a.env,uid);
  assert.equal(a.db.adminUids[uid],true);
  a.db.base.adminUidsLogin={[Buffer.from("a@x.com").toString("base64").replace(/[^A-Za-z0-9]/g,"_")]:['a@x.com',uid]};
  await a.chamar('removerAdministrador',{email:'a@x.com'});
  assert.equal(a.db.adminUids[uid],undefined);
});
test('liberação de ofertas expira em 10 min: uma remoção em outra instância não deixa lembrança velha',async()=>{
  const a=ambiente(),uid='UidTeste1234',lib=vm.runInContext('liberarOfertas',a.c),mapa=vm.runInContext('uidsLiberados',a.c);
  await lib(a.env,uid);assert.equal(a.db.adminUids[uid],true);
  delete a.db.adminUids[uid];
  await lib(a.env,uid);assert.equal(a.db.adminUids[uid],undefined,'dentro do prazo não regrava');
  mapa.set(uid,Date.now()-1);
  await lib(a.env,uid);assert.equal(a.db.adminUids[uid],true,'vencida: regrava');
});
test('verificação de link: só o redirecionamento prova cadastro; qualquer outra resposta é sem cadastro',async()=>{
  const a=ambiente(),cons=vm.runInContext('consultarLink',a.c);a.c.AbortSignal=AbortSignal;
  const resp=(status,loc)=>({status,headers:{get:()=>loc||null},bodyUsed:true,text:async()=>''});
  a.c.fetch=async()=>resp(404);
  assert.equal((await cons('22598')).status,'inativo');
  a.c.fetch=async()=>resp(200);
  assert.equal((await cons('22598')).status,'inativo');
  a.c.fetch=async()=>{throw new Error('rede');};
  assert.equal((await cons('22598')).status,'erro');
  a.c.fetch=async()=>resp(302,'http://localhost:55191/');
  assert.equal((await cons('22598')).status,'inativo');
  a.c.fetch=async()=>resp(302,'https://www.martinello.com.br/x');
  assert.equal((await cons('22598')).status,'redirecionamento');
});
test('sincronização só manda o que mudou',async()=>{
  const a=ambiente();
  Object.assign(a.db.base.config,{contatos:{linkGrupo:'l',mensagemConvite:'m'},campanhas:{campanhaGeral:'natal'}});
  a.db.cadastroAdmin.revision='c1';
  const primeira=await a.chamar('sincronizarAdmin',{});
  assert.deepEqual(Object.keys(primeira.dados).sort(),['acessos','auditoria','campanhas','contatos','core','dashboard']);
  assert.deepEqual(Object.keys((await a.chamar('sincronizarAdmin',{revisions:primeira.revisions})).dados),[]);
  assert.equal('acessos' in (await a.chamar('sincronizarAdmin',{},'a@x.com')).dados,false);
});

test('verificação de links classifica e não apaga resultados se o site recusar',async()=>{
  const a=ambiente(),original=a.c.fetch;a.c.AbortSignal=AbortSignal;
  let codigo=302;
  a.c.fetch=async(u,o)=>String(u).includes('martinello.com.br')?new Response(null,{status:codigo,headers:{Location:'https://x'}}):original(u,o);
  const r=await a.chamar('verificarLinks',{matriculas:['100']});
  assert.equal(r.resultados[0].status,'redirecionamento');
  assert.equal(JSON.parse(a.db.cadastroAdmin.json).links.length,1);
  codigo=403;
  await assert.rejects(a.chamar('verificarLinks',{matriculas:['100']}),/Nada foi alterado\. Detalhe: 100: HTTP 403\. Teste de controle: nenhum vendedor verificado antes/);
});
test('verificação de links: falha de rede devolve o motivo e a recusa explica código e teste de controle',async()=>{
  const a=ambiente(),original=a.c.fetch;a.c.AbortSignal=AbortSignal;
  a.c.fetch=async(u,o)=>{if(String(u).includes('martinello.com.br'))throw new TypeError('fetch failed');return original(u,o);};
  await assert.rejects(a.chamar('verificarLinks',{matriculas:['100']}),/Detalhe: 100: sem resposta \(TypeError: fetch failed\)/);
});

test('verificação de um só vendedor: 404 vale quando um vendedor já verificado responde (site no ar)',async()=>{
  const a=ambiente(),original=a.c.fetch;a.c.AbortSignal=AbortSignal;
  const resposta={'/parceiros/200':404,'/parceiros/100':302};
  a.c.fetch=async(u,o)=>String(u).includes('martinello.com.br')?new Response(null,{status:resposta[new URL(u).pathname],headers:{Location:'https://x'}}):original(u,o);
  // sem vendedor de controle conhecido: não dá para distinguir de bloqueio do site
  await assert.rejects(a.chamar('verificarLinks',{matriculas:['200']}),/Nada foi alterado/);
  a.db.base.linksStatus={m100:'LINK_VERIFICADO'};
  const r=await a.chamar('verificarLinks',{matriculas:['200']});
  assert.equal(r.resultados[0].status,'inativo');
  assert.equal(JSON.parse(a.db.cadastroAdmin.json).links.find(l=>l.matricula==='200').status,'inativo','resultado gravado');
  // site recusando todo mundo (controle também 403): continua sem alterar nada
  resposta['/parceiros/100']=403;resposta['/parceiros/200']=403;
  await assert.rejects(a.chamar('verificarLinks',{matriculas:['200']}),/Nada foi alterado/);
});

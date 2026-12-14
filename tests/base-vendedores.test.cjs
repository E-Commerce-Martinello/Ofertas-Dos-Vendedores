const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const fonte=fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8');
const linha=(m,nome,extra={})=>[m,nome,'1','','','','OK',extra.status||'ATIVO',extra.origem||'IMPORTACAO_RELATORIO','t0','t0','','PENDENTE'];
const no=(l,f)=>f?{l:JSON.stringify(l),f:JSON.stringify(f)}:{l:JSON.stringify(l)};
function ambiente({ativo=true,email='loan.martinello@gmail.com'}={}){
  const core={linhas:[[],linha('100','Ana'),linha('200','Bia')],extras:[],revisoes:{100:'r1',200:'r2'},grupo:{participantes:[],identificacoes:[]}};
  const db={base:{ativo,admins:['outro@x.com'],vendedores:{m100:no(linha('100','Ana')),m200:no(linha('200','Bia'),['200','','PENDENTE','NAO','65991112233','VALIDADO','NAO','t0'])}},
    cadastroAdmin:{json:JSON.stringify(core)}};
  const achar=c=>c.reduce((o,k)=>o?.[k],db)??null;
  const gravar=(c,v)=>{let o=db;for(const k of c.slice(0,-1))o=o[k]??={};o[c.at(-1)]=v;};
  const c=vm.createContext({console:{warn(){},log(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,Response,setTimeout,
    fetch:async(url,o={})=>{
      url=String(url);const ok=(v,h)=>({ok:true,status:200,json:async()=>v,headers:{get:()=>h}});
      if(url.includes('oauth2'))return ok({access_token:'t'});
      if(url.includes('accounts:lookup'))return ok({users:[{email,emailVerified:true,providerUserInfo:[{providerId:'google.com'}]}]});
      const caminho=new URL(url).pathname.slice(1).replace('.json','').split('/');
      if(o.method==='PUT'){gravar(caminho,JSON.parse(o.body));return ok(null);}
      if(o.method==='PATCH'){for(const [k,v] of Object.entries(JSON.parse(o.body)))gravar(caminho.concat(k.split('/')),v);return ok(null);}
      return ok(structuredClone(achar(caminho)),'e');
    }});
  vm.runInContext(fonte.replace('export default','this.W=')+';this.atender=atenderBase;this.T=Telefones;',c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
  return {db,T:c.T,chamar:(action,payload,ctx)=>c.atender({action,payload,firebaseIdToken:'x',requestId:'req_1'},env,ctx)};
}
const salvar={matricula:'100',nome:'Ana Maria',filial:'2',ativo:true,observacoes:'',novo:false,revision:'r1',
  telefonePessoal:'',telefoneProfissional:'65992223344',confirmarProfissional:true};

test('desligada: o Worker não interfere',async()=>{
  assert.equal(await ambiente({ativo:false}).chamar('salvarCadastroCompleto',salvar),null);
});
test('salva no Firebase, marca para a planilha e recusa repetição antes da cópia',async()=>{
  const a=ambiente(),r=await a.chamar('salvarCadastroCompleto',salvar);
  assert.equal(r.ok,true,r.erro);
  const l=JSON.parse(a.db.base.vendedores.m100.l),f=JSON.parse(a.db.base.vendedores.m100.f);
  assert.deepEqual([l[1],l[2],f[4],f[5]],['Ana Maria','2','65992223344','VALIDADO']);
  assert.ok(a.db.base.pendentes.m100);
  assert.equal(r.resultado.espelho,true);
  const c=JSON.parse(a.db.cadastroAdmin.json);
  assert.equal(c.linhas.find(x=>x[0]==='100')[1],'Ana Maria');
  // Repetir com a revisão antiga é recusado; com a nova, salva sem esperar a planilha.
  assert.match((await a.chamar('salvarCadastroCompleto',salvar)).erro,/CONFLITO/);
  assert.equal((await a.chamar('salvarCadastroCompleto',{...salvar,revision:c.revisoes['100']})).ok,true);
});
test('recusa número de outra pessoa, revisão antiga e conta sem permissão',async()=>{
  assert.match((await ambiente().chamar('salvarCadastroCompleto',{...salvar,telefoneProfissional:'65991112233'})).erro,/outra pessoa/);
  assert.match((await ambiente().chamar('salvarCadastroCompleto',{...salvar,revision:'velha'})).erro,/CONFLITO/);
  const a=ambiente({email:'intruso@x.com'});
  assert.match((await a.chamar('salvarCadastroCompleto',salvar)).erro,/permissão/);
  assert.equal(a.db.base.pendentes,undefined);
});
test('importação atualiza, inclui e inativa só o que mudou',async()=>{
  const a=ambiente(),r=await a.chamar('importarFuncionarios',{inativarAusentes:true,
    registros:[{matricula:'100',nome:'Ana',filial:'1',situacaoFuncional:'OK'},{matricula:'300',nome:'Caio',filial:'1'}]});
  assert.equal(r.ok,true,r.erro);
  const {novos,atualizados,semAlteracao,inativados}=r.resultado;
  assert.deepEqual([novos,atualizados,semAlteracao,inativados],[1,0,1,1]);
  assert.deepEqual(Object.keys(a.db.base.pendentes).sort(),['m200','m300']);
});
test('o Worker usa exatamente as mesmas regras de telefone do site',()=>{
  const bloco=fonte.split('// >>> cópia de shared/telefones.js (o teste confere que é idêntica)\n')[1].split('// <<< fim da cópia')[0];
  const original=fs.readFileSync('shared/telefones.js','utf8').split("if (typeof module !== 'undefined')")[0];
  assert.equal(bloco.trim(),original.trim());
});

test('WhatsApp: só atende quando ligado; importa, identifica e remove',async()=>{
  const lista={confirmado:true,registros:[{telefone:'65991112233',nome:'Bia (200)'}]};
  assert.equal(await ambiente().chamar('importarWhatsApp',lista),null);
  const a=ambiente();a.db.base.whatsapp=true;
  const i=await a.chamar('importarWhatsApp',lista);
  assert.equal(i.ok,true,i.erro);assert.equal(i.resultado.total,1);assert.ok(a.db.base.whatsappPendente);
  const r=await a.chamar('salvarIdentificacaoWhatsApp',{telefone:'65991112233',tipo:'VENDEDOR',matricula:'200',revision:''});
  assert.equal(r.ok,true,r.erro);
  const c=JSON.parse(a.db.cadastroAdmin.json);
  assert.equal(c.grupo.identificacoes[0].matricula,'200');
  assert.match((await a.chamar('salvarIdentificacaoWhatsApp',{telefone:'65991112233',tipo:'OUTRO',revision:''})).erro,/CONFLITO/);
  const rem=await a.chamar('salvarIdentificacaoWhatsApp',{telefone:'65991112233',tipo:'REMOVER',revision:c.revisoesIdentificacoes['65991112233']});
  assert.equal(rem.resultado.removido,true);assert.deepEqual(JSON.parse(a.db.base.identificacoes),[]);
});

test('no Worker real a resposta não espera a cópia do painel',async()=>{
  const a=ambiente(),depois=[];
  const r=await a.chamar('salvarCadastroCompleto',salvar,{waitUntil:p=>depois.push(p)});
  assert.equal(r.resultado.espelho,false);assert.equal(depois.length,1);
  assert.equal(await depois[0],true);
  assert.equal(JSON.parse(a.db.cadastroAdmin.json).linhas.find(x=>x[0]==='100')[1],'Ana Maria');
});

test('configurações: só atende quando ligado; salva e recusa versão antiga',async()=>{
  assert.equal(await ambiente().chamar('listarCampanhas',{}),null);
  const a=ambiente();
  a.db.base.config={ativo:true,contatos:{linkGrupo:'',mensagemConvite:'Entre em [LINK_GRUPO]'},filiais:'["1"]',gerentes:'[]',
    campanhas:{campanhaGeral:'',linkGrupo:'https://www.martinello.com.br/ofertasvendedor',utmSource:'grupo_zap',utmId:'vendedores_zap'}};
  const atual=(await a.chamar('listarCampanhas',{})).resultado;
  assert.equal(atual.revision,crypto.createHash('sha256').update(JSON.stringify(['',atual.linkGrupo,'grupo_zap','vendedores_zap'])).digest('hex'));
  const s=await a.chamar('salvarCampanhas',{...atual,campanhaGeral:'natal'});
  assert.equal(s.resultado.campanhaGeral,'natal',s.erro);
  assert.match((await a.chamar('salvarCampanhas',{...atual,campanhaGeral:'x'})).erro,/outra sessão/);
  const g={matricula:'555',nome:'Gerente',filial:'1',ativo:true,telefone:''};
  assert.equal((await a.chamar('salvarCadastroGerente',g)).ok,true);
  assert.match((await a.chamar('salvarCadastroGerente',g)).erro,/CONFLITO/);
  assert.match((await a.chamar('salvarCadastroGerente',{...g,matricula:'556',filial:'9'})).erro,/Filial não encontrada/);
  assert.equal((await a.chamar('listarCadastroGerentes',{})).resultado.gerentes.length,1);
});

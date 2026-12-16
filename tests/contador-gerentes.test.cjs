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

test('todo o período soma os meses contados (a partir de contagemDesde) e respeita a campanha',async()=>{
  const mk=(n,u,o)=>({m100:{natal:{n,u,o:{[o]:true}},_sem:{n:1,u:5,o:{x:true}}}});
  const db={base:{contagemDesde:'2026-02',config:{gerentes:JSON.stringify([['900','Ger','7','ATIVO','r','']])},
    painelFiliais:{f7:JSON.stringify({localidade:'Cuiabá',vendedores:[{matricula:'100',nome:'Ana',ativo:true},{matricula:'101',nome:'Bia',ativo:false}]})},
    contagem:{'2026-01':mk(50,1,'velho'),'2026-02':mk(2,10,'a'),'2026-03':mk(3,30,'b')}}};
  const c=vm.createContext({console:{warn(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,fetch:async url=>{
    url=String(url);const ok=v=>({ok:true,status:200,json:async()=>v,headers:{get:()=>'e'}});
    if(url.includes('oauth2'))return ok({access_token:'t'});
    let o=db;for(const k of new URL(url).pathname.slice(1).replace('.json','').split('/'))o=o?.[k];return ok(o??null);
  }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
  const pedir=campanha=>vm.runInContext('painelContado',c)({matriculaGerente:'900',mes:'todos',campanha},env);
  const tudo=await pedir('');
  assert.equal(tudo.mes,'todos');
  assert.equal(tudo.vendedores.find(v=>v.matricula==='100').compartilhamentos,2+1+3+1); // jan (antes do início) fica de fora
  assert.equal(tudo.vendedores.find(v=>v.matricula==='100').ultimaAtividade,30);
  assert.equal(tudo.totais.ofertas,3); // a, b e x (x aparece nos dois meses e conta uma vez)
  assert.equal(tudo.campanhas.join(),'natal');
  assert.equal((await pedir('natal')).vendedores.find(v=>v.matricula==='100').compartilhamentos,5);
  assert.equal((await pedir('__sem__')).vendedores.find(v=>v.matricula==='100').compartilhamentos,2);
});

test('verificação automática dos links: ordem de prioridade, só ativos e respeita os prazos',async()=>{
  const c=vm.createContext({console:{warn(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,fetch:async()=>({ok:true,status:200,json:async()=>null,headers:{get:()=>'e'}})});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const agora=Date.parse('2026-12-16T12:00:00Z'),h=n=>new Date(agora-n*3600000).toISOString();
  const linha=(m,ativo='ATIVO')=>[m,'x','107','','','','OK',ativo];
  const core={linhas:[[],linha('101'),linha('102'),linha('103'),linha('104'),linha('105'),linha('106'),linha('107','INATIVO'),linha('108')],
    links:[{matricula:'102',status:'inativo',verificadoEm:h(30)},   // inativo há mais de 1 dia -> prioridade 1
      {matricula:'103',status:'inativo',verificadoEm:h(3)},          // inativo há 3 h -> ainda não
      {matricula:'104',status:'redirecionamento',verificadoEm:h(24*8)}, // ok há 8 dias -> prioridade 2
      {matricula:'105',status:'redirecionamento',verificadoEm:h(24*2)}, // ok há 2 dias -> ainda não
      {matricula:'106',status:'erro',verificadoEm:h(48)}]};              // erro há 2 dias -> prioridade 1
  const ids=vm.runInContext('proximosLinks',c)(core,agora);
  assert.equal(Array.from(ids).join(),'101,108,106,102,104'); // nunca verificados, depois inativo/erro (o mais antigo antes), depois ativos antigos
});

test('painel do gerente: e-commerce sempre pela verificação mais recente e avisos das solicitações resolvidas dele',async()=>{
  const agora=Date.now(),h=n=>new Date(agora-n*3600000).toISOString();
  const sol=(id,ger,mat,status,rev,ct='NAO')=>JSON.stringify([id,h(50),ger,'x','7',mat,'Nome '+mat,'65999990000','profissional',ct,status,'',rev,'adm']);
  const db={base:{contagemDesde:'2000-01',config:{gerentes:JSON.stringify([['900','Ger','7','ATIVO','r','']])},
    painelFiliais:{f7:JSON.stringify({localidade:'Cuiabá',vendedores:[{matricula:'100',nome:'Ana',ativo:true,eCommerce:'LINK_NAO_LOCALIZADO'},{matricula:'101',nome:'Bia',ativo:true,eCommerce:'INCONCLUSIVO'}]})},
    linksStatus:{m100:'LINK_VERIFICADO'}, // verificado depois de a lista ser gerada
    contagem:{},
    solicitacoes:{a:sol('a','900','100','CONCLUIDO',h(1)),b:sol('b','900','101','REJEITADO',h(2)),c:sol('c','900','101','PENDENTE',h(1)),
      d:sol('d','901','100','CONCLUIDO',h(1)),e:sol('e','900','100','CONCLUIDO',h(24*20),'SIM')}}};
  const c=vm.createContext({console:{warn(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,fetch:async url=>{
    url=String(url);const ok=v=>({ok:true,status:200,json:async()=>v,headers:{get:()=>'e'}});
    if(url.includes('oauth2'))return ok({access_token:'t'});
    let o=db;for(const k of new URL(url).pathname.slice(1).replace('.json','').split('/'))o=o?.[k];return ok(o??null);
  }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
  const r=await vm.runInContext('painelContado',c)({matriculaGerente:'900',mes:'todos'},env);
  assert.equal(r.vendedores.find(v=>v.matricula==='100').eCommerce,'LINK_VERIFICADO');
  assert.equal(r.vendedores.find(v=>v.matricula==='101').eCommerce,'INCONCLUSIVO');
  // só as do próprio gerente, já resolvidas e recentes (a pendente, a de outro gerente e a de 20 dias ficam de fora)
  assert.equal(Array.from(r.solicitacoes).map(s=>s.id+':'+s.status).join(),'a:CONCLUIDO,b:REJEITADO');
});

test('verificar links guarda a situação de cada vendedor para o portal dos gerentes (erro não apaga o que já estava certo)',async()=>{
  const gravado=[];
  const c=vm.createContext({console:{warn(){}},crypto:crypto.webcrypto,TextEncoder,URL,URLSearchParams,btoa,atob,AbortSignal,fetch:async(url,op={})=>{
    url=String(url);const ok=v=>({ok:true,status:200,json:async()=>v,headers:{get:()=>'e'}});
    if(url.includes('oauth2'))return ok({access_token:'t'});
    if(url.includes('martinello.com.br/parceiros/')){
      const m=url.split('/').pop();
      if(m==='100')return {status:302,headers:{get:()=>'https://www.martinello.com.br/loja'},bodyUsed:false,body:{cancel(){}},text:async()=>''};
      if(m==='101')return {status:302,headers:{get:()=>'http://localhost:55191/'},bodyUsed:false,body:{cancel(){}},text:async()=>''};
      throw new Error('rede');
    }
    if(op.method==='PATCH')gravado.push({url,corpo:JSON.parse(op.body)});
    return ok(null);
  }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
  await vm.runInContext('verificarLinks',c)({matriculas:['100','101','102']},'adm@x',env);
  const p=gravado.find(g=>g.url.includes('linksStatus'));
  assert.deepEqual(JSON.parse(JSON.stringify(p.corpo)),{m100:'LINK_VERIFICADO',m101:'LINK_NAO_LOCALIZADO'});
});

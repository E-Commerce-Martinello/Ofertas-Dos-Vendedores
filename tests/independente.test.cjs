const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),vm=require('node:vm');
const {privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}});
const Telefones=require('../shared/telefones.js'),Derivados=require('../model/derivados.js');
const ORIGEM='https://e-commerce-martinello.github.io';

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

test('cálculo no navegador: pedido presente no grupo é associado como pendente; repetido não valida',()=>{
  const {core,vendedores,pedidos}=cenario(),saida=Derivados.calcular({core,vendedores,pedidos},Telefones);
  const extra=m=>saida.extras.find(r=>r[0]===m);
  assert.equal(extra('101')[4],'65994445566','pedido no grupo é associado ao campo vazio');
  assert.deepEqual(saida.status.m101,{a:true,t:false},'associado fica pendente até o administrador validar');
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
      if(metodo==='DELETE'){delete pai[k];return ok(null);}
      return ok(pai[k]??null);
    }});
  vm.runInContext(fs.readFileSync('infrastructure/cloudflare/worker.mjs','utf8').replace('export default','this.W='),c);
  const env={FIREBASE_SERVICE_ACCOUNT:JSON.stringify({client_email:'r@x',private_key:privateKey})};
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
test('limite diário é contado no Firebase (acessos), mas inícios de compartilhamento não têm limite',async()=>{
  const dia=new Date(Date.now()-4*3600000).toISOString().slice(0,10).replace(/-/g,'');
  const a=ambiente({limite:{[dia]:{acesso_portal:4000,inicio_compartilhamento:999999}}});
  assert.equal((await a.evento({action:'registrarVisita',sessionId:'vis_123456789'})).gravado,false);
  assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'100'})).gravado,true);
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
test('limpeza diária apaga só o que passou do prazo',async()=>{
  const velho=new Date(Date.now()-200*86400000).toISOString(),novo=new Date().toISOString();
  const a=ambiente({contatos:{a:{confirmadoEm:velho},b:{confirmadoEm:novo}},revisao:{}});
  await a.api('sincronizarAdmin',{revisions:{core:'r1',contatos:'1',campanhas:'1',dashboard:'1',auditoria:'1',acessos:'1'}});
  assert.deepEqual(Object.keys(a.db.base.contatos),['b']);assert.ok(a.db.base.limpeza);
});
test('antispam: 20 inícios em 10 minutos passam; o 21º bloqueia, avisa o painel e a consulta mostra o bloqueio',async()=>{
  const a=ambiente();
  for(let i=0;i<20;i++)assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'100'})).gravado,true);
  const r=await a.evento({action:'registrar',ofertaId:'1',matricula:'100'});
  assert.equal(r.gravado,false);assert.equal(r.bloqueado,true);assert.ok(r.bloqueadoAte>Date.now()+25*60000&&r.bloqueadoAte<Date.now()+35*60000);
  const [dia]=Object.values(a.db.base.eventos);assert.equal(Object.keys(dia).length,20,'o início bloqueado não é contado');
  // matrícula seguinte não é afetada
  assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'101'})).gravado,true);
  // o vendedor bloqueado continua bloqueado nos próximos cliques e a consulta pública informa até quando
  assert.equal((await a.evento({action:'registrar',ofertaId:'2',matricula:'100'})).bloqueado,true);
  const c=await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=100');
  assert.equal(c.ativo,true);assert.ok(c.bloqueadoAte>Date.now());
  assert.equal((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=101')).bloqueadoAte,undefined);
  // painel: lista e libera
  const lista=(await a.api('listarBloqueios')).resultado;
  assert.equal(lista.ativos.length,1);assert.equal(lista.ativos[0].matricula,'100');assert.equal(lista.ativos[0].nivel,1);
  assert.equal(lista.alertas.length,1);assert.equal(lista.limite.max,20);
  assert.equal((await a.api('desbloquearVendedor',{matricula:'100'})).ok,true);
  assert.equal((await a.api('listarBloqueios')).resultado.ativos.length,0);
  assert.equal((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=100')).bloqueadoAte,undefined);
  assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'100'})).gravado,true);
  assert.equal((await a.api('desbloquearVendedor',{matricula:'abc'})).ok,false);
});
test('antispam: reincidência no mesmo dia aumenta o bloqueio (2 h e depois até liberar)',async()=>{
  const a=ambiente();
  const estourar=async()=>{for(let i=0;i<30;i++){const r=await a.evento({action:'registrar',ofertaId:'1',matricula:'100'});if(r.bloqueado)return r.bloqueadoAte;}};
  const liberarTempo=()=>{a.db.base.bloqueios.m100.ate=Date.now()-1;a.db.base.antispam={};};
  const t1=await estourar();assert.ok(t1-Date.now()<31*60000);
  liberarTempo();const t2=await estourar();assert.ok(t2-Date.now()>115*60000&&t2-Date.now()<125*60000);
  liberarTempo();const t3=await estourar();assert.ok(t3-Date.now()>300*86400000,'3º bloqueio só sai por liberação do administrador');
});
test('antispam: reenvio do mesmo clique não conta em dobro e acessos não entram na regra',async()=>{
  const a=ambiente();
  for(let i=0;i<5;i++)await a.evento({action:'registrar',ofertaId:'1',matricula:'100',requestId:'ev_1700000000_repetido1'});
  assert.equal(Object.values(a.db.base.antispam)[0].m100,1);
  for(let i=0;i<25;i++)assert.notEqual((await a.evento({action:'registrarVisita',sessionId:'vis_'+String(i).padStart(10,'0')})).bloqueado,true);
});

test('antispam: regras alteradas no painel mudam o limite, valem para o próximo clique e ficam na auditoria',async()=>{
  const a=ambiente();
  assert.deepEqual({...(await a.api('listarConfigAntispam')).resultado},{ativo:true,max:20,janelaMin:10,bloqueio1Min:30,bloqueio2Min:120});
  const salvo=await a.api('salvarConfigAntispam',{ativo:true,max:3,janelaMin:5,bloqueio1Min:10,bloqueio2Min:60});
  assert.equal(salvo.ok,true);assert.equal(salvo.resultado.max,3);
  assert.equal(a.db.base.config.antispam.janelaMin,5);
  for(let i=0;i<3;i++)assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'100'})).gravado,true);
  const r=await a.evento({action:'registrar',ofertaId:'1',matricula:'100'});
  assert.equal(r.bloqueado,true);assert.ok(r.bloqueadoAte-Date.now()>9*60000&&r.bloqueadoAte-Date.now()<11*60000,'1º bloqueio usa o tempo configurado');
  assert.equal((await a.api('listarBloqueios')).resultado.limite.max,3);
  assert.equal(Object.values(a.db.base.auditoria||{}).some(x=>x.acao==='antispam_alterado'&&/3 ofertas em 5 min/.test(x.resumo)),true);
});
test('antispam desligado não bloqueia nem avisa; valores fora da faixa são recusados',async()=>{
  const a=ambiente();
  await a.api('salvarConfigAntispam',{ativo:true,max:2,janelaMin:10,bloqueio1Min:30,bloqueio2Min:120});
  for(let i=0;i<3;i++)await a.evento({action:'registrar',ofertaId:'1',matricula:'100'});
  assert.ok((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=100')).bloqueadoAte>0);
  await a.api('salvarConfigAntispam',{ativo:false,max:2,janelaMin:10,bloqueio1Min:30,bloqueio2Min:120});
  assert.equal((await a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula=100')).bloqueadoAte,undefined,'desligado libera todos');
  for(let i=0;i<6;i++)assert.equal((await a.evento({action:'registrar',ofertaId:'1',matricula:'101'})).gravado,true);
  for(const ruim of [{max:1},{max:501},{janelaMin:0},{janelaMin:121},{bloqueio1Min:0},{bloqueio2Min:1441},{max:'abc'},{ativo:'sim'}]){
    const r=await a.api('salvarConfigAntispam',{ativo:true,max:20,janelaMin:10,bloqueio1Min:30,bloqueio2Min:120,...ruim});
    assert.equal(r.ok,false,JSON.stringify(ruim));
  }
  assert.equal(a.db.base.config.antispam.ativo,false,'recusas não alteram o que estava salvo');
});

test('link de parceiros: só vendedor ativo com link verificado; os demais recebem linkVerificado=false',async()=>{
  const a=ambiente(),q=m=>a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula='+m);
  assert.equal((await q('100')).linkVerificado,true,'espelho diz redirecionamento');
  assert.equal(a.db.base.linksStatus.m100,'LINK_VERIFICADO','situação do espelho fica guardada');
  const sem=await q('103');assert.equal(sem.ativo,true);assert.equal(sem.linkVerificado,false,'nunca verificada: sem link de parceiros');
  assert.equal(a.db.base.linksStatus.m103,undefined,'nada é gravado para quem nunca foi verificado');
  assert.equal((await q('102')).linkVerificado,false,'inativo');
  // a verificação mais recente manda: inconclusivo tira o link; verificado devolve
  a.db.base.linksStatus.m100='INCONCLUSIVO';assert.equal((await q('100')).linkVerificado,false);
  a.db.base.linksStatus.m103='LINK_VERIFICADO';assert.equal((await q('103')).linkVerificado,true);
  a.db.base.linksStatus.m103='LINK_NAO_LOCALIZADO';assert.equal((await q('103')).linkVerificado,false);
});

const rev=(a,d)=>a.evento({action:'solicitarRevisao',...d});
test('revisão do vendedor: telefone obrigatório, entra na lista única com origem e o que foi pedido',async()=>{
  const a=ambiente();
  assert.equal((await rev(a,{matricula:'103',pedeCadastro:'true'})).ok,false,'sem telefone não há pedido de cadastro');
  assert.equal((await rev(a,{matricula:'103',telefone:'123',tipoTelefone:'pessoal',pedeCadastro:'true'})).ok,false,'telefone inválido');
  assert.equal((await rev(a,{matricula:'999',telefone:'65992223344',tipoTelefone:'pessoal'})).ok,false,'fora da base não pede');
  const r=await rev(a,{matricula:'103',telefone:'65992223344',tipoTelefone:'pessoal',pedeCadastro:'true'});
  assert.equal(r.ok,true);assert.equal(r.registrado,true);assert.equal(r.pede,'CF');
  assert.equal(a.db.base.pedidosFeitos.m103,true,'o portal passa a ver o telefone como solicitado');
  assert.deepEqual(Object.values(a.db.base.pedidosTelefone).map(v=>[...v]),[['103','65992223344','pessoal']]);
  const lista=(await a.api('listarSolicitacoesGerentes')).resultado.pedidos;
  assert.equal(lista.length,1);
  const p=lista[0];assert.equal(p.origem,'VENDEDOR');assert.equal(p.pede,'CF');assert.equal(p.matricula,'103');assert.equal(p.nome,'Duda');
  assert.equal(p.filial,'8');assert.equal(p.telefone,'65992223344');assert.equal(p.tipo,'pessoal');assert.equal(p.status,'PENDENTE');
  assert.equal(p.observacao,'','sem declaração de grupo: a validação do grupo vem da lista importada');assert.equal(p.gerenteMatricula,'');
  // repetido não duplica; a consulta do portal já sabe que há pedido
  const de=await rev(a,{matricula:'103',telefone:'65992223344',tipoTelefone:'pessoal',pedeCadastro:'true'});
  assert.equal(de.duplicado,true);assert.equal((await a.api('listarSolicitacoesGerentes')).resultado.pedidos.length,1);
  assert.equal((await a.consulta('action=consultarTelefone&requestId=q_12345678&matricula=103')).solicitado,true);
  assert.equal(Object.values(a.db.base.auditoria||{}).some(x=>x.acao==='solicitacao_vendedor_criada'),true);
});
test('revisão do vendedor: pedido só de telefone ganha o cadastro depois, no mesmo registro',async()=>{
  const a=ambiente();
  assert.equal((await rev(a,{matricula:'103',telefone:'65992223344',tipoTelefone:'profissional'})).pede,'F');
  const depois=await rev(a,{matricula:'103',telefone:'65992223344',tipoTelefone:'profissional',pedeCadastro:'true'});
  assert.equal(depois.atualizado,true);assert.equal(depois.pede,'CF');
  const lista=(await a.api('listarSolicitacoesGerentes')).resultado.pedidos;
  assert.equal(lista.length,1);assert.equal(lista[0].pede,'CF');
});
test('revisão do vendedor: telefone já validado pede o cadastro sem digitar; quem está em dia não pede',async()=>{
  const a=ambiente();
  a.db.statusVendedor.m103={a:true,t:true};a.db.base.linksStatus={m103:'LINK_VERIFICADO'};
  assert.equal((await rev(a,{matricula:'103',pedeCadastro:'true'})).nada,true,'ativo, telefone validado e link verificado');
  a.db.base.linksStatus.m103='INCONCLUSIVO';
  const r=await rev(a,{matricula:'103',pedeCadastro:'true'});
  assert.equal(r.registrado,true);assert.equal(r.pede,'C');
  const [p]=(await a.api('listarSolicitacoesGerentes')).resultado.pedidos;
  assert.equal(p.telefone,'');assert.equal(p.pede,'C');
  assert.equal(a.db.base.pedidosFeitos?.m103,undefined,'sem telefone novo, nada de pedido de telefone');
  // inativo na base também pode pedir (reativação)
  a.db.base.vendedores.m102={l:JSON.stringify(['102','Caio','8','','','','DESLIGADO','INATIVO','','','t0','','PENDENTE'])};a.db.statusVendedor.m102={a:false,t:true};
  assert.equal((await rev(a,{matricula:'102',pedeCadastro:'true'})).registrado,true);
});
test('revisão do vendedor: consulta informa se a matrícula está na base; limite por IP',async()=>{
  const a=ambiente(),q=m=>a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula='+m);
  assert.equal((await q('103')).naBase,true);assert.equal((await q('100')).naBase,true);
  const fora=await q('777');assert.equal(fora.ativo,false);assert.equal(fora.naBase,false);
  let barrado=false;
  for(let i=0;i<14;i++){const r=await rev(a,{matricula:'777',telefone:'65992223344',tipoTelefone:'pessoal'});if(r.erro&&/Muitas tentativas/.test(r.erro))barrado=true;}
  assert.equal(barrado,true);
});
test('recusar telefone fecha o pedido do vendedor; se ele também pedia cadastro, fica só o cadastro',async()=>{
  const a=ambiente();
  await rev(a,{matricula:'103',telefone:'65992223344',tipoTelefone:'pessoal'});
  assert.equal((await a.api('recusarSolicitacaoTelefone',{matricula:'103',telefone:'65992223344'})).ok,true);
  assert.equal((await a.api('listarSolicitacoesGerentes')).resultado.pedidos[0].status,'REJEITADO');
  const b=ambiente();
  await rev(b,{matricula:'103',telefone:'65992223344',tipoTelefone:'pessoal',pedeCadastro:'true'});
  await b.api('recusarSolicitacaoTelefone',{matricula:'103',telefone:'65992223344'});
  const [p]=(await b.api('listarSolicitacoesGerentes')).resultado.pedidos;
  assert.equal(p.status,'PENDENTE');assert.equal(p.pede,'C');assert.equal(p.telefone,'');
});

test('derivados: g informa se o telefone validado está no grupo; sem lista do grupo, g não é publicado',()=>{
  const c=cenario();
  let saida=Derivados.calcular(c,Telefones);
  assert.deepEqual(saida.status.m100,{a:true,t:true,g:false},'validado, mas fora da lista do grupo');
  assert.equal('g' in saida.status.m101,false,'sem telefone validado não há g');
  c.core.grupo.participantes.push({telefone:'65992223344',nome:'Ana (100)'});
  assert.equal(Derivados.calcular(c,Telefones).status.m100.g,true);
  c.core.grupo.participantes=[];
  assert.equal('g' in Derivados.calcular(c,Telefones).status.m100,false,'lista do grupo indisponível: ninguém é tratado como fora');
});
test('publicarDerivados aceita g booleano e recusa outro tipo',async()=>{
  const a=ambiente(),r=(await a.api('consultarParaDerivar')).resultado;
  const saida=Derivados.calcular({core:JSON.parse(r.copia.json),vendedores:r.vendedores,pedidos:r.pedidos},Telefones);
  assert.equal((await a.api('publicarDerivados',{...saida,marca:50})).ok,true);
  assert.equal(a.db.statusVendedor.m100.g,false);
  const ruim=structuredClone(saida);ruim.status.m100.g='sim';
  assert.equal((await a.api('publicarDerivados',{...ruim,marca:60})).ok,false);
});
test('consulta da matrícula informa telefone, pedido de cadastro, grupo e link do grupo',async()=>{
  const a=ambiente({config:{contatos:{linkGrupo:'https://chat.whatsapp.com/ABC123',mensagemConvite:'x'}}});
  const q=m=>a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula='+m);
  let r=await q('103');
  assert.equal(r.fone,'pendente');assert.equal(r.cadastroSolicitado,false);assert.equal('noGrupo' in r,false);assert.equal('linkGrupo' in r,false);
  await rev(a,{matricula:'103',telefone:'65992223344',tipoTelefone:'pessoal',pedeCadastro:'true'});
  r=await q('103');assert.equal(r.fone,'solicitado');assert.equal(r.cadastroSolicitado,true);
  // pedido encerrado pelo administrador libera novo pedido de cadastro
  const [p]=(await a.api('listarSolicitacoesGerentes')).resultado.pedidos;
  assert.equal((await a.api('atualizarSolicitacaoGerente',{id:p.id,status:'REJEITADO',revision:p.revision})).ok,true);
  assert.equal((await q('103')).cadastroSolicitado,false);
  // grupo: só aparece com telefone validado e g publicado
  a.db.statusVendedor.m100={a:true,t:true,g:false};
  r=await q('100');assert.equal(r.fone,'validado');assert.equal(r.noGrupo,false);assert.equal(r.linkGrupo,'https://chat.whatsapp.com/ABC123');
  a.db.statusVendedor.m100={a:true,t:true,g:true};
  r=await q('100');assert.equal(r.noGrupo,true);assert.equal('linkGrupo' in r,false,'link do grupo só é entregue a quem está fora');
  a.db.statusVendedor.m100={a:true,t:true};
  assert.equal('noGrupo' in await q('100'),false);
  a.db.statusVendedor.m100={a:true,t:false,g:false};
  assert.equal('noGrupo' in await q('100'),false,'telefone não validado: o grupo não é informado');
});
test('pedido de cadastro sem digitar o telefone vale também quando o telefone já foi enviado e está em análise',async()=>{
  const a=ambiente();
  await rev(a,{matricula:'103',telefone:'65992223344',tipoTelefone:'pessoal'});
  // pedido do vendedor fechado, telefone ainda em análise (pedidosFeitos): pede só o cadastro
  const [p]=(await a.api('listarSolicitacoesGerentes')).resultado.pedidos;
  await a.api('atualizarSolicitacaoGerente',{id:p.id,status:'CONCLUIDO',revision:p.revision});
  const r=await rev(a,{matricula:'103',pedeCadastro:'true'});
  assert.equal(r.ok,true);assert.equal(r.pede,'C');
});

test('consulta pública: devolve só os 4 últimos dígitos do telefone validado, nunca o número, e só se validado',async()=>{
  const a=ambiente(),q=m=>a.consulta('action=consultarMatricula&requestId=ma_12345678&matricula='+m);
  a.db.statusVendedor.m103={a:true,t:true};
  const r=await q('103');assert.equal(r.fone,'validado');assert.equal(r.foneFinal,'4455','número validado no campo pessoal');
  assert.equal(JSON.stringify(r).includes('65993334455'),false,'o número inteiro nunca sai');assert.equal(JSON.stringify(r).includes('Duda'),false,'nem o nome');
  assert.equal((await q('104')).foneFinal,undefined,'sem validação não há final');
  assert.equal((await q('100')).foneFinal,undefined,'validado mas sem número legível no cadastro: só diz que está validado');
});
test('revisão do vendedor: telefone validado só aceita número novo como pedido de ALTERAÇÃO e nada muda sozinho',async()=>{
  const a=ambiente(),novo={matricula:'103',telefone:'65981112233',tipoTelefone:'pessoal'};
  a.db.statusVendedor.m103={a:true,t:true};a.db.base.linksStatus={m103:'LINK_VERIFICADO'};
  assert.equal((await rev(a,novo)).nada,true,'sem a marca de alteração, telefone validado não pede nada');
  const r=await rev(a,{...novo,alterarTelefone:'true'});assert.equal(r.ok,true);assert.equal(r.registrado,true);assert.equal(r.pede,'F');
  const p=(await a.api('listarSolicitacoesGerentes')).resultado.pedidos[0];
  assert.equal(p.telefone,'65981112233');assert.match(p.observacao,/ALTERAÇÃO de número já validado/);
  assert.equal(a.db.statusVendedor.m103.t,true,'o telefone validado continua valendo até um administrador decidir');
  assert.equal(a.db.base.vendedores.m103.f.includes('65981112233'),false,'o cadastro não é alterado');
  assert.equal((await rev(a,{...novo,alterarTelefone:'true'})).duplicado,true,'repetido não duplica');
  assert.equal((await rev(a,{matricula:'103',alterarTelefone:'true'})).nada,true,'sem número novo não há alteração');
});

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const source=f=>fs.readFileSync(f,'utf8');
const Tel=require('../shared/telefones.js');
function montar(resposta,{hoje='2026-12-30'}={}){
  const els={},local=new Map(),posts=[];
  const el=id=>els[id]??={id,value:'',checked:false,hidden:false,textContent:'',innerHTML:'',href:'',focus(){}};
  const storage={getItem:k=>local.get(k)??null,setItem:(k,v)=>local.set(k,String(v))};
  const Coletor={consultar:async()=>({disponivel:true,...resposta}),endpointEventos:()=>'https://w.test/portal-evento'};
  const fetch=async(url,o)=>{posts.push(Object.fromEntries(new URLSearchParams(o.body)));return {json:async()=>({ok:true})};};
  const p=new Function('document','CONFIG','localStorage','ColetorPublico','Telefones','fetch','location','URLSearchParams',
    source('model/telefone-portal.js')+';return TelefonePortal;')({getElementById:el},{environment:'OFICIAL'},storage,Coletor,Tel,fetch,{origin:'https://x'},URLSearchParams);
  p._hoje=()=>hoje;
  return {p,el,posts,local};
}
const base={ativo:true,naBase:true,linkVerificado:true};
test('modal: situação e só as opções pendentes (telefone + cadastro)',async()=>{
  const m=montar({ativo:true,naBase:true,linkVerificado:false,fone:'pendente'});
  await m.p.consultarMatricula('100');
  const tarefa=m.p.conferir('100',true);
  const html=m.el('portalSituacao').innerHTML;
  assert.match(html,/CADASTRO<\/span><b>Sem cadastro no e-commerce/);assert.match(html,/TELEFONE<\/span><b>Não informado/);assert.doesNotMatch(html,/GRUPO/);
  assert.equal(m.el('portalBlocoTelefone').hidden,false);assert.equal(m.el('portalBlocoCadastro').hidden,false);
  assert.equal(m.el('portalTelefoneSalvar').hidden,false);assert.equal(m.el('portalGrupoLink').hidden,true);
  assert.equal(m.el('portalTelefoneCancelar').textContent,'CANCELAR');
  m.p.dispensar();assert.equal(await tarefa,false,'vendedor ativo sem telefone não segue ao cancelar');
});
test('modal: tudo validado e fora do grupo mostra só a situação e o botão do grupo',async()=>{
  const m=montar({...base,fone:'validado',noGrupo:false,linkGrupo:'https://chat.whatsapp.com/ABC123'});
  await m.p.consultarMatricula('100');
  const tarefa=m.p.conferir('100',true);
  const html=m.el('portalSituacao').innerHTML;
  assert.match(html,/CADASTRO<\/span><b>Ativo/);assert.match(html,/TELEFONE<\/span><b>Validado/);assert.match(html,/GRUPO DE OFERTAS<\/span><b>Fora do grupo/);
  assert.equal(m.el('portalBlocoTelefone').hidden,true);assert.equal(m.el('portalBlocoCadastro').hidden,true);assert.equal(m.el('portalTelefoneSalvar').hidden,true);
  assert.equal(m.el('portalGrupoLink').hidden,false);assert.equal(m.el('portalGrupoLink').href,'https://chat.whatsapp.com/ABC123');
  assert.equal(m.el('portalTelefoneCancelar').textContent,'CONTINUAR');
  m.p.dispensar();assert.equal(await tarefa,true);
  // no mesmo dia não volta a aparecer
  assert.equal(await m.p.conferir('100',true),true);
});
test('modal: enviar telefone e cadastro juntos manda um só pedido e registra o envio',async()=>{
  const m=montar({ativo:true,naBase:true,linkVerificado:false,fone:'pendente'});
  await m.p.consultarMatricula('100');
  const tarefa=m.p.conferir('100',true);
  m.el('portalTelefoneNumero').value='(65) 9 9222-3344';m.el('portalTelefoneTipo').value='pessoal';m.el('portalTelefoneGrupo').checked=true;m.el('portalSolicitarCadastro').checked=true;
  await m.p.enviar();
  assert.equal(await tarefa,true);
  assert.equal(m.posts.length,1);
  assert.deepEqual({a:m.posts[0].action,m:m.posts[0].matricula,t:m.posts[0].telefone,tp:m.posts[0].tipoTelefone,g:m.posts[0].declaraGrupo,c:m.posts[0].pedeCadastro},
    {a:'solicitarRevisao',m:'100',t:'65992223344',tp:'pessoal',g:'true',c:'true'});
  assert.deepEqual({...m.p.enviou},{telefone:true,cadastro:true});assert.equal(m.p.cadastroSolicitado,true);
  assert.equal(m.p.revisaoRecente('100'),true);
});
test('modal: telefone obrigatório quando falta; só cadastro (telefone validado) não pede número',async()=>{
  const a=montar({ativo:true,naBase:true,linkVerificado:false,fone:'pendente'});await a.p.consultarMatricula('100');a.p.conferir('100',true);
  a.el('portalTelefoneNumero').value='123';await a.p.enviar();
  assert.match(a.el('portalTelefoneErro').textContent,/11 dígitos/);assert.equal(a.posts.length,0);
  a.el('portalTelefoneNumero').value='(65) 9 9222-3344';await a.p.enviar();
  assert.match(a.el('portalTelefoneErro').textContent,/tipo do telefone/);assert.equal(a.posts.length,0);
  const b=montar({ativo:false,naBase:true,linkVerificado:false,fone:'validado',noGrupo:true});await b.p.consultarMatricula('100');
  const tarefa=b.p.conferir('100',false);
  assert.equal(b.el('portalBlocoTelefone').hidden,true);assert.equal(b.el('portalBlocoCadastro').hidden,false);
  assert.equal(b.el('portalTelefoneCancelar').textContent,'AGORA NÃO, CONTINUAR');
  b.el('portalSolicitarCadastro').checked=false;await b.p.enviar();
  assert.match(b.el('portalTelefoneErro').textContent,/Solicitar cadastro|continuar/);assert.equal(b.posts.length,0);
  b.el('portalSolicitarCadastro').checked=true;await b.p.enviar();
  assert.equal(await tarefa,true);assert.equal(b.posts[0].telefone,undefined);assert.equal(b.posts[0].pedeCadastro,'true');
});
test('portal: o aviso destaca o link padrão após o pedido e não há mais botão de solicitar no aviso',()=>{
  const fonte=source('presenter/index-presenter.js');
  assert.match(fonte,/TelefonePortal\.conferir\(matricula,ativo\)/);
  assert.match(fonte,/_avisarNaoVendedor\(matricula,semEcommerce,TelefonePortal\.enviou\.cadastro===true\)/);
  assert.match(fonte,/Pedido de cadastro em análise/);
  const html=source('index.html');
  assert.match(html,/id="portalGrupoLink"[^>]*href="#"/);assert.match(html,/ENTRAR NO GRUPO DE OFERTAS/);
});

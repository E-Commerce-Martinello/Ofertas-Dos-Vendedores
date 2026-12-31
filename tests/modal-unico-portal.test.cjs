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
  assert.match(html,/CADASTRO<\/span><b>Sem cadastro</);assert.match(html,/TELEFONE<\/span><b>Não informado/);assert.doesNotMatch(html,/GRUPO/);
  assert.equal(m.el('portalBlocoTelefone').hidden,false);
  assert.equal(m.el('portalTelefoneSalvar').hidden,false);assert.equal(m.el('portalGrupoLink').hidden,true);
  assert.equal(m.el('portalTelefoneCancelar').textContent,'CANCELAR');
  m.p.dispensar();assert.equal(await tarefa,false,'vendedor ativo sem telefone não segue ao cancelar');
});
test('modal: tudo validado e fora do grupo mostra só a situação e o botão do grupo',async()=>{
  const m=montar({...base,fone:'validado',noGrupo:false,linkGrupo:'https://chat.whatsapp.com/ABC123'});
  await m.p.consultarMatricula('100');
  const tarefa=m.p.conferir('100',true);
  const html=m.el('portalSituacao').innerHTML;
  assert.match(html,/CADASTRO<\/span><b>Ativo/);assert.match(html,/TELEFONE<\/span><b>Validado/);assert.match(html,/GRUPO<\/span><b>Fora do grupo/);
  assert.equal(m.el('portalBlocoTelefone').hidden,true);assert.equal(m.el('portalTelefoneSalvar').hidden,true);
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
  m.el('portalTelefoneNumero').value='(65) 9 9222-3344';m.el('portalTelefoneTipo').value='pessoal';
  await m.p.enviar();
  assert.equal(await tarefa,true);
  assert.equal(m.posts.length,1);
  assert.deepEqual({a:m.posts[0].action,m:m.posts[0].matricula,t:m.posts[0].telefone,tp:m.posts[0].tipoTelefone,g:m.posts[0].declaraGrupo,c:m.posts[0].pedeCadastro},
    {a:'solicitarRevisao',m:'100',t:'65992223344',tp:'pessoal',g:undefined,c:'true'});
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
  assert.equal(b.el('portalBlocoTelefone').hidden,true);assert.equal(b.el('portalTelefoneSalvar').hidden,false);assert.equal(b.el('portalTelefoneSalvar').textContent,'SOLICITAR MEU CADASTRO','só cadastro: o pedido é direto, sem caixa de seleção');
  assert.equal(b.el('portalTelefoneCancelar').textContent,'AGORA NÃO, CONTINUAR');
  await b.p.enviar();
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

test('Minha situação: pede a matrícula, mostra cadastro, telefone com final e grupo, e oferece trocar o número e entrar no grupo',async()=>{
  const m=montar({...base,fone:'validado',foneFinal:'5678',noGrupo:false,linkGrupo:'https://chat.whatsapp.com/ABC123'});
  m.p.abrirConsulta();
  assert.equal(m.el('portalConsulta').hidden,false);assert.equal(m.el('portalTelefoneIntro').hidden,true);assert.equal(m.el('portalTelefoneModal').hidden,false);
  assert.equal(m.el('portalTelefoneCancelar').textContent,'FECHAR');
  m.el('portalConsultaMatricula').value='abc';await m.p.consultar();assert.match(m.el('portalTelefoneErro').textContent,/matrícula/);assert.equal(m.el('portalConsulta').hidden,false,'matrícula inválida não consulta');
  m.el('portalConsultaMatricula').value='100';await m.p.consultar();
  const html=m.el('portalSituacao').innerHTML;
  assert.match(html,/CADASTRO<\/span><b>Ativo/);assert.match(html,/TELEFONE<\/span><b>Validado · final 5678/);assert.match(html,/GRUPO<\/span><b>Fora do grupo/);
  assert.doesNotMatch(html,/6599|\(65\)/,'nenhum número aparece, só o final');
  assert.equal(m.el('portalConsulta').hidden,true);assert.equal(m.el('portalAlterarNumero').hidden,false);assert.equal(m.el('portalConsultaOutra').hidden,false);
  assert.equal(m.el('portalGrupoLink').hidden,false);assert.equal(m.el('portalGrupoLink').href,'https://chat.whatsapp.com/ABC123');
  assert.equal(m.el('portalBlocoTelefone').hidden,true,'o formulário só abre ao tocar em alterar');assert.equal(m.el('portalTelefoneCancelar').textContent,'FECHAR');
});
test('Minha situação: tudo certo não mostra pendências; matrícula fora da base orienta falar com o gerente',async()=>{
  const m=montar({...base,fone:'validado',foneFinal:'5678',noGrupo:true});
  m.p.abrirConsulta();m.el('portalConsultaMatricula').value='100';await m.p.consultar();
  assert.equal(m.el('portalTelefoneIntroTexto').textContent,'Está tudo certo.');assert.equal(m.el('portalGrupoLink').hidden,true);assert.match(m.el('portalSituacao').innerHTML,/GRUPO<\/span><b>No grupo/);
  const fora=montar({ativo:false,naBase:false,linkVerificado:false});
  fora.p.abrirConsulta();fora.el('portalConsultaMatricula').value='999';await fora.p.consultar();
  assert.match(fora.el('portalTelefoneIntroTexto').textContent,/gerente/);assert.equal(fora.el('portalAlterarNumero').hidden,true);
});
test('Minha situação: trocar o número manda pedido de alteração, mantém o telefone validado e confirma sem fechar',async()=>{
  const m=montar({...base,fone:'validado',foneFinal:'5678',noGrupo:true});
  m.p.abrirConsulta();m.el('portalConsultaMatricula').value='100';await m.p.consultar();
  m.p.alterarNumero();
  assert.equal(m.el('portalBlocoTelefone').hidden,false);assert.equal(m.el('portalAlteracaoAviso').hidden,false);assert.equal(m.el('portalTelefoneSalvar').hidden,false);assert.equal(m.el('portalAlterarNumero').hidden,true);
  m.el('portalTelefoneNumero').value='(65) 9 8111-2233';m.el('portalTelefoneTipo').value='';await m.p.enviar();
  assert.match(m.el('portalTelefoneErro').textContent,/tipo/);assert.equal(m.posts.length,0);
  m.el('portalTelefoneTipo').value='pessoal';await m.p.enviar();
  assert.equal(m.posts.length,1);assert.equal(m.posts[0].alterarTelefone,'true');assert.equal(m.posts[0].telefone,'65981112233');
  assert.equal(m.p.fone,'validado','o telefone continua validado até a revisão');
  assert.equal(m.el('portalTelefoneModal').hidden,false,'não fecha: mostra a confirmação');assert.equal(m.el('portalTelefoneOk').hidden,false);assert.match(m.el('portalTelefoneOk').textContent,/continua valendo/);
  assert.equal(m.el('portalBlocoTelefone').hidden,true);assert.equal(m.el('portalTelefoneSalvar').hidden,true);
});
test('consulta pública só aceita final de 4 dígitos; outra coisa é ignorada',async()=>{
  const m=montar({...base,fone:'validado',foneFinal:'65992223344'});await m.p.consultarMatricula('100');assert.equal(m.p.foneFinal,'');
  assert.doesNotMatch(m.p._situacaoHtml(true,m.p.pendencias(true)),/final/);
});
test('modal: sem caixas de seleção de cadastro e de grupo; o pedido de cadastro vai sempre e nada é declarado sobre o grupo',()=>{
  const html=source('index.html'),js=source('model/telefone-portal.js');
  for(const id of ['portalSolicitarCadastro','portalBlocoCadastro','portalTelefoneGrupo','portal-checkbox-grupo'])assert.equal(html.includes(id)||js.includes(id),false,id);
  assert.equal(js.includes('declaraGrupo'),false);
});

test('cadastro pendente sem pedido: o modal volta em TODA oferta; convite só do grupo continua uma vez por dia',async()=>{
  const m=montar({ativo:true,naBase:true,linkVerificado:false,fone:'validado',noGrupo:true});
  await m.p.consultarMatricula('100');
  let t=m.p.conferir('100',true);assert.equal(m.el('portalTelefoneModal').hidden,false);assert.equal(m.p.modalCadastroMostrado,true);
  m.p.dispensar();assert.equal(await t,true,'AGORA NÃO libera a oferta');
  m.el('portalTelefoneModal').hidden=true;
  t=m.p.conferir('100',true);assert.equal(m.el('portalTelefoneModal').hidden,false,'mesmo dia, nova oferta: o modal volta');
  m.p.dispensar();await t;
  // depois do pedido, não volta mais
  m.el('portalTelefoneModal').hidden=true;await m.p.consultarMatricula('100');m.p.cadastroSolicitado=true;
  assert.equal(await m.p.conferir('100',true),true);assert.equal(m.el('portalTelefoneModal').hidden,true);assert.equal(m.p.modalCadastroMostrado,false);
  const g=montar({...base,fone:'validado',noGrupo:false,linkGrupo:'https://chat.whatsapp.com/ABC123'});await g.p.consultarMatricula('100');
  let tg=g.p.conferir('100',true);assert.equal(g.p.modalCadastroMostrado,false);g.p.dispensar();await tg;g.el('portalTelefoneModal').hidden=true;
  assert.equal(await g.p.conferir('100',true),true);assert.equal(g.el('portalTelefoneModal').hidden,true,'convite do grupo: uma vez por dia');
});
test('aviso de não vendedor não repete o modal do cadastro, mas confirma o pedido enviado',()=>{
  const f=source('presenter/index-presenter.js');
  assert.match(f,/const jaViuModal=TelefonePortal\.modalCadastroMostrado&&TelefonePortal\.enviou\.cadastro!==true;/);
  assert.match(f,/if\(\(ativo===false\|\|semEcommerce\)&&!jaViuModal\)/);
});

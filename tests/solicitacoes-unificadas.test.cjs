const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

function montar(registros){
  const els={},chamadas=[];
  const el=id=>els[id]??={id,value:'',textContent:'',innerHTML:'',hidden:false,querySelectorAll:()=>[]};
  const ctx=vm.createContext({console,Intl,Date,Set,Map,Number,String,Math,
    document:{getElementById:el},UI:{ok(){},erro(){},confirmar:async()=>true},
    Telefones:{formato:v=>'fmt:'+v,campos:v=>v.fones||[]},
    AdminPresenter:{solicitacoesVisivel:()=>true},AdminSync:{},
    GoogleSheetsService:{_post:async()=>({resultado:{pedidos:[]}})},
    VendedoresPresenter:{registros,
      _fonesValidados:v=>(v.fones||[]).filter(f=>f.validado),_exibirTelefone:v=>v?'fmt:'+v:'—',_numeroPreferido:v=>v.fones?.[0]?.numero||'',
      _statusLink:l=>l?'<span>link:'+l.status+'</span>':'<span>link:nao-verificado</span>',
      abrirEdicao:m=>chamadas.push(['abrirEdicao',m]),abrirSolicitacaoTelefone:(...a)=>chamadas.push(['abrirTelefone',...a]),
      recusarSolicitacaoTelefone:async(...a)=>{chamadas.push(['recusar',...a]);}}});
  vm.runInContext(fs.readFileSync('shared/solicitacoes-gerentes.js','utf8')+';this.S=SolicitacoesGerentes;',ctx);
  vm.runInContext(fs.readFileSync('presenter/gerentes-solicitacoes-presenter.js','utf8')+';this.P=GerentesSolicitacoesPresenter;',ctx);
  return {P:ctx.P,el,chamadas,ctx};
}
const vendedores=[
  {matricula:'103',nome:'Duda',ativo:true,fones:[{numero:'65992223344',validado:false}],linkStatus:{status:'inconclusivo'}},
  {matricula:'102',nome:'Caio',ativo:false,fones:[{numero:'65991112233',validado:true}],linkStatus:{status:'inativo'}}];
const pedidos=[
  {id:'a1',criadoEm:'2026-12-30T12:00:00Z',gerenteMatricula:'',filial:'8',matricula:'103',nome:'Duda',telefone:'65992223344',tipo:'pessoal',contratoTemporario:false,status:'PENDENTE',observacao:'Declara estar no grupo: SIM',revision:'r',origem:'VENDEDOR',pede:'CF'},
  {id:'b2',criadoEm:'2026-12-30T12:05:00Z',gerenteMatricula:'900',filial:'8',matricula:'102',nome:'Caio',telefone:'65991112233',tipo:'profissional',contratoTemporario:false,status:'PENDENTE',observacao:'',revision:'r',origem:'GERENTE',pede:''},
  {id:'c3',criadoEm:'2026-12-30T12:10:00Z',gerenteMatricula:'',filial:'8',matricula:'102',nome:'Caio',telefone:'',tipo:'',contratoTemporario:false,status:'PENDENTE',observacao:'',revision:'r',origem:'VENDEDOR',pede:'C'}];

test('lista única: selo de origem, situação compacta e o que foi pedido, igual para vendedor e gerente',()=>{
  const {P,el}=montar(vendedores);P.pedidos=pedidos;P.renderizar();
  const html=el('solicitacoesGerentesLista').innerHTML;
  assert.equal((html.match(/sol-origem/g)||[]).length,3);
  assert.match(html,/>VENDEDOR<\/span>/);assert.match(html,/>GERENTE<\/span>/);
  assert.match(html,/Pedido do próprio vendedor/);assert.match(html,/Gerente 900/);
  // três selos por pedido, com o mesmo formato nas duas origens
  assert.equal((html.match(/class="sol-selo /g)||[]).length,9);
  assert.match(html,/sol-selo bom"><span>CADASTRO<\/span><b>ATIVO<\/b>/);assert.match(html,/sol-selo ruim"><span>CADASTRO<\/span><b>INATIVO<\/b>/);
  assert.match(html,/<span>TELEFONE<\/span><b>PENDENTE DE VALIDAÇÃO<\/b>/);assert.match(html,/<span>TELEFONE<\/span><b>VALIDADO<\/b>/);
  assert.match(html,/<span>E-COMMERCE<\/span><b>INCONCLUSIVO<\/b>/);assert.match(html,/<span>E-COMMERCE<\/span><b>NÃO LOCALIZADO<\/b>/);
  assert.match(html,/CADASTRO \+ VALIDAR TELEFONE/);assert.match(html,/PEDIDO DE CADASTRO/);
  assert.match(html,/Revisão do cadastro \+ Telefone pessoal: fmt:65992223344/);
  assert.match(html,/Informado pelo vendedor/);
  assert.equal((html.match(/data-recusar-fone=/g)||[]).length,1,'só o pedido do vendedor com telefone novo tem RECUSAR TELEFONE');
  assert.match(el('solicitacoesGerentesStatus').textContent,/3 solicitações exibidas/);
});
test('filtro de origem separa vendedores e gerentes; contagem de abertas na sub-aba',()=>{
  const {P,el}=montar(vendedores);P.pedidos=pedidos;
  el('solicitacoesGerentesOrigem').value='VENDEDOR';P.renderizar();
  assert.equal((el('solicitacoesGerentesLista').innerHTML.match(/<article/g)||[]).length,2);
  el('solicitacoesGerentesOrigem').value='GERENTE';P.renderizar();
  assert.equal((el('solicitacoesGerentesLista').innerHTML.match(/<article/g)||[]).length,1);
  P.atualizarContagem();assert.equal(el('subUsuariosSolicitacoesQtd').textContent,'3');assert.equal(el('subUsuariosSolicitacoesQtd').hidden,false);
});
test('revisar abre o cadastro (pedido sem telefone) ou o telefone; recusar telefone chama o fluxo existente',async()=>{
  const {P,chamadas}=montar(vendedores);P.pedidos=pedidos;
  P.abrir('c3');assert.deepEqual([...chamadas[0]],['abrirEdicao','102']);
  P.abrir('a1');assert.deepEqual([...chamadas[1]],['abrirTelefone','103','65992223344','pessoal',true]);
  await P.recusarTelefone('a1');assert.deepEqual([...chamadas[2]],['recusar','103','65992223344']);
});
test('pedido de gerente com CT temporário continua sem telefone e sem e-commerce',()=>{
  const {P,el}=montar(vendedores);
  P.pedidos=[{id:'d4',criadoEm:'2026-12-30T12:00:00Z',gerenteMatricula:'900',filial:'8',matricula:'103',nome:'Duda',telefone:'',tipo:'',contratoTemporario:true,status:'CT_TEMPORARIO',observacao:'',revision:'r',origem:'GERENTE',pede:''}];
  P.renderizar();const html=el('solicitacoesGerentesLista').innerHTML;
  assert.match(html,/CT TEMPORÁRIO/);assert.equal((html.match(/NÃO PRECISA/g)||[]).length,2);assert.doesNotMatch(html,/data-recusar-fone/);
});

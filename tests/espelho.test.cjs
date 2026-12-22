const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function servidor(codigo=200){
  const p={MART_AMBIENTE:'OFICIAL'},chamadas=[];
  const c=vm.createContext({console,Telefones:require('../infrastructure/apps-script/admin/Telefones.gs'),PropertiesService:{getScriptProperties:()=>({getProperty:k=>p[k]??null,setProperty:(k,v)=>p[k]=v,deleteProperty:k=>delete p[k]})},
    ScriptApp:{getOAuthToken:()=>'t'},UrlFetchApp:{fetch:(url,o)=>{chamadas.push({url,o});return{getResponseCode:()=>codigo};}}});
  vm.runInContext(fs.readFileSync('infrastructure/apps-script/admin/Refinamento.gs','utf8'),c);return{c,p,chamadas};
}
test('espelho desligado não envia; ligado envia uma vez por revisão',()=>{
  const s=servidor();s.c.mart19_publicarEspelho_('r1',{});assert.equal(s.chamadas.length,0);
  s.p.MART_ESPELHO_ATIVO='true';s.c.mart19_publicarEspelho_('r1',{linhas:[['a','']]});s.c.mart19_publicarEspelho_('r1',{});
  assert.equal(s.chamadas.length,2);assert.match(s.chamadas[1].url,/statusVendedor/);assert.match(s.chamadas[0].url,/portal-de-oferta.*\/cadastroAdmin\.json$/);
  assert.deepEqual(JSON.parse(JSON.parse(s.chamadas[0].o.payload).json),{linhas:[['a','']]});
});
test('recusa do Firebase não marca a revisão como publicada',()=>{
  const s=servidor(401);s.p.MART_ESPELHO_ATIVO='true';
  assert.throws(()=>s.c.mart19_publicarEspelho_('r1',{}),/401/);assert.equal(s.p.MART_ESPELHO_REV,undefined);
});
function painel(valor){
  const c=vm.createContext({console,setTimeout,clearTimeout,sufixoAmbiente:'',database:{ref:()=>({once:async()=>{if(valor instanceof Error)throw valor;return{val:()=>valor};}})}});
  vm.runInContext(fs.readFileSync('model/admin-sync.js','utf8')+';this.A=AdminSync;',c);
  const aplicados=[];c.A.aplicar=async r=>aplicados.push(r);c.A.coordenador={revisions:{}};return{A:c.A,aplicados};
}
test('painel abre pela cópia e informa a revisão ao servidor',async()=>{
  const {A,aplicados}=painel({revision:'r1',json:'{"linhas":[]}'});
  assert.equal(await A._abrirEspelho(),true);assert.equal(aplicados.length,1);assert.equal(A.coordenador.revisions.core,'r1');
});
test('sem cópia ou sem permissão, segue pela planilha',async()=>{
  for(const v of [null,new Error('PERMISSION_DENIED')]){const {A,aplicados}=painel(v);assert.equal(await A._abrirEspelho(),false);assert.equal(aplicados.length,0);}
});
test('status público traz só ativo e telefone validado',()=>{
  const c=vm.createContext({Telefones:require('../infrastructure/apps-script/admin/Telefones.gs')});
  vm.runInContext(fs.readFileSync('infrastructure/apps-script/admin/Refinamento.gs','utf8'),c);
  const linha=(m,fone,situacao,cadastro,status)=>[m,'Nome','1','',fone,'',situacao,cadastro,'','','','',status];
  const s=c.mart19_statusPublico_({linhas:[['matricula'],linha('100','65981234670','OK','ATIVO','VALIDADO'),linha('200','','DEMITIDO','ATIVO',''),
    linha('300','','OK','ATIVO',''),linha('300','','OK','ATIVO','')],extras:[],grupo:{}});
  assert.deepEqual(JSON.parse(JSON.stringify(s)),{m100:{a:true,t:true},m200:{a:false,t:false},m300:{a:false,t:false}});
});
test('portal do vendedor usa o Firebase e cai no coletor quando não há registro',async()=>{
  for(const [valor,esperado,chamadas] of [[{a:false,t:false},false,0],[null,true,1]]){
    let coletor=0;
    const c=vm.createContext({window:{},console,setTimeout,clearTimeout,sufixoAmbiente:'',database:{ref:()=>({once:async()=>({val:()=>valor})})},
      ColetorPublico:{consultar:async()=>{coletor++;return{disponivel:true,ativo:true};}}});
    vm.runInContext(fs.readFileSync('model/telefone-portal.js','utf8')+';this.T=TelefonePortal;',c);
    assert.equal(await c.T.consultarMatricula('100'),esperado);assert.equal(coletor,chamadas);
  }
});

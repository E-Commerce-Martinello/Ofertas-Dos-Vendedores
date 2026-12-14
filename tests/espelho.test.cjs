const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function servidor(codigo=200){
  const p={MART_AMBIENTE:'OFICIAL'},chamadas=[];
  const c=vm.createContext({console,PropertiesService:{getScriptProperties:()=>({getProperty:k=>p[k]??null,setProperty:(k,v)=>p[k]=v,deleteProperty:k=>delete p[k]})},
    ScriptApp:{getOAuthToken:()=>'t'},UrlFetchApp:{fetch:(url,o)=>{chamadas.push({url,o});return{getResponseCode:()=>codigo};}}});
  vm.runInContext(fs.readFileSync('infrastructure/apps-script/admin/Refinamento.gs','utf8'),c);return{c,p,chamadas};
}
test('espelho desligado não envia; ligado envia uma vez por revisão',()=>{
  const s=servidor();s.c.mart19_publicarEspelho_('r1',{});assert.equal(s.chamadas.length,0);
  s.p.MART_ESPELHO_ATIVO='true';s.c.mart19_publicarEspelho_('r1',{linhas:[['a','']]});s.c.mart19_publicarEspelho_('r1',{});
  assert.equal(s.chamadas.length,1);assert.match(s.chamadas[0].url,/portal-de-oferta.*\/cadastroAdmin\.json$/);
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

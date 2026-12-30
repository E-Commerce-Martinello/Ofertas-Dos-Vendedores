const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

function analytics(resposta){
  const chamadas=[];
  const ctx=vm.createContext({console,URLSearchParams,Date,Math,Number,String,JSON,
    CONFIG:{environment:'OFICIAL'},CampanhasPortal:{efetiva:()=>'natal'},sessionStorage:{},localStorage:{},window:{location:{origin:'https://x.test'}},
    ColetorPublico:{endpointEventos:()=>'https://w.test/portal-evento'},
    fetch:async(url,o)=>{chamadas.push({url,o});return {json:async()=>{if(resposta instanceof Error)throw resposta;return resposta;}};}});
  vm.runInContext(fs.readFileSync('model/analytics.js','utf8')+';this.A=AnalyticsService',ctx);
  return {A:ctx.A,chamadas};
}
const oferta={id:'1',tituloPagina:'TV'};

test('portal: início enviado em modo CORS, sem credenciais, e devolve o aviso do antispam',async()=>{
  const ate=Date.now()+1800000,{A,chamadas}=analytics({ok:true,bloqueado:true,bloqueadoAte:ate});
  const r=await A.registrarInicio(oferta,'100');
  assert.deepEqual({...r},{bloqueadoAte:ate});
  assert.equal(chamadas[0].o.mode,'cors');assert.equal(chamadas[0].o.credentials,'omit');assert.equal(chamadas[0].o.method,'POST');
});
test('portal: início normal devolve true; resposta ilegível não derruba o registro',async()=>{
  assert.equal(await analytics({ok:true,gravado:true}).A.registrarInicio(oferta,'100'),true);
  assert.equal(await analytics(new Error('x')).A.registrarInicio(oferta,'100'),true);
});
test('portal: página mostra o aviso e o clique é barrado antes do compartilhamento',()=>{
  const fonte=fs.readFileSync('presenter/index-presenter.js','utf8');
  assert.match(fonte,/TelefonePortal\.bloqueadoAte>Date\.now\(\)\)throw new Error\(this\._avisoBloqueio/);
  const clique=fonte.indexOf('async enviar()'),barra=fonte.indexOf('_bloqueioLocal?.ate>Date.now()',clique),share=fonte.indexOf('API.compartilharPreparado',clique);
  assert.ok(barra>clique&&barra<share,'a barra vem antes do Web Share e sem await antes dele');
  const trecho=fonte.slice(clique,share);assert.equal(/await /.test(trecho.slice(0,trecho.indexOf('API.compartilharPreparado'))&&trecho.slice(0,trecho.indexOf('this.enviando=true'))),false,'nenhum await antes do compartilhamento');
});

const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');

function portal({ativo,linkVerificado}){
  const avisos=[],els={};
  const el=id=>els[id]??={id,hidden:true,textContent:'',focus(){},};
  const ctx=vm.createContext({console:{warn(){},log(){}},Date,Math,Number,String,Set,Map,JSON,URL,URLSearchParams,Promise,encodeURIComponent,
    setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},location:{pathname:'/x'},window:{localStorage:null},
    document:{getElementById:el,addEventListener(){},hidden:false},
    ColetorPublico:{consultar:async()=>({disponivel:true,ativo,linkVerificado})},
    CONFIG:{environment:'OFICIAL'},CampanhasPortal:{carregar:async()=>{},slug:v=>v,geral:'',efetiva:()=>'natal'},
    PortalPreferencias:{dia:()=>'2026-12-30',deveAvisar:()=>true},UI:{erro(){},ok(){}},Validators:{matricula:()=>true},
    Storage:{salvarUltimaMatricula(){}},API:{prepararCompartilhamento:async()=>({texto:'t'})},
    formatarTexto:(t,link)=>link,isOfertaAtiva:()=>true,getHorarioBrasilia:()=>0});
  for(const f of ['model/link-track.js','model/telefone-portal.js'])vm.runInContext(fs.readFileSync(f,'utf8').replace(/^const (\w+)=/m,'this.$1='),ctx);
  vm.runInContext('this.TelefonePortal=TelefonePortal;this.LinkTrack=LinkTrack;',ctx);
  return ctx;
}
test('portal: só link verificado usa /parceiros; sem verificação sai o link padrão e o aviso orienta pedir cadastro ao gerente',()=>{
  const fonte=fs.readFileSync('presenter/index-presenter.js','utf8');
  assert.match(fonte,/const semEcommerce=ativo===true&&TelefonePortal\.linkVerificado===false;/);
  assert.match(fonte,/urlCompartilhavel\(oferta,matricula,ativo===true&&!semEcommerce\)/);
  assert.match(fonte,/if\(\(ativo===false\|\|semEcommerce\)&&!jaViuModal\)/);
  assert.match(fonte,/Fale com o seu gerente/);
  assert.match(fonte,/Você pode gerar a oferta agora/);
  assert.doesNotMatch(fonte,/SOLICITAR CADASTRO|solicitarCadastroAviso/,'o pedido é feito só no modal');
  const html=fs.readFileSync('index.html','utf8');
  assert.doesNotMatch(html,/avisoSolicitarCadastro/);
  assert.match(html,/id="avisoNaoVendedorDestaque"[^>]*>Até o seu cadastro ser concluído, a oferta sai com o link padrão/);
});
test('portal: consulta guarda se o link é verificado e servidor antigo mantém o comportamento',async()=>{
  const oferta={id:'1',linkProduto:'https://www.martinello.com.br/tv'};
  for(const [dados,esperado] of [[{ativo:true,linkVerificado:true},true],[{ativo:true,linkVerificado:false},false],[{ativo:true},true]]){
    const ctx=portal(dados);
    assert.equal(await ctx.TelefonePortal.consultarMatricula('100'),true);
    assert.equal(ctx.TelefonePortal.linkVerificado,esperado);
    const link=ctx.LinkTrack.urlCompartilhavel(oferta,'100',ctx.TelefonePortal.linkVerificado!==false);
    assert.equal(/\/parceiros\/100/.test(link),esperado,link);
    if(!esperado)assert.match(link,/^https:\/\/www\.martinello\.com\.br\/\?/,'o mesmo link padrão das matrículas que não são de vendedor');
  }
});

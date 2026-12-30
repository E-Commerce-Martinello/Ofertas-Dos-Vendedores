/* Atualização automática segura em hospedagem estática (GitHub Pages).
   Compara scripts/estilos e identificador de build contra HTML remoto sem cache.
   Nunca apaga localStorage nem interfere em alterações não salvas do admin. */
(function(){
  'use strict';
  const page=location.pathname.split('/').pop()||'index.html';
  if(!['index.html','admin.html','gerentes.html'].includes(page))return;
  // Depois de recarregar por uma atualização, tira o parâmetro do endereço (o HTML novo já foi baixado).
  try{
    const limpa=new URL(location.href);
    if(limpa.searchParams.has('portal_atualizado')){
      limpa.searchParams.delete('portal_atualizado');
      history.replaceState(history.state,'',limpa.pathname+limpa.search+limpa.hash);
    }
  }catch(_){}
  const nome='martinello-build';
  const paginaScripts=dom=>{
    const refs=[...dom.querySelectorAll('script[src],link[rel="stylesheet"][href]')]
      .map(el=>el.getAttribute('src')||el.getAttribute('href')||'')
      .filter(x=>x&&!/^https?:\/\//i.test(x)&&!x.startsWith('//'));
    const build=dom.querySelector('meta[name="'+nome+'"]')?.getAttribute('content')||'';
    return JSON.stringify({refs,build});
  };
  const inicial=paginaScripts(document);
  let verificando=false,ultimo=0,pendente=false,ultimaAcao=Date.now();
  // Mexeu na tela há pouco? Então a atualização espera (admin e portal do gerente).
  for(const ev of ['pointerdown','keydown','input'])document.addEventListener(ev,()=>{ultimaAcao=Date.now();},true);
  const paradoHa=ms=>Date.now()-ultimaAcao>=ms;
  // A página só recarrega sozinha quando não há nada em andamento. Se houver, espera e tenta de novo.
  function podeRecarregar(){
    if(page==='admin.html'){
      if(typeof EdicaoSegura!=='undefined'&&EdicaoSegura.alterados.size)return false; // alterações não salvas
      if(typeof AdminComponents!=='undefined'&&AdminComponents.modalAtual)return false;
      if(typeof VendedoresPresenter!=='undefined'&&(VendedoresPresenter.verificandoLinks||VendedoresPresenter.salvando))return false;
      if(typeof CadastroGerentesPresenter!=='undefined'&&(CadastroGerentesPresenter.importando||CadastroGerentesPresenter.salvando||CadastroGerentesPresenter.sujo))return false;
      if(typeof OfertasImportPresenter!=='undefined'&&(OfertasImportPresenter.importando||OfertasImportPresenter.preparando))return false;
      if(typeof DestaquesPresenter!=='undefined'&&DestaquesPresenter._ocupado)return false;
      return paradoHa(30000);
    }
    if(page==='gerentes.html'){
      const p=typeof GerentesPresenter==='undefined'?null:GerentesPresenter;
      return !p?.enviando&&!p?.ocupado&&document.getElementById('gerenteDialogo')?.open!==true&&paradoHa(15000);
    }
    const p=typeof IndexPresenter==='undefined'?null:IndexPresenter;
    // Não recarregar durante a abertura do WhatsApp, preenchimento do telefone
    // ou antes de o vendedor compartilhar a mensagem que já foi preparada.
    // Depois de um compartilhamento concluído, a atualização volta a ser automática.
    return !p?.enviando && (!p?._compartilhamento || p._compartilhouAoMenosUmaVez===true)
      && document.getElementById('portalTelefoneModal')?.hidden!==false;
  }
  function atualizar(){
    try{
      if(page==='index.html')sessionStorage.setItem('martAtualizacaoMatricula',document.getElementById('cod')?.value||'');
    }catch(_){}
    const u=new URL(location.href);u.searchParams.set('portal_atualizado',String(Date.now()));
    // O portal do gerente volta já logado: a matrícula vai no endereço e a página a retira ao entrar.
    if(page==='gerentes.html'&&typeof GerentesPresenter!=='undefined'&&GerentesPresenter.matricula)u.searchParams.set('matricula',GerentesPresenter.matricula);
    // Query nova força novo HTML mesmo quando browser tem versão antiga em cache.
    location.replace(u.href);
  }
  // Há versão nova: recarrega assim que for seguro, sem aviso na tela.
  function aguardarMomento(){
    if(pendente)return;pendente=true;
    const tentar=()=>{if(podeRecarregar())atualizar();else setTimeout(tentar,5000);};
    tentar();
  }
  async function verificar(){
    if(verificando||document.hidden||Date.now()-ultimo<15000)return;
    verificando=true;ultimo=Date.now();
    try{
      const u=new URL(page,location.href);
      u.searchParams.set('mart_versao',String(Date.now()));
      const res=await fetch(u.href,{cache:'no-store',credentials:'same-origin'});
      if(!res.ok)return;
      const doc=new DOMParser().parseFromString(await res.text(),'text/html');
      if(paginaScripts(doc)===inicial)return;
      aguardarMomento();
    }catch(e){console.warn('Atualização automática indisponível:',e?.name||'erro');}
    finally{verificando=false;}
  }
  window.MartinelloAtualizacao={verificar,atualizar,versao:nome};
  document.addEventListener('DOMContentLoaded',()=>{
    if(page==='index.html'){
      try{
        const cod=sessionStorage.getItem('martAtualizacaoMatricula');
        if(cod&&document.getElementById('cod')){
          const input=document.getElementById('cod');
          input.value=cod;
          sessionStorage.removeItem('martAtualizacaoMatricula');
          // Atualiza a validação e prepara a imagem/legenda após o reload.
          input.dispatchEvent(new Event('input',{bubbles:true}));
        }
      }catch(_){}
    }
    setTimeout(verificar,3500);
    setInterval(verificar,120000);
    window.addEventListener('pageshow',()=>setTimeout(verificar,3000));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)setTimeout(verificar,2000);});
  });
})();

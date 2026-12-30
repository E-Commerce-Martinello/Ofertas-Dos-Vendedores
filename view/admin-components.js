/* Componentes administrativos leves; não altera a vitrine pública. */
const EdicaoSegura={
  alterados:new Set(),conflitos:new Set(),
  grupos:{vendedor:['editarMatricula','editarNomeVendedor','editarFilialVendedor','editarTelefoneProfissional','editarTelefonePessoal','editarAtivoVendedor','editarObservacoesVendedor'],
    convite:['contatosLinkGrupo','contatosConviteModelo'],campanha:['campanhaGeral'],
    aparencia:['tituloPadrao','mensagemPadrao','fileLogoPortal','filePadrao'],
    whatsapp:['whatsappTipoPessoa','whatsappMatricula','whatsappObservacao'],oferta:['tituloPagina','textoOferta','linkProduto','dataInicio','dataFim','fileInput']},
  sujo(g){return this.alterados.has(g);},
  marcar(g){this.alterados.add(g);},
  limpar(g){this.alterados.delete(g);this.conflitos.delete(g);const el=document.getElementById('edicaoAviso_'+g);if(el){el.textContent='';el.hidden=true;}},
  conflito(g,texto){this.conflitos.add(g);let el=document.getElementById('edicaoAviso_'+g);if(!el){const primeiro=document.getElementById(this.grupos[g]?.[0]);if(!primeiro)return;el=document.createElement('p');el.id='edicaoAviso_'+g;el.className='admin-aviso';el.setAttribute('role','status');primeiro.closest('.form-group')?.before(el);}el.textContent=texto;el.hidden=false;},
  init(){
    for(const evento of ['input','change'])document.addEventListener(evento,e=>{
      for(const [g,ids]of Object.entries(this.grupos))if(ids.includes(e.target.id))this.marcar(g);
    });
    window.addEventListener('beforeunload',e=>{if(this.alterados.size){e.preventDefault();e.returnValue='';}});
  }
};
const AdminComponents={
  combos:new Map(),modalAtual:null,focoAnterior:null,
  erroCampo(id,mensagem){
    const campo=document.getElementById(id);if(!campo)return;
    let el=document.getElementById(id+'Erro');
    if(!el){el=document.createElement('small');el.id=id+'Erro';el.className='campo-erro';campo.after(el);}
    el.textContent=mensagem;campo.setAttribute('aria-invalid',mensagem?'true':'false');
    campo.setAttribute('aria-describedby',el.id);campo.setCustomValidity?.(mensagem);
  },
  validarTelefone(campo){const msg=Telefones.erro(campo.value);this.erroCampo(campo.id,msg);return !msg;},
  mascara(campo){
    const pos=campo.selectionStart,antes=campo.value,digitosAntes=antes.slice(0,pos).replace(/\D/g,'').length;
    campo.value=Telefones.formato(antes);
    let i=0,count=0;while(i<campo.value.length&&count<digitosAntes){if(/\d/.test(campo.value[i]))count++;i++;}
    if(pos===antes.length)i=campo.value.length;
    campo.setSelectionRange(i,i);this.erroCampo(campo.id,'');
    VendedoresPresenter.atualizarIndicadoresTelefone?.();
  },
  // Caixa de seleção: o campo é um botão (sem cursor e sem teclado). Digitar leva à opção: no computador basta
  // digitar com a lista aberta ou fechada; no celular o teclado só abre ao tocar em "Digitar" dentro da lista.
  combo(select){
    if(this.combos.has(select.id)||select.multiple)return;
    const wrapper=document.createElement('div');wrapper.className='admin-combo';
    const botao=document.createElement('button');botao.type='button';botao.id=select.id+'Busca';botao.className='admin-combo-campo';
    botao.setAttribute('role','combobox');botao.setAttribute('aria-haspopup','listbox');botao.setAttribute('aria-expanded','false');
    botao.setAttribute('aria-label',select.getAttribute('aria-label')||document.querySelector('label[for="'+select.id+'"]')?.textContent||'Selecionar opção');
    const painel=document.createElement('div');painel.className='admin-combo-lista';painel.hidden=true;
    const list=document.createElement('div');list.id=select.id+'Opcoes';list.className='admin-combo-opcoes';list.setAttribute('role','listbox');
    const toque=window.matchMedia?.('(pointer: coarse)').matches;
    const digitar=document.createElement('input');digitar.type='text';digitar.className='admin-combo-digitar';digitar.hidden=true;digitar.autocomplete='off';
    digitar.setAttribute('aria-label','Digite para ir até a opção');digitar.placeholder='Digite para ir até a opção';
    const tecla=document.createElement('button');tecla.type='button';tecla.className='admin-combo-teclado';tecla.hidden=!toque;
    tecla.innerHTML='<i class="fas fa-keyboard" aria-hidden="true"></i> Digitar';tecla.addEventListener('mousedown',e=>e.preventDefault());
    botao.setAttribute('aria-controls',list.id);painel.append(tecla,digitar,list);select.before(wrapper);wrapper.append(botao,painel,select);
    select.hidden=true;select.tabIndex=-1;select.classList.add('admin-select-fonte');
    let options=[],ativo=-1,buffer='',limpar=0;
    const aberto=()=>!painel.hidden;
    const fechar=()=>{painel.hidden=true;digitar.hidden=true;tecla.hidden=!toque;digitar.value='';buffer='';botao.setAttribute('aria-expanded','false');botao.removeAttribute('aria-activedescendant');};
    const refletir=()=>{botao.textContent=select.selectedOptions[0]?.textContent||'';botao.disabled=select.disabled;};
    const escolher=i=>{const o=options[i];if(!o||o.disabled)return;select.value=o.value;refletir();fechar();select.dispatchEvent(new Event('change',{bubbles:true}));if(!toque)botao.focus({preventScroll:true});};
    const destacar=i=>{ativo=i;[...list.children].forEach((el,j)=>el.setAttribute('aria-selected',String(j===i)));if(i>=0&&options[i]&&list.children[i]){botao.setAttribute('aria-activedescendant',list.children[i].id);list.children[i].scrollIntoView({block:'nearest'});}};
    const montar=()=>{
      options=[...select.options].filter(o=>!o.disabled);
      list.replaceChildren();ativo=-1;
      options.forEach((o,i)=>{const el=document.createElement('div');el.id=list.id+'_'+i;el.setAttribute('role','option');el.textContent=o.textContent;el.setAttribute('aria-selected',String(o.value===select.value));el.addEventListener('mousedown',e=>e.preventDefault());el.addEventListener('click',()=>escolher(i));list.append(el);});
      if(!options.length){const el=document.createElement('p');el.textContent='Nenhuma opção encontrada';list.append(el);}
    };
    const abrir=()=>{
      if(select.disabled)return;
      montar();painel.hidden=false;botao.setAttribute('aria-expanded','true');
      const atual=options.findIndex(o=>o.value===select.value);
      if(atual>=0)destacar(atual);
    };
    // Vai para a primeira opção que começa com o texto digitado (ou, se não houver, que o contém), sem acento e sem maiúsculas.
    const norm=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
    const irPara=texto=>{
      const t=norm(texto);if(!t)return;
      const nomes=options.map(o=>norm(o.textContent));
      let i=nomes.findIndex(n=>n.startsWith(t));if(i<0)i=nomes.findIndex(n=>n.includes(t));
      if(i>=0)destacar(i);
    };
    const navegar=e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();fechar();botao.focus({preventScroll:true});}
      else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!aberto())abrir();destacar(Math.max(0,Math.min(options.length-1,ativo+(e.key==='ArrowDown'?1:-1))));}
      else if(e.key==='Enter'&&aberto()){e.preventDefault();escolher(ativo>=0?ativo:0);}
      else if(e.key===' '&&!aberto()&&e.target===botao){e.preventDefault();abrir();}
      else if(e.key.length===1&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.target!==digitar&&!(e.key===' '&&!buffer)){
        e.preventDefault();if(!aberto())abrir();
        buffer+=e.key;clearTimeout(limpar);limpar=setTimeout(()=>{buffer='';},900);irPara(buffer);
      }
    };
    botao.addEventListener('click',()=>{aberto()?fechar():abrir();});
    botao.addEventListener('keydown',navegar);
    painel.addEventListener('keydown',navegar);
    tecla.addEventListener('click',()=>{digitar.hidden=false;tecla.hidden=true;digitar.focus();});
    digitar.addEventListener('input',()=>irPara(digitar.value));
    wrapper.addEventListener('focusout',e=>{if(aberto()&&!wrapper.contains(e.relatedTarget))fechar();});
    document.addEventListener('mousedown',e=>{if(aberto()&&!wrapper.contains(e.target))fechar();});
    select.addEventListener('change',refletir);new MutationObserver(()=>{if(aberto())montar();else refletir();}).observe(select,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']});
    document.querySelector('label[for="'+select.id+'"]')?.setAttribute('for',botao.id);
    this.combos.set(select.id,{input:botao,refletir,fechar});refletir();
  },
  atualizarCombos(){this.combos.forEach(c=>c.refletir());},
  // Filtro com poucas opções vira chips clicáveis. O select continua sendo a fonte do valor (escondido): quem lê ou grava
  // select.value, ou escuta o onchange, não precisa mudar.
  // data-neutro: valor de "sem filtro" (não vira chip; tocar no chip ativo volta para ele).
  // data-padrao: valor inicial; "Limpar" aparece quando o valor é outro e volta para ele (padrão = neutro).
  // data-rolagem: opções em uma única faixa com rolagem lateral só dentro do bloco (muitas opções, como filiais).
  chipsGrupos:new Map(),
  chips(select){
    if(!select||this.chipsGrupos.has(select.id)||select.multiple)return;
    const neutro=select.dataset.neutro,padrao=select.dataset.padrao??neutro,comNeutro=neutro!==undefined;
    const grupo=document.createElement('div');grupo.className='chips-filtro'+(select.dataset.rolagem!==undefined?' chips-rolagem':'');grupo.id=select.id+'Chips';grupo.setAttribute('role','group');
    grupo.setAttribute('aria-label',select.getAttribute('aria-label')||document.querySelector('label[for="'+select.id+'"]')?.textContent||'Filtro');
    const rotulo=select.dataset.rotulo||document.querySelector('label[for="'+select.id+'"]')?.textContent?.trim();
    if(rotulo){const r=document.createElement('span');r.className='chips-rotulo';r.textContent=rotulo;grupo.appendChild(r);}
    document.querySelectorAll('label[for="'+select.id+'"]').forEach(l=>{l.hidden=true;});
    const faixa=document.createElement('span');faixa.className='chips-faixa';grupo.appendChild(faixa);
    const limpar=document.createElement('button');limpar.type='button';limpar.className='chips-limpar';limpar.textContent='Limpar';limpar.hidden=true;
    limpar.setAttribute('aria-label','Limpar filtro '+(rotulo||''));grupo.appendChild(limpar);
    const mudar=v=>{select.value=v;select.dispatchEvent(new Event('change',{bubbles:true}));};
    limpar.addEventListener('click',()=>{if(select.value!==padrao)mudar(padrao);});
    const estado={grupo,disponiveis:null,botoes:[]};
    const refletir=()=>{
      estado.botoes.forEach(b=>{const on=b.dataset.valor===select.value;b.classList.toggle('ativo',on);b.setAttribute('aria-pressed',String(on));b.disabled=select.disabled;
        b.hidden=!!estado.disponiveis&&!on&&!estado.disponiveis.has(b.dataset.valor);});
      limpar.hidden=!comNeutro||select.value===padrao;
      const ativo=estado.botoes.find(b=>b.classList.contains?.('ativo'));
      if(ativo&&select.dataset.rolagem!==undefined&&typeof ativo.offsetLeft==='number'&&typeof faixa.scrollLeft==='number')faixa.scrollLeft=Math.max(0,ativo.offsetLeft-faixa.offsetLeft-faixa.clientWidth/2+ativo.offsetWidth/2);
    };
    const montar=()=>{
      estado.botoes.forEach(b=>b.remove?.());estado.botoes=[];
      for(const o of select.options){
        if(comNeutro&&o.value===neutro)continue;
        const b=document.createElement('button');b.type='button';b.className='chip-filtro';b.dataset.valor=o.value;b.textContent=o.textContent;
        b.addEventListener('click',()=>{if(select.value===o.value){if(comNeutro)mudar(neutro);return;}mudar(o.value);});
        faixa.appendChild(b);estado.botoes.push(b);
      }
      refletir();
    };
    const original=Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value');
    Object.defineProperty(select,'value',{configurable:true,get(){return original.get.call(this);},set(v){original.set.call(this,v);refletir();}});
    select.before(grupo);select.hidden=true;select.tabIndex=-1;select.classList.add('admin-select-fonte');
    if(typeof MutationObserver!=='undefined')new MutationObserver(montar).observe(select,{childList:true});
    estado.refletir=refletir;this.chipsGrupos.set(select.id,estado);montar();
  },
  // Filtros conectados: só ficam visíveis as opções com registro dado o restante dos filtros (a escolhida nunca some).
  // valores = Set dos valores com registro; null mostra todas.
  chipsDisponiveis(id,valores){
    const e=this.chipsGrupos.get(id);if(!e)return;e.disponiveis=valores||null;e.refletir();
  },
  init(){
    EdicaoSegura.init();
    document.querySelectorAll('input[type="tel"]').forEach(c=>{
      c.inputMode='tel';c.autocomplete='tel-national';c.placeholder='(DD) 9 1234-5678';
      c.addEventListener('input',()=>this.mascara(c));c.addEventListener('blur',()=>this.validarTelefone(c));
    });
    // Switches apenas para configurações booleanas; seleção múltipla continua checkbox.
    for(const id of ['ocultaOferta','destaqueDiaOferta','editarAtivoVendedor']){
      const c=document.getElementById(id);if(c){c.classList.add('admin-switch');c.setAttribute('role','switch');}
    }
    for(const id of ['contatosFilial','contatosOferta','contatosAbordagemDias','dashboardFiltroOferta','dashboardFiltroCampanha','editarFilialVendedor']){
      const s=document.getElementById(id);if(s?.tagName==='SELECT')this.combo(s);
    }
    for(const id of ['dashVendFilial','dashVendSituacao','dashVendOrdem','linksOrdemFiliais','filtroLinkGeral','filtroFilialLinks','linksDashboardFilial','filtroEmpresaVendedor','filtroStatusVendedor','filtroGrupoVendedor','filtroFilialVendedor','whatsappFiltro','solicitacoesGerentesOrigem','solicitacoesGerentesFiltro'])
      this.chips(document.getElementById(id));
    const dialogs=[...document.querySelectorAll('[role="dialog"],.vendor-modal')];
    const observar=()=>{
      const modal=dialogs.find(m=>!m.hidden&&getComputedStyle(m).display!=='none');
      if(modal===this.modalAtual)return;
      if(modal){this.focoAnterior=document.activeElement;this.modalAtual=modal;modal.setAttribute('aria-modal','true');
        modal.querySelector('input:not([type="hidden"]),button,select,textarea')?.focus();document.body.classList.add('admin-modal-aberto');
      }else{this.modalAtual=null;document.body.classList.remove('admin-modal-aberto');this.focoAnterior?.focus();}
    };
    dialogs.forEach(m=>new MutationObserver(observar).observe(m,{attributes:true,attributeFilter:['style','hidden']}));
    document.addEventListener('keydown',e=>{
      const m=this.modalAtual;if(!m||e.key!=='Tab')return;
      const f=[...m.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]')].filter(x=>!x.disabled&&x.getClientRects().length);
      if(!f.length)return;
      if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f.at(-1).focus();}
      else if(!e.shiftKey&&document.activeElement===f.at(-1)){e.preventDefault();f[0].focus();}
    });
    document.addEventListener('keydown',e=>{if(e.key!=='Escape'||!this.modalAtual)return;
      if(this.modalAtual.id==='modalEditarVendedor')VendedoresPresenter.fecharEdicao();
      if(this.modalAtual.id==='modalGerenteFilial')VendedoresPresenter.fecharGerenteFilial();
    });
  }
};
window.addEventListener('DOMContentLoaded',()=>AdminComponents.init());

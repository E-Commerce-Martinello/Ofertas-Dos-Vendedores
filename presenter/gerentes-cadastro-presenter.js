/* Cadastro dos gerentes: somente no admin autenticado, com a base de gerentes do Firebase. */
const CadastroGerentesPresenter={
  gerentes:[],carregando:false,salvando:false,sujo:false,original:'',colados:[],importando:false,expandido:false,LIMITE_LISTA:10,
  el(id){return document.getElementById(id);},
  status(texto='',erro=false){
    const el=this.el('cadastroGerentesStatus');if(!el)return;
    el.hidden=!texto;el.textContent=texto;el.classList.toggle('error',erro);
  },
  mensagemErro(erro){
    const texto=String(erro?.message||erro||'');
    return texto||'Não foi possível completar a operação.';
  },
  filiais(){
    const select=this.el('cadastroGerenteFilial');if(!select)return;
    const atual=select.value,base=VendedoresPresenter.filiais||{};
    select.replaceChildren(new Option('Selecione uma filial',''));
    Object.entries(base).filter(([codigo])=>/^\d{1,6}$/.test(codigo))
      .sort((a,b)=>Number(a[0])-Number(b[0]))
      .forEach(([codigo,nome])=>{
        // FiliaisUI.nome já inclui o código, município completo e numeral romano.
        const rotulo=typeof FiliaisUI!=='undefined'?FiliaisUI.nome(codigo):codigo+' • '+nome;
        select.add(new Option(rotulo,codigo));
      });
    if(atual&&Array.from(select.options).some(o=>o.value===atual))select.value=atual;
  },
  novo(){
    const form=this.el('cadastroGerentesForm');if(!form)return;
    form.reset();this.original='';this.sujo=false;
    this.el('cadastroGerenteMatricula').readOnly=false;
    this.el('cadastroGerenteRevision').value='';
    this.el('cadastroGerenteAtivo').checked=true;
    this.estadoAtivo();this.filiais();
    this.el('cadastroGerenteTitulo').textContent='Cadastrar gerente';
    this.status('');
  },
  estadoAtivo(){
    const ativo=!!this.el('cadastroGerenteAtivo')?.checked;
    const el=this.el('cadastroGerenteEstado');
    if(el)el.textContent=ativo?'ATIVO — acesso liberado':'INATIVO — acesso bloqueado';
  },
  editar(matricula){
    const g=this.gerentes.find(v=>v.matricula===String(matricula));if(!g)return;
    this.novo();this.original=g.matricula;this.filiais();
    this.el('cadastroGerenteMatricula').value=g.matricula;
    this.el('cadastroGerenteMatricula').readOnly=true;
    this.el('cadastroGerenteNome').value=g.nome;
    this.el('cadastroGerenteTelefone').value=Telefones.formato(g.telefone);
    this.el('cadastroGerenteFilial').value=g.filial;
    this.el('cadastroGerenteAtivo').checked=g.ativo;
    this.el('cadastroGerenteRevision').value=g.revision;
    this.el('cadastroGerenteTitulo').textContent='Editar gerente • '+g.matricula;
    this.estadoAtivo();this.sujo=false;
    this.el('cadastroGerentesForm').scrollIntoView({behavior:'smooth',block:'nearest'});
  },
  telefoneInput(){
    const el=this.el('cadastroGerenteTelefone');
    if(el)el.value=Telefones.formato(el.value);
    this.sujo=true;
  },
  async carregar(){
    if(this.carregando||this.salvando)return;
    if(!AdminPresenter._autorizado)return;
    this.filiais();
    this.carregando=true;
    try{
      const resp=await GoogleSheetsService._post('listarCadastroGerentes');
      const lista=resp.resultado?.gerentes;
      if(!Array.isArray(lista))throw new Error('A API não retornou a base de gerentes.');
      this.gerentes=lista;
      this.renderizar();
      if(!this.sujo)this.status(lista.length+' gerente(s) na base de acesso.');
    }catch(erro){this.status(this.mensagemErro(erro),true);}
    finally{this.carregando=false;}
  },
  renderizar(){
    const area=this.el('cadastroGerentesLista');if(!area)return;
    area.replaceChildren();
    const busca=String(this.el('cadastroGerentesBusca')?.value||'').trim().toLocaleLowerCase('pt-BR');
    const lista=this.gerentes.filter(g=>!busca||
      [g.matricula,g.nome,g.filial,g.telefone].some(x=>String(x||'').toLocaleLowerCase('pt-BR').includes(busca)));
    if(!lista.length){
      const p=document.createElement('p');p.className='vendor-subtext';
      p.textContent=this.gerentes.length?'Nenhum gerente corresponde à busca.':'Nenhum gerente cadastrado.';
      area.appendChild(p);return;
    }
    for(const g of lista){
      const card=document.createElement('article');card.className='cadastro-gerentes-item';
      const bloco=document.createElement('div');bloco.className='cadastro-gerentes-identidade';
      const titulo=document.createElement('strong');titulo.textContent=g.nome+' • '+g.matricula;
      const info=document.createElement('small');
      info.textContent=(typeof FiliaisUI!=='undefined'?FiliaisUI.nome(g.filial):'Filial '+g.filial);
      const contato=document.createElement('span');
      contato.className='cadastro-gerente-contato';
      if(Telefones.valido(String(g.telefone||''))){
        contato.textContent=Telefones.formato(g.telefone);
      }else{
        contato.textContent='Telefone pendente';
        contato.classList.add('pendente');
      }
      const status=document.createElement('span');status.className='cadastro-gerentes-status';
      status.dataset.ativo=String(g.ativo);status.textContent=g.ativo?'ATIVO':'INATIVO';
      const linha=document.createElement('div');linha.className='cadastro-gerentes-linha';linha.appendChild(status);
      bloco.append(titulo,info,contato,linha);
      // Só gerente ativo precisa estar no grupo de ofertas.
      if(g.ativo&&typeof VendedoresPresenter!=='undefined'){
        const [texto,classe]=VendedoresPresenter._seloGerenteGrupo(g);
        const grupo=document.createElement('span');grupo.className='vendor-badge cadastro-gerentes-grupo '+classe;grupo.textContent=texto.toUpperCase();
        linha.appendChild(grupo);
      }
      const editar=document.createElement('button');editar.type='button';editar.className='vendor-small-btn';
      editar.textContent='EDITAR';editar.addEventListener('click',()=>this.editar(g.matricula));
      card.append(bloco,editar);area.appendChild(card);
    }
    this.ajustarAltura();
  },
  // Mostra 10 gerentes com rolagem; "Expandir" libera a lista inteira.
  ajustarAltura(){
    const area=this.el('cadastroGerentesLista'),botao=this.el('cadastroGerentesExpandir');if(!area)return;
    const itens=area.querySelectorAll('.cadastro-gerentes-item');
    area.style.maxHeight='';area.style.overflowY='';
    if(itens.length<=this.LIMITE_LISTA){if(botao)botao.hidden=true;return;}
    if(!this.expandido){
      const base=area.getBoundingClientRect().top;
      const dec=itens[this.LIMITE_LISTA].getBoundingClientRect().top-base;
      if(dec>0){area.style.maxHeight=Math.ceil(dec-4)+'px';area.style.overflowY='auto';}
    }
    if(botao){botao.hidden=false;botao.textContent=this.expandido?'RECOLHER A LISTA':'EXPANDIR — MOSTRAR OS '+itens.length+' GERENTES';}
  },
  alternarExpandir(){this.expandido=!this.expandido;this.ajustarAltura();},
  // ---- Cadastro em lote: cola as linhas copiadas da planilha, confere e grava uma a uma ----
  statusColar(texto='',erro=false){
    const el=this.el('colarGerentesStatus');if(!el)return;
    el.hidden=!texto;el.textContent=texto;el.classList.toggle('error',erro);
  },
  _existentes(){
    return Object.fromEntries(this.gerentes.map(g=>[g.matricula,g]));
  },
  analisarColado(){
    const texto=this.el('colarGerentesTexto')?.value||'';
    const card=this.el('colarGerentesPreviaCard'),corpo=this.el('colarGerentesPrevia'),botao=this.el('colarGerentesConfirmar');
    corpo.replaceChildren();this.colados=[];botao.disabled=true;
    if(!texto.trim()){card.hidden=true;this.statusColar('');return;}
    if(!Object.keys(VendedoresPresenter.filiais||{}).length){
      card.hidden=true;this.statusColar('As filiais ainda estão carregando. Aguarde alguns segundos e analise de novo.',true);return;
    }
    const {linhas}=GerentesColar.analisar(texto,VendedoresPresenter.filiais,this._existentes());
    this.colados=linhas;
    const rotulos={novo:'NOVO',atualizar:'ATUALIZAR',igual:'JÁ CADASTRADO',erro:'ERRO'};
    for(const r of linhas){
      const tr=document.createElement('tr');tr.className='colar-'+r.situacao;
      const cel=t=>{const td=document.createElement('td');td.textContent=t;return td;};
      const situ=cel(rotulos[r.situacao]+(r.erro?' — '+r.erro:'')+(r.avisos.length?' • '+r.avisos.join('; ')+' — entra sem telefone':''));
      situ.className='colar-situacao';
      tr.append(cel(r.linha),cel(r.matricula),cel(r.nome),cel(r.filial?(typeof FiliaisUI!=='undefined'?FiliaisUI.nome(r.filial):r.filial):r.filialTexto),
        cel(Telefones.valido(r.telefone)?Telefones.formato(r.telefone):'—'),situ);
      corpo.appendChild(tr);
    }
    card.hidden=false;
    const gravar=linhas.filter(r=>r.situacao==='novo'||r.situacao==='atualizar');
    const novos=gravar.filter(r=>r.situacao==='novo').length,atual=gravar.length-novos;
    const erros=linhas.filter(r=>r.situacao==='erro').length,iguais=linhas.filter(r=>r.situacao==='igual').length;
    botao.disabled=!gravar.length;
    botao.textContent=gravar.length?'CADASTRAR '+gravar.length+' GERENTE'+(gravar.length>1?'S':''):'NADA PARA CADASTRAR';
    this.statusColar(linhas.length+' linha(s): '+novos+' nova(s), '+atual+' para atualizar, '+iguais+' já cadastrada(s), '+erros+' com erro. Linhas com erro não serão gravadas.',!gravar.length&&erros>0);
  },
  limparColado(){
    const t=this.el('colarGerentesTexto');if(t)t.value='';
    this.analisarColado();
  },
  async importarColado(){
    if(this.importando||this.salvando)return;
    const gravar=this.colados.filter(r=>r.situacao==='novo'||r.situacao==='atualizar');
    if(!gravar.length)return;
    const botao=this.el('colarGerentesConfirmar');
    this.importando=true;botao.disabled=true;
    const falhas=[];let feitos=0;
    try{
      for(const r of gravar){
        this.statusColar('Cadastrando '+(feitos+falhas.length+1)+' de '+gravar.length+'… ('+r.nome+')');
        try{
          const resp=await GoogleSheetsService._post('salvarCadastroGerente',{
            matricula:r.matricula,matriculaOriginal:r.situacao==='atualizar'?r.matricula:'',nome:r.nome,filial:r.filial,
            telefone:r.telefone,ativo:r.ativo!==false,revision:r.revision||''
          });
          if(!resp.resultado?.matricula)throw new Error('A API não confirmou o cadastro.');
          feitos++;
        }catch(e){falhas.push(r.matricula+' ('+r.nome+'): '+this.mensagemErro(e));}
      }
    }finally{this.importando=false;}
    await this.carregar();
    const resumo=feitos+' gerente(s) cadastrado(s) ou atualizado(s).';
    if(falhas.length){
      this.statusColar(resumo+' Não foram gravados: '+falhas.join(' | '),true);
      this.analisarColado();
    }else{
      this.el('colarGerentesTexto').value='';this.colados=[];this.el('colarGerentesPreviaCard').hidden=true;
      this.statusColar(resumo+' As matrículas já podem ser usadas na página de gerentes.');
    }
  },
  iniciar(){this.filiais();this.carregar();},
  async salvar(event){
    event?.preventDefault();
    if(this.salvando)return;
    const matricula=this.el('cadastroGerenteMatricula').value.trim();
    const nome=this.el('cadastroGerenteNome').value.trim();
    const filial=this.el('cadastroGerenteFilial').value;
    const telefone=this.el('cadastroGerenteTelefone').value.trim();
    const msg=Telefones.erro(telefone,true);
    if(!/^\d{3,8}$/.test(matricula)){this.status('Informe uma matrícula com 3 a 8 dígitos.',true);return;}
    if(nome.length<2||nome.length>160){this.status('Informe nome com 2 a 160 caracteres.',true);return;}
    if(!filial){this.status('Selecione uma filial da lista.',true);return;}
    if(msg){this.status(msg,true);return;}
    const botao=this.el('cadastroGerenteSalvar');this.salvando=true;botao.disabled=true;
    this.status('Salvando o gerente...');
    try{
      const resp=await GoogleSheetsService._post('salvarCadastroGerente',{
        matricula,matriculaOriginal:this.original,nome,filial,
        telefone:Telefones.numero(telefone),ativo:this.el('cadastroGerenteAtivo').checked,
        revision:this.el('cadastroGerenteRevision').value
      });
      if(!resp.resultado?.matricula)throw new Error('API não confirmou o cadastro.');
      this.novo();
      this.salvando=false;
      await this.carregar();
      this.status('Gerente salvo. A matrícula informada já pode ser usada na página de gerentes.');
    }catch(e){this.status(this.mensagemErro(e),true);}
    finally{this.salvando=false;botao.disabled=false;}
  }
};

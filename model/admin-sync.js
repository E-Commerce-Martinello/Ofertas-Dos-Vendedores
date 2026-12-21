/* Coordenador testável: uma requisição em voo, pausa, backoff e sinais agrupados. */
class CoordenadorSync {
  constructor({ler,aplicar,status=()=>{},ativo=()=>true,agendar=(fn,ms)=>setTimeout(fn,ms),cancelar=id=>clearTimeout(id),agora=()=>Date.now(),aleatorio=Math.random}) {
    Object.assign(this,{ler,aplicar,status,ativo,agendar,cancelar,agora,aleatorio});
    this.revisions={};this.timer=null;this.emVoo=null;this.parado=true;this.geracao=0;this.falhas=0;this.ultimo=0;this.pendente=false;this.escritas=0;
  }
  iniciar(){this.parado=false;return this.verificar();}
  parar(){this.parado=true;this.geracao++;this.cancelar(this.timer);this.timer=null;this.revisions={};}
  sinal(){if(this.parado)return;this.pendente=true;this.programar(this.urgente?300:Math.max(1500,30000-(this.agora()-this.ultimo)));}
  gravou(){if(this.parado)return;this.escritas++;this.urgente=true;this.sinal();}
  programar(ms){this.cancelar(this.timer);if(!this.parado)this.timer=this.agendar(()=>this.verificar(),ms);}
  async verificar(){
    if(this.parado)return;
    if(this.emVoo){this.pendente=true;return this.emVoo;}
    if(!this.ativo()){this.status('pausado');this.programar(90000);return;}
    const geracao=this.geracao,escritas=this.escritas;this.pendente=false;this.urgente=false;this.ultimo=this.agora();this.status('atualizando');
    this.emVoo=(async()=>{
      try{
        const r=await this.ler(this.revisions);
        if(this.parado||geracao!==this.geracao)return;
        // Lida antes de uma gravação: descartar para não desfazer o que a tela já mostra.
        if(escritas!==this.escritas){this.urgente=true;return;}
        await this.aplicar(r);
        if(this.parado||geracao!==this.geracao)return;
        this.revisions=r.revisions;this.falhas=0;this.status('atualizado',r.verificadoEm);
      }catch(e){if(!this.parado&&geracao===this.geracao){this.falhas++;this.status('erro',e.message);}}
      finally{
        this.emVoo=null;
        if(!this.parado&&geracao===this.geracao){
          const espera=this.falhas?Math.min(900000,90000*2**this.falhas):this.urgente?300:this.pendente?30000:90000+Math.floor(this.aleatorio()*15000);
          this.programar(espera);
        }
      }
    })();
    return this.emVoo;
  }
}
if(typeof module!=='undefined')module.exports=CoordenadorSync;

const AdminSync = {
  capacidades:null,coordenador:null,pararPush:null,pararAparencia:null,
  status(estado,detalhe=''){
    if(typeof DiagnosticoUso!=='undefined')DiagnosticoUso.sincronizacao(estado);
    const el=document.getElementById('adminSyncStatus');if(!el)return;
    const textos={atualizando:'Conferindo atualizações…',atualizado:'Dados administrativos atualizados',
      pausado:navigator.onLine?'Atualização pausada nesta aba':'Sem conexão — dados podem estar desatualizados',
      erro:'Conexão indisponível — nova tentativa automática',indisponivel:'Não foi possível verificar o backend — edição bloqueada; confira a conexão e entre novamente',incompativel:'Atualização do backend pendente — edição de cadastros bloqueada'};
    el.dataset.estado=estado;el.textContent=textos[estado]||estado;
    el.title=estado==='atualizado'?'Última conferência: '+new Date(detalhe).toLocaleString('pt-BR'):detalhe;
  },
  async iniciar(capacidades){
    this.parar();
    this._iniciarAparencia();
    try{
      this.capacidades=capacidades||(await GoogleSheetsService._post('consultarCapacidades')).resultado;
      if(!this.capacidades?.sincronizacao)throw new Error('Backend sem suporte v1.6.19.');
    }catch(e){this.capacidades=null;const incompatibilidade=/Backend sem suporte|[Aa]ção não reconhecida|[Oo]peração desconhecida/.test(e.message);this.status(incompatibilidade?'incompativel':'indisponivel',e.message);return false;}
    this.coordenador=new CoordenadorSync({
      ler:async revisions=>(await GoogleSheetsService._post('sincronizarAdmin',{revisions})).resultado,
      aplicar:r=>this.aplicar(r),status:(...a)=>this.status(...a),
      ativo:()=>!document.hidden&&navigator.onLine&&AdminPresenter._autorizado
    });
    this._acordar=()=>this.coordenador?.sinal();
    this._mudou=()=>this.coordenador?.gravou();
    document.addEventListener('visibilitychange',this._acordar);window.addEventListener('online',this._acordar);
    window.addEventListener('offline',this._acordar);window.addEventListener('mart:gravado',this._mudou);
    if(this.capacidades.push){
      const ref=database.ref('adminSync'+sufixoAmbiente);
      const cb=()=>this.coordenador?.sinal();ref.on('value',cb,()=>{this.status('Notificações indisponíveis — conferência periódica ativa');});
      this.pararPush=()=>ref.off('value',cb);
    }
    if(this.capacidades.espelho){
      // Cópia nova publicada: confere logo, para liberar a edição do que foi salvo.
      const ref=database.ref('cadastroAdmin'+sufixoAmbiente+'/publicadoEm');
      const cb=async()=>{
        const c=this.coordenador;if(!c)return;
        // Cópia gravada pelo Worker (outra pessoa salvou): aplica direto; senão, confere a planilha.
        try{
          if((await database.ref('cadastroAdmin'+sufixoAmbiente+'/origem').once('value')).val()==='worker'&&await this.aplicarEspelho())return;
        }catch(_){}
        c.urgente=true;c.sinal();
      };
      ref.on('value',cb,()=>{});this.pararEspelho=()=>ref.off('value',cb);
    }
    // Sem Apps Script, o painel recalcula os indicadores; uma vez ao abrir, por garantia.
    if(this.capacidades.independente){
      const botao=document.getElementById('btnBackupPlanilha');if(botao)botao.hidden=true;
      Derivados.agendar(8000);
    }
    // Com o espelho, a lista abre pelo Firebase e a planilha é conferida em segundo plano.
    if(this.capacidades.espelho&&await this._abrirEspelho()){this.coordenador.iniciar();return true;}
    await this.coordenador.iniciar();return true;
  },
  // Aplica a cópia do Firebase sem mexer na revisão que o coordenador compara com a planilha.
  async aplicarEspelho(){
    if(!this.coordenador)return false;
    try{
      const copia=(await database.ref('cadastroAdmin'+sufixoAmbiente).once('value')).val();
      if(!copia?.json)return false;
      if(copia.revision===this._ultimaCopia)return true;
      await this.aplicar({versao:'1.6.19',revisions:{},dados:{core:JSON.parse(copia.json)}});
      this._ultimaCopia=copia.revision;
      return true;
    }catch(e){console.warn('Cópia do Firebase indisponível:',e.message);return false;}
  },
  async _abrirEspelho(){
    const coordenador=this.coordenador;
    try{
      let limite;
      const snap=await Promise.race([database.ref('cadastroAdmin'+sufixoAmbiente).once('value'),
        new Promise((_,falhar)=>{limite=setTimeout(()=>falhar(new Error('Firebase demorou.')),4000);})]).finally(()=>clearTimeout(limite));
      const copia=snap.val();
      if(!copia?.json||!copia.revision||coordenador!==this.coordenador)return false;
      await this.aplicar({versao:'1.6.19',revisions:{core:copia.revision},dados:{core:JSON.parse(copia.json)}});
      coordenador.revisions={core:copia.revision};
      return true;
    }catch(e){console.warn('Espelho indisponível; usando a planilha.',e.message);return false;}
  },
  parar(){
    if(typeof AvisosAdmin!=='undefined')AvisosAdmin.reiniciar();
    this.pararEspelho?.();this.pararEspelho=null;
    this.coordenador?.parar();this.coordenador=null;this.capacidades=null;
    this.pararPush?.();this.pararPush=null;this.pararAparencia?.();this.pararAparencia=null;
    document.removeEventListener('visibilitychange',this._acordar);window.removeEventListener('online',this._acordar);
    window.removeEventListener('offline',this._acordar);window.removeEventListener('mart:gravado',this._mudou);
    GoogleSheetsService._leituras?.clear();GoogleSheetsService._snapshots?.clear();
  },
  exigirEdicao(){
    if(!this.capacidades?.edicaoCompleta)throw new Error('A edição segura depende do backend v1.6.19. Instale e valide a API deste ambiente antes de salvar.');
  },
  async aplicar(r){
    if(!r||r.versao!=='1.6.19'||!r.revisions||!r.dados)throw new Error('Resposta de sincronização inválida.');
    const d=r.dados,guardar=(acao,resultado)=>GoogleSheetsService._snapshots.set(acao,{ok:true,resultado});
    // Memória da sessão, nunca localStorage ou cache de rede.
    if(d.core){
      const c=d.core;
      if(c.derivarEm&&this.capacidades?.independente)Derivados.agendar();
      guardar('listarVendedores',{linhas:c.linhas,filiais:c.filiais});guardar('listarVerificacoesLinks',{resultados:c.links});
      guardar('listarTelefonesExtras',{registros:c.extras});guardar('listarWhatsApp',c.grupo);
      guardar('listarSolicitacoesTelefone',{pedidos:c.pedidos});
      VendedoresPresenter.receberRecusas(c.recusas);
      if(c.solicitacoesGerentes && typeof GerentesSolicitacoesPresenter!=='undefined')
        GerentesSolicitacoesPresenter.definir(c.solicitacoesGerentes);
      VendedoresPresenter.revisoes=c.revisoes;
      WhatsAppPresenter.revisoes=c.revisoesIdentificacoes||{};
      await VendedoresPresenter._carregar(GoogleSheetsService.obterUrl(),null,true);
      VendedoresPresenter.aguardando=null;
      await WhatsAppPresenter.carregar(true);
      VendedoresPresenter.verificarConflitoEdicao();
      if(AdminPresenter.gerentesVisivel() && typeof CadastroGerentesPresenter!=='undefined')
        await CadastroGerentesPresenter.carregar();
      if(AdminPresenter.abaAtual==='vendedores')await VendedoresPresenter.carregarSolicitacoesTelefone();
      if(typeof AvisosAdmin!=='undefined')
        AvisosAdmin.verificar(VendedoresPresenter.pedidosTelefoneAbertos(c.pedidos),c.solicitacoesGerentes?GerentesSolicitacoesPresenter.abertas():undefined);
      if(typeof AvisosAdmin!=='undefined')AvisosAdmin.verificarLinks(VendedoresPresenter.linksInativosAtivos());
    }
    if(d.contatos){
      guardar('listarConfigContatos',d.contatos.config);guardar('listarContatosRecentes',{contatos:d.contatos.contatos,abordagemDias:d.contatos.abordagemDias});
      ContatosPresenter.contatosRecentes=d.contatos.contatos;ContatosPresenter.receberAbordagem(d.contatos.abordagemDias);ContatosPresenter.contatosCarregados=true;
      if(!EdicaoSegura.sujo('convite')){ContatosPresenter.configCarregada=false;await ContatosPresenter.carregarConfig();}
      else if(ContatosPresenter.revision!==d.contatos.config.revision)EdicaoSegura.conflito('convite','O convite mudou em outra sessão. Seu texto foi mantido.');
      ContatosPresenter.renderizarFila();ContatosPresenter.renderizar();
    }
    if(d.campanhas){
      guardar('listarCampanhas',d.campanhas);
      if(!EdicaoSegura.sujo('campanha'))await CampanhasPresenter.carregar();
      else if(CampanhasPresenter.config.revision!==d.campanhas.revision)EdicaoSegura.conflito('campanha','A campanha geral mudou. Revise antes de salvar.');
    }
    if(d.acessos){guardar('listarAdministradores',d.acessos);if(AdminPresenter.abaAtual==='acessos')await GerenciarAcessosPresenter.carregar();}
    if(d.dashboard){this.dashboardPendente=true;if(AdminPresenter.abaAtual==='dashboard'){await DashboardPresenter.atualizar();this.dashboardPendente=false;}}
    if(d.auditoria){this.auditoriaPendente=true;if(AdminPresenter.abaAtual==='configuracoes'&&AdminPresenter.ehPrincipal){await SegurancaPresenter.carregarAuditoria();this.auditoriaPendente=false;}}
  },
  _iniciarAparencia(){
    const ref=AparenciaPortal.referencia;
    const cb=snap=>{
      const bruto=snap.val(),cfg=AparenciaPortal._normalizar(bruto||AparenciaPortal.padrao),revision=JSON.stringify(bruto);
      if(EdicaoSegura.sujo('aparencia')){
        if(this.aparenciaBase!==revision)EdicaoSegura.conflito('aparencia','A aparência mudou em outra sessão. Reabra esta área após guardar suas alterações.');return;
      }
      this.aparenciaBase=revision;AparenciaPortal.dados=bruto?cfg:null;
      document.getElementById('tituloPadrao').value=cfg.titulo;document.getElementById('mensagemPadrao').value=cfg.mensagem;
      document.getElementById('previewPadrao').src=cfg.imagem;document.getElementById('previewLogoPortal').src=cfg.logo;
    };
    ref.on('value',cb,()=>EdicaoSegura.conflito('aparencia','Não foi possível sincronizar a aparência.'));
    this.pararAparencia=()=>ref.off('value',cb);
  }
};

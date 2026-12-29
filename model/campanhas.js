// Configuração pública de campanhas no Sheets. Não consulta dados pessoais.
const CampanhasPortal = {
    geral:'',
    utmSource:'grupo_zap',
    utmId:'vendedores_zap',
    carregada:false,
    disponivel:false,
    consultadaEm:0,
    _pendente:null,
    slug(texto) {
        const t=String(texto||'').trim().toLowerCase();
        return /^[a-z0-9][a-z0-9_-]{0,59}$/.test(t)?t:'';
    },
    efetiva(oferta) {
        const individualBruto=this.slug(oferta?.campanha);
        const individual=individualBruto==='sem_campanha'?'':individualBruto;
        const geralBruto=this.slug(this.geral);
        const geral=geralBruto==='sem_campanha'?'':geralBruto;
        if(!individual&&!geral)
            throw new Error('Nenhuma campanha configurada. Defina a campanha geral no admin ou uma campanha individual nesta oferta.');
        return individual||geral;
    },
    _receber(dados) {
        if(!dados||dados.disponivel!==true||typeof dados.campanha!=='string')
            throw new Error('Não foi possível consultar a campanha geral. Verifique a conexão com o coletor.');
        this.geral=this.slug(dados.campanha);
        this.utmSource=this.slug(dados.utmSource)||'grupo_zap';
        this.utmId=this.slug(dados.utmId)||'vendedores_zap';
        this.carregada=true;
        this.disponivel=true;
        this.consultadaEm=Date.now();
        return this.geral;
    },
    carregar(forcar=false) {
        if(this._pendente)return this._pendente;
        const idade=Date.now()-this.consultadaEm;
        if(!forcar&&this.carregada&&idade<15*60*1000){
            // Responde na hora; depois de 30 s, atualiza em segundo plano.
            if(idade>=30000)this.carregar(true).catch(()=>{});
            return Promise.resolve(this.geral);
        }
        this._pendente=(async()=>{
            // Consulta servidor-a-servidor via Worker.
            const prox=typeof ColetorPublico!=='undefined'?await ColetorPublico.consultar('consultarCampanha'):null;
            if(prox?.disponivel===true)return this._receber(prox);
            throw new Error('Não foi possível atualizar a campanha geral. Verifique a conexão.');
        })().catch(e=>{
            this.disponivel=false;
            // Última campanha obtida nesta mesma sessão: aceita por até 15 min.
            // Evita bloquear vendedores por falha momentânea do servidor.
            if(this.carregada&&Date.now()-this.consultadaEm<15*60*1000)
                return this.geral;
            this.carregada=false;
            throw e;
        }).finally(()=>{this._pendente=null;});
        return this._pendente;
    }
};

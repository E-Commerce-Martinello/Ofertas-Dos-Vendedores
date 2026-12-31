// ============================================
// presenter/vendors-presenter.js
// Gestão da base oficial de vendedores (Worker + Firebase).
// Dados oficiais não são gravados no Firebase.
// ============================================
const VendedoresPresenter = {
    STORAGE_API_URL: `martVendedoresApiUrl_${CONFIG.environment}`,
    STORAGE_LINK_CHECKER: 'adminLinkCheckerUrl',
    apiUrl: '',
    registros: [],
    filiais: {},
    filtrados: [],
    links: {},
    pagina: 1,
    porPagina: 15,
    linksExibidos: 12,
    linksFiltrados: [],
    cancelarLinks: false,
    inicializado: false,
    carregando: false,
    salvando: false,
    convites: {}, entradas: {}, // convites já enviados e entradas no grupo (vêm do Worker junto com os contatos)
    verificandoLinks: false,
    modoModal: 'editar',
    matriculaOriginal: '',
    ultimaAtualizacaoTexto: '',
    grupoCarregado: false,
    grupoTelefones: new Set(),
    grupoSufixos: new Set(),
    grupoDuplicados: new Set(),

    // Depois de salvar: mostra o dado novo na linha sem esperar a conferência completa.
    _aplicarSalvo(p) {
        const chave=this._matricula(p.matricula);
        const atual=this.registros.find(v=>this._matricula(v.matricula)===chave);
        const fones=[p.telefonePessoal,p.telefoneProfissional].map(n=>Telefones.numero(n));
        const numeros=v=>[...new Set(Telefones.campos(v).map(f=>f.numero))].sort().join();
        const antes=atual?numeros(atual):'';
        const novo={...(atual||{matricula:p.matricula,numero:'',statusTelefone:'PENDENTE',linkStatus:null}),
            nome:p.nome,filial:String(Number(p.filial)),localidadeFilial:FiliaisUI.nome(String(Number(p.filial))),
            ativo:p.ativo,observacoes:p.observacoes,
            telefonesExtras:{...(atual?.telefonesExtras||{}),
                pessoal:p.telefonePessoal,statusPessoal:p.confirmarPessoal?'VALIDADO':'PENDENTE',
                profissional:p.telefoneProfissional,statusProfissional:p.confirmarProfissional?'VALIDADO':'PENDENTE'}};
        if(novo.numero&&!fones.includes(Telefones.numero(String(novo.numero)))){novo.numero='';novo.telefoneNormalizado='';novo.statusTelefone='PENDENTE';}
        // Lista nova: força o recálculo dos índices de telefone.
        this.registros=atual?this.registros.map(v=>v===atual?novo:v):this.registros.concat(novo);
        // Telefone alterado muda a revisão de todos os cadastros; o resto, só a deste.
        const depois=numeros(novo);
        this.aguardando={matricula:chave,todos:antes!==depois||!atual||this.aguardando?.todos===true};
        this.filtrar(true);
    },
    _emConferencia(matricula) {
        const a=this.aguardando;
        if(!a||!(a.todos||a.matricula===this._matricula(matricula)))return false;
        UI.ok('Ainda conferindo a última alteração. Tente novamente em alguns segundos.');
        return true;
    },

    init() {
        if (!this.inicializado) {
            try {
                const preferencia=Number(localStorage.getItem(`martItensVendedores_${CONFIG.environment}`));
                if ([15,25,50].includes(preferencia)) this.porPagina=preferencia;
            } catch (_) {}
            this.apiUrl = GoogleSheetsService.obterUrl();
            this.inicializado = true;
        }
        if (!this.registros.length && !this.carregando) this._status('Carregando a base de vendedores...');
    },

    _status(mensagem, tipo = 'info') {
        const el = document.getElementById('statusConexaoSheets');
        if (!el) return;
        // A sincronização já possui um status próprio. Aqui só exibimos erros de
        // carregamento, sem banners repetitivos a cada atualização automática.
        const erro = tipo === 'error' && !!mensagem;
        el.hidden = !erro;
        el.style.display = erro ? '' : 'none';
        if (!erro) return;
        el.className = 'vendor-status error';
        el.innerHTML = `<i class="fas fa-exclamation-circle"></i><span>${this._escapar(mensagem)}</span>`;
    },

    _escapar(valor) {
        return String(valor ?? '').replace(/[&<>"']/g, c => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[c]));
    },
    _texto(valor) { return String(valor ?? '').trim(); },
    _digitos(valor) { return this._texto(valor).replace(/\D/g, ''); },
    _matricula(valor) { return this._digitos(valor); },
    _normalizarTelefone(valor) { return Telefones.numero(valor); },
    _exibirTelefone(valor) { return valor ? Telefones.formato(String(valor)) : '—'; },

    _normalizarCabecalho(valor) { return this._texto(valor).toLocaleLowerCase('pt-BR').replace(/\s+/g, '_'); },

    limparDados() {
        this._invalidarTelefones();
        this.registros = [];
        this.aguardando = null;
        this.filiais = {};
        this.filtrados = [];
        this.links = {};
        this.grupoCarregado = false;
        this.grupoTelefones = new Set();
        this.grupoSufixos = new Set();
        this.grupoDuplicados = new Set();
        this.pagina = 1;
        this.linksExibidos = 12;
        this.linksFiltrados = [];
        this.ultimaAtualizacaoTexto = '';
        this.carregando = false;
        ['painelDadosVendedores', 'painelGestaoVendedores'].forEach(id => {
            const painel = document.getElementById(id);
            if (painel) painel.style.display = 'none';
        });
    },

    _mapearVendedores(linhas) {
        if (!Array.isArray(linhas) || linhas.length < 1) throw new Error('A aba Vendedores está vazia ou não retornou registros.');
        const headers = linhas[0].map(v => this._normalizarCabecalho(v));
        const esperados = [
            'matricula', 'nome', 'filial', 'codigo_filial', 'telefone_original',
            'telefone_normalizado', 'situacao_funcional', 'status_cadastro',
            'origem_cadastro', 'criado_em', 'atualizado_em', 'observacoes', 'status_telefone'
        ];
        const col = {};
        esperados.forEach(h => {
            col[h] = headers.indexOf(h);
            if (col[h] < 0) throw new Error(`Cabeçalho obrigatório ausente na aba Vendedores: ${h}. Confira se a migração terminou corretamente.`);
        });
        return linhas.slice(1).map((linha, idx) => {
            const get = h => col[h] < linha.length ? this._texto(linha[col[h]]) : '';
            const situacao = get('situacao_funcional');
            const statusCadastro = (get('status_cadastro') || 'IMPORTADO').toUpperCase();
            const situacaoUpper = situacao.toLocaleUpperCase('pt-BR');
            const telefone = get('telefone_original');
            const statusTelefone = (get('status_telefone') || 'PENDENTE').toUpperCase();
            const statusLink = this.links[`m${this._matricula(get('matricula'))}`] || null;
            const inativoFuncional = /INATIV|DESLIG|DEMIT|REMOVID/.test(situacaoUpper);
            const ativo = statusCadastro !== 'INATIVO' && !inativoFuncional;
            return {
                matricula: get('matricula'),
                nome: get('nome'),
                filial: get('filial'),
                localidadeFilial: FiliaisUI.nome(get('filial')),
                codfil: get('codigo_filial'),
                numero: telefone,
                telefoneNormalizado: get('telefone_normalizado') || this._normalizarTelefone(telefone),
                situacaoFuncional: situacao,
                statusCadastro,
                statusTelefone: telefone ? (statusTelefone === 'VALIDADO' ? 'VALIDADO' : 'PENDENTE') : 'PENDENTE',
                origem: get('origem_cadastro'),
                criadoEm: get('criado_em'),
                atualizadoEm: get('atualizado_em'),
                observacoes: get('observacoes'),
                ativo,
                linkStatus: statusLink,
                sheetRow: idx + 2
            };
        }).filter(v => v.matricula && v.nome);
    },

    _validarConfiguracao() {
        const url = this.apiUrl || GoogleSheetsService.obterUrl();
        if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
            throw new Error('A API do site não está configurada. Verifique shared/config.js.');
        }
        this.apiUrl = url;
        return { url, token: null };
    },

    async conectar() {
        if (this.carregando) return;
        try {
            const cfg = this._validarConfiguracao();
            await this._carregar(cfg.url, cfg.token);
        } catch (erro) {
            this._status(erro.message || 'Confira a configuração da API.', 'error');
            UI.erro(erro.message || 'Confira a configuração da API.');
        }
    },

    async atualizar() {
        if (this.carregando) return;
        try {
            const cfg = this._validarConfiguracao();
            await this._carregar(cfg.url, cfg.token);
        } catch (erro) {
            this._status(erro.message || 'Configure a API primeiro.', 'error');
            UI.erro(erro.message || 'Configure a API primeiro.');
        }
    },

    async _carregar(apiUrl, _naoUsado, silencioso=false) {
        this.carregando = true;
        this._status('Consultando a aba Vendedores...');
        try {
            // Consultas independentes em paralelo: reduzem tempo de espera sem cachear dados pessoais.
            const [base, consultaLinks, fonesExtras] = await Promise.all([
                GoogleSheetsService.carregarVendedores(apiUrl),
                GoogleSheetsService.listarLinks(),
                GoogleSheetsService.listarTelefonesExtras()
            ]);
            const linhas = base.linhas;
            this.filiais = Object.fromEntries((base.filiais || [])
                .filter(v => Array.isArray(v) && v.length >= 2 && /^\d+$/.test(String(v[0])))
                .map(r=>[String(r[0]),String(r[2]||r[1])]));
            FiliaisUI.definir(this.filiais);
            this.links = Object.fromEntries((consultaLinks.resultados || [])
                .filter(x => /^\d+$/.test(String(x.matricula || '')))
                .map(x => [`m${this._matricula(x.matricula)}`, x]));
            this.registros = this._mapearVendedores(linhas);
            const extras=new Map(fonesExtras.map(r=>[String(r[0]),r]));
            this.registros.forEach(v=>{
                const r=extras.get(String(v.matricula));
                v.telefonesExtras=r ? {
                    pessoal:String(r[1]||''),statusPessoal:String(r[2]||'PENDENTE'),grupoPessoal:String(r[3])==='SIM',
                    profissional:String(r[4]||''),statusProfissional:String(r[5]||'PENDENTE'),grupoProfissional:String(r[6])==='SIM',
                    revision:String(r[7]||'')
                } : null;
            });

            this._atualizarFiltroFilial();
            this._atualizarFiltroFilialLinks();
            document.getElementById('painelDadosVendedores').style.display = 'block';
            document.getElementById('painelGestaoVendedores').style.display = 'block';
            const painelImportacao = document.getElementById('painelImportacaoFuncionarios');
            if (painelImportacao) painelImportacao.style.display = 'block';
            this.filtrar(true);
            this._renderizarGestaoExtra();
            if (typeof PendenciasPresenter !== 'undefined') PendenciasPresenter.renderizar();
            if (typeof ContatosPresenter !== 'undefined' && AdminPresenter.abaAtual === 'contatos') ContatosPresenter.init();
            if (typeof WhatsAppPresenter !== 'undefined') {
                if (WhatsAppPresenter.grupoCarregado) this.atualizarGrupo();
                else if (!silencioso && !WhatsAppPresenter.carregando) WhatsAppPresenter.carregar();
            }
            this._status('', 'ok');
        } catch (erro) {
            console.error('Erro ao carregar a base Vendedores:', erro);
            this._status(erro.message || 'Não foi possível carregar os dados.', 'error');
            if(silencioso) throw erro;
            UI.erro(erro.message || 'Não foi possível conectar à base.');
        } finally {
            this.carregando = false;
        }
    },

    _atualizarFiltroFilial() {
        const select = document.getElementById('filtroFilialVendedor');
        if (!select) return;
        const selecionada = select.value || '';
        const filiais = [...new Set(this.registros
            .map(v => this._texto(v.filial))
            .filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }));
        FiliaisUI.limparCache('filtroFilialVendedor');
        select.innerHTML = '<option value="">Todas as filiais</option>' + filiais.map(f =>
            `<option value="${this._escapar(f)}">${this._escapar(FiliaisUI.nome(f))}</option>`
        ).join('');
        const sugestoes = document.getElementById('modalEditarVendedor').style.display==='flex'?null:document.getElementById('editarFilialVendedor');
        const filialEdicao=sugestoes?.value;
        if (sugestoes) sugestoes.innerHTML = Object.entries(this.filiais)
            .sort((a,b) => Number(a[0]) - Number(b[0]))
            .map(([numero]) => `<option value="${this._escapar(numero)}">${this._escapar(FiliaisUI.nome(numero))}</option>`).join('');
        if(sugestoes){sugestoes.insertAdjacentHTML('afterbegin','<option value="">Selecione a filial</option>');sugestoes.value=filialEdicao||'';}
        if (filiais.includes(selecionada)) select.value = selecionada;
    },

    atualizarLocalidadeFilial() {
        const input = document.getElementById('editarFilialVendedor');
        const ajuda = document.getElementById('localidadeFilialVendedor');
        if (!ajuda) return;
        const numero = String(input?.value || '').trim();
        ajuda.textContent = numero && this.filiais[numero]
            ? `Localidade vinculada: ${FiliaisUI.nome(numero)}`
            : 'Informe apenas o número da filial; a localidade é vinculada pelo relatório.';
    },

    _invalidarTelefones() { this._snapshotTelefones=null; },
    _avaliarTelefones(v) {
        const participantes=WhatsAppPresenter.participantes;
        let c=this._snapshotTelefones;
        if(!c||c.base!==this.registros||c.participantes!==participantes||c.disponivel!==this.grupoCarregado){
            c=this._snapshotTelefones={base:this.registros,participantes,disponivel:this.grupoCarregado,
                indice:Telefones.criarIndice(this.registros,participantes),avaliacoes:new WeakMap()};
        }
        if(!c.avaliacoes.has(v))c.avaliacoes.set(v,Telefones.avaliar(v,c.base,participantes,c.disponivel,c.indice));
        return c.avaliacoes.get(v);
    },
    _fonesValidados(v) { return this._avaliarTelefones(v).filter(f=>f.validado&&!f.conflito); },
    _telefoneExibido(v) {return this._numeroPreferido(v)||Telefones.campos(v)[0]?.original||'';},
    _numeroPreferido(v) { return Telefones.preferido(this._avaliarTelefones(v))?.numero||''; },

    atualizarGrupo() {
        this._invalidarTelefones();
        const grupo = typeof WhatsAppPresenter !== 'undefined' ? WhatsAppPresenter : null;
        this.grupoCarregado = !!grupo?.grupoCarregado;
        this.grupoTelefones = new Set((grupo?.participantes || [])
            .map(p => GrupoWhatsAppModel.telefone(p.telefone)).filter(Boolean));
        this.grupoSufixos = new Set([...this.grupoTelefones].map(n => n.slice(-8)));
        const oficiais = new Map();
        this.registros.forEach(v => {
            for(const f of Telefones.campos(v).filter(f=>f.numero)){
                const n=f.numero;
                if(!oficiais.has(n))oficiais.set(n,new Set());
                oficiais.get(n).add(v.matricula);
            }
        });
        this.grupoDuplicados = new Set([...oficiais.entries()]
            .filter(([, matriculas]) => matriculas.size > 1).map(([telefone]) => telefone));
        this.filtrar(true);
        if (typeof PendenciasPresenter !== 'undefined') PendenciasPresenter.renderizar();
        if (typeof CadastroGerentesPresenter !== 'undefined' && CadastroGerentesPresenter.gerentes?.length) CadastroGerentesPresenter.renderizar();
        if (typeof ContatosPresenter !== 'undefined' && AdminPresenter.abaAtual === 'contatos') ContatosPresenter.init();
    },

    _situacaoGrupo(v) {
        if(!v.ativo)return {codigo:'inativo',texto:'Cadastro inativo',classe:'unknown'};
        const avaliados=this._avaliarTelefones(v);
        if(avaliados.some(f=>f.conflito))return {codigo:'conflito',texto:'Número divergente ou duplicado · revisar',classe:'review'};
        if(avaliados.some(f=>f.estado==='titularidade_pendente')&&!avaliados.some(f=>f.estado==='grupo'))return {codigo:'titularidade_pendente',texto:'No grupo — titularidade pendente',classe:'review'};
        const fones=this._fonesValidados(v);
        if(!fones.length)return {codigo:'pendente',texto:'Telefones pendentes',classe:'review'};
        if(fones.some(f=>this.grupoDuplicados.has(f.numero)))
            return {codigo:'conflito',texto:'Número duplicado · revisar',classe:'review'};
        if(!this.grupoCarregado)return {codigo:'sem_dados',texto:'Aguardando lista do grupo',classe:'unknown'};
        if(fones.some(f=>this.grupoTelefones.has(f.numero)))
            return {codigo:'grupo',texto:'No grupo',classe:'in'};
        if(fones.some(f=>this.grupoSufixos.has(f.numero.slice(-8))))
            return {codigo:'revisar',texto:'Possível DDD diferente · revisar',classe:'review'};
        return {codigo:'fora',texto:'Fora do grupo',classe:'out'};
    },


    agendarBusca() {
        clearTimeout(this._timerBusca);
        this._timerBusca = setTimeout(() => this.filtrar(), 140);
    },

    filtrar(preservar=false) {
        const termo = this._texto(document.getElementById('buscaVendedor')?.value).toLocaleLowerCase('pt-BR');
        const f = {
            ativo: document.getElementById('filtroEmpresaVendedor')?.value || 'ativos',
            tel: document.getElementById('filtroStatusVendedor')?.value || 'todos',
            filial: this._texto(document.getElementById('filtroFilialVendedor')?.value),
            grupo: document.getElementById('filtroGrupoVendedor')?.value || ''
        };
        const digitosBusca = termo ? this._digitos(termo) : '';
        const itens = this.registros.map(v => {
            const validados = this._fonesValidados(v).length > 0;
            const tel = new Set([validados ? 'validado' : 'pendente']);
            if (!Telefones.campos(v).length) tel.add('sem-telefone');
            let busca = true;
            if (termo) {
                busca = [v.nome,v.matricula,v.filial,v.localidadeFilial]
                    .some(campo => this._texto(campo).toLocaleLowerCase('pt-BR').includes(termo));
                if (!busca && digitosBusca.length >= 3)
                    busca = Telefones.campos(v).some(c=>[c.original.replace(/\D/g,''),c.numero,'55'+c.numero].some(n=>n.includes(digitosBusca)));
            }
            return {v, busca, ativo: v.ativo ? 'ativos' : 'inativos', tel, filial: this._texto(v.filial), grupo: this._situacaoGrupo(v).codigo};
        });
        const passa = (i, ignorar) => {
            if (!i.busca) return false;
            if (ignorar !== 'ativo' && f.ativo !== 'todos' && i.ativo !== f.ativo) return false;
            if (ignorar !== 'filial' && f.filial && i.filial.toLocaleLowerCase('pt-BR') !== f.filial.toLocaleLowerCase('pt-BR')) return false;
            if (ignorar !== 'grupo' && f.grupo && i.grupo !== f.grupo) return false;
            if (ignorar !== 'tel' && f.tel !== 'todos' && !i.tel.has(f.tel)) return false;
            return true;
        };
        this.filtrados = itens.filter(i => passa(i)).map(i => i.v);
        // Filtros conectados: cada grupo mostra só o que tem registro dado o restante dos filtros.
        const disponiveis = {ativo:new Set(), tel:new Set(), filial:new Set(), grupo:new Set()};
        itens.forEach(i => {
            if (passa(i, 'ativo')) disponiveis.ativo.add(i.ativo);
            if (passa(i, 'tel')) i.tel.forEach(t => disponiveis.tel.add(t));
            if (passa(i, 'filial')) disponiveis.filial.add(i.filial);
            if (passa(i, 'grupo')) disponiveis.grupo.add(i.grupo);
        });
        if (typeof AdminComponents !== 'undefined' && AdminComponents.chipsDisponiveis) {
            AdminComponents.chipsDisponiveis('filtroEmpresaVendedor', disponiveis.ativo);
            AdminComponents.chipsDisponiveis('filtroStatusVendedor', disponiveis.tel);
            AdminComponents.chipsDisponiveis('filtroFilialVendedor', disponiveis.filial);
            AdminComponents.chipsDisponiveis('filtroGrupoVendedor', disponiveis.grupo);
        }
        if(!preservar)this.pagina = 1;
        this._renderizarResumoFiltros(termo);
        this._renderizarResumo();
        this._renderizarTabela();
    },

    // Uma linha com tudo que está filtrando a lista (inclusive o padrão "Ativos") e quantos vendedores sobraram.
    _renderizarResumoFiltros(termo) {
        const alvo = document.getElementById('resumoFiltrosVendedor');
        if (!alvo) return;
        const partes = [];
        for (const id of ['filtroEmpresaVendedor','filtroStatusVendedor','filtroGrupoVendedor','filtroFilialVendedor']) {
            const sel = document.getElementById(id);
            if (!sel || sel.value === (sel.dataset.neutro ?? '')) continue;
            partes.push(`${sel.dataset.rotulo}: ${sel.selectedOptions?.[0]?.textContent || sel.value}`);
        }
        if (termo) partes.push(`Busca: “${document.getElementById('buscaVendedor').value.trim()}”`);
        const total = this.registros.length.toLocaleString('pt-BR');
        alvo.textContent = `${this.filtrados.length.toLocaleString('pt-BR')} de ${total} vendedores` + (partes.length ? ' · ' + partes.join(' · ') : '');
    },

    limparFiltros() {
        const padroes = {buscaVendedor:'', filtroEmpresaVendedor:'ativos', filtroFilialVendedor:'', filtroStatusVendedor:'todos', filtroGrupoVendedor:''};
        Object.entries(padroes).forEach(([id, valor]) => { const el = document.getElementById(id); if (el) el.value = valor; });
        this.filtrar();
    },

    _renderizarResumo() {
        const ativos = this.registros.filter(v => v.ativo);
        const inativos = this.registros.length - ativos.length;
        const validados = this.registros.filter(v => this._fonesValidados(v).length>0).length;
        const pendentes = this.registros.filter(v => !this._fonesValidados(v).length).length;
        document.getElementById('kpiTotalAtivos').textContent = ativos.length.toLocaleString('pt-BR');
        document.getElementById('kpiTelefoneValidado').textContent = validados.toLocaleString('pt-BR');
        document.getElementById('kpiTelefonePendente').textContent = pendentes.toLocaleString('pt-BR');
        document.getElementById('kpiTotalInativos').textContent = inativos.toLocaleString('pt-BR');
        const estados = ativos.map(v => this._situacaoGrupo(v).codigo);
        for (const [id, codigo] of [['kpiNoGrupo','grupo'],['kpiForaGrupo','fora'],['kpiConflitoGrupo','conflito'],['kpiGrupoPendente','pendente']]) {
            const el = document.getElementById(id);
            if (el) el.textContent = !this.grupoCarregado && ['grupo','fora'].includes(codigo)
                ? '—' : estados.filter(x => x === codigo).length.toLocaleString('pt-BR');
        }
    },


    _statusLink(link) {
        if (!link) return '<span class="vendor-badge unknown">Não verificado</span>';
        const status = link.status || 'inconclusivo';
        const mapa = {
            ativo: ['inactive', 'Sem cadastro'], inativo: ['inactive', 'Sem cadastro'],
            redirecionamento: ['success', 'Cadastrado (redireciona)'], inconclusivo: ['inactive', 'Sem cadastro'],
            erro: ['unknown', 'Erro na consulta']
        };
        const [classe, rotulo] = mapa[status] || mapa.inconclusivo;
        const detalhe = link.httpCode ? `HTTP ${link.httpCode}` : (link.destino || '');
        return `<span class="vendor-badge ${classe}" title="${this._escapar(detalhe)}">${rotulo}</span>`;
    },

    // Vendedores elegíveis continuam usando a fila; os demais abrem a conversa avulsa.
    // O segundo caminho não adiciona inativos à fila de campanhas.
    abrirContato(matricula) {
        const alvo = this.registros.find(v => String(v.matricula) === String(matricula));
        if (!alvo || !this._numeroPreferido(alvo)) {
            UI.erro('Contato indisponível: o telefone precisa estar validado.'); return;
        }
        const telefone = this._numeroPreferido(alvo);
        if (!telefone) { UI.erro('Contato indisponível: número brasileiro inválido.'); return; }
        const elegivel = typeof ContatosPresenter !== 'undefined' &&
            VendedoresPresenter._situacaoGrupo(alvo).codigo === 'fora' && alvo.ativo &&
            !this.grupoDuplicados.has(telefone);
        if (elegivel) {
            ContatosPresenter.abrirVendedor(matricula);
        } else {
            window.open('https://wa.me/55' + telefone, '_blank', 'noopener,noreferrer');
        }
    },

    _renderizarTabela() {
        const destino = document.getElementById('corpoTabelaVendedores');
        if (!destino) return;
        const total = this.filtrados.length;
        const paginas = Math.max(1, Math.ceil(total / this.porPagina));
        this.pagina = Math.min(this.pagina, paginas);
        const inicio = 0;
        const quantidade = this.pagina * this.porPagina;
        const linhas = this.filtrados.slice(0, quantidade);
        destino.innerHTML = linhas.map(v => {
            const grupo = this._situacaoGrupo(v);
            const rubi = this._escapar(v.matricula);
            return `<article class="vendor-entry" role="listitem">
                <div class="vendor-entry-main">
                    <span class="vendor-entry-name">${this._escapar(v.nome)}</span>
                    <small>Rubi ${rubi} · <span class="vendor-badge ${v.ativo ? 'success' : 'inactive'}">${v.ativo ? 'Ativo' : 'Inativo'}</span></small>
                    <span class="vendor-entry-meta">Link: ${this._statusLink(v.linkStatus)}</span>
                </div>
                <div class="vendor-entry-field"><span class="field-label">Filial</span>
                    <strong>${this._escapar(FiliaisUI.nome(v.filial))}</strong></div>
                <div class="vendor-entry-field vendor-entry-phone"><span class="field-label">WhatsApp / telefone</span>
                    <strong title="${this._escapar(this._exibirTelefone(this._telefoneExibido(v)))}">${this._escapar(this._exibirTelefone(this._telefoneExibido(v)))}</strong><small>${this._numeroPreferido(v) ? 'Contato validado' : 'Pendente de validação'}</small></div>
                <div class="vendor-entry-field"><span class="field-label">Situação no grupo</span>
                    <span class="vendor-badge ${grupo.classe}">${this._escapar(grupo.texto)}</span>${this._notaConvites(v, grupo)}</div>
                <div class="vendor-entry-actions"><button class="vendor-small-btn" type="button" data-rubi="${rubi}">
                    <i class="fas fa-pen"></i> Editar</button>
                    ${!!this._numeroPreferido(v) ? `<button class="vendor-small-btn vendor-contact-btn" type="button" data-contato="${rubi}" title="${grupo.codigo === 'fora' && v.ativo ? 'Preparar oferta para o vendedor' : 'Abrir contato no WhatsApp (conversa individual)'}"><i class="fab fa-whatsapp"></i> Contatar</button>` : ''}</div>
            </article>`;
        }).join('') || '<p class="vendor-empty">Nenhum vendedor encontrado com esses filtros.</p>';
        destino.querySelectorAll('[data-rubi]').forEach(b => b.addEventListener('click', () => this.abrirEdicao(b.dataset.rubi)));
        destino.querySelectorAll('[data-contato]').forEach(b => b.addEventListener('click', () => this.abrirContato(b.dataset.contato)));
        document.getElementById('infoPaginacaoVendedores').textContent = total
            ? `Exibindo ${linhas.length} de ${total.toLocaleString('pt-BR')} vendedores`
            : 'Nenhum registro';
        document.getElementById('paginaAnteriorVendedores').disabled = this.pagina <= 1;
        document.getElementById('paginaProximaVendedores').disabled = this.pagina >= paginas;
    },

    // Abaixo da situação no grupo: quantos convites o vendedor já recebeu (fora do grupo) ou depois de quantos ele entrou.
    _notaConvites(v, grupo) {
        const chave = 'm' + String(v.matricula).replace(/\D/g, '');
        if (grupo.codigo === 'fora' && v.ativo) {
            const n = this.convites[chave]?.n || 0;
            if (!n) return '<small>Nenhum convite enviado</small>';
            return n >= 3 ? `<span class="vendor-badge review">${n} convites e continua fora</span>` : `<small>${n} convite${n > 1 ? 's' : ''} enviado${n > 1 ? 's' : ''}</small>`;
        }
        const e = this.entradas[chave];
        return grupo.codigo === 'grupo' && e ? `<small>Entrou após ${e.n} convite${e.n === 1 ? '' : 's'}</small>` : '';
    },

    _renderizarGestaoExtra() {
        const last = document.getElementById('ultimaAtualizacaoVendedores');
        if (last) last.textContent = this.ultimaAtualizacaoTexto;
        this._renderizarResumo();
        this.filtrarLinks();
        const status = document.getElementById('statusVerificacaoLinks');
        if (status && !this.apiUrl) status.textContent = 'Conecte a API da base para habilitar a verificação dos links.';
    },

    abrirNovoCadastro() {
        this.modoModal = 'novo';
        this.matriculaOriginal = '';
        document.getElementById('tituloModalEditarVendedor').innerHTML = '<i class="fas fa-user-plus"></i> NOVO VENDEDOR';
        document.getElementById('editarMatricula').value = '';
        document.getElementById('editarMatricula').readOnly = false;
        document.getElementById('editarNomeVendedor').value = '';
        document.getElementById('editarFilialVendedor').value = '';
        this.atualizarLocalidadeFilial();
        this.editandoRevision='';
        this._preencherTelefonesExtras(null);
        document.getElementById('editarAtivoVendedor').checked = true;
        document.getElementById('editarObservacoesVendedor').value = '';
        document.getElementById('btnSalvarVendedor').textContent = 'CADASTRAR VENDEDOR';
        document.getElementById('editarSituacaoFuncional').textContent = 'Novo cadastro manual';
        EdicaoSegura.limpar('vendedor');AdminComponents.atualizarCombos();this.atualizarIndicadoresTelefone();
        document.getElementById('modalEditarVendedor').style.display = 'flex';
    },

    abrirEdicao(matricula) {
        const chave = this._matricula(matricula);
        const vendedor = this.registros.find(v => this._matricula(v.matricula) === chave);
        if (!vendedor || this._emConferencia(chave)) return;
        this.modoModal = 'editar';
        this.matriculaOriginal = chave;
        document.getElementById('tituloModalEditarVendedor').innerHTML = '<i class="fas fa-user-edit"></i> EDITAR CADASTRO';
        document.getElementById('editarMatricula').value = vendedor.matricula;
        document.getElementById('editarMatricula').readOnly = true;
        document.getElementById('editarNomeVendedor').value = vendedor.nome || '';
        document.getElementById('editarFilialVendedor').value = vendedor.filial || '';
        this.atualizarLocalidadeFilial();
        this.editandoRevision=this.revisoes?.[chave]||'';
        // Número que só existe no histórico aparece como profissional, para poder ser mantido, trocado ou apagado.
        const extras={...(vendedor.telefonesExtras||{})},antigo=Telefones.numero(String(vendedor.numero||''));
        if(!extras.profissional&&!extras.pessoal&&antigo)extras.profissional=antigo;
        this._preencherTelefonesExtras(extras);
        document.getElementById('editarAtivoVendedor').checked = vendedor.ativo !== false;
        document.getElementById('editarObservacoesVendedor').value = vendedor.observacoes || '';
        document.getElementById('btnSalvarVendedor').textContent = 'SALVAR ALTERAÇÕES';
        document.getElementById('editarSituacaoFuncional').textContent = vendedor.situacaoFuncional || 'Não informada';
        EdicaoSegura.limpar('vendedor');AdminComponents.atualizarCombos();this.atualizarIndicadoresTelefone();
        document.getElementById('modalEditarVendedor').style.display = 'flex';
    },

    _preencherTelefonesExtras(extras) {
        this.extrasEdicao={...(extras||{})};
        for(const tipo of ['Pessoal','Profissional']) {
            document.getElementById('editarTelefone'+tipo).value=Telefones.formato(this.extrasEdicao[tipo.toLowerCase()]||'');
            AdminComponents.erroCampo('editarTelefone'+tipo,'');
        }
    },
    atualizarIndicadoresTelefone() {
        const v={...(this.registros.find(v=>v.matricula===this.matriculaOriginal)||{}),matricula:this.matriculaOriginal||'novo',telefonesExtras:{}};
        for(const tipo of ['Pessoal','Profissional']){
            const raw=document.getElementById('editarTelefone'+tipo).value,n=Telefones.numero(raw),k=tipo.toLowerCase();
            v.telefonesExtras[k]=raw;
            v.telefonesExtras['status'+tipo]=n?'VALIDADO':'PENDENTE';
        }
        const fones=this._avaliarTelefones(v);
        for(const tipo of ['Pessoal','Profissional'])document.getElementById('estadoTelefone'+tipo).textContent=fones.find(f=>f.tipo===tipo.toLowerCase())?.texto||'Opcional — não informado';
    },
    verificarConflitoEdicao() {
        if(this.modoModal==='editar'&&this.editandoRevision&&this.revisoes?.[this.matriculaOriginal]!==this.editandoRevision)
            EdicaoSegura.conflito('vendedor','O cadastro ou suas associações mudaram. Seus campos foram mantidos. Copie suas alterações e reabra para revisar antes de salvar.');
    },
    async fecharEdicao() {
        if(this.salvando)return;
        if(EdicaoSegura.sujo('vendedor')&&!await UI.confirmar('Descartar as alterações não salvas deste cadastro?',{titulo:'Alterações não salvas',confirmar:'DESCARTAR',perigo:true}))return;
        EdicaoSegura.limpar('vendedor');document.getElementById('modalEditarVendedor').style.display='none';
    },
    async salvarEdicao() {
        if(this.salvando)return;
        const btn=document.getElementById('btnSalvarVendedor');
        try{
            AdminSync.exigirEdicao();
            if(EdicaoSegura.conflitos.has('vendedor'))throw new Error('Reabra o cadastro e revise o conflito antes de salvar.');
            const p={matricula:document.getElementById('editarMatricula').value.trim(),nome:document.getElementById('editarNomeVendedor').value.trim(),
                filial:document.getElementById('editarFilialVendedor').value,ativo:document.getElementById('editarAtivoVendedor').checked,
                observacoes:document.getElementById('editarObservacoesVendedor').value,novo:this.modoModal==='novo',revision:this.editandoRevision};
            if(!/^\d{3,5}$/.test(p.matricula)||!p.nome||!/^\d{1,6}$/.test(p.filial))throw new Error('Informe matrícula válida, nome e filial.');
            for(const tipo of ['Pessoal','Profissional']){
                const campo=document.getElementById('editarTelefone'+tipo),historico=this.extrasEdicao?.[tipo.toLowerCase()]||'';
                if(campo.value!==Telefones.formato(historico)&&!AdminComponents.validarTelefone(campo))throw new Error('Confira o telefone '+tipo.toLowerCase()+'.');
                p['telefone'+tipo]=campo.value===Telefones.formato(historico)?historico:Telefones.numero(campo.value);
                p['confirmar'+tipo]=!!p['telefone'+tipo];
            }
            this.salvando=true;btn.disabled=true;document.getElementById('modalEditarVendedor').inert=true;
            const salvo=await GoogleSheetsService._post('salvarCadastroCompleto',p);
            EdicaoSegura.limpar('vendedor');this.salvando=false;this.fecharEdicao();
            UI.ok('Cadastro salvo.');
            // Mostra já o resultado na linha; a conferência completa vem depois.
            this._aplicarSalvo(p);
            if(salvo?.resultado?.espelho)AdminSync.aplicarEspelho();
            AdminSync.coordenador?.sinal();
        }catch(e){UI.erro(e.message);if(/CONFLITO/.test(e.message))EdicaoSegura.conflito('vendedor',e.message);}
        finally{this.salvando=false;btn.disabled=false;document.getElementById('modalEditarVendedor').inert=false;}
    },


    // Dashboard e filtros exclusivos dos links. O status e sempre indicativo.
    _categoriaLink(v) {
        const status = v.linkStatus?.status;
        if (status === 'redirecionamento') return 'redirecionamento';
        // "Inconclusivo" passou a se chamar "Sem cadastro": a Wake não redireciona quem não tem cadastro de parceiro.
        if (status === 'inativo' || status === 'inconclusivo' || status === 'ativo') return 'inativo';
        if (!v.linkStatus?.verificadoEm) return 'sem-link';
        return 'indefinido';
    },

    _atualizarFiltroFilialLinks() {
        const filiais = [...new Set(this.registros.filter(v=>v.ativo).map(v=>String(v.filial||'').trim()).filter(Boolean))]
          .sort((a,b)=>Number(a)-Number(b));
        for (const id of ['filtroFilialLinks','linksDashboardFilial']) {
            FiliaisUI.limparCache(id);
            const el=document.getElementById(id);if (!el) continue;
            const anterior=el.value;
            el.replaceChildren(new Option('Todas as filiais',''));
            for(const filial of filiais) el.add(new Option(FiliaisUI.nome(filial),filial));
            if (filiais.includes(anterior)) el.value=anterior;
        }
    },

    // Um único painel: códigos de filial (não posição de ranking), com ordenação opcional.
    _resumoFiliaisLinks(filtroFilial = '', ordem = 'numero') {
        const grupos = new Map();
        this.registros.filter(v => v.ativo).forEach(v => {
            const filial = String(v.filial || '').trim();
            if (!/^\d+$/.test(filial) || (filtroFilial && filial !== filtroFilial)) return;
            if (!grupos.has(filial)) grupos.set(filial, {filial, total:0, cadastrados:0, sem:0, pendentes:0, fonesPendentes:0, noGrupo:0, foraGrupo:0});
            const registro = grupos.get(filial);
            registro.total++;
            if (!this._fonesValidados(v).length) registro.fonesPendentes++;
            const codigoGrupo = this._situacaoGrupo(v).codigo;
            if (codigoGrupo === 'grupo') registro.noGrupo++; else if (codigoGrupo === 'fora') registro.foraGrupo++;
            const estado = this._categoriaLink(v);
            if (estado === 'redirecionamento') registro.cadastrados++;
            else if (estado === 'inativo') registro.sem++;
            else registro.pendentes++;
        });
        return [...grupos.values()].sort((a,b) => {
            if (ordem === 'mais-sem') return b.sem - a.sem || Number(a.filial) - Number(b.filial);
            if (ordem === 'menos-sem') return a.sem - b.sem || Number(a.filial) - Number(b.filial);
            if (ordem === 'fora-grupo') return b.foraGrupo - a.foraGrupo || Number(a.filial) - Number(b.filial);
            if (ordem === 'fone-pendente') return b.fonesPendentes - a.fonesPendentes || Number(a.filial) - Number(b.filial);
            if (ordem === 'numero-desc') return Number(b.filial) - Number(a.filial);
            return Number(a.filial) - Number(b.filial);
        });
    },

    renderizarPainelLinks() {
        const ativos=this.registros.filter(v=>v.ativo);
        const cont=(cat,lista)=>lista.filter(v=>this._categoriaLink(v)===cat).length;
        const escreva=(id,n)=>{const el=document.getElementById(id);if(el)el.textContent=n.toLocaleString('pt-BR');};
        const cadastrados=cont('redirecionamento',ativos), sem=cont('inativo',ativos);
        escreva('linksTotalAtivos',ativos.length);
        escreva('linksTotalCadastrados',cadastrados);
        escreva('linksTotalSemCadastro',sem);
        escreva('linksTotalPendentes',ativos.length-cadastrados-sem);
        // Grupo: sem a lista do grupo importada não há como saber quem está fora.
        const grupoDe=cod=>this.grupoCarregado?ativos.filter(v=>this._situacaoGrupo(v).codigo===cod).length:null;
        for(const [id,n] of [['linksTotalNoGrupo',grupoDe('grupo')],['linksTotalForaGrupo',grupoDe('fora')]]){
            const el=document.getElementById(id);if(el)el.textContent=n===null?'—':n.toLocaleString('pt-BR');
        }
        // Entradas no grupo registradas pelo Worker: quantos entraram e depois de quantos convites, em média.
        const entradas = Object.values(this.entradas || {}).filter(e => Number.isFinite(e?.n));
        const media = entradas.length ? entradas.reduce((t, e) => t + e.n, 0) / entradas.length : null;
        const el1 = document.getElementById('linksTotalEntraram'), el2 = document.getElementById('linksMediaConvites');
        if (el1) el1.textContent = this.grupoCarregado ? entradas.length.toLocaleString('pt-BR') : '—';
        if (el2) el2.textContent = media === null ? '—' : media.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
        const filial=document.getElementById('linksDashboardFilial')?.value || '';
        const ordem=document.getElementById('linksOrdemFiliais')?.value || 'numero';
        const lista=this._resumoFiliaisLinks(filial,ordem);
        const destino=document.getElementById('linksFiliaisLista');
        if (!destino) return;
        destino.innerHTML=lista.map(item => {
            const nome=FiliaisUI.nome(item.filial);
            const p=item.total || 1;
            return `<div class="links-ranking-item links-ranking-card" role="listitem" tabindex="0" data-filial="${this._escapar(item.filial)}" title="Ver o gerente desta filial">
                <div class="links-ranking-cabecalho"><span><strong>${this._escapar(nome)}</strong></span>
                    <small>${item.total} vendedores</small></div>
                <div class="links-ranking-dados"><span class="links-vermelho">${item.sem} sem cadastro</span>
                    <span class="links-verde">${item.cadastrados} cadastrados</span></div>
                <div class="links-bar" aria-label="${item.cadastrados} cadastrados e ${item.sem} sem cadastro">
                    <span class="ok" style="width:${(100*item.cadastrados/p).toFixed(2)}%"></span>
                    <span class="off" style="width:${(100*item.sem/p).toFixed(2)}%"></span>
                </div>
                <div class="links-ranking-dados">
                    ${this.grupoCarregado?`<span class="${item.foraGrupo?'links-vermelho':'links-verde'}">${item.foraGrupo} fora do grupo</span><span class="links-verde">${item.noGrupo} no grupo</span>`:''}
                    <span class="${item.fonesPendentes?'links-laranja':'links-verde'}">${item.fonesPendentes} telefone${item.fonesPendentes===1?'':'s'} pendente${item.fonesPendentes===1?'':'s'}</span></div>
                <div class="links-bar" aria-label="${this.grupoCarregado?item.noGrupo+' no grupo, ':''}${item.fonesPendentes} telefones pendentes${this.grupoCarregado?' e '+item.foraGrupo+' fora do grupo':''}">
                    ${this.grupoCarregado?`<span class="ok" style="width:${(100*item.noGrupo/p).toFixed(2)}%"></span>`:''}
                    <span class="fone" style="width:${(100*item.fonesPendentes/p).toFixed(2)}%"></span>
                    ${this.grupoCarregado?`<span class="off" style="width:${(100*item.foraGrupo/p).toFixed(2)}%"></span>`:''}
                </div>
            </div>`;
        }).join('') || '<p class="vendor-empty">Nenhuma filial disponível para o filtro.</p>';
        destino.querySelectorAll('[data-filial]').forEach(card=>{
            card.addEventListener('click',()=>this.abrirGerenteFilial(card.dataset.filial));
            card.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();this.abrirGerenteFilial(card.dataset.filial);}});
        });
        const legenda=document.getElementById('linksResumoOrdenacao');
        if (legenda) legenda.textContent=`${lista.length} filiais na lista · máximo de 10 visíveis antes da rolagem`;
    },

    // Link do portal do gerente já com a matrícula (o portal entra sozinho e tira o dado do endereço).
    _urlPortalGerente(matricula) { return 'gerentes.html?matricula=' + encodeURIComponent(String(matricula || '').replace(/\D/g, '')); },
    // Gerente: o telefone cadastrado está na lista do grupo? [texto, classe do selo]
    _seloGerenteGrupo(g) {
        const n = Telefones.numero(g.telefone);
        if (!n) return ['Sem telefone cadastrado', 'review'];
        if (!this.grupoCarregado) return ['Aguardando lista do grupo', 'unknown'];
        return this.grupoTelefones.has(n) ? ['No grupo', 'success'] : ['Fora do grupo', 'out'];
    },
    // Vendedor ativo: cadastro (link), telefone e grupo, cada um como [texto, classe]. problemas ordena quem precisa de atenção.
    _situacaoVendedorFilial(v) {
        const cat = this._categoriaLink(v);
        const cadastro = cat === 'redirecionamento' ? ['Cadastrado', 'success'] : cat === 'inativo' ? ['Sem cadastro', 'inactive'] : ['Não verificado', 'unknown'];
        const validados = this._fonesValidados(v).length;
        const telefone = validados ? ['Validado', 'success'] : Telefones.campos(v).length ? ['Pendente de validação', 'review'] : ['Sem telefone', 'inactive'];
        const sg = this._situacaoGrupo(v);
        const grupo = sg.codigo === 'grupo' ? ['No grupo', 'success'] : sg.codigo === 'fora' ? ['Fora do grupo', 'out'] : [sg.texto, sg.classe];
        const problemas = (cadastro[1] === 'inactive' ? 1 : 0) + (telefone[1] !== 'success' ? 1 : 0) + (grupo[1] === 'out' ? 1 : 0);
        return { cadastro, telefone, grupo, problemas };
    },

    // Modal com os gerentes da filial para contato direto (WhatsApp ou ligação).
    async abrirGerenteFilial(filial) {
        const modal=document.getElementById('modalGerenteFilial');if(!modal)return;
        const lista=document.getElementById('gerenteFilialLista'),status=document.getElementById('gerenteFilialStatus');
        document.getElementById('gerenteFilialTitulo').textContent='Gerente • '+FiliaisUI.nome(filial);
        lista.replaceChildren();status.textContent='Buscando gerentes…';modal.style.display='flex';
        try {
            let todos=CadastroGerentesPresenter.gerentes;
            if(!todos.length){
                const r=await GoogleSheetsService._post('listarCadastroGerentes');
                if(!Array.isArray(r.resultado?.gerentes))throw new Error('A API não retornou a base de gerentes.');
                todos=CadastroGerentesPresenter.gerentes=r.resultado.gerentes;
            }
            const doFilial=todos.filter(g=>Number(g.filial)===Number(filial)).sort((a,b)=>Number(b.ativo)-Number(a.ativo));
            status.textContent=doFilial.length?'':'Nenhum gerente cadastrado para esta filial.';
            const gerentesHtml=doFilial.map(g=>{
                const fone=Telefones.numero(g.telefone),selo=this._seloGerenteGrupo(g);
                const contato=fone?`<a href="https://wa.me/55${fone}" target="_blank" rel="noopener">WHATSAPP</a><a class="ligar" href="tel:+55${fone}">LIGAR</a>`:'';
                const portal=g.ativo?`<a href="${this._urlPortalGerente(g.matricula)}" target="_blank" rel="noopener">PORTAL DO GERENTE</a>`:'';
                const acoes=contato||portal?`<div class="gerente-filial-acoes">${portal}${contato}</div>`:'<small class="texto-detalhe">Sem telefone cadastrado.</small>';
                return `<article class="gerente-filial-card"><strong>${this._escapar(g.nome)}</strong>
                    <small class="texto-detalhe">Matrícula ${this._escapar(g.matricula)} · ${g.ativo?'Ativo':'Inativo'}${fone?' · '+this._escapar(Telefones.formato(fone)):''}</small>
                    <div class="selos"><span class="vendor-badge ${selo[1]}">${this._escapar(selo[0])}</span></div>${acoes}</article>`;
            }).join('');
            const vendedores=this.registros.filter(v=>v.ativo&&Number(v.filial)===Number(filial)).map(v=>({v,...this._situacaoVendedorFilial(v)}))
                .sort((x,y)=>y.problemas-x.problemas||String(x.v.nome).localeCompare(String(y.v.nome),'pt-BR'));
            const semCad=vendedores.filter(x=>x.cadastro[1]==='inactive').length,semFone=vendedores.filter(x=>x.telefone[1]!=='success').length,
                fora=vendedores.filter(x=>x.grupo[1]==='out').length;
            lista.innerHTML=gerentesHtml+`<h3>Vendedores da filial</h3><p class="gerente-filial-resumo">${vendedores.length} ativos · ${semCad} sem cadastro · ${semFone} sem telefone validado${this.grupoCarregado?` · ${fora} fora do grupo`:''}</p>
                <div class="gerente-filial-vendedores">${vendedores.map(x=>`<article class="gerente-filial-vendedor"><strong>${this._escapar(x.v.nome)}</strong>
                    <small class="texto-detalhe">Rubi ${this._escapar(this._matricula(x.v.matricula))}</small>
                    <div class="selos"><span class="vendor-badge ${x.cadastro[1]}">Cadastro: ${this._escapar(x.cadastro[0])}</span>
                    <span class="vendor-badge ${x.telefone[1]}">Telefone: ${this._escapar(x.telefone[0])}</span>
                    <span class="vendor-badge ${x.grupo[1]}">Grupo: ${this._escapar(x.grupo[0])}</span></div></article>`).join('')||'<p class="vendor-empty">Nenhum vendedor ativo nesta filial.</p>'}</div>`;
        } catch(e) {status.textContent='Não foi possível carregar o gerente: '+(e.message||'falha na API');}
    },
    fecharGerenteFilial() {const m=document.getElementById('modalGerenteFilial');if(m)m.style.display='none';},

    agendarBuscaLinks() {
        clearTimeout(this._timerBuscaLinks);
        this._timerBuscaLinks = setTimeout(() => this.filtrarLinks(), 160);
    },

    filtrarLinks() {
        const filtro=document.getElementById('filtroLinkGeral')?.value||'todos';
        const busca=this._texto(document.getElementById('buscaLinkGeral')?.value).toLocaleLowerCase('pt-BR');
        const digitos=this._digitos(busca);
        const filial=document.getElementById('filtroFilialLinks')?.value||'';
        const ativos=this.registros.filter(v=>v.ativo && (!busca||v.nome.toLocaleLowerCase('pt-BR').includes(busca)||(digitos&&this._matricula(v.matricula).includes(digitos))));
        const daFilial=v=>!filial||String(v.filial)===filial;
        this.linksFiltrados=ativos.filter(v=>daFilial(v)&&(filtro==='todos'||this._categoriaLink(v)===filtro));
        // Filtros conectados: cada bloco só mostra o que tem link dado o outro filtro e a busca.
        if(typeof AdminComponents!=='undefined'&&AdminComponents.chipsDisponiveis){
            AdminComponents.chipsDisponiveis('filtroLinkGeral',new Set(ativos.filter(daFilial).map(v=>this._categoriaLink(v))));
            AdminComponents.chipsDisponiveis('filtroFilialLinks',new Set(ativos.filter(v=>filtro==='todos'||this._categoriaLink(v)===filtro).map(v=>String(v.filial||'').trim())));
        }
        this.linksExibidos=12;
        this._renderizarLinks();
        this.renderizarPainelLinks();
    },

    _renderizarLinks() {
        const destino = document.getElementById('listaLinks');
        if (!destino) return;
        const lista = this.linksFiltrados.slice(0, this.linksExibidos);
        destino.innerHTML = lista.map(v => {
            const rubi = this._escapar(v.matricula);
            const estado = this._statusLink(v.linkStatus);
            const detalhe = v.linkStatus?.verificadoEm
                ? `Última consulta: ${this._escapar(String(v.linkStatus.verificadoEm).slice(0, 19).replace('T',' '))}`
                : 'Ainda não consultado';
            return `<article class="vendor-link-row" role="listitem"><div><strong>${this._escapar(v.nome)}</strong>
                <small>Rubi ${rubi} · ${this._escapar(FiliaisUI.nome(v.filial))} · ${detalhe}</small></div>
                ${estado}<button type="button" class="vendor-small-btn" data-verificar-link="${rubi}">VERIFICAR</button></article>`;
        }).join('') || '<p class="vendor-empty">Nenhum link encontrado com esse filtro.</p>';
        destino.querySelectorAll('[data-verificar-link]').forEach(b => b.addEventListener('click', () => this.verificarUmLink(b.dataset.verificarLink)));
        const resumo = document.getElementById('resumoLinks');
        if (resumo) {
            const partes = [];
            for (const id of ['filtroLinkGeral','filtroFilialLinks']) {
                const sel = document.getElementById(id);
                if (sel && sel.value !== (sel.dataset.neutro ?? '')) partes.push(`${sel.dataset.rotulo}: ${sel.selectedOptions?.[0]?.textContent || sel.value}`);
            }
            const busca = document.getElementById('buscaLinkGeral')?.value?.trim();
            if (busca) partes.push(`Busca: “${busca}”`);
            resumo.textContent = `Exibindo ${lista.length} de ${this.linksFiltrados.length} links · ${this.registros.filter(v => v.ativo && !v.linkStatus?.verificadoEm).length} ativos ainda não verificados` + (partes.length ? ' · ' + partes.join(' · ') : '');
        }
        const mais = document.getElementById('btnMaisLinks');
        const menos = document.getElementById('btnMenosLinks');
        if (mais) mais.hidden = lista.length >= this.linksFiltrados.length;
        if (menos) menos.hidden = this.linksExibidos <= 12;
    },
    mostrarMaisLinks() { this.linksExibidos += 12; this._renderizarLinks(); },
    mostrarMenosLinks() { this.linksExibidos = 12; this._renderizarLinks(); document.getElementById('painelLinks')?.scrollIntoView({block:'nearest', behavior:'smooth'}); },
    cancelarVerificacaoLinks() { this.cancelarLinks = true; },

    // Chama a API privada em lotes de até 30. Nunca considera um redirect como prova de inatividade.
    async verificarLinksEmLote(modo = 'pendentes', matriculas = null) {
        if (this.verificandoLinks) { if (matriculas) UI.erro('Já existe uma verificação em andamento. Aguarde terminar.'); return; }
        const endpoint = this.apiUrl || GoogleSheetsService.obterUrl();
        if (!endpoint || !Auth.usuarioAtual()) { UI.erro('Entre com sua conta administrativa antes de consultar os links.'); return; }
        const candidatos = this.registros.filter(v => v.ativo && this._matricula(v.matricula))
            .filter(v => matriculas ? matriculas.map(m => this._matricula(m)).includes(this._matricula(v.matricula))
                : modo === 'todos' || !this.links[`m${this._matricula(v.matricula)}`]?.verificadoEm);
        if (!candidatos.length) { UI.ok('Nenhum vendedor ativo pendente de verificação.'); return; }
        if (modo === 'todos' && !await UI.confirmar(`Rever TODOS os ${candidatos.length} links ativos? A consulta será feita em lotes de 30 e pode levar algum tempo.`)) return;
        this.verificandoLinks = true;
        this.cancelarLinks = false;
        const botoes = ['btnVerificarPendentes','btnVerificarTodos'].map(id => document.getElementById(id));
        botoes.forEach(b => { if (b) b.disabled = true; });
        const parar = document.getElementById('btnCancelarLinks');
        if (parar) parar.hidden = false;
        const status = document.getElementById('statusVerificacaoLinks');
        let concluidos = 0;
        try {
            for (let i = 0; i < candidatos.length && !this.cancelarLinks; i += 30) {
                const lote = candidatos.slice(i, i+30);
                if (status) status.textContent = `Verificando ${Math.min(i+30,candidatos.length)} de ${candidatos.length} links. Resultado parcial: ${concluidos} concluídos.`;
                const resposta = await LinkCheckerService.verificar(endpoint, lote.map(v => v.matricula));
                const resultados = resposta.resultados || [];
                this._registrarNoConsole(lote, resultados);
                if (!Array.isArray(resultados) || !resultados.length) throw new Error('A API não retornou resultados para o lote.');
                resultados.forEach(r => {
                    const chave = `m${this._matricula(r.matricula)}`;
                    this.links[chave] = {
                        status: r.status || 'inconclusivo', httpCode:r.httpCode || '',
                        destino:r.destino || '', url:r.url || '', verificadoEm:r.verificadoEm || new Date().toISOString()
                    };
                });
                concluidos += resultados.length;
                this.registros.forEach(v => { v.linkStatus = this.links[`m${this._matricula(v.matricula)}`] || null; });
                // Preserva o filtro e repinta apenas a lista de links, sem reposicionar o usuário.
                this.filtrarLinks();
                this._renderizarTabela();
            }
            if (status) status.textContent = this.cancelarLinks
                ? `Verificação interrompida: ${concluidos} de ${candidatos.length} consultados e salvos.`
                : `Verificação concluída: ${concluidos} de ${candidatos.length} consultados e salvos.`;
            UI.ok(`${concluidos} links consultados. Confira os resultados por categoria.`);
        } catch (erro) {
            // Contexto completo para diagnóstico: quais matrículas, o que o Worker respondeu e a pilha do erro.
            console.error('[Verificação de links] falhou', {
                matriculas: candidatos.map(v => v.matricula).slice(0, 30), concluidos, mensagem: erro?.message, erro });
            if (status) status.textContent = `Processo parou após ${concluidos} links. ${erro.message || 'Falha na consulta.'}`;
            UI.erro('A verificação foi interrompida: ' + (erro.message || 'falha na consulta') + ' Os lotes anteriores foram preservados.');
        } finally {
            this.verificandoLinks = false;
            this.cancelarLinks = false;
            botoes.forEach(b => { if (b) b.disabled = false; });
            if (parar) parar.hidden = true;
        }
    },
    verificarUmLink(matricula) { return this.verificarLinksEmLote('lista', [matricula]); },

    // Console do navegador (F12): resultado de cada lote e, para cada falha, o motivo devolvido pelo Worker.
    _registrarNoConsole(lote, resultados) {
        if (typeof console === 'undefined' || !Array.isArray(resultados)) return;
        const linhas = resultados.map(r => ({ matricula: r.matricula, status: r.status, http: r.httpCode, destino: r.destino || '', motivo: r.motivo || '' }));
        console.groupCollapsed?.(`[Verificação de links] ${resultados.length} resultado(s) para ${lote.length} consulta(s)`);
        console.table?.(linhas);
        console.groupEnd?.();
        linhas.filter(l => l.status === 'erro' || l.status === 'inconclusivo').forEach(l =>
            console.warn(`[Verificação de links] matrícula ${l.matricula}: ${l.status}` + (l.http ? ` (HTTP ${l.http})` : '') + (l.motivo ? ` — ${l.motivo}` : '')));
        const faltando = lote.map(v => String(v.matricula)).filter(m => !resultados.some(r => String(r.matricula) === m));
        if (faltando.length) console.warn('[Verificação de links] sem resultado para:', faltando.join(', '));
    },
    // Vendedores ativos cujo link da Martinello está inativo (base do aviso no admin).
    linksInativosAtivos() {
        return this.registros.filter(v => v.ativo && v.linkStatus?.status === 'inativo').map(v => this._matricula(v.matricula));
    },

    // Telefone que não existe no WhatsApp: o pedido sai da lista, o vendedor é avisado e volta a ser solicitado.
    async recusarSolicitacaoTelefone(matricula,telefone) {
        if(!await UI.confirmar(`Recusar o telefone ${this._exibirTelefone(telefone)} da matrícula ${matricula}? O vendedor será avisado de que o contato não foi encontrado no WhatsApp e o portal pedirá um novo número.`,
            {titulo:'Recusar telefone',confirmar:'RECUSAR',perigo:true}))return;
        try {
            AdminSync.exigirEdicao();
            await GoogleSheetsService._post('recusarSolicitacaoTelefone',{matricula:String(matricula),telefone:Telefones.numero(telefone)});
            UI.ok('Telefone recusado. O vendedor será avisado no portal.');
            AdminSync.coordenador?.sinal();
        } catch(e){UI.erro(e.message);}
    },

    abrirSolicitacaoTelefone(matricula,telefone,tipo,declaraGrupo=false) {
        const vendedor=this.registros.find(v=>String(v.matricula)===String(matricula));
        if(!vendedor){UI.erro('Matrícula ausente. Confira o cadastro antes de atualizar.');return;}
        this.abrirEdicao(matricula);
        if(['pessoal','profissional'].includes(tipo)) {
            const t=tipo==='pessoal'?'Pessoal':'Profissional',campo=document.getElementById('editarTelefone'+t);
            if(campo.value&&Telefones.numero(campo.value)!==Telefones.numero(telefone)){UI.erro('O campo já possui outro telefone. Remova-o antes de usar o da solicitação.');return;}
            campo.value=Telefones.formato(telefone);EdicaoSegura.marcar('vendedor');this.atualizarIndicadoresTelefone();
        } else UI.erro('Solicitação sem tipo confirmado. Escolha pessoal ou profissional somente após confirmar com o vendedor.');
    },

    mudarPagina(direcao) {
        const paginas = Math.max(1, Math.ceil(this.filtrados.length / this.porPagina));
        this.pagina = Math.min(paginas, Math.max(1, this.pagina + direcao));
        this._renderizarTabela();
        if (direcao < 0) document.getElementById('corpoTabelaVendedores')?.scrollIntoView({block:'start', behavior:'smooth'});
    }
};

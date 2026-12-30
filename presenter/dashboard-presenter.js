// Painel de utilização — registros de uso e perfis dos vendedores, lidos pelo Worker.
const DashboardPresenter = {
    eventos: [],
    periodo: '30',
    carregando: false,
    bloqueios: { ativos: [], alertas: [] },
    vendLimite: 50,
    vendAberto: null,
    ultimoCarregamento: 0,

    escapar(texto) {
        return String(texto ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    },

    _mapaVendedores() {
        const m = new Map();
        for (const v of (VendedoresPresenter?.registros || [])) {
            const rubi = String(v.matricula || '').replace(/\D/g, '');
            if (rubi) m.set(rubi, v);
        }
        return m;
    },

    _nomeOferta(id, fallback) {
        const oferta = (AdminPresenter.ofertas || []).find(o => String(o.id) === String(id));
        return oferta?.tituloPagina || fallback || `Oferta ${id}`;
    },

    _agrupar(eventos, chave, texto, max = 10) {
        const lista = new Map();
        for (const item of eventos) {
            const id = chave(item);
            if (!lista.has(id)) lista.set(id, {id, titulo: texto(item), total: 0});
            lista.get(id).total++;
        }
        return [...lista.values()].sort((a,b) => b.total - a.total || String(a.titulo).localeCompare(String(b.titulo), 'pt-BR')).slice(0,max);
    },

    _ranking(destino, lista, vazio) {
        const el = document.getElementById(destino);
        if (!el) return;
        if (!lista.length) {
            el.innerHTML = `<p class="dashboard-vazio">${this.escapar(vazio)}</p>`;
            return;
        }
        const max = Math.max(1, lista[0].total);
        el.innerHTML = lista.map((r,i) => `<div class="dashboard-barra-item">
          <div class="dashboard-barra-cabecalho"><span><b>${i+1}.</b> ${this.escapar(r.titulo)}</span><strong>${r.total}</strong></div>
          <div class="dashboard-barra-pista"><div style="width:${Math.max(3,100*r.total/max)}%"></div></div>
        </div>`).join('');
    },

    renderizar() {
        const el = id => document.getElementById(id);
        const selecionada = el('dashboardFiltroOferta')?.value || '';
        const campanha = el('dashboardFiltroCampanha')?.value || '';
        const daCampanha = ev => !campanha || (campanha === '__sem__'
            ? !ev.campanha : String(ev.campanha||'') === campanha);
        const mapa = this._mapaVendedores();
        const visitas=this.eventos.filter(ev=>ev.tipo==='acesso_portal' && daCampanha(ev));
        const eventos = this.eventos.filter(ev => ev.tipo==='inicio_compartilhamento' && daCampanha(ev) &&
          (!selecionada || String(ev.ofertaId)===selecionada));
        const acesso=document.getElementById('dashAcessosPortal');
        if(acesso)acesso.textContent=visitas.length.toLocaleString('pt-BR');
        const eventosAtivos=eventos.filter(e=>mapa.get(String(e.matricula))?.ativo);
        const unicos = new Set(eventosAtivos.map(e => e.matricula));
        const ofertas = new Set(eventos.map(e => String(e.ofertaId)));
        el('dashInicios').textContent = eventos.length.toLocaleString('pt-BR');
        el('dashOutros').textContent = eventos.filter(e=>!mapa.get(String(e.matricula))?.ativo).length.toLocaleString('pt-BR');
        el('dashVendedores').textContent = unicos.size.toLocaleString('pt-BR');
        el('dashOfertas').textContent = ofertas.size.toLocaleString('pt-BR');
        const primeiro = this._agrupar(eventos, e => String(e.ofertaId), e => this._nomeOferta(e.ofertaId, e.tituloOferta), 1)[0];
        el('dashMaisPopular').textContent = primeiro?.titulo || '—';
        this._ranking('dashRankingOfertas', this._agrupar(eventos,
            e => String(e.ofertaId), e => this._nomeOferta(e.ofertaId,e.tituloOferta)), 'Nenhum registro neste período.');
        this._ranking('dashRankingVendedores', this._agrupar(eventosAtivos,
            e => String(e.matricula), e => {
                const v = mapa.get(String(e.matricula));
                return v ? `${v.nome} · ${e.matricula}${v.filial ? ' · Filial ' + v.filial : ''}` : `Matrícula ${e.matricula}`;
            }), 'Nenhum vendedor registrado neste período.');
        this._ranking('dashRankingFiliais', this._agrupar(eventosAtivos,
            e => mapa.get(String(e.matricula))?.filial || '?', e => {
                const v = mapa.get(String(e.matricula));
                return v?.filial ? FiliaisUI.nome(v.filial) : 'Sem filial cadastrada';
            }), 'Nenhum registro por filial.');
        const dias = this._agrupar(eventos,
            e => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Cuiaba',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(e.iniciadoEm)),
            e => new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Cuiaba',day:'2-digit',month:'2-digit'}).format(new Date(e.iniciadoEm)), 100)
            .sort((a,b) => a.id.localeCompare(b.id)).slice(-14);
        this._ranking('dashEvolucao', dias.sort((a,b) => b.total - a.total), 'Nenhuma atividade neste período.');
        this._vendedores(eventos, mapa);
        el('dashboardAvisoBase').textContent = mapa.size
            ? `Filiais associadas à base de ${mapa.size} vendedores carregados do cadastro.`
            : 'Aguardando a base de vendedores para identificar as filiais. Atualize o painel após o carregamento.';
    },

    // ---------- Vendedores e ofertas geradas ----------
    _vendedores(eventos, mapa) {
        const el = id => document.getElementById(id);
        const ativos = [...mapa.values()].filter(v => v.ativo);
        const selFilial = el('dashVendFilial');
        if (selFilial) {
            const anterior = selFilial.value;
            const filiais = [...new Set(ativos.map(v => String(v.filial || '')).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
            selFilial.replaceChildren(new Option('Todas as filiais', ''), ...filiais.map(f => new Option(FiliaisUI.nome(f), f)));
            if (filiais.includes(anterior)) selFilial.value = anterior;
        }
        const filial = el('dashVendFilial')?.value || '', situacao = el('dashVendSituacao')?.value || '';
        const ordem = el('dashVendOrdem')?.value || 'mais';
        const busca = String(el('dashVendBusca')?.value || '').trim().toLowerCase();
        const porVendedor = new Map();
        for (const e of eventos) {
            const m = String(e.matricula);
            if (!mapa.get(m)?.ativo) continue;
            const r = porVendedor.get(m) || { total: 0, ofertas: new Map(), ultimo: 0 };
            r.total++;
            const o = String(e.ofertaId);
            r.ofertas.set(o, { titulo: this._nomeOferta(e.ofertaId, e.tituloOferta), n: (r.ofertas.get(o)?.n || 0) + 1 });
            r.ultimo = Math.max(r.ultimo, Number(e.iniciadoEm) || 0);
            porVendedor.set(m, r);
        }
        const todos = ativos.map(v => {
            const m = String(v.matricula || '').replace(/\D/g, ''), r = porVendedor.get(m);
            return { m, nome: String(v.nome || ''), filial: String(v.filial || ''), total: r?.total || 0,
                diferentes: r?.ofertas.size || 0, ultimo: r?.ultimo || 0, ofertas: r ? [...r.ofertas.values()].sort((a, b) => b.n - a.n) : [] };
        }).filter(l => !filial || l.filial === filial);
        const geraram = todos.filter(l => l.total > 0).length;
        let linhas = todos.filter(l => !busca || l.nome.toLowerCase().includes(busca) || l.m.includes(busca));
        if (situacao === 'geraram') linhas = linhas.filter(l => l.total > 0);
        else if (situacao === 'zero') linhas = linhas.filter(l => l.total === 0);
        const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
        linhas.sort(ordem === 'nome' ? porNome : ordem === 'menos' ? (a, b) => a.total - b.total || porNome(a, b) : (a, b) => b.total - a.total || porNome(a, b));
        this._linhasVendedores = linhas;
        const fmtData = ts => ts ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Cuiaba', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)) : '—';
        const resumo = el('dashVendResumo');
        if (resumo) resumo.textContent = mapa.size
            ? `${todos.length} vendedor(es) ativo(s)${filial ? ' nesta filial' : ''} · ${geraram} geraram ofertas · ${todos.length - geraram} sem nenhuma`
            : 'Aguardando a base de vendedores. Atualize o painel após o carregamento.';
        const corpo = el('dashVendCorpo');
        if (corpo) {
            const visiveis = linhas.slice(0, this.vendLimite);
            corpo.innerHTML = visiveis.length ? visiveis.map(l => {
                const aberto = this.vendAberto === l.m;
                const detalhe = aberto ? `<tr class="dashboard-detalhe"><td colspan="5">${l.ofertas.length
                    ? l.ofertas.map(o => `${this.escapar(o.titulo)}: <b>${o.n}</b>`).join('<br>') : 'Nenhuma oferta gerada neste filtro.'}</td></tr>` : '';
                return `<tr class="dashboard-linha-clicavel" onclick="DashboardPresenter.alternarVendedor('${l.m}')"><td><b>${this.escapar(l.nome || 'Sem nome')}</b><br><span style="font-size:12px">${this.escapar(l.m)}</span></td>`
                    + `<td>${l.filial ? this.escapar(FiliaisUI.nome(l.filial)) : '—'}</td><td class="dashboard-numero">${l.total}</td>`
                    + `<td class="dashboard-numero">${l.diferentes}</td><td>${fmtData(l.ultimo)}</td></tr>${detalhe}`;
            }).join('') : '<tr><td colspan="5"><span class="dashboard-vazio">Nenhum vendedor neste filtro.</span></td></tr>';
            const mais = el('dashVendMais');
            if (mais) mais.hidden = linhas.length <= this.vendLimite;
        }
        // Ofertas geradas pela filial escolhida (ou por todas).
        const doFiltro = new Set(ativos.filter(v => !filial || String(v.filial || '') === filial).map(v => String(v.matricula || '').replace(/\D/g, '')));
        const titulo = el('dashTituloOfertasFilial');
        if (titulo) titulo.textContent = filial ? `🏬 OFERTAS MAIS GERADAS · ${FiliaisUI.nome(filial).toUpperCase()}` : '🏬 OFERTAS MAIS GERADAS · TODAS AS FILIAIS';
        this._ranking('dashRankingOfertasFilial', this._agrupar(eventos.filter(e => doFiltro.has(String(e.matricula))),
            e => String(e.ofertaId), e => this._nomeOferta(e.ofertaId, e.tituloOferta), 15), 'Nenhuma oferta gerada nesta filial no período.');
    },

    mudouFiltroVendedores() { this.vendLimite = 50; this.vendAberto = null; this.renderizar(); },
    mostrarMaisVendedores() { this.vendLimite += 50; this.renderizar(); },
    alternarVendedor(m) { this.vendAberto = this.vendAberto === m ? null : m; this.renderizar(); },

    // ---------- Antispam ----------
    async carregarBloqueios() {
        try { this.bloqueios = await GoogleSheetsService.listarBloqueios(); }
        catch (e) { console.warn('Bloqueios indisponíveis:', e); this.bloqueios = { ativos: [], alertas: [], erro: true }; }
        this.renderizarBloqueios();
    },

    renderizarBloqueios() {
        const lista = document.getElementById('dashAntispamLista');
        if (!lista) return;
        const mapa = this._mapaVendedores(), b = this.bloqueios || { ativos: [], alertas: [] };
        const quando = ts => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Cuiaba', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
        const quem = m => { const v = mapa.get(String(m)); return `${this.escapar(v?.nome || 'Matrícula ' + m)} · ${this.escapar(m)}${v?.filial ? ' · Filial ' + this.escapar(v.filial) : ''}`; };
        const regra = document.getElementById('dashAntispamRegra');
        const tempo = m => m % 60 === 0 ? (m === 60 ? '1 hora' : `${m / 60} horas`) : m < 60 ? (m === 1 ? '1 minuto' : `${m} minutos`) : `${Math.floor(m / 60)} h ${m % 60} min`;
        if (regra) regra.textContent = !b.limite ? ''
            : b.limite.ativo === false ? 'O antispam está desligado. Para ligar, use Configurações → Antispam.'
            : `Regra: ${b.limite.max} ofertas geradas em ${b.limite.minutos} minutos bloqueiam a matrícula (${tempo(b.limite.bloqueio1Min)} no 1º bloqueio do dia, ${tempo(b.limite.bloqueio2Min)} no 2º e, a partir do 3º, até você liberar). Para mudar, use Configurações → Antispam.`;
        if (b.erro) { lista.innerHTML = '<p class="dashboard-vazio">Não foi possível consultar os bloqueios agora.</p>'; return; }
        const ativos = (b.ativos || []).map(a => `<div class="dashboard-alerta-item"><span><b>${quem(a.matricula)}</b><br>${a.n} ofertas em poucos minutos · bloqueio nº ${a.nivel} · até ${a.nivel >= 3 ? 'liberação manual' : quando(a.ate)}</span>`
            + `<button type="button" class="btn-outline" onclick="DashboardPresenter.liberar('${this.escapar(a.matricula)}')">LIBERAR</button></div>`).join('');
        const emAtivo = new Set((b.ativos || []).map(a => String(a.matricula)));
        const recentes = (b.alertas || []).filter(a => !emAtivo.has(String(a.matricula))).slice(0, 8)
            .map(a => `<div class="dashboard-alerta-item"><span>${quem(a.matricula)} · bloqueado em ${quando(a.em)} (bloqueio nº ${a.nivel})</span></div>`).join('');
        lista.innerHTML = (ativos ? `<div class="dashboard-alerta"><h3>🚫 ${b.ativos.length} MATRÍCULA(S) BLOQUEADA(S) AGORA</h3>${ativos}</div>` : '<p class="dashboard-vazio">Nenhuma matrícula bloqueada no momento.</p>')
            + (recentes ? `<p class="dashboard-explicacao"><b>Alertas anteriores</b></p>${recentes}` : '');
    },

    async liberar(matricula) {
        const v = this._mapaVendedores().get(String(matricula));
        if (!await UI.confirmar(`Liberar ${v?.nome || 'a matrícula ' + matricula} para gerar ofertas de novo?`, { titulo: 'Liberar vendedor', confirmar: 'LIBERAR' })) return;
        try { await GoogleSheetsService.desbloquearVendedor(matricula); UI.ok('Vendedor liberado.'); }
        catch (e) { UI.erro(e.message || 'Não foi possível liberar agora.'); }
        await this.carregarBloqueios();
    },

    atualizarFiltroCampanhas() {
        const sel=document.getElementById('dashboardFiltroCampanha');
        if(!sel)return;
        const anterior=sel.value;
        const nomes=new Set(this.eventos.map(e=>String(e.campanha||'').trim()).filter(Boolean));
        const geral=typeof CampanhasPresenter!=='undefined'?CampanhasPresenter.config?.campanhaGeral:'';
        if(geral)nomes.add(geral);
        for(const o of (AdminPresenter.ofertas||[]))if(o.campanha)nomes.add(o.campanha);
        const temSem=this.eventos.some(e=>!e.campanha);
        sel.replaceChildren(new Option('Todas as campanhas',''));
        if(temSem)sel.add(new Option('Sem campanha','__sem__'));
        for(const n of [...nomes].sort((a,b)=>a.localeCompare(b,'pt-BR')))sel.add(new Option(n,n));
        if([...sel.options].some(o=>o.value===anterior))sel.value=anterior;
    },

    atualizarFiltroOfertas() {
        const sel = document.getElementById('dashboardFiltroOferta');
        if (!sel) return;
        const anterior = sel.value;
        const map = new Map();
        for (const e of this.eventos.filter(ev=>['inicio_compartilhamento','clique_link'].includes(ev.tipo))) map.set(String(e.ofertaId), this._nomeOferta(e.ofertaId,e.tituloOferta));
        sel.replaceChildren(new Option('Todas as ofertas',''));
        for (const [id,nome] of [...map].sort((a,b) => a[1].localeCompare(b[1], 'pt-BR'))) {
            sel.add(new Option(nome, id));
        }
        if (map.has(anterior)) sel.value = anterior;
    },

    async atualizar() {
        if (this.carregando) return;
        const sel = document.getElementById('dashboardPeriodo');
        this.periodo = sel?.value || '30';
        const status = document.getElementById('dashboardStatus');
        const btn = document.getElementById('dashboardAtualizar');
        this.carregando = true;
        btn.disabled = true;
        status.textContent = 'Consultando os eventos de uso...';
        try {
            if (!Auth.usuarioAtual() || Auth.usuarioAtual().isAnonymous) throw new Error('Entre com uma conta Google administradora.');
            const consulta = await GoogleSheetsService.consultarEventosPortal(this.periodo);
            this.eventos = consulta.eventos;
            this.ultimoCarregamento = Date.now();
            this.atualizarFiltroOfertas();
            this.atualizarFiltroCampanhas();
            this.renderizar();
            this.carregarBloqueios();
            status.textContent = `${this.eventos.length} registro(s) de uso carregado(s). Medição indicativa: não confirma envio pelo WhatsApp.`;
            if (consulta.truncado) status.textContent += ' Atenção: histórico limitado na consulta. Use um período menor.';
            if (CONFIG.environment === 'TESTE' && this.eventos.length === 0) {
                try {
                    const d = JSON.parse(localStorage.getItem(`martTelemetriaDiagnostico_${CONFIG.environment}`) || 'null');
                    if (d?.status) status.textContent += ` Última tentativa neste navegador: ${d.status} — ${d.detalhe}`;
                } catch (_) {}
            }
        } catch (e) {
            this.eventos = [];
            this.atualizarFiltroOfertas();
            this.atualizarFiltroCampanhas();
            this.renderizar();
            console.warn('Dashboard indisponível:', e);
            status.textContent = `Não foi possível consultar a utilização: ${e.message || 'verifique as permissões.'}`;
        } finally {
            this.carregando = false;
            btn.disabled = false;
        }
    },

    limpar() {
        this.eventos = [];
        this.ultimoCarregamento = 0;
        this.bloqueios = { ativos: [], alertas: [] };
    }
};

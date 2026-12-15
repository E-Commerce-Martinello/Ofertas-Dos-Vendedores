// Fila de destaques: várias ofertas em rodízio, uma por vez no portal. A troca é calculada pelo relógio
// (shared/portal-preferencias.js), sem gravar nada a cada troca. A configuração fica em vitrineOfertas/rodizio.
const DestaquesPresenter = {
    cfg: null, _parar: null, _ocupado: false,

    _esc(v) { return AdminPresenter._esc(v); },
    _fmt(d) { return FusoLocal.exibir(d).toLocaleString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); },

    iniciar() {
        if (this._parar || typeof Vitrine === 'undefined') return;
        this._parar = () => {};
        this._parar = Vitrine.escutarRodizio(cfg => { this.cfg = cfg; this._preencher(); this.renderizar(); });
    },

    // Ofertas que podem entrar no rodízio: destacadas, publicadas e ainda não encerradas.
    _fila() {
        const agora = getHorarioBrasilia();
        const lista = (AdminPresenter.ofertas || []).filter(o => o.destaqueDia === true && o.rascunho !== true && new Date(o.dataFim) >= agora);
        return PortalPreferencias.ordenar(lista, this.cfg?.ordem);
    },

    _preencher() {
        const c = this.cfg || {}, set = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
        set('rodModo', c.modo === 'intervalo' || c.modo === 'horarios' ? c.modo : '');
        set('rodHoras', c.horas || 3);
        set('rodHorarios', (c.horarios || ['08:00', '12:00', '18:00'].map(h => FusoLocal.horaParaBrasilia(h))).map(h => FusoLocal.horaDeBrasilia(h)).join(', '));
        const e = document.getElementById('rodEmbaralhar'); if (e) e.checked = c.embaralhar === true;
        this.modoMudou();
    },

    modoMudou() {
        const m = document.getElementById('rodModo')?.value;
        const h = document.getElementById('rodGrupoHoras'), t = document.getElementById('rodGrupoHorarios'), e = document.getElementById('rodGrupoEmbaralhar');
        if (h) h.hidden = m !== 'intervalo'; if (t) t.hidden = m !== 'horarios'; if (e) e.hidden = !m;
    },

    renderizar() {
        const lista = document.getElementById('filaDestaques');
        if (!lista) return;
        this.iniciar();
        const fila = this._fila(), agora = getHorarioBrasilia();
        const vazia = document.getElementById('filaVazia');
        if (vazia) vazia.hidden = fila.length > 0;
        const vivo = PortalPreferencias.destaque(fila.filter(o => o.oculta !== true && isOfertaAtiva(o, agora)), agora, this.cfg);
        lista.replaceChildren(...fila.map((o, i) => {
            const li = document.createElement('li'); li.className = 'fila-item';
            const ini = o.destaqueInicio || o.dataInicio, fim = o.destaqueFim || o.dataFim;
            const situacao = o.oculta === true ? '🙈 oculta' : vivo && String(vivo.id) === String(o.id) ? '● no ar agora'
                : new Date(ini) > agora ? '⏳ começa ' + this._fmt(new Date(ini)) : isOfertaAtiva(o, agora) ? 'na fila' : 'fora do período';
            li.innerHTML = `<span class="fila-pos">${i + 1}</span>
                <span class="fila-info"><strong>${this._esc(o.tituloPagina || 'Sem título')}</strong>
                <small>${this._esc(situacao)} · destaque de ${this._esc(this._fmt(new Date(ini)))} até ${this._esc(this._fmt(new Date(fim)))}</small></span>
                <span class="fila-acoes"></span>`;
            const acoes = li.querySelector('.fila-acoes');
            const botao = (rotulo, titulo, fn, desligado) => {
                const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-outline'; b.textContent = rotulo;
                b.title = titulo; b.setAttribute('aria-label', titulo); b.disabled = !!desligado; b.addEventListener('click', fn); acoes.appendChild(b);
            };
            botao('▲', 'Subir na fila', () => this.mover(o.id, -1), i === 0);
            botao('▼', 'Descer na fila', () => this.mover(o.id, 1), i === fila.length - 1);
            botao('✕', 'Tirar do destaque', () => this.tirar(o.id));
            return li;
        }));
        this._previa();
    },

    _previa() {
        const alvo = document.getElementById('prevDestaques');
        if (!alvo) return;
        const linhas = PortalPreferencias.proximos(AdminPresenter.ofertas || [], getHorarioBrasilia(), this.cfg, 7);
        const semFila = !this._fila().length;
        alvo.replaceChildren(...(semFila ? [] : linhas.slice(0, 60).map((x, i) => {
            const li = document.createElement('li'); li.className = 'previa-item' + (x.oferta ? '' : ' previa-vazio');
            li.textContent = (i === 0 ? 'Agora' : this._fmt(x.em)) + ' — ' + (x.oferta ? (x.oferta.tituloPagina || 'Sem título') : '⚠ sem destaque (a vitrine usa a oferta mais acionada)');
            return li;
        })));
        if (semFila) { const p = document.createElement('li'); p.className = 'previa-item'; p.textContent = 'Marque "Destacar na vitrine" em uma oferta para ela aparecer aqui.'; alvo.appendChild(p); }
    },

    async _gravar(cfg) { await Vitrine.salvarRodizio(cfg); this.cfg = cfg; this.renderizar(); },

    async mover(id, delta) {
        if (this._ocupado) return;
        const ids = this._fila().map(o => String(o.id)), i = ids.indexOf(String(id)), j = i + delta;
        if (i < 0 || j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        this._ocupado = true;
        try { await this._gravar({ ...(this.cfg || {}), ordem: ids }); } catch (e) { UI.erro('Não foi possível salvar a ordem.'); }
        finally { this._ocupado = false; }
    },

    async tirar(id) {
        const o = AdminPresenter.ofertas.find(x => String(x.id) === String(id)); if (!o) return;
        if (!await UI.confirmar('Tirar "' + (o.tituloPagina || o.id) + '" da fila de destaques? A oferta continua ativa, só deixa de ser destacada.', { titulo: 'Tirar do destaque', confirmar: 'TIRAR' })) return;
        const r = await Storage.modificarOferta({ tipo: 'editar', id: o.id, oferta: { ...o, destaqueDia: false }, base: Storage.assinaturaOferta(o) });
        if (!r.ok) { UI.erro('A oferta mudou em outra sessão. Atualize a lista e tente de novo.'); return; }
        AdminPresenter.ofertas = r.ofertas; AdminPresenter.renderLista(); UI.ok('Oferta fora da fila de destaques.');
    },

    async salvar() {
        if (this._ocupado) return;
        const modo = document.getElementById('rodModo').value, ordem = this._fila().map(o => String(o.id));
        const cfg = { modo, ordem, embaralhar: !!document.getElementById('rodEmbaralhar').checked };
        if (modo === 'intervalo') {
            const h = Number(document.getElementById('rodHoras').value);
            if (!Number.isInteger(h) || h < 1 || h > 168) { UI.erro('Informe um número inteiro de horas, de 1 a 168.'); return; }
            cfg.horas = h;
            // As trocas começam à meia-noite do horário do painel (no banco, em horário de Brasília).
            cfg.ancora = FusoLocal.igualBrasilia() ? 0 : (Number(FusoLocal.paraBrasilia('2026-01-15T00:00').slice(11, 13)) * 60 + Number(FusoLocal.paraBrasilia('2026-01-15T00:00').slice(14, 16)));
        } else if (modo === 'horarios') {
            const h = document.getElementById('rodHorarios').value.split(/[,;\s]+/).filter(Boolean);
            const ok = PortalPreferencias.configuracao({ modo, horarios: h });
            if (!ok || h.some(x => !/^(\d{1,2}):([0-5]\d)$/.test(x) || Number(x.split(':')[0]) > 23)) { UI.erro('Informe horários válidos no formato 08:00, 12:00, 18:00 (até 12).'); return; }
            cfg.horarios = ok.horarios.map(x => FusoLocal.horaParaBrasilia(x));
        }
        this._ocupado = true;
        try { await this._gravar(cfg); UI.ok(modo ? 'Rodízio salvo. O portal já passa a usar essa regra.' : 'Rodízio desligado: vale o destaque mais recente.'); }
        catch (e) { UI.erro('Não foi possível salvar o rodízio.'); }
        finally { this._ocupado = false; }
    }
};

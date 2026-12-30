// Configurações → Antispam: limite de ofertas por janela e tempos de bloqueio (valem para todos os vendedores).
const AntispamConfig = {
    campos: { max: 'cfgSpamMax', janelaMin: 'cfgSpamJanela', bloqueio1Min: 'cfgSpamB1', bloqueio2Min: 'cfgSpamB2' },
    carregando: false,

    _status(texto, erro = false) {
        const el = document.getElementById('cfgSpamStatus');
        if (!el) return;
        el.textContent = texto;
        el.style.color = erro ? '#b01f23' : '';
    },

    mostrar(cfg) {
        const ativo = document.getElementById('cfgSpamAtivo');
        if (ativo) ativo.checked = cfg.ativo !== false;
        for (const [campo, id] of Object.entries(this.campos)) {
            const el = document.getElementById(id);
            if (el) el.value = String(cfg[campo]);
        }
    },

    async carregar() {
        if (this.carregando) return;
        this.carregando = true;
        try {
            this.mostrar(await GoogleSheetsService.listarConfigAntispam());
            this._status('');
        } catch (e) {
            console.warn('Regras do antispam indisponíveis:', e);
            this._status('Não foi possível carregar as regras agora.', true);
        } finally { this.carregando = false; }
    },

    ler() {
        const cfg = { ativo: !!document.getElementById('cfgSpamAtivo')?.checked };
        for (const [campo, id] of Object.entries(this.campos)) cfg[campo] = Number(document.getElementById(id)?.value);
        return cfg;
    },

    async salvar() {
        const cfg = this.ler(), btn = document.getElementById('cfgSpamSalvar');
        const faixas = { max: [2, 500, 'O limite de ofertas deve ficar entre 2 e 500.'], janelaMin: [1, 120, 'A janela deve ficar entre 1 e 120 minutos.'],
            bloqueio1Min: [1, 1440, 'O 1º bloqueio deve ficar entre 1 e 1440 minutos.'], bloqueio2Min: [1, 1440, 'O 2º bloqueio deve ficar entre 1 e 1440 minutos.'] };
        for (const [campo, [min, max, msg]] of Object.entries(faixas)) {
            if (!Number.isInteger(cfg[campo]) || cfg[campo] < min || cfg[campo] > max) { this._status(msg, true); UI.erro(msg); return; }
        }
        if (btn) btn.disabled = true;
        try {
            AdminSync.exigirEdicao();
            this.mostrar(await GoogleSheetsService.salvarConfigAntispam(cfg));
            this._status('Regras salvas. Valem para os próximos cliques dos vendedores.');
            UI.ok('Regras do antispam salvas.');
            if (typeof DashboardPresenter !== 'undefined' && AdminPresenter.abaAtual === 'dashboard') DashboardPresenter.carregarBloqueios();
        } catch (e) {
            this._status('Não foi possível salvar: ' + (e.message || e), true);
            UI.erro('Não foi possível salvar as regras: ' + (e.message || e));
        } finally { if (btn) btn.disabled = false; }
    }
};

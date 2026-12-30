// ============================================
// model/google-sheets.js
// Cliente da API administrativa (Cloudflare Worker + Firebase).
// Todas as operações usam Firebase ID token temporário no corpo do POST.
// ============================================
const GoogleSheetsService = {
    _leituras:new Map(), _snapshots:new Map(),
    async _post(action,payload={}) {
        const leitura=/^(listar|consultar|sincronizar)/.test(action);
        const key=action+JSON.stringify(payload);
        if(leitura&&this._snapshots.has(action)&&!payload.apenasResumo)return this._snapshots.get(action);
        if(leitura&&this._leituras.has(key))return this._leituras.get(key);
        const enviar=()=>this._transport(action,payload);
        const grupo=action==='sincronizarAdmin'?'sheets-sync':leitura?'sheets-leitura':'sheets-gravacao';
        const operacao=(typeof DiagnosticoUso==='undefined'?enviar():DiagnosticoUso.medir(grupo,enviar)).then(async r=>{
            if(!leitura){this._snapshots.clear();window.dispatchEvent(new Event('mart:gravado'));
                // Gravado no Firebase: usa a cópia já atualizada. A edição de cadastro faz isso depois de fechar a janela.
                if(r.resultado?.espelho&&action!=='salvarCadastroCompleto')await AdminSync.aplicarEspelho();}
            return r;
        });
        if(leitura)this._leituras.set(key,operacao);
        try{return await operacao;}finally{if(leitura)this._leituras.delete(key);}
    },

    // Endereço da API administrativa: o Cloudflare Worker.
    obterUrl() { return this.obterProxy(); },

    // Nunca armazena o token nem a base de vendedores no gateway.
    obterProxy() {
        const valor = String(CONFIG.adminProxyUrl || '').trim();
        if (!valor) throw new Error('A conexão com o servidor não está configurada. Verifique adminProxyUrl em shared/config.js.');
        const url = new URL(valor);
        if (url.protocol !== 'https:' || !url.hostname.endsWith('.workers.dev')) {
            throw new Error('Endereço do gateway inválido. Use a URL HTTPS .workers.dev do seu Cloudflare Worker.');
        }
        return url.href.replace(/\/$/, '');
    },

    async _postProxy(action, payload = {}) {
        const url = this.obterProxy();
        const token = await Auth.idToken();
        const requestId = `req_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const controller = new AbortController();
        const longo = ['importarFuncionarios','importarWhatsApp','verificarLinks'].includes(action);
        const timer = setTimeout(() => controller.abort(), longo ? 120000 : 45000);
        try {
            const resposta = await fetch(url, {
                method: 'POST', mode: 'cors', cache: 'no-store', credentials: 'omit',
                headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
                body: JSON.stringify({ action, firebaseIdToken: token, requestId, payload })
            });
            let dados;
            try { dados = await resposta.json(); }
            catch (_) { throw new Error(`O gateway respondeu em formato inesperado (HTTP ${resposta.status}).`); }
            if (!resposta.ok) throw new Error(dados.erro || `Falha na conexão com o gateway (HTTP ${resposta.status}).`);
            if (dados.tipo !== 'MART_VENDEDORES_API' || dados.requestId !== requestId)
                throw new Error('O gateway não devolveu a confirmação esperada.');
            if (!dados.ok) throw new Error(dados.erro || 'A conta não foi autorizada pelo servidor.');
            return dados;
        } catch (erro) {
            if (erro.name === 'AbortError') throw new Error('O gateway demorou para responder. A operação pode ter sido processada; confira a planilha antes de tentar novamente.');
            if (erro instanceof TypeError) throw new Error('Não foi possível alcançar o gateway HTTPS. Confira sua URL e a implantação do Worker.');
            throw erro;
        } finally { clearTimeout(timer); }
    },

    _transport(action, payload = {}) { return this._postProxy(action, payload); },

    async testarConexao() {
        const resposta = await this._post('listarVendedores', { apenasResumo: true });
        return resposta.resultado ? { ...(resposta.resultado.resumo || {}), email: resposta.resultado.email || '', proprietario: resposta.resultado.proprietario === true, capacidades: resposta.resultado.capacidades } : {};
    },

    async carregarVendedores() {
        const resposta = await this._post('listarVendedores', {});
        const linhas = resposta.resultado?.linhas;
        if (!Array.isArray(linhas)) throw new Error('O servidor não retornou a lista de vendedores.');
        return { linhas, filiais: Array.isArray(resposta.resultado?.filiais) ? resposta.resultado.filiais : [] };
    },

    async consultarEventosPortal(periodo = '30') {
        const resposta = await this._post('listarEventosPortal', { periodo: String(periodo) });
        const dados = resposta.resultado || {};
        // Pelo Firebase os eventos chegam separados por dia; aqui viram uma lista só.
        if (dados.dias !== undefined) {
            const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
            const inicio = dados.periodo === 'hoje' ? hoje.getTime() : Date.now() - Number(dados.periodo) * 86400000;
            const eventos = Object.values(dados.dias || {}).flatMap(dia => Object.values(dia))
                .filter(e => e.iniciadoEm >= inicio).sort((a, b) => a.iniciadoEm - b.iniciadoEm);
            return { eventos, truncado: false, totalLinhas: eventos.length };
        }
        return {
            eventos: Array.isArray(dados.eventos) ? dados.eventos : [],
            truncado: dados.truncado === true,
            totalLinhas: Number(dados.totalLinhas || 0)
        };
    },

    async listarBloqueios() {
        const r = await this._post('listarBloqueios');
        return r.resultado || { ativos: [], alertas: [] };
    },

    async listarConfigAntispam() {
        const r = await this._post('listarConfigAntispam');
        return r.resultado;
    },

    async salvarConfigAntispam(cfg) {
        const r = await this._post('salvarConfigAntispam', cfg);
        return r.resultado;
    },

    async desbloquearVendedor(matricula) {
        await this._post('desbloquearVendedor', { matricula: String(matricula) });
    },

    async listarSolicitacoesTelefone() {
        const r=await this._post('listarSolicitacoesTelefone');
        return Array.isArray(r.resultado?.pedidos)?r.resultado.pedidos:[];
    },

    async listarLinks() {
        const resposta = await this._post('listarVerificacoesLinks');
        return resposta.resultado || { resultados: [] };
    },

    async listarAuditoria() {
        const r=await this._post('listarAuditoria');
        return r.resultado || {eventos:[],total:0};
    },

    async registrarAuditoriaFirebase(tipo,alvo,campos=[]) {
        const r=await this._post('registrarAuditoriaFirebase',{tipo,alvo,campos});
        return r.resultado || {};
    },

    async listarCampanhas() {
        const r=await this._post('listarCampanhas');
        return r.resultado || {campanhaGeral:'',linkGrupo:'https://www.martinello.com.br/ofertasvendedor',revision:''};
    },

    async salvarCampanhas(campanhaGeral,linkGrupo,revision,utmSource='grupo_zap',utmId='vendedores_zap') {
        const r=await this._post('salvarCampanhas',{campanhaGeral,linkGrupo,revision,utmSource,utmId});
        return r.resultado || {};
    },

    async listarConfigContatos() {
        const r = await this._post('listarConfigContatos');
        return r.resultado || {};
    },

    async salvarConfigContatos(linkGrupo, mensagemConvite, revision) {
        const r = await this._post('salvarConfigContatos', {linkGrupo, mensagemConvite, revision});
        return r.resultado || {};
    },

    async listarContatosRecentes() {
        const resposta = await this._post('listarContatosRecentes');
        return resposta.resultado || { contatos: [] };
    },

    async salvarConfigAbordagem(dias) {
        const r = await this._post('salvarConfigAbordagem', { dias });
        return r.resultado || {};
    },

    async registrarContatoRealizado(matricula, ofertaId) {
        const resposta = await this._post('registrarContatoRealizado', { matricula, ofertaId });
        return resposta.resultado || {};
    },

    async verificarLinks(matriculas) {
        const ids = [...new Set((matriculas || []).map(v => String(v || '').replace(/\D/g, '')).filter(Boolean))];
        if (!ids.length) return { resultados: [] };
        if (ids.length > 30) throw new Error('O verificador aceita até 30 matrículas por lote.');
        const resposta = await this._post('verificarLinks', { matriculas: ids });
        return resposta.resultado || { resultados: [] };
    },

    async listarTelefonesExtras() {
        const r=await this._post('listarTelefonesExtras'); return r.resultado?.registros || [];
    },
    async salvarTelefonesExtras(dados) {
        const r=await this._post('salvarTelefonesExtras', dados);return r.resultado || {};
    },

    async salvarVendedor(_apiUrl, _naoUsado, dados) {
        return this._post('salvarVendedor', dados);
    },

    async criarVendedor(_apiUrl, _naoUsado, dados) {
        return this._post('criarVendedor', dados);
    },

    async importarFuncionarios(registros, inativarAusentes, nomeArquivo, filiais = []) {
        if (!Array.isArray(registros) || !registros.length) throw new Error('Nenhum vendedor válido foi encontrado no relatório.');
        if (registros.length > 2500) throw new Error('O relatório excede o limite de 2.500 registros por importação.');
        return this._post('importarFuncionarios', {
            registros,
            filiais,
            inativarAusentes: inativarAusentes === true,
            nomeArquivo: String(nomeArquivo || '').slice(0, 160)
        });
    },


    async listarWhatsApp() {
        const r = await this._post('listarWhatsApp');
        return r.resultado || { participantes: [] };
    },
    async importarWhatsApp(dados) {
        const r = await this._post('importarWhatsApp', dados);
        return r.resultado || {};
    },

    async listarAdministradores() {
        const r = await this._post('listarAdministradores');
        return r.resultado || { administradores: [] };
    },

    async adicionarAdministrador(email) {
        const r = await this._post('adicionarAdministrador', { email });
        return r.resultado || {};
    },

    async removerAdministrador(email) {
        const r = await this._post('removerAdministrador', { email });
        return r.resultado || {};
    },

    limparSessao() {
        this._snapshots.clear();
    }
};

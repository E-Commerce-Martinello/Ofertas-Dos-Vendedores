// Vitrine: cópia leve das ofertas para o portal do vendedor.
// Lista (textos e datas) em vitrineOfertas; cada imagem em vitrineImagens/{código},
// onde o código muda quando a imagem muda. O navegador baixa cada imagem uma vez.
// Sem regra, sem vitrine publicada ou com imagem faltando, usa ofertasMartinello.
const Vitrine = {
    CACHE: 'mart-imagens-v1',
    _memoria: new Map(),
    _pendente: null,
    _publicando: null,

    _listaRef() { return database.ref('vitrineOfertas' + sufixoAmbiente); },
    _imagemRef(codigo) { return database.ref('vitrineImagens' + sufixoAmbiente + '/' + codigo); },

    async _codigo(texto) {
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
        return Array.from(new Uint8Array(hash).slice(0, 20), b => b.toString(16).padStart(2, '0')).join('');
    },

    // ---------- PAINEL ADMIN: publica a vitrine ----------

    // Vencidas há mais de 2 dias não vão para o portal.
    async montar(ofertas, agora = Date.now()) {
        const lista = [], imagens = {};
        for (const oferta of ofertas) {
            const fim = new Date(oferta?.dataFim).getTime();
            if (!oferta || oferta.rascunho === true || oferta.oculta === true || !(fim > agora - 172800000)) continue;
            const { urlImagem, imgRef, ...resto } = oferta;
            if (typeof urlImagem === 'string' && urlImagem.startsWith('data:')) {
                const codigo = await this._codigo(urlImagem);
                imagens[codigo] = urlImagem;
                lista.push({ ...resto, imgRef: codigo });
            } else lista.push(urlImagem ? { ...resto, urlImagem } : resto);
        }
        return { lista, imagens };
    },

    // Gravações em fila: só a lista mais recente é publicada.
    publicar(ofertas) {
        this._pendente = ofertas;
        if (!this._publicando) this._publicando = (async () => {
            try {
                while (this._pendente) {
                    const atual = this._pendente;
                    this._pendente = null;
                    await this._gravar(atual);
                }
            } catch (e) {
                console.warn('Vitrine do portal não atualizada:', e.message);
            } finally { this._publicando = null; }
        })();
        return this._publicando;
    },

    async _gravar(ofertas) {
        const { lista, imagens } = await this.montar(ofertas);
        const publicada = (await this._listaRef().once('value')).val();
        const anterior = Object.values(publicada?.ofertas || {});
        const assinar = l => JSON.stringify(l.map(o => Storage.assinaturaOferta(o)));
        if (publicada?.versao === 1 && assinar(anterior) === assinar(lista)) return;
        // Atualização única: a lista nunca aponta para imagem ainda não enviada.
        // Caminhos separados: a configuração do rodízio (vitrineOfertas/rodizio) nunca é apagada pela publicação.
        const raiz = 'vitrineOfertas' + sufixoAmbiente + '/';
        const troca = { [raiz + 'versao']: 1, [raiz + 'ofertas']: lista };
        const pasta = 'vitrineImagens' + sufixoAmbiente + '/';
        for (const o of anterior) if (o.imgRef && !imagens[o.imgRef]) troca[pasta + o.imgRef] = null;
        for (const [codigo, dado] of Object.entries(imagens)) troca[pasta + codigo] = dado;
        await database.ref().update(troca);
    },

    // ---------- PORTAL DO VENDEDOR: lê a vitrine ----------

    async _cache() {
        try { return await caches.open(this.CACHE); } catch (_) { return null; }
    },
    _endereco(codigo) { return new URL('_imagem/' + codigo, location.href).href; },

    async imagem(codigo) {
        if (this._memoria.has(codigo)) return this._memoria.get(codigo);
        const cache = await this._cache();
        let dado = null;
        try { dado = await (await cache?.match(this._endereco(codigo)))?.text() || null; } catch (_) {}
        if (!dado) {
            dado = (await this._imagemRef(codigo).once('value')).val();
            if (typeof dado !== 'string') throw new Error('IMAGEM_AUSENTE');
            try { await cache?.put(this._endereco(codigo), new Response(dado)); } catch (_) {}
        }
        this._memoria.set(codigo, dado);
        return dado;
    },

    async _limpar(emUso) {
        for (const codigo of this._memoria.keys()) if (!emUso.has(codigo)) this._memoria.delete(codigo);
        const cache = await this._cache();
        if (!cache) return;
        const manter = new Set([...emUso].map(c => this._endereco(c)));
        try { for (const req of await cache.keys()) if (!manter.has(req.url)) await cache.delete(req); } catch (_) {}
    },

    async completar(lista) {
        const emUso = new Set();
        const ofertas = await Promise.all(lista.map(async ({ imgRef, ...oferta }) => {
            if (!imgRef) return oferta;
            emUso.add(imgRef);
            return { ...oferta, urlImagem: await this.imagem(imgRef) };
        }));
        this._limpar(emUso).catch(() => {});
        return ofertas;
    },

    // ---------- RODÍZIO DE DESTAQUES (configuração pública, escrita só pelo painel) ----------
    _rodizioRef() { return database.ref('vitrineOfertas' + sufixoAmbiente + '/rodizio'); },
    async salvarRodizio(cfg) { await this._rodizioRef().set(cfg); },
    escutarRodizio(callback) {
        const ref = this._rodizioRef(), f = snap => callback(snap.val() || null);
        ref.on('value', f, () => callback(null));
        return () => ref.off('value', f);
    },

    // Uma única assinatura do banco; devolve a função que encerra.
    escutar(callback, onErro) {
        const ref = this._listaRef();
        let antigo = null, versao = 0;
        const usarAntigo = () => {
            versao++;
            if (!antigo) antigo = Storage.escutarOfertas(callback, onErro);
        };
        const receber = async snap => {
            const dados = snap.val();
            if (dados?.versao !== 1) return usarAntigo();
            const minha = ++versao;
            try {
                const ofertas = await this.completar(Object.values(dados.ofertas || {}));
                if (minha !== versao) return;
                if (antigo) { antigo(); antigo = null; }
                Storage._cacheOfertas(ofertas);
                callback(ofertas, { rodizio: dados.rodizio || null });
            } catch (e) {
                if (minha !== versao) return;
                console.warn('Vitrine incompleta; usando a leitura completa:', e.message);
                usarAntigo();
            }
        };
        ref.on('value', receber, usarAntigo);
        return () => { versao++; ref.off('value', receber); if (antigo) antigo(); antigo = null; };
    }
};

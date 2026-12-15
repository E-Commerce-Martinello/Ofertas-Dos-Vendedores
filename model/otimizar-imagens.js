// Reduz imagens de ofertas já gravadas (mesmo padrão das novas: 1000 px, 80%).
// Só troca quando economiza pelo menos 15%; os demais campos não são tocados.
const OtimizarImagens = {
    ocupado: false,
    _blob(dataUrl) {
        const [cabecalho, dados] = dataUrl.split(',');
        const bytes = Uint8Array.from(atob(dados), c => c.charCodeAt(0));
        return new Blob([bytes], {type: cabecalho.slice(5).split(';')[0]});
    },
    _refs() {
        return [ofertasRef, database.ref('rascunhosOfertas' + sufixoAmbiente)];
    },
    // Calcula sem gravar. Devolve as trocas por banco (imagem antiga -> nova).
    async analisar(converter = url => UI.paraBase64(this._blob(url))) {
        const planos = [];
        for (const ref of this._refs()) {
            const lista = Object.values((await ref.once('value')).val() || {});
            const trocas = new Map();
            for (const oferta of lista) {
                const atual = oferta?.urlImagem;
                if (typeof atual !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(atual) || trocas.has(atual)) continue;
                try {
                    const nova = await converter(atual);
                    if (nova.length < atual.length * 0.85) trocas.set(atual, nova);
                } catch (_) { console.warn('Imagem não pôde ser lida; mantida como está.'); }
            }
            if (trocas.size) planos.push({ref, trocas});
        }
        return planos;
    },
    resumo(planos) {
        let quantidade = 0, antes = 0, depois = 0;
        for (const {trocas} of planos) for (const [a, n] of trocas) { quantidade++; antes += a.length; depois += n.length; }
        return {quantidade, antes, depois};
    },
    async aplicar(planos) {
        for (const {ref, trocas} of planos) {
            // Transação: quem mudou a imagem nesse meio tempo não é sobrescrito.
            const r = await ref.transaction(dados => {
                if (dados == null) return dados;
                const copia = Array.isArray(dados) ? dados.slice() : {...dados};
                for (const k of Object.keys(copia)) {
                    const nova = trocas.get(copia[k]?.urlImagem);
                    if (nova) copia[k] = {...copia[k], urlImagem: nova};
                }
                return copia;
            }, undefined, false);
            if (!r.committed) throw new Error('A gravação não foi confirmada. Tente novamente.');
        }
    },
    async executar(botao) {
        if (this.ocupado) return;
        this.ocupado = true; botao.disabled = true;
        const status = document.getElementById('otimizarImagensStatus');
        const mb = n => (n * 0.75 / 1048576).toFixed(2).replace('.', ',') + ' MB';
        try {
            status.textContent = 'Analisando as imagens...';
            const planos = await this.analisar(), r = this.resumo(planos);
            if (!r.quantidade) { status.textContent = 'Nenhuma imagem precisa ser reduzida.'; return; }
            const texto = `${r.quantidade} imagem(ns): de ${mb(r.antes)} para ${mb(r.depois)}.`;
            status.textContent = texto;
            if (!await UI.confirmar(texto + ' Converter agora? Faça o backup do banco antes.')) return;
            status.textContent = 'Gravando...';
            await this.aplicar(planos);
            status.textContent = 'Concluído. ' + texto;
        } catch (e) {
            status.textContent = 'Não foi possível concluir: ' + e.message;
        } finally { this.ocupado = false; botao.disabled = false; }
    }
};

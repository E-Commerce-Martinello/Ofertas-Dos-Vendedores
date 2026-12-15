// ============================================
// model/horario.js — DATA/HORA (BRASÍLIA)
// ============================================

function getHorarioBrasilia() {
    const agora = new Date();
    const partes = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric', month: 'numeric', day: 'numeric',
        hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false
    }).formatToParts(agora);

    let ano, mes, dia, hora, minuto, segundo;
    partes.forEach(p => {
        if (p.type === 'year')   ano     = parseInt(p.value);
        if (p.type === 'month')  mes     = parseInt(p.value);
        if (p.type === 'day')    dia     = parseInt(p.value);
        if (p.type === 'hour')   hora    = parseInt(p.value);
        if (p.type === 'minute') minuto  = parseInt(p.value);
        if (p.type === 'second') segundo = parseInt(p.value);
    });
    return new Date(ano, mes - 1, dia, hora, minuto, segundo);
}

function formatarBrasilia(data) {
    if (!data) return 'Data inválida';
    try {
        const d = typeof data === 'string' ? new Date(data) : data;
        if (isNaN(d)) return 'Data inválida';
        const dd  = String(d.getDate()).padStart(2, '0');
        const mm  = String(d.getMonth() + 1).padStart(2, '0');
        const hh  = String(d.getHours()).padStart(2, '0');
        const min = String(d.getMinutes()).padStart(2, '0');
        const ss  = String(d.getSeconds()).padStart(2, '0');
        return `${dd}/${mm}/${d.getFullYear()} ${hh}:${min}:${ss}`;
    } catch { return 'Data inválida'; }
}

function formatarParaInput(data) {
    if (!data) return '';
    try {
        const d = typeof data === 'string' ? new Date(data) : data;
        if (isNaN(d)) return '';
        const mm  = String(d.getMonth() + 1).padStart(2, '0');
        const dd  = String(d.getDate()).padStart(2, '0');
        const hh  = String(d.getHours()).padStart(2, '0');
        const min = String(d.getMinutes()).padStart(2, '0');
        return `${d.getFullYear()}-${mm}-${dd}T${hh}:${min}`;
    } catch { return ''; }
}

function isOfertaAtiva(oferta, agora) {
    if (oferta?.rascunho === true || !oferta?.dataInicio || !oferta?.dataFim) return false;
    const ini = new Date(oferta.dataInicio);
    const fim = new Date(oferta.dataFim);
    return !isNaN(ini) && !isNaN(fim) && agora >= ini && agora <= fim;
}

function countdownTexto(dataFim) {
    const diff = new Date(dataFim) - getHorarioBrasilia();
    if (diff <= 0) return null;
    const h  = Math.floor(diff / 3600000);
    const m  = Math.floor((diff % 3600000) / 60000);
    if (h > 0) return `${h}h ${m}min`;
    return `${m}min`;
}

// ============================================
// FUSO DO PAINEL — o administrador digita e vê datas no horário do lugar onde está;
// o banco e o portal continuam em horário de Brasília (nada precisa ser migrado).
// ============================================
const FusoLocal = {
    BRASILIA: 'America/Sao_Paulo',
    _rotulos: {
        'America/Cuiaba': 'Mato Grosso', 'America/Campo_Grande': 'Mato Grosso do Sul', 'America/Manaus': 'Amazonas',
        'America/Porto_Velho': 'Rondônia', 'America/Boa_Vista': 'Roraima', 'America/Rio_Branco': 'Acre',
        'America/Sao_Paulo': 'Brasília', 'America/Fortaleza': 'Nordeste', 'America/Belem': 'Pará',
        'America/Bahia': 'Bahia', 'America/Recife': 'Pernambuco', 'America/Noronha': 'Fernando de Noronha'
    },
    zona() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || this.BRASILIA; } catch (_) { return this.BRASILIA; }
    },
    rotulo(zona = this.zona()) {
        return this._rotulos[zona] || String(zona).split('/').pop().replace(/_/g, ' ');
    },
    igualBrasilia() { return this.zona() === this.BRASILIA; },
    // Deslocamento (minutos) de um fuso em um instante.
    _offset(zona, ms) {
        const p = {};
        new Intl.DateTimeFormat('en-US', { timeZone: zona, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
        return Math.round((Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(ms / 1000) * 1000) / 60000);
    },
    // 'AAAA-MM-DDTHH:mm' escrito no horário da zona -> instante (ms)
    _instante(texto, zona) {
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(texto || ''));
        if (!m) return null;
        const chute = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
        let ms = chute - this._offset(zona, chute) * 60000;
        ms = chute - this._offset(zona, ms) * 60000;
        return ms;
    },
    _texto(ms, zona) {
        const d = new Date(ms + this._offset(zona, ms) * 60000), z = n => String(n).padStart(2, '0');
        return `${d.getUTCFullYear()}-${z(d.getUTCMonth() + 1)}-${z(d.getUTCDate())}T${z(d.getUTCHours())}:${z(d.getUTCMinutes())}`;
    },
    _converter(texto, de, para) {
        if (!texto || de === para) return texto || '';
        const ms = this._instante(texto, de);
        return ms === null ? texto : this._texto(ms, para);
    },
    // Banco (Brasília) -> o que o administrador vê.
    deBrasilia(texto) { return this._converter(texto, this.BRASILIA, this.zona()); },
    // O que o administrador digitou -> banco (Brasília).
    paraBrasilia(texto) { return this._converter(texto, this.zona(), this.BRASILIA); },
    // Date cujos campos locais já estão em horário de Brasília -> Date cujos campos locais estão no horário do painel.
    exibir(data) {
        const z = n => String(n).padStart(2, '0');
        const t = `${data.getFullYear()}-${z(data.getMonth() + 1)}-${z(data.getDate())}T${z(data.getHours())}:${z(data.getMinutes())}`;
        return new Date(this.deBrasilia(t));
    },
    // 'HH:MM' do painel -> 'HH:MM' de Brasília (e o inverso), para horários fixos do rodízio.
    horaParaBrasilia(hm) { return this._converter('2026-01-15T' + hm, this.zona(), this.BRASILIA).slice(11, 16); },
    horaDeBrasilia(hm) { return this._converter('2026-01-15T' + hm, this.BRASILIA, this.zona()).slice(11, 16); }
};

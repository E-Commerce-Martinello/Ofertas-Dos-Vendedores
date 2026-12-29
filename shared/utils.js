// ============================================
// shared/utils.js — UTILITÁRIOS PUROS
// ============================================

function formatarTexto(texto, link, codigo) {
    return texto.replace('[LINK]', link).replace('[CODIGO]', codigo);
}

function getBrowserName() {
    const ua = navigator.userAgent;
    if (ua.includes('SamsungBrowser')) return 'Samsung Internet';
    if (ua.includes('Chrome') && !ua.includes('Edg')) return 'Chrome';
    if (ua.includes('Firefox')) return 'Firefox';
    if (ua.includes('Safari') && !ua.includes('Chrome')) return 'Safari';
    if (ua.includes('Edg')) return 'Edge';
    if (ua.includes('OPR') || ua.includes('Opera')) return 'Opera';
    return 'Outro';
}


// SHA-256 via Web Crypto API (nativo, sem dependências)

/* O que falta para uma oferta poder aparecer no portal. Oferta sem pendências pode ser exibida; com pendências fica oculta. */
var OfertasPendencias = (() => {
  const CAMPANHA = /^[a-z0-9][a-z0-9_-]{0,59}$/;
  function de(o) {
    o = o || {};
    const p = [];
    const titulo = String(o.tituloPagina || '');
    if (!titulo.trim() || /^Revisar título - linha \d+$/i.test(titulo)) p.push('título');
    let link = false;
    try {
      const u = new URL(String(o.linkProduto || ''));
      link = u.protocol === 'https:' && ['martinello.com.br', 'www.martinello.com.br'].includes(u.hostname);
    } catch (_) {}
    if (!link) p.push('link HTTPS da Martinello');
    if (!String(o.textoOferta || '').trim() || String(o.textoOferta || '').includes('�')) p.push('texto');
    if (!o.dataInicio || !o.dataFim || !Number.isFinite(Date.parse(o.dataInicio)) ||
        !Number.isFinite(Date.parse(o.dataFim)) || Date.parse(o.dataFim) <= Date.parse(o.dataInicio)) p.push('datas');
    if (!o.urlImagem) p.push('imagem');
    if (o.campanha && !CAMPANHA.test(String(o.campanha))) p.push('campanha');
    if (Array.isArray(o.pendenciasImportacao) && o.pendenciasImportacao.some(a => String(a).startsWith('Mesmo texto')))
      p.push('conferir texto repetido');
    return p;
  }
  return { de };
})();

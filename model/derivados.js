/* Recalcula no navegador: telefones associados,
   indicadores públicos por matrícula e a lista pronta de cada filial.
   As regras são as de Refinamento.gs e ContadorGerentes.gs (o teste compara os dois). */
const Derivados = (() => {
  const codigoFilial = v => { const t = String(v || '').trim(); return /^\d{1,6}$/.test(t) && Number(t) > 0 ? String(Number(t)) : ''; };
  const inativo = r => String(r[7] || '').toUpperCase() === 'INATIVO' ||
    /INATIV|DESLIG|DEMIT|REMOVID|PENDENTE_VALIDACAO/.test(String(r[6] || '').toUpperCase());
  const registro = (r, f) => ({ matricula: String(r[0]), numero: r[4], statusTelefone: r[12],
    telefonesExtras: f ? { pessoal: f[1] || '', statusPessoal: f[2], profissional: f[4] || '', statusProfissional: f[5] } : {} });

  function calcular({ core, vendedores = {}, pedidos = {}, gerentes = null }, Fones) {
    const linhas = (core.linhas || []).slice(1).filter(r => r[0]);
    const grupo = core.grupo || {}, participantes = grupo.participantes || [];
    // Telefones como foram gravados; as associações são sempre refeitas a partir deles.
    const gravados = new Map();
    for (const no of Object.values(vendedores || {})) if (no.f) { const f = JSON.parse(no.f); gravados.set(String(f[0]), f); }
    const lista = Object.values(pedidos || {}).map(p => ({ matricula: p[0], telefone: p[1], tipoTelefone: p[2] }));
    const associados = Fones.associarSolicitacoes(linhas.map(r => registro(r, gravados.get(String(r[0])))),
      lista, participantes);
    const extras = associados.map(v => { const e = v.telefonesExtras || {};
      return [v.matricula, String(e.pessoal || ''), e.statusPessoal || 'PENDENTE', 'NAO',
        String(e.profissional || ''), e.statusProfissional || 'PENDENTE', 'NAO', '']; });

    const porExtra = new Map(extras.map(f => [f[0], f]));
    const base = linhas.map(r => registro(r, porExtra.get(String(r[0]))));
    const indice = Fones.criarIndice(base, participantes);
    const porMatricula = new Map(base.map(v => [v.matricula, v])), vezes = new Map();
    for (const v of base) vezes.set(v.matricula, (vezes.get(v.matricula) || 0) + 1);

    const status = {};
    for (const r of linhas) {
      const m = String(r[0]);
      if (!/^\d{3,5}$/.test(m)) continue;
      const unico = vezes.get(m) === 1;
      const preferido = unico ? Fones.preferido(Fones.avaliar(porMatricula.get(m), base, participantes, true, indice)) : null;
      status['m' + m] = { a: unico && !inativo(r), t: !!preferido };
      // g: o telefone validado está na lista do grupo. Sem lista importada, não se informa (ninguém é tratado como fora).
      if (preferido && participantes.length > 0) status['m' + m].g = preferido.noGrupo === true;
    }

    const links = new Map((core.links || []).map(l => [String(l.matricula), l.status]));
    const porFilial = {}, vistos = new Set();
    for (const r of linhas) {
      const m = String(r[0]), filial = codigoFilial(r[2]);
      if (!/^\d{3,8}$/.test(m) || !filial || vistos.has(m)) continue;
      vistos.add(m);
      const fones = Fones.avaliar(porMatricula.get(m), base, participantes, participantes.length > 0, indice);
      const link = links.get(m) || '';
      (porFilial[filial] = porFilial[filial] || []).push({ matricula: m, nome: String(r[1] || '').slice(0, 160),
        ativo: String(r[7] || '').toUpperCase() !== 'INATIVO', situacaoFuncional: String(r[6] || '').slice(0, 80),
        eCommerce: link === 'redirecionamento' ? 'LINK_VERIFICADO' : link === 'inativo' ? 'LINK_NAO_LOCALIZADO' : 'INCONCLUSIVO',
        statusTelefone: fones.some(f => f.conflito) ? 'CONFLITO' : fones.some(f => f.validado) ? 'VALIDADO' :
          fones.some(f => f.estado === 'titularidade_pendente') ? 'TITULARIDADE_PENDENTE' : 'PENDENTE',
        // Telefone validado presente na lista do grupo. Sem lista importada, o campo não existe (ninguém é "fora").
        ...(participantes.length ? { noGrupo: fones.some(f => f.validado && !f.conflito && f.noGrupo) } : {}) });
    }
    const filiais = {};
    for (const [f, lista] of Object.entries(porFilial)) {
      const local = (core.filiais || []).find(x => codigoFilial(x[0]) === f);
      filiais['f' + f] = JSON.stringify({ localidade: String((local && (local[2] || local[1])) || ''), vendedores: lista });
    }
    // Gerentes: o telefone cadastrado está na lista do grupo? (só com a lista importada)
    const gerentesGrupo = {};
    if (participantes.length) {
      let linhasG = gerentes;
      try { if (typeof linhasG === 'string') linhasG = JSON.parse(linhasG); } catch (_) { linhasG = null; }
      for (const g of Array.isArray(linhasG) ? linhasG : []) {
        if (!Array.isArray(g) || !/^\d{3,8}$/.test(String(g[0] || ''))) continue;
        const n = Fones.numero(String(g[5] || ''));
        gerentesGrupo['m' + g[0]] = !!n && indice.grupo.has(n);
      }
    }
    return { extras, status, filiais, gerentesGrupo };
  }

  let timer = null, rodando = false, denovo = false;
  async function executar() {
    if (rodando) { denovo = true; return; }
    rodando = true;
    try {
      const r = (await GoogleSheetsService._transport('consultarParaDerivar', {})).resultado;
      const core = JSON.parse(r.copia?.json || 'null');
      if (!core) return;
      const saida = calcular({ core, vendedores: r.vendedores, pedidos: r.pedidos, gerentes: r.gerentes }, Telefones);
      await GoogleSheetsService._transport('publicarDerivados', { ...saida, marca: core.derivarEm || 0 });
      await AdminSync.aplicarEspelho();
    } catch (e) {
      // Fica marcado na cópia: tenta de novo na próxima atualização do painel.
      console.warn('Recálculo adiado:', e.message);
    } finally {
      rodando = false;
      if (denovo) { denovo = false; agendar(); }
    }
  }
  function agendar(ms = 1500) { clearTimeout(timer); timer = setTimeout(executar, ms); }

  return { calcular, agendar };
})();
if (typeof module !== 'undefined') module.exports = Derivados;

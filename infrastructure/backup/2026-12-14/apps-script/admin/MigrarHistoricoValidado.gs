/**
 * Telefone histórico VALIDADO -> telefone PROFISSIONAL.
 * Adicionar como arquivo novo no Apps Script ADMIN e executar pelo editor:
 *   1) previaHistoricoParaProfissional()   (só lê e mostra as quantidades no registro)
 *   2) aplicarHistoricoParaProfissional()  (faz backup da planilha e grava)
 * Grava em quem não tem telefone profissional. Se o pessoal for o mesmo número, ele é movido.
 * Pessoal com número diferente é mantido. Não exige revisão manual.
 * Não apaga o histórico e não altera a aba Vendedores.
 * Pode ser executado mais de uma vez: quem já foi migrado não é gravado de novo.
 */
function previaHistoricoParaProfissional() {
  const plano = martMig_planejar_(obterPlanilhaVendedoresV153_());
  martMig_relatar_('PRÉVIA (nada foi gravado)', plano);
  return plano.resumo;
}

function aplicarHistoricoParaProfissional() {
  const ss = obterPlanilhaVendedoresV153_();
  if (!martMig_planejar_(ss).alteracoes.length) {
    console.log('Nada a migrar. Nenhum dado gravado.');
    return { gravados: 0 };
  }
  const backup = mart1615_criarBackupPlanilha_(Session.getEffectiveUser().getEmail());
  console.log('Backup criado no Drive: ' + backup.nome);

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const plano = martMig_planejar_(ss); // recalcula já com a trava
    const fs = mart1618_abaFones_(false);
    const agora = new Date().toISOString();
    let proxima = fs.getLastRow() + 1;
    const requests = plano.alteracoes.map(a => {
      const linha = a.linhaAtual ? a.linhaAtual.slice(0, 8) : [a.matricula, '', 'PENDENTE', 'NAO', '', '', 'NAO', ''];
      if (a.moverDoPessoal) { linha[1] = ''; linha[2] = 'PENDENTE'; linha[3] = 'NAO'; }
      linha[4] = a.numero;
      linha[5] = 'VALIDADO';
      linha[7] = agora;
      return mart19_cells_(fs.getSheetId(), a.indice > 0 ? a.indice + 1 : proxima++, linha);
    });
    if (proxima - 1 > fs.getMaxRows()) {
      requests.unshift({ appendDimension: { sheetId: fs.getSheetId(), dimension: 'ROWS', length: proxima - 1 - fs.getMaxRows() } });
    }
    if (plano.alteracoes.length) {
      Sheets.Spreadsheets.batchUpdate({ requests: requests }, ss.getId()); // tudo ou nada
      mart19_depoisEscrita_();
    }
    martMig_relatar_('APLICADO', plano);
    return { gravados: plano.alteracoes.length };
  } finally {
    lock.releaseLock();
  }
}

function martMig_planejar_(ss) {
  if (!mart1618_abaFones_(false)) throw new Error('A aba Telefones_Vendedores não existe. Nada foi modificado.');
  const ctx = mart19_contexto_(ss); // também confere os cabeçalhos
  const indice = Telefones.criarIndice(ctx.registros, ctx.grupo.participantes, ctx.grupo.identificacoes);
  const porMatricula = new Map(ctx.registros.map(v => [String(v.matricula), v]));
  const alteracoes = [];
  const ignorados = { matriculaDuplicada: 0, numeroInvalido: 0, naoValidado: 0, jaTinhaProfissional: 0 };
  let comHistorico = 0, saemDoPessoal = 0;

  ctx.base.slice(1).forEach(r => {
    const m = String(r[0] || '');
    if (!m || !String(r[4] || '').trim()) return;
    comHistorico++;
    const extras = ctx.extrasPorMatricula.get(m) || [];
    if ((ctx.basePorMatricula.get(m) || []).length !== 1 || extras.length > 1) {
      ignorados.matriculaDuplicada++;
      return;
    }
    const v = porMatricula.get(m);
    const legado = Telefones.avaliar(v, ctx.registros, ctx.grupo.participantes, ctx.grupo.identificacoes,
      true, indice).find(f => f.tipo === 'legado');
    if (!legado) return;
    // Número que não é um celular válido fica apenas no histórico.
    if (!legado.numero) { ignorados.numeroInvalido++; return; }
    if (!legado.validado && String(r[12] || '').toUpperCase() !== 'VALIDADO') { ignorados.naoValidado++; return; }
    const linhaAtual = extras[0] || null;
    const pessoal = linhaAtual ? String(linhaAtual[1] || '') : '';
    const profissional = linhaAtual ? String(linhaAtual[4] || '') : '';
    // Profissional já preenchido nunca é substituído.
    if (profissional) { ignorados.jaTinhaProfissional++; return; }
    // Mesmo número no pessoal: passa para o profissional e o campo pessoal fica vazio.
    const moverDoPessoal = Telefones.numero(pessoal) === legado.numero;
    if (moverDoPessoal) saemDoPessoal++;
    alteracoes.push({
      moverDoPessoal: moverDoPessoal,
      matricula: m, numero: legado.numero, linhaAtual: linhaAtual,
      indice: linhaAtual ? ctx.extras.indexOf(linhaAtual) : -1
    });
  });

  const resumo = Object.assign({ comHistorico: comHistorico, aMigrar: alteracoes.length, saemDoPessoal: saemDoPessoal }, ignorados);
  return { alteracoes: alteracoes, resumo: resumo };
}

// Registra apenas quantidades, nunca números de telefone.
function martMig_relatar_(titulo, plano) {
  console.log(titulo + ' ' + JSON.stringify(plano.resumo));
}

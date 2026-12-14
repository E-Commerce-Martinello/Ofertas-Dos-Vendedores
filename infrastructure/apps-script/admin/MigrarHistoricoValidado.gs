/**
 * Telefone histórico VALIDADO -> telefone PROFISSIONAL.
 * Adicionar como arquivo novo no Apps Script ADMIN e executar pelo editor:
 *   1) previaHistoricoParaProfissional()   (só lê e mostra as quantidades no registro)
 *   2) aplicarHistoricoParaProfissional()  (faz backup da planilha e grava)
 * Sem telefone profissional nem pessoal: o histórico vira profissional, já confirmado.
 * Mesmo número do histórico sem confirmação: confirma no campo onde está, sem mover.
 * Números diferentes do histórico não são alterados. Não exige revisão manual.
 * Não apaga o histórico e não altera a aba Vendedores.
 * Pode ser executado mais de uma vez: quem já está confirmado não é gravado de novo.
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
      if (a.novo) linha[4] = a.numero;
      a.colunas.forEach(c => linha[c] = 'VALIDADO');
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
  const ignorados = { matriculaDuplicada: 0, numeroInvalido: 0, naoValidado: 0, semAlteracao: 0 };
  let comHistorico = 0;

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
    const novo = !profissional && !pessoal;
    const colunas = []; // posições em Telefones_Vendedores a marcar como VALIDADO
    if (novo) colunas.push(5);
    if (Telefones.numero(pessoal) === legado.numero && linhaAtual[2] !== 'VALIDADO') colunas.push(2);
    if (Telefones.numero(profissional) === legado.numero && linhaAtual[5] !== 'VALIDADO') colunas.push(5);
    if (!colunas.length) { ignorados.semAlteracao++; return; }
    alteracoes.push({
      matricula: m, numero: legado.numero, linhaAtual: linhaAtual, colunas: colunas, novo: novo,
      indice: linhaAtual ? ctx.extras.indexOf(linhaAtual) : -1
    });
  });

  const resumo = Object.assign({ comHistorico: comHistorico, aMigrar: alteracoes.filter(a => a.novo).length,
    aConfirmar: alteracoes.filter(a => !a.novo).length }, ignorados);
  return { alteracoes: alteracoes, resumo: resumo };
}

// Registra apenas quantidades, nunca números de telefone.
function martMig_relatar_(titulo, plano) {
  console.log(titulo + ' ' + JSON.stringify(plano.resumo));
}

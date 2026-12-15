/* Importação de gerentes colados da planilha: só lê e valida o texto. Quem grava é o CadastroGerentesPresenter. */
var GerentesColar = (() => {
  const norm = t => String(t ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
  const NOMES = {
    matricula: ['cadastro', 'matricula', 'mat', 'codigodocadastro'],
    nome: ['nome', 'nomecompleto', 'gerente'],
    telefone: ['contato', 'telefone', 'celular', 'whatsapp', 'fone'],
    filial: ['codigo', 'filial', 'codigofilial', 'loja'],
    cargo: ['cargo', 'funcao'], email: ['email', 'emailcorporativo']
  };
  const ORDEM_PADRAO = ['matricula', 'nome', 'cargo', 'telefone', 'email', 'filial'];

  function tabela(texto) {
    const s = String(texto ?? '').replace(/^﻿/, '');
    const linhas = s.split(/\r?\n/).filter(l => l.trim());
    if (!linhas.length) return [];
    const delim = linhas[0].includes('\t') ? '\t' : (linhas[0].split(';').length > linhas[0].split(',').length ? ';' : ',');
    return linhas.map(l => l.split(delim).map(c => c.trim().replace(/^"(.*)"$/, '$1').trim()));
  }

  function colunas(primeira) {
    const mapa = {};
    primeira.forEach((c, i) => {
      for (const campo in NOMES) if (!(campo in mapa) && NOMES[campo].includes(norm(c))) mapa[campo] = i;
    });
    const achados = Object.keys(mapa).length;
    return achados >= 2 && 'matricula' in mapa && 'nome' in mapa ? { mapa, cabecalho: true }
      : { mapa: Object.fromEntries(ORDEM_PADRAO.map((c, i) => [c, i])), cabecalho: false };
  }

  // "F01", "f1", "01" e "1" viram "1".
  function codigoFilial(v) {
    const m = String(v ?? '').trim().match(/^[Ff]?\s*0*(\d{1,6})$/);
    return m && Number(m[1]) > 0 ? String(Number(m[1])) : '';
  }

  /**
   * @param texto      conteúdo copiado do Sheets (com ou sem linha de cabeçalho)
   * @param filiais    { '1': 'nome', ... } filiais cadastradas
   * @param existentes { '1643': { nome, filial, telefone, ativo, revision } }
   */
  function analisar(texto, filiais = {}, existentes = {}) {
    const matriz = tabela(texto);
    if (!matriz.length) return { linhas: [], cabecalho: false };
    const { mapa, cabecalho } = colunas(matriz[0]);
    const vistos = new Set(), linhas = [];
    matriz.slice(cabecalho ? 1 : 0).forEach((c, i) => {
      const pega = campo => (campo in mapa ? String(c[mapa[campo]] ?? '').trim() : '');
      const matricula = pega('matricula').replace(/\s/g, ''), nome = pega('nome').replace(/[\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
      const bruto = pega('filial'), filial = codigoFilial(bruto), tel = pega('telefone');
      const r = { linha: i + (cabecalho ? 2 : 1), matricula, nome, filial, filialTexto: bruto, telefone: '', avisos: [], erro: '', situacao: 'novo' };
      if (!/^\d{3,8}$/.test(matricula)) r.erro = 'Matrícula deve ter de 3 a 8 dígitos.';
      else if (nome.length < 2 || nome.length > 160 || /^[=+@-]/.test(nome)) r.erro = 'Nome inválido.';
      else if (!filial) r.erro = 'Código da filial inválido' + (bruto ? ' (' + bruto + ').' : '.');
      else if (!(filial in filiais)) r.erro = 'Filial ' + bruto + ' não encontrada no cadastro de filiais.';
      else if (vistos.has(matricula)) r.erro = 'Matrícula repetida na colagem.';
      vistos.add(matricula);
      const antigo = existentes[matricula];
      if (tel) {
        if (Telefones.erro(tel, true)) r.avisos.push('telefone inválido (' + tel + ')');
        else r.telefone = Telefones.numero(tel);
      }
      if (!r.erro) {
        if (antigo) {
          if (!r.telefone && antigo.telefone) r.telefone = antigo.telefone; // nunca apaga um telefone já cadastrado
          const igual = antigo.nome === nome && String(antigo.filial) === filial && String(antigo.telefone || '') === r.telefone;
          r.situacao = igual ? 'igual' : 'atualizar';
          r.revision = antigo.revision; r.ativo = antigo.ativo;
        } else { r.ativo = true; r.revision = ''; }
      } else r.situacao = 'erro';
      linhas.push(r);
    });
    return { linhas, cabecalho };
  }
  return { analisar, codigoFilial, tabela };
})();

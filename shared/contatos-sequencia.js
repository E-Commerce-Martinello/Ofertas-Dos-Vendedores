/* Regras do modo sequência dos contatos em lote (sem tela): quem é a vez, o que foi feito e o que ficou pendente. */
var ContatosSequencia = (() => {
  const ABORDADO = 'MARCADO_PELO_OPERADOR';
  // Matrículas que já tiveram contato marcado (qualquer oferta): saem da lista de seleção.
  function abordados(contatos) {
    return new Set((contatos || []).filter(c => c && c.status === ABORDADO).map(c => String(c.matricula)));
  }
  function criar(fila) {
    return { fila: [...new Set((fila || []).map(String))], indice: 0, feitos: [], pulados: [], falhas: [] };
  }
  const atual = s => (s && s.indice < s.fila.length ? s.fila[s.indice] : null);
  const concluida = s => !!s && s.indice >= s.fila.length;
  function enviei(s) {
    const id = atual(s); if (id === null) return null;
    s.feitos.push(id); s.indice++; return id;
  }
  function pular(s) {
    const id = atual(s); if (id === null) return null;
    s.pulados.push(id); s.indice++; return id;
  }
  // O registro na planilha falhou: o envio conta como feito, mas precisa ser registrado de novo.
  function falhou(s, id) { if (!s.falhas.includes(id)) s.falhas.push(id); }
  function registrado(s, id) { s.falhas = s.falhas.filter(x => x !== id); }
  const pendentes = s => [...s.pulados, ...s.falhas.filter(x => !s.pulados.includes(x))];
  function resumo(s) {
    return { total: s.fila.length, feitos: s.feitos.length, pulados: s.pulados.length, semRegistro: s.falhas.length,
      restantes: Math.max(0, s.fila.length - s.indice), posicao: Math.min(s.indice + 1, s.fila.length) };
  }
  return { abordados, criar, atual, concluida, enviei, pular, falhou, registrado, pendentes, resumo };
})();

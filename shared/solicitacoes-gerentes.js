/* Entende uma solicitação de gerente: o que foi pedido, como está o vendedor hoje e o que o admin deve fazer.
   Sem tela e sem acesso ao navegador: recebe dados simples e devolve texto (testável). */
var SolicitacoesGerentes = (() => {
  const soDigitos = v => String(v == null ? '' : v).replace(/\D/g, '');
  // contexto: { vendedor: {ativo}|null, numeros: [{numero, validado}], link: 'redirecionamento'|'inativo'|...|null }
  function analisar(pedido, contexto) {
    const c = contexto || {}, v = c.vendedor || null, numeros = c.numeros || [];
    const ct = !!(pedido && (pedido.contratoTemporario || pedido.status === 'CT_TEMPORARIO'));
    const alertas = [];
    if (!v) alertas.push('Vendedor não localizado na base atual. Confira matrícula e filial.');
    else if (v.ativo === false) alertas.push('O vendedor está INATIVO no cadastro.');
    const vendedorPediu = !!pedido && pedido.origem === 'VENDEDOR', pede = String((pedido && pedido.pede) || '');
    const pedeCadastro = vendedorPediu && pede.includes('C'), temFone = !!soDigitos(pedido && pedido.telefone);
    let tipo, rotulo, resolver;
    if (ct) {
      tipo = 'CT'; rotulo = 'CT TEMPORÁRIO';
      resolver = 'O gerente informou que o funcionário é temporário e não precisa de cadastro no e-commerce nem de telefone. Confirme e conclua.';
    } else {
      const n = soDigitos(pedido?.telefone).replace(/^55(\d{11})$/, '$1');
      const igual = temFone && numeros.find(x => soDigitos(x.numero) === n);
      const atual = numeros.filter(x => x.numero);
      if (!temFone) {
        tipo = 'CADASTRO'; rotulo = 'PEDIDO DE CADASTRO';
        resolver = 'O vendedor já tem telefone enviado ou validado e pediu a revisão do cadastro. Use "Revisar vendedor" para conferir o cadastro (ativo) e o telefone. O cadastro no e-commerce é feito na Martinello.';
      } else if (igual && igual.validado) {
        tipo = 'JA_CADASTRADO'; rotulo = 'TELEFONE JÁ CADASTRADO';
        resolver = 'Este número já está no cadastro e validado. Normalmente nada a fazer: conclua.';
      } else if (igual) {
        tipo = 'VALIDAR'; rotulo = 'VALIDAR TELEFONE';
        resolver = 'O número já está no cadastro, mas ainda não foi validado. Use "Revisar vendedor" para validar.';
      } else if (atual.length) {
        tipo = 'ATUALIZAR'; rotulo = 'ATUALIZAR TELEFONE';
        resolver = 'O vendedor já tem outro telefone. Use "Revisar vendedor" para trocar ou acrescentar o número informado.';
      } else {
        tipo = 'NOVO'; rotulo = 'NOVO TELEFONE';
        resolver = 'O vendedor não tem telefone cadastrado. Use "Revisar vendedor" para registrar o número informado.';
      }
      if (pedeCadastro && temFone) {
        rotulo = 'CADASTRO + ' + rotulo;
        resolver = 'O vendedor pediu a revisão do cadastro e enviou o telefone. ' + resolver.replace(/ Normalmente nada a fazer: conclua\.$/, '') +
          ' Confira também se o cadastro está ativo; o cadastro no e-commerce é feito na Martinello.';
      }
    }
    if ((c.link === 'inativo' || c.link === 'inconclusivo' || c.link === 'ativo') && !ct)
      alertas.push('Sem cadastro no e-commerce: o cadastro é feito na Martinello. Depois que o vendedor for cadastrado, o link é conferido sozinho.');
    else if (!c.link && !ct) alertas.push('Link do e-commerce ainda não verificado.');
    return { tipo, rotulo, resolver, alertas };
  }
  // Situação do vendedor hoje, em três selos curtos: cadastro, telefone e e-commerce. tom: bom | ruim | neutro.
  function situacao(pedido, contexto) {
    const c = contexto || {}, v = c.vendedor || null, numeros = (c.numeros || []).filter(x => x.numero);
    const ct = !!(pedido && (pedido.contratoTemporario || pedido.status === 'CT_TEMPORARIO'));
    const cadastro = !v ? ['NÃO LOCALIZADO', 'ruim'] : v.ativo === false ? ['INATIVO', 'ruim'] : ['ATIVO', 'bom'];
    const telefone = ct ? ['NÃO PRECISA', 'neutro'] : numeros.some(x => x.validado) ? ['VALIDADO', 'bom']
      : numeros.length ? ['PENDENTE DE VALIDAÇÃO', 'neutro'] : ['SEM TELEFONE', 'ruim'];
    const link = c.link, ecommerce = ct ? ['NÃO PRECISA', 'neutro'] : link === 'redirecionamento' ? ['LINK VERIFICADO', 'bom']
      : link === 'inativo' || link === 'inconclusivo' || link === 'ativo' ? ['SEM CADASTRO', 'ruim'] : !link ? ['NÃO VERIFICADO', 'neutro'] : ['PENDENTE', 'neutro'];
    return [{ rotulo: 'CADASTRO', valor: cadastro[0], tom: cadastro[1] }, { rotulo: 'TELEFONE', valor: telefone[0], tom: telefone[1] },
      { rotulo: 'E-COMMERCE', valor: ecommerce[0], tom: ecommerce[1] }];
  }
  return { analisar, situacao };
})();

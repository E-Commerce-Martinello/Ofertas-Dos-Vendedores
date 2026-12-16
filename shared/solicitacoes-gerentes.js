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
    let tipo, rotulo, resolver;
    if (ct) {
      tipo = 'CT'; rotulo = 'CT TEMPORÁRIO';
      resolver = 'O gerente informou que o funcionário é temporário e não precisa de cadastro no e-commerce nem de telefone. Confirme e conclua.';
    } else {
      const n = soDigitos(pedido?.telefone).replace(/^55(\d{11})$/, '$1');
      const igual = numeros.find(x => soDigitos(x.numero) === n);
      const atual = numeros.filter(x => x.numero);
      if (igual && igual.validado) {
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
    }
    if (c.link === 'inativo' && !ct)
      alertas.push('Sem cadastro no e-commerce: o cadastro é feito na Martinello. Depois que o vendedor for cadastrado, o link é conferido sozinho.');
    else if (!c.link && !ct) alertas.push('Link do e-commerce ainda não verificado.');
    return { tipo, rotulo, resolver, alertas };
  }
  return { analisar };
})();

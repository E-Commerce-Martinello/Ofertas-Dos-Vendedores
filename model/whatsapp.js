// Grupo do WhatsApp: guarda só os números. Cada número é associado, pelo telefone, aos cadastros de vendedores e gerentes.
const GrupoWhatsAppModel = {
  digitos(v) { return String(v ?? '').replace(/\D/g, ''); },
  // O WhatsApp exporta muitos celulares antigos sem o nono dígito (+55 DDD 8 dígitos).
  // Só completa quando há o DDI 55 e o número começa como celular (6 a 9).
  telefone(v) {
    const texto = String(v ?? '').trim();
    const antigo = /^[\d\s()+.\-]+$/.test(texto) && this.digitos(texto).match(/^55(\d{2})([6-9]\d{7})$/);
    return Telefones.numero(antigo ? antigo[1] + '9' + antigo[2] : texto);
  },
  // Texto colado: um número por linha (se vier "Nome;Telefone", o nome é descartado).
  analisarTexto(texto) {
    const linhas = String(texto || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const validos = [], erros = [], conhecidos = new Set();
    let duplicados = 0;
    linhas.forEach((linha, idx) => {
      if (!linha.trim()) return;
      const colunas = linha.includes('\t') ? linha.split('\t') : linha.includes(';') ? linha.split(';') : [linha];
      const original = colunas.map(c => c.trim()).find(c => this.telefone(c));
      if (!original) {
        if (idx === 0 && /telefone|n[uú]mero|celular|mobile/i.test(linha)) return;
        erros.push(`Linha ${idx + 1}: telefone inválido.`); return;
      }
      const fone = this.telefone(original);
      if (conhecidos.has(fone)) { duplicados++; return; }
      conhecidos.add(fone);
      validos.push({ telefone: fone, telefoneOriginal: original.slice(0, 35) });
    });
    return { registros: validos, erros, duplicados };
  },
  // Planilha exportada: usa apenas a coluna do telefone; nomes e demais colunas nunca são lidos.
  analisarWorkbook(workbook) {
    if (!workbook?.SheetNames?.length) throw new Error('A planilha não possui abas legíveis.');
    const registros = [], avisos = [], vistos = new Set();
    let duplicados = 0, ignorados = 0, encontrouCabecalho = false;
    const normalizaCab = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
    workbook.SheetNames.forEach(aba => {
      const linhas = XLSX.utils.sheet_to_json(workbook.Sheets[aba], { header: 1, defval: '', raw: false, blankrows: false });
      let cab = null;
      for (let i = 0; i < Math.min(linhas.length, 25); i++) {
        const h = (linhas[i] || []).map(normalizaCab);
        const fone = h.findIndex(v => ['mobile', 'phone', 'phone1value', 'telefone', 'numero', 'celular', 'whatsapp'].includes(v));
        if (fone >= 0) { cab = { linha: i, fone }; break; }
      }
      if (!cab) return;
      encontrouCabecalho = true;
      for (let i = cab.linha + 1; i < linhas.length; i++) {
        const r = linhas[i] || [];
        if (!r.some(v => String(v ?? '').trim())) continue;
        const bruto = String(r[cab.fone] ?? '').trim();
        const telefone = this.telefone(bruto);
        if (!telefone) { ignorados++; if (avisos.length < 20) avisos.push(`aba ${aba}, linha ${i + 1}`); continue; }
        if (vistos.has(telefone)) { duplicados++; continue; }
        vistos.add(telefone);
        registros.push({ telefone, telefoneOriginal: bruto.slice(0, 35) });
      }
    });
    if (!encontrouCabecalho) throw new Error('Não encontrei a coluna do telefone (mobile, telefone, número ou celular).');
    return { registros, ignorados, duplicados, avisos };
  },
  // Associa cada número do grupo aos telefones cadastrados (todos os campos de cada vendedor e o de cada gerente).
  // Prioridade quando o número aparece em mais de um cadastro: vendedor ativo, gerente ativo, inativo.
  associar(participantes, vendedores, gerentes) {
    const indice = new Map();
    const anotar = (fone, papel) => { if (fone) { if (!indice.has(fone)) indice.set(fone, []); indice.get(fone).push(papel); } };
    for (const v of vendedores || []) for (const f of Telefones.campos(v)) anotar(this.telefone(f.original), { tipo: 'vendedor', ativo: !!v.ativo, pessoa: v });
    for (const g of gerentes || []) anotar(this.telefone(g.telefone), { tipo: 'gerente', ativo: g.ativo !== false, pessoa: g });
    const totais = { vendedor: 0, gerente: 0, inativo: 0, sem: 0 };
    const lista = (participantes || []).map(p => {
      const telefone = this.telefone(p.telefone), papeis = indice.get(telefone) || [];
      const achado = papeis.find(x => x.tipo === 'vendedor' && x.ativo) || papeis.find(x => x.tipo === 'gerente' && x.ativo) || papeis[0];
      const situacao = !achado ? 'sem' : !achado.ativo ? 'inativo' : achado.tipo;
      totais[situacao]++;
      return { telefone, situacao, pessoa: achado?.pessoa || null, tipo: achado?.tipo || '' };
    });
    return { total: lista.length, ...totais, lista };
  }
};

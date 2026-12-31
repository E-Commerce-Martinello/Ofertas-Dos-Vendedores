/**
 * Gateway Martinello — Cloudflare Worker, único servidor do portal (Firebase Auth + Realtime Database).
 * Variáveis: FIREBASE_SERVICE_ACCOUNT (segredo), PAGES_ORIGIN (opcional).
 * A autenticação administrativa é conferida aqui; somente duas ações de gerente são públicas.
 */
const ORIGEM_PERMITIDA = 'https://e-commerce-martinello.github.io';
const LIMITE_BYTES = 600000;

function validarOrigem(request, env) {
  const origem = request.headers.get('Origin');
  if (origem === ORIGEM_PERMITIDA) return origem;
  const pages = String(env.PAGES_ORIGIN || '').trim().replace(/\/$/, '');
  return /^https:\/\/[a-z0-9-]+\.pages\.dev$/i.test(pages) && origem === pages ? origem : null;
}

function responder(corpo, status = 200, origem = ORIGEM_PERMITIDA) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'private, no-store, max-age=0',
      'Access-Control-Allow-Origin': origem,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '3600',
      'Vary': 'Origin',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer'
    }
  });
}

// Consultas públicas limitadas (só booleanos e campanha). A proteção de origem é adicional, NÃO uma autenticação.
// Nenhum nome ou telefone é retornado.
const PORTAL_ACOES = Object.freeze({
  consultarMatricula: {prefix:'ma_'},
  consultarTelefone: {prefix:'q_'},
  consultarCampanha: {prefix:'cp_'},
  rankingOfertas: {prefix:'rk_'}
});

// ---- Painel de gerentes lido da cópia privada no Firebase (rápido). ----
// Segredo FIREBASE_SERVICE_ACCOUNT: JSON da conta de serviço. Nunca vai para o GitHub.
const BANCO_PADRAO = 'https://portal-de-oferta-default-rtdb.firebaseio.com';
const VALIDADE_PAINEL_MS = 20 * 60 * 1000;
let tokenServico = { valor: '', expira: 0 };

const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function obterTokenServico(env) {
  if (tokenServico.expira > Date.now()) return tokenServico.valor;
  const conta = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  const agora = Math.floor(Date.now() / 1000), texto = v => base64url(new TextEncoder().encode(JSON.stringify(v)));
  const corpo = texto({ alg: 'RS256', typ: 'JWT' }) + '.' + texto({
    iss: conta.client_email, aud: 'https://oauth2.googleapis.com/token', iat: agora, exp: agora + 3600,
    scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email'
  });
  const der = Uint8Array.from(atob(conta.private_key.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  const chave = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const assinatura = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', chave, new TextEncoder().encode(corpo));
  const resposta = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: corpo + '.' + base64url(assinatura) }).toString()
  });
  if (!resposta.ok) throw new Error('TOKEN_' + resposta.status);
  const dados = await resposta.json();
  tokenServico = { valor: dados.access_token, expira: Date.now() + 50 * 60 * 1000 };
  return tokenServico.valor;
}

async function painelRapido(payload, env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  const matricula = String(payload?.matriculaGerente ?? '').trim();
  if (!/^\d{3,8}$/.test(matricula) || String(payload.campanha || '') !== '') return null;
  try {
    const token = await obterTokenServico(env);
    const banco = String(env.FIREBASE_DB_URL || BANCO_PADRAO).replace(/\/$/, '');
    const ler = async caminho => {
      const r = await fetch(`${banco}/painelGerentes/${caminho}.json`, { headers: { Authorization: 'Bearer ' + token } });
      if (!r.ok) throw new Error('BANCO_' + r.status);
      return r.json();
    };
    const [gerente, mes, geradoEm] = await Promise.all([ler('gerentes/m' + matricula), ler('mes'), ler('geradoEm')]);
    if (!gerente?.filial || mes !== payload.mes || !(Date.now() - geradoEm < VALIDADE_PAINEL_MS)) return null;
    const json = await ler('filiais/f' + gerente.filial);
    if (!json) return null;
    const dados = JSON.parse(json);
    return { ...dados, gerente: { nome: gerente.nome, matricula, filial: gerente.filial, localidade: dados.localidadeFilial || '' } };
  } catch (e) {
    console.warn('Painel rápido indisponível:', String(e?.message || 'ERRO').slice(0, 40));
    return null;
  }
}

// >>> cópia de shared/telefones.js (o teste confere que é idêntica)
/* Fonte única: navegador e Worker (cópia manual no Worker). */
var Telefones = (() => {
  const ddds = new Set(('11 12 13 14 15 16 17 18 19 21 22 24 27 28 31 32 33 34 35 37 38 '+
    '41 42 43 44 45 46 47 48 49 51 53 54 55 61 62 63 64 65 66 67 68 69 '+
    '71 73 74 75 77 79 81 82 83 84 85 86 87 88 89 91 92 93 94 95 96 97 98 99').split(' '));
  function digitos(v) { return typeof v === 'string' ? v.replace(/\D/g, '') : ''; }
  function normalizar(v) {
    if (typeof v !== 'string' || /[^\d\s()+.\-]/.test(v)) return '';
    let n = digitos(v);
    if (n.length === 13 && n.startsWith('55')) n = n.slice(2);
    return n;
  }
  function erro(v, opcional = true) {
    if (typeof v !== 'string') return 'Informe o telefone como texto.';
    if (!v.trim()) return opcional ? '' : 'Informe o celular com DDD.';
    const n = normalizar(v);
    if (!/^\d{11}$/.test(n)) return 'Informe exatamente 11 dígitos, incluindo o DDD.';
    if (!ddds.has(n.slice(0, 2))) return 'Informe um DDD brasileiro válido.';
    if (n[2] !== '9') return 'O celular deve começar com 9 após o DDD.';
    if (/^(\d)\1{7}$/.test(n.slice(3)) || ['12345678','87654321','01234567','23456789','98765432','76543210'].includes(n.slice(3)))
      return 'Confira o número: sequência evidentemente fictícia.';
    return '';
  }
  function valido(v) { return !!String(v ?? '').trim() && !erro(v, false); }
  function numero(v) { return valido(v) ? normalizar(v) : ''; }
  function formato(v) {
    const n = normalizar(v);
    if (!n) return v && typeof v === 'string' ? v : '';
    // Não truncar entradas longas: devem permanecer inválidas, nunca virar outro número.
    if (n.length > 11) return n;
    if (n.length <= 2) return '(' + n;
    return '(' + n.slice(0,2) + ') ' + n[2] + (n.length > 3 ? ' ' + n.slice(3,7) : '') + (n.length > 7 ? '-' + n.slice(7) : '');
  }
  function campos(v) {
    const e = v.telefonesExtras || {};
    return [
      { tipo:'profissional', original:String(e.profissional || ''), status:e.statusProfissional },
      { tipo:'pessoal', original:String(e.pessoal || ''), status:e.statusPessoal },
      { tipo:'legado', original:String(v.numero || ''), status:v.statusTelefone }
    ].filter(f => f.original).map(f => ({...f, numero:numero(f.original)}));
  }
  // Índice de um snapshot: construir uma vez, reutilizar em todos os vendedores.
  function criarIndice(base, participantes = []) {
    const titulares=new Map(),grupo=new Map();
    const adicionar=(map,n,valor)=>{if(!n)return;if(!map.has(n))map.set(n,[]);map.get(n).push(valor);};
    for(const v of base)for(const f of campos(v)){
      if(!f.numero)continue;
      if(!titulares.has(f.numero))titulares.set(f.numero,new Set());
      titulares.get(f.numero).add(String(v.matricula));
    }
    for(const p of participantes)adicionar(grupo,numero(String(p.telefone||'')),p);
    return {titulares,grupo};
  }
  function avaliar(v, base, participantes = [], listaDisponivel = true, indice = null) {
    const matricula = String(v.matricula);
    return campos(v).map(f => {
      const n = f.numero;
      const presentes = indice ? (indice.grupo.get(n)||[]) : participantes.filter(p=>n&&numero(String(p.telefone||''))===n);
      const grupo = listaDisponivel && !!n && presentes.length>0;
      const titulares = indice?.titulares.get(n);
      const outros = indice ? !!titulares&&(titulares.size>1||!titulares.has(matricula)) :
        !!n&&base.some(o=>String(o.matricula)!==matricula&&campos(o).some(x=>x.numero===n));
      // O grupo só informa presença: a titularidade vem do cadastro validado e de não haver outro titular.
      const divergencia = outros;
      const evidencia = f.status === 'VALIDADO';
      const validado = !!n && !divergencia && evidencia;
      const estado = !n ? 'invalido' : divergencia ? 'conflito' : grupo ? (validado ? 'grupo' : 'titularidade_pendente')
        : !listaDisponivel ? 'sem_dados' : validado ? 'fora' : 'pendente';
      const textos = {invalido:'Número histórico inválido — revisar',conflito:'Número divergente ou duplicado — revisar',
        grupo:'No grupo — contato validado',titularidade_pendente:'No grupo — titularidade pendente',
        sem_dados:'Lista do grupo indisponível',fora:'Fora da última lista — contato validado',pendente:'Titularidade pendente'};
      return {...f, noGrupo:grupo, validado, conflito:divergencia, estado, texto:textos[estado]};
    });
  }
  function preferido(fones) {
    return fones.filter(f => f.validado && !f.conflito).sort((a,b) => Number(b.noGrupo)-Number(a.noGrupo)
      || ({profissional:0,pessoal:1,legado:2}[a.tipo]-{profissional:0,pessoal:1,legado:2}[b.tipo]))[0] || null;
  }
  function associarSolicitacoes(base, pedidos, participantes) {
    // Associação derivada: conserva o histórico e nunca ocupa um campo já preenchido.
    // O tipo vem da solicitação explícita; o número precisa estar no grupo e não ter outro titular.
    // O telefone entra como PENDENTE: quem valida continua sendo o administrador.
    const copia=base.map(v=>({...v,telefonesExtras:{...(v.telefonesExtras||{})}}));
    for(const v of copia)for(const tipo of ['profissional','pessoal']){
      if(v.telefonesExtras[tipo])continue;
      const candidatos=[...new Set(pedidos.filter(p=>String(p.matricula)===String(v.matricula)&&p.tipoTelefone===tipo)
        .map(p=>numero(String(p.telefone||''))).filter(Boolean))];
      if(candidatos.length!==1)continue;
      const n=candidatos[0],status=tipo==='pessoal'?'statusPessoal':'statusProfissional';
      const alvo={...v,telefonesExtras:{...v.telefonesExtras,[tipo]:n,[status]:'PENDENTE'}};
      const f=avaliar(alvo,copia,participantes).find(f=>f.tipo===tipo);
      if(f?.noGrupo&&!f.conflito){v.telefonesExtras[tipo]=n;v.telefonesExtras[status]='PENDENTE';v.telefonesExtras[tipo+'Origem']='solicitacao_associada';}
    }
    return copia;
  }
  return {ddds, digitos, normalizar, erro, valido, numero, formato, campos, criarIndice, avaliar, preferido, associarSolicitacoes};
})();
// <<< fim da cópia

// ---------- Cadastro de vendedores no Firebase ----------
// base/ não tem regra de leitura nem escrita: só a conta de serviço acessa.
const ACOES_WHATSAPP = new Set(['importarWhatsApp']);
const ACOES_CONFIG = new Set(['listarConfigContatos', 'salvarConfigContatos', 'listarCampanhas', 'salvarCampanhas',
  'listarCadastroGerentes', 'salvarCadastroGerente']);
const ACOES_BASE = new Set(['salvarCadastroCompleto', 'recusarSolicitacaoTelefone', 'importarFuncionarios', ...ACOES_WHATSAPP, ...ACOES_CONFIG,
  'consultarCapacidades', 'sincronizarAdmin', 'listarVendedores',
  'listarAdministradores', 'adicionarAdministrador', 'removerAdministrador', 'listarContatosRecentes',
  'registrarContatoRealizado', 'salvarConfigAbordagem', 'listarSolicitacoesGerentes', 'atualizarSolicitacaoGerente', 'listarAuditoria', 'verificarLinks',
  'consultarParaDerivar', 'publicarDerivados', 'registrarAuditoriaFirebase',
  'listarVerificacoesLinks', 'listarTelefonesExtras', 'listarWhatsApp', 'listarBloqueios', 'desbloquearVendedor',
  'listarConfigAntispam', 'salvarConfigAntispam']);
const DONO = 'loan.martinello@gmail.com';
const CHAVE_WEB = 'AIzaSyDZtwRckqWbiRG3veOFZxnFZ-RYvnSjUO4'; // chave pública, a mesma de shared/config.js

// Lançar Recusa = mensagem segura para mostrar no painel.
class Recusa extends Error {}

async function banco(env, caminho, { metodo = 'GET', corpo, cabecalhos = {} } = {}) {
  const base = String(env.FIREBASE_DB_URL || BANCO_PADRAO).replace(/\/$/, '');
  const r = await fetch(`${base}/${caminho}.json`, {
    method: metodo, body: corpo === undefined ? undefined : JSON.stringify(corpo),
    headers: { Authorization: 'Bearer ' + await obterTokenServico(env), ...cabecalhos }
  });
  if (r.status === 412) throw new Recusa('CONFLITO: outra pessoa alterou este cadastro agora. Reabra e revise.');
  if (!r.ok) throw new Error('BANCO_' + r.status);
  return { valor: await r.json(), etag: r.headers?.get('ETag') };
}

async function conferirAdmin(idToken, env) {
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + CHAVE_WEB, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken })
  });
  const u = r.ok ? (await r.json()).users?.[0] : null;
  if (!u || u.emailVerified !== true || u.disabled === true || !u.providerUserInfo?.some(p => p.providerId === 'google.com'))
    throw new Recusa('Sessão Google inválida ou expirada. Entre novamente.');
  const email = String(u.email || '').toLowerCase();
  if (email === DONO) return email;
  // Lista atual de administradores, mantida pelo próprio Worker em base/admins.
  const { valor } = await banco(env, 'base/admins');
  if (!Object.values(valor || {}).includes(email)) throw new Recusa('Esta conta Google não tem permissão para administrar a base.');
  // O UID aparece na tela de acessos, para liberar as ofertas nas regras do Firebase.
  if (/^[A-Za-z0-9_-]{6,128}$/.test(u.localId || '')) {
    await banco(env, 'base/adminUidsLogin/' + btoa(email).replace(/[^A-Za-z0-9]/g, '_'), { metodo: 'PUT', corpo: [email, u.localId] }).catch(() => {});
    await liberarOfertas(env, u.localId);
  }
  return email;
}
// Libera a gravação de ofertas no Firebase (regras leem adminUids/<uid>) para quem está na lista de administradores.
// Regrava a cada 10 minutos por instância (uma remoção feita em outra instância não deixa a lembrança velha); falha aqui não impede o acesso ao painel.
const uidsLiberados = new Map(), VALIDADE_LIBERACAO_MS = 10 * 60 * 1000;
async function liberarOfertas(env, uid) {
  if ((uidsLiberados.get(uid) || 0) > Date.now()) return;
  try { await banco(env, 'adminUids/' + uid, { metodo: 'PUT', corpo: true }); uidsLiberados.set(uid, Date.now() + VALIDADE_LIBERACAO_MS); }
  catch (e) { console.warn('Não foi possível liberar ofertas para o administrador:', String(e?.message || 'ERRO').slice(0, 40)); }
}
async function bloquearOfertas(env, email) {
  const chave = 'base/adminUidsLogin/' + btoa(email).replace(/[^A-Za-z0-9]/g, '_');
  const uid = (await banco(env, chave)).valor?.[1];
  if (uid && /^[A-Za-z0-9_-]{6,128}$/.test(uid)) {
    await banco(env, 'adminUids/' + uid, { metodo: 'DELETE' });
    uidsLiberados.delete(uid);
  }
}

const lerNo = no => ({ l: JSON.parse(no.l), f: no.f ? JSON.parse(no.f) : null });
const gravarNo = (l, f) => (f ? { l: JSON.stringify(l), f: JSON.stringify(f) } : { l: JSON.stringify(l) });

// Acima disto o Worker gratuito pode estourar o limite de CPU ao ler e gravar a cópia inteira.
const LIMITE_AVISO_ESPELHO = 1500000;
// Atualiza na hora a cópia que o painel lê. Se falhar, o dado já está salvo e a cópia chega depois.
async function atualizarEspelho(env, mudar, jaLido, marcar = true) {
  try {
    // O painel aberto recalcula o que deriva do cadastro.
    const recalcular = marcar;
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      // Reaproveita a cópia já lida; só relê se alguém a mudou nesse meio tempo.
      const atual = (!tentativa && jaLido) || await banco(env, 'cadastroAdmin', { cabecalhos: { 'X-Firebase-ETag': 'true' } });
      const core = JSON.parse(atual.valor?.json || 'null');
      if (!core) return false;
      const agora = Date.now();
      mudar(core, 'w_' + agora);
      if (recalcular) core.derivarEm = agora;
      try {
        const json = JSON.stringify(core);
        if (json.length > LIMITE_AVISO_ESPELHO) console.warn('Cópia do cadastro grande: ' + Math.round(json.length / 1024) + ' KB.');
        await banco(env, 'cadastroAdmin', { metodo: 'PUT', cabecalhos: { 'if-match': atual.etag },
          corpo: { revision: 'w_' + agora, publicadoEm: agora, origem: 'worker', json } });
        return true;
      } catch (e) { if (!(e instanceof Recusa)) throw e; }
    }
  } catch (e) { console.warn('Cópia do painel não atualizada:', String(e?.message || 'ERRO').slice(0, 40)); }
  return false;
}
function cadastroNoEspelho(core, marca, linha, extra) {
  const m = linha[0], i = core.linhas.findIndex((r, n) => n > 0 && r[0] === m);
  if (i < 0) core.linhas.push(linha); else core.linhas[i] = linha;
  if (extra) {
    core.extras = (core.extras || []).filter(r => String(r[0]) !== m)
      .concat([[m, extra[1], extra[2], 'NAO', extra[4], extra[5], 'NAO', '']]);
  }
  core.revisoes = { ...core.revisoes, [m]: marca };
}

async function salvarNaBase(p, ator, env, ctx) {
  const m = String(p.matricula || ''), nome = String(p.nome || '').trim(), filial = String(p.filial || '');
  if (!/^\d{3,5}$/.test(m) || !nome || nome.length > 180 || !/^\d{1,6}$/.test(filial) || Number(filial) === 0)
    throw new Recusa('Confira matrícula, nome e filial.');
  const novo = p.novo === true;
  const [atual, todos, espelho] = await Promise.all([
    banco(env, 'base/vendedores/m' + m, { cabecalhos: { 'X-Firebase-ETag': 'true' } }),
    banco(env, 'base/vendedores'), banco(env, 'cadastroAdmin', { cabecalhos: { 'X-Firebase-ETag': 'true' } })
  ]);
  if (novo ? atual.valor : !atual.valor) throw new Recusa('Matrícula ausente ou duplicada. Reabra o cadastro.');
  const core = JSON.parse(espelho.valor?.json || 'null');
  if (!core) throw new Recusa('A cópia do cadastro ainda não está disponível. Tente em um minuto.');
  const anterior = novo ? null : lerNo(atual.valor);
  if (!novo) {
    const visto = core.linhas.find(r => r[0] === m);
    if (visto?.[10] !== anterior.l[10])
      throw new Recusa('Este cadastro acabou de ser alterado. Aguarde um minuto e reabra.');
    if (p.revision !== core.revisoes?.[m])
      throw new Recusa('CONFLITO: o cadastro ou suas associações mudaram. Seus campos foram preservados; reabra após revisar.');
  }
  const antigo = anterior?.f || null;
  const entradas = [p.telefonePessoal, p.telefoneProfissional];
  for (let i = 0; i < 2; i++) {
    const valor = entradas[i], historico = antigo ? antigo[i === 0 ? 1 : 4] : '';
    if (valor !== historico && Telefones.erro(valor)) throw new Recusa(Telefones.erro(valor));
  }
  const pessoal = Telefones.numero(entradas[0]) || entradas[0], profissional = Telefones.numero(entradas[1]) || entradas[1];
  if (pessoal && pessoal === profissional) throw new Recusa('Não repita o mesmo número nos dois campos.');
  const status = (raw, tipo, col) => {
    if (!raw) return 'PENDENTE';
    if (antigo && raw === antigo[col] && antigo[col + 1] === 'VALIDADO') return 'VALIDADO';
    return p['confirmar' + tipo] === true ? 'VALIDADO' : 'PENDENTE';
  };
  // Todos os cadastros, com as associações que o painel já mostra onde o campo está vazio.
  const derivados = new Map((core.extras || []).map(r => [String(r[0]), r]));
  const registros = Object.values(todos.valor || {}).map(lerNo).filter(v => v.l[0] !== m).map(({ l, f }) => {
    const d = derivados.get(l[0]) || [];
    return { matricula: l[0], numero: l[4], statusTelefone: l[12], telefonesExtras: {
      pessoal: f?.[1] || d[1] || '', statusPessoal: f?.[2] || d[2], profissional: f?.[4] || d[4] || '', statusProfissional: f?.[5] || d[5] } };
  });
  const candidato = { matricula: m, numero: anterior ? anterior.l[4] : '', statusTelefone: anterior ? anterior.l[12] : 'PENDENTE',
    telefonesExtras: { pessoal, statusPessoal: status(pessoal, 'Pessoal', 1), profissional, statusProfissional: status(profissional, 'Profissional', 4) } };
  const avaliados = Telefones.avaliar(candidato, registros.concat(candidato), core.grupo?.participantes || []);
  for (const tipo of ['pessoal', 'profissional']) {
    const f = avaliados.find(x => x.tipo === tipo), anteriorNumero = antigo ? antigo[tipo === 'pessoal' ? 1 : 4] : '';
    if (f?.conflito && f.original !== anteriorNumero && f.numero !== Telefones.numero(anterior?.l[4] || ''))
      throw new Recusa('Número associado a outra pessoa. Resolva o conflito antes de salvar.');
  }
  const agora = new Date().toISOString();
  const linha = anterior ? anterior.l.slice(0, 13) : [m, nome, filial, '', '', '', 'PENDENTE_VALIDACAO', 'ATIVO', 'CADASTRO_MANUAL', agora, agora, '', 'PENDENTE'];
  linha[1] = nome; linha[2] = String(Number(filial));
  linha[7] = p.ativo === false ? 'INATIVO' : (linha[7] === 'INATIVO' ? 'ATIVO' : linha[7]);
  linha[10] = agora; linha[11] = String(p.observacoes || '').slice(0, 2000);
  const atuais = [pessoal, profissional].filter(Boolean), historicoFone = Telefones.numero(linha[4] || '');
  if (historicoFone && !atuais.includes(historicoFone)) { linha[4] = ''; linha[5] = ''; linha[12] = 'PENDENTE'; }
  const validacao = tipo => (avaliados.find(f => f.tipo === tipo)?.validado ? 'VALIDADO' : 'PENDENTE');
  const extra = [m, pessoal, validacao('pessoal'), antigo?.[3] || 'NAO', profissional, validacao('profissional'), antigo?.[6] || 'NAO', agora];
  await banco(env, 'base/vendedores/m' + m, { metodo: 'PUT', corpo: gravarNo(linha, extra), cabecalhos: { 'if-match': atual.etag } });
  const copia = atualizarEspelho(env, (c, marca) => cadastroNoEspelho(c, marca, linha, extra), espelho);
  // Com ctx, responde já; o painel mostra o que salvou e recebe a cópia em seguida.
  let espelhoOk = false;
  if (ctx?.waitUntil) ctx.waitUntil(copia); else espelhoOk = await copia;
  return { matricula: m, atualizadoEm: agora, camposAlterados: ['cadastro', 'telefones'], legadoPreservado: true, espelho: espelhoOk };
}

// Regras da importação de funcionários.
async function importarNaBase(p, ator, env) {
  const digitos = v => String(v ?? '').replace(/\D/g, ''), texto = v => String(v ?? '').trim();
  const entrada = Array.isArray(p.registros) ? p.registros : [];
  if (!entrada.length) throw new Recusa('O relatório não contém vendedores válidos.');
  if (entrada.length > 2500) throw new Recusa('O limite é de 2.500 registros por importação.');
  const registros = new Map();
  entrada.filter(i => digitos(i.matricula) !== '1').forEach((item, n) => {
    const matricula = digitos(item.matricula), nome = texto(item.nome), filial = texto(item.filial);
    if (!/^\d{1,10}$/.test(matricula) || !nome || !/^\d{1,6}$/.test(filial))
      throw new Recusa('Registro inválido na linha importada ' + (n + 1) + ': matrícula, nome e número da filial são obrigatórios.');
    if (registros.has(matricula)) throw new Recusa('A matrícula ' + matricula + ' aparece mais de uma vez no arquivo. Corrija o relatório antes de importar.');
    registros.set(matricula, { nome: nome.slice(0, 160), filial, ativo: item.ativo !== false,
      situacao: texto(item.situacaoFuncional) || (item.ativo === false ? 'INATIVO' : 'OK') });
  });
  const filiais = new Map();
  const entradaFiliais = Array.isArray(p.filiais) ? p.filiais : [];
  if (entradaFiliais.length > 500) throw new Recusa('Mapa de filiais excede o limite permitido.');
  for (const item of entradaFiliais) {
    const filial = texto(item.filial), localidade = texto(item.localidade).slice(0, 120);
    if (!/^\d{1,6}$/.test(filial) || !localidade) throw new Recusa('Mapa de filiais inválido.');
    if (filiais.has(filial) && filiais.get(filial) !== localidade) throw new Recusa('Localidade divergente para filial ' + filial);
    filiais.set(filial, localidade);
  }
  const atual = (await banco(env, 'base/vendedores')).valor || {};
  const agora = new Date().toISOString(), troca = {};
  const mudados = [];
  const gravar = (m, l, f) => { troca['vendedores/m' + m] = gravarNo(l, f); mudados.push(l); };
  let novos = 0, atualizados = 0, semAlteracao = 0, inativados = 0;
  for (const no of Object.values(atual)) {
    const { l, f } = lerNo(no), m = digitos(l[0]), r = registros.get(m);
    if (r) {
      const depois = [r.nome, r.filial, r.situacao, r.ativo ? 'ATIVO' : 'INATIVO'];
      if ([l[1], l[2], l[6], l[7]].join('|') === depois.join('|')) { semAlteracao++; continue; }
      [l[1], l[2], l[6], l[7]] = depois; l[10] = agora; gravar(m, l, f); atualizados++;
    } else if (p.inativarAusentes === true && String(l[7]).toUpperCase() !== 'INATIVO' && String(l[8]).toUpperCase() !== 'CADASTRO_MANUAL') {
      l[6] = 'NAO_ENCONTRADO_NO_RELATORIO'; l[7] = 'INATIVO'; l[10] = agora; gravar(m, l, f); inativados++;
    }
  }
  for (const [m, r] of registros) {
    if (atual['m' + m]) continue;
    gravar(m, [m, r.nome, r.filial, '', '', '', r.situacao, r.ativo ? 'ATIVO' : 'INATIVO', 'IMPORTACAO_RELATORIO', agora, agora, '', 'PENDENTE']);
    novos++;
  }
  if (filiais.size) troca.filiaisPendentes = JSON.stringify([...filiais].map(([filial, localidade]) => ({ filial, localidade })));
  if (Object.keys(troca).length) await banco(env, 'base', { metodo: 'PATCH', corpo: troca });
  const semScript = !!filiais.size;
  if (semScript) {
    const codigos = new Set(lerLinhas((await banco(env, 'base/config/filiais')).valor));
    for (const f of filiais.keys()) if (codigoFilial(f)) codigos.add(codigoFilial(f));
    await banco(env, 'base/config/filiais', { metodo: 'PUT', corpo: JSON.stringify([...codigos]) });
  }
  const espelhoOk = (!!mudados.length || semScript) && await atualizarEspelho(env, (c, rev) => {
    if (semScript) {
      const nomes = new Map((c.filiais || []).map(r => [codigoFilial(r[0]), r]));
      for (const [f, localidade] of filiais) {
        const k = codigoFilial(f), antes = nomes.get(k);
        nomes.set(k, antes ? [antes[0], localidade, ...antes.slice(2)] : [k, localidade]);
      }
      c.filiais = [...nomes.values()].sort((a, b) => Number(a[0]) - Number(b[0]));
    }
    const posicoes = new Map(c.linhas.map((r, i) => [r[0], i]));
    for (const l of mudados) {
      if (posicoes.has(l[0])) c.linhas[posicoes.get(l[0])] = l; else c.linhas.push(l);
      (c.revisoes ??= {})[l[0]] = rev;
    }
  });
  return { filiaisAtualizadas: filiais.size, totalImportado: registros.size, novos, atualizados, semAlteracao, inativados,
    preservados: true, arquivo: texto(p.nomeArquivo), espelho: espelhoOk };
}

// ---------- Lista do grupo e identificações (etapa 2) ----------
const lerLinhas = v => JSON.parse(v || '[]');
// O grupo guarda só o número: nomes de importações antigas nunca saem daqui.
const participanteDe = r => ({ telefone: r[0], telefoneOriginal: r[2] || r[0], importadoEm: r[3] });

async function importarGrupo(p, ator, env) {
  if (p.confirmado !== true) throw new Recusa('Confirme a substituição da lista antes de importar.');
  if (String(p.origem || 'colar') !== 'colar') throw new Recusa('Importe a lista pelo administrador usando arquivo ou texto.');
  const entrada = Array.isArray(p.registros) ? p.registros : [];
  if (!entrada.length || entrada.length > 1500) throw new Recusa('Informe de 1 a 1.500 números de telefone válidos.');
  const mapa = new Map();
  entrada.forEach((r, i) => {
    const fone = Telefones.numero(typeof r.telefone === 'string' ? r.telefone : '');
    if (!fone) throw new Recusa('Telefone inválido no item ' + (i + 1) + '. Inclua DDD e número.');
    if (!mapa.has(fone)) mapa.set(fone, [fone, '', String(r.telefoneOriginal || r.telefone || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 35)]);
  });
  const anteriores = lerLinhas((await banco(env, 'base/grupo')).valor).length;
  if (anteriores >= 20 && mapa.size < anteriores * 0.7 && p.aceitarReducao !== true)
    throw new Recusa('A nova lista é 30% menor que a anterior. Confirme explicitamente a redução antes de substituir.');
  const agora = new Date().toISOString(), lote = String(Date.now());
  const linhas = [...mapa.values()].map(r => [...r, agora, lote]);
  await banco(env, 'base', { metodo: 'PATCH', corpo: { grupo: JSON.stringify(linhas) } });
  const espelhoOk = await atualizarEspelho(env, c => {
    const { identificacoes, ...resto } = c.grupo || {};
    c.grupo = { ...resto, disponivel: true, participantes: linhas.map(participanteDe) };
  });
  return { total: linhas.length, anteriores, duplicados: entrada.length - mapa.size, origem: 'colar', importadoEm: agora, espelho: espelhoOk };
}

// ---------- Convite, campanhas e cadastro de gerentes (etapa 3) ----------
// Impressão digital do cadastro.
async function impressao(v) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)));
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
}
const lerConfig = (env, nome) => banco(env, 'base/config/' + nome, { cabecalhos: { 'X-Firebase-ETag': 'true' } });
async function gravarConfig(env, nome, valor, etag, marca) {
  await banco(env, 'base/config/' + nome, { metodo: 'PUT', corpo: valor, cabecalhos: { 'if-match': etag } });
}
const comRevisaoConvite = async c => ({ linkGrupo: c.linkGrupo || '', mensagemConvite: c.mensagemConvite,
  revision: await impressao([c.linkGrupo || '', c.mensagemConvite]) });
const comRevisaoCampanha = async c => ({ campanhaGeral: c.campanhaGeral || '', linkGrupo: c.linkGrupo, utmSource: c.utmSource, utmId: c.utmId,
  revision: await impressao([c.campanhaGeral || '', c.linkGrupo, c.utmSource, c.utmId]) });

async function listarConfigContatos(p, ator, env) { return comRevisaoConvite((await lerConfig(env, 'contatos')).valor); }
async function salvarConfigContatos(p, ator, env) {
  const linkGrupo = String(p.linkGrupo || '').trim(), mensagemConvite = String(p.mensagemConvite || '').trim();
  if (!/^https:\/\/chat\.whatsapp\.com\/[a-zA-Z0-9]+(?:\?[a-zA-Z0-9_=&%-]+)?$/.test(linkGrupo) || linkGrupo.length > 250)
    throw new Recusa('Informe o link válido do grupo (https://chat.whatsapp.com/...).');
  if (mensagemConvite.length < 10 || mensagemConvite.length > 1000 || !mensagemConvite.includes('[LINK_GRUPO]'))
    throw new Recusa('A mensagem deve ter de 10 a 1.000 caracteres e conter [LINK_GRUPO].');
  if (/^\s*=/.test(mensagemConvite)) throw new Recusa('A mensagem não pode começar com =.');
  const atual = await lerConfig(env, 'contatos');
  if (p.revision !== (await comRevisaoConvite(atual.valor)).revision) throw new Recusa('CONFLITO: o convite foi alterado. Reabra após revisar.');
  await gravarConfig(env, 'contatos', { linkGrupo, mensagemConvite }, atual.etag,
    { ator, acao: 'convite_salvo', alvo: 'convite', resumo: 'Convite do grupo salvo' });
  return comRevisaoConvite({ linkGrupo, mensagemConvite });
}

const slug = v => { const t = String(v || '').trim().toLowerCase(); return /^[a-z0-9][a-z0-9_-]{0,59}$/.test(t) ? t : ''; };
async function listarCampanhas(p, ator, env) { return comRevisaoCampanha((await lerConfig(env, 'campanhas')).valor); }
async function salvarCampanhas(p, ator, env) {
  const atual = await lerConfig(env, 'campanhas'), vigente = await comRevisaoCampanha(atual.valor);
  const campanhaGeral = slug(p.campanhaGeral);
  if (String(p.campanhaGeral || '').trim() && !campanhaGeral)
    throw new Recusa('Campanha: use até 60 letras minúsculas, números, _ ou -, sem espaços.');
  const utmSource = slug(p.utmSource ?? vigente.utmSource), utmId = slug(p.utmId ?? vigente.utmId);
  if (!utmSource || !utmId) throw new Recusa('UTM source e UTM id são obrigatórios (até 60 caracteres, letras minúsculas, números, _ ou -).');
  const linkGrupo = String(p.linkGrupo || vigente.linkGrupo).trim();
  if (linkGrupo.length > 240 || !/^https:\/\/(?:www\.)?martinello\.com\.br\/ofertasvendedor\/?(?:\?[^#]*)?$/i.test(linkGrupo))
    throw new Recusa('Use o link HTTPS de ofertasvendedor no domínio martinello.com.br.');
  if (String(p.revision || '') !== vigente.revision)
    throw new Recusa('A configuração de campanhas foi alterada em outra sessão. Atualize e revise os dados antes de salvar.');
  const novo = { campanhaGeral, linkGrupo, utmSource, utmId };
  await gravarConfig(env, 'campanhas', novo, atual.etag,
    { ator, acao: 'campanhas_salvas', alvo: campanhaGeral || 'geral', resumo: 'Campanhas salvas' });
  return { campanha_geral: campanhaGeral, link_grupo: linkGrupo, utm_source: utmSource, utm_id: utmId, ...await comRevisaoCampanha(novo) };
}

const codigoFilial = v => { const t = String(v || '').trim(); return /^\d{1,6}$/.test(t) && Number(t) > 0 ? String(Number(t)) : ''; };
const gerenteDe = r => ({ matricula: r[0], nome: r[1], filial: codigoFilial(r[2]), ativo: r[3] === 'ATIVO', revision: r[4] || '', telefone: r[5] || '' });
async function listarCadastroGerentes(p, ator, env) {
  return { gerentes: lerLinhas((await lerConfig(env, 'gerentes')).valor).map(gerenteDe)
    .sort((a, b) => Number(a.filial) - Number(b.filial) || a.nome.localeCompare(b.nome, 'pt-BR')) };
}
async function salvarCadastroGerente(p, ator, env) {
  const matricula = String(p.matricula || '').trim(), nome = String(p.nome || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  const filial = codigoFilial(p.filial), informado = String(p.telefone || '').trim();
  const telefone = informado ? Telefones.numero(informado) : '', revision = String(p.revision || ''), ativo = p.ativo === true;
  if (!/^\d{3,8}$/.test(matricula)) throw new Recusa('Matrícula deve conter de 3 a 8 dígitos.');
  if (nome.length < 2 || nome.length > 160 || /^[=+@-]/.test(nome)) throw new Recusa('Informe um nome válido (até 160 caracteres).');
  if (!filial) throw new Recusa('Selecione uma filial válida.');
  if (informado && !telefone) throw new Recusa('Se informar telefone, use celular brasileiro com DDD válido.');
  const [atual, filiais] = await Promise.all([lerConfig(env, 'gerentes'), banco(env, 'base/config/filiais')]);
  if (!lerLinhas(filiais.valor).includes(filial)) throw new Recusa('Filial não encontrada no cadastro de filiais.');
  const linhas = lerLinhas(atual.valor), achados = linhas.filter(r => r[0] === matricula);
  if (achados.length > 1) throw new Recusa('Matrícula duplicada na base. Corrija antes de continuar.');
  const anterior = achados[0];
  if (anterior && revision !== String(anterior[4] || '')) throw new Recusa('CONFLITO: este gerente foi alterado. Reabra o cadastro atualizado.');
  if (!anterior && revision) throw new Recusa('CONFLITO: este gerente foi excluído ou não existe.');
  if (anterior && String(p.matriculaOriginal || matricula) !== matricula) throw new Recusa('A matrícula existente não pode ser alterada.');
  const agora = new Date().toISOString(), linha = [matricula, nome, filial, ativo ? 'ATIVO' : 'INATIVO', agora, telefone];
  if (anterior) linhas[linhas.indexOf(anterior)] = linha; else linhas.push(linha);
  await gravarConfig(env, 'gerentes', JSON.stringify(linhas), atual.etag,
    { ator, acao: 'gerente_salvo', alvo: matricula, resumo: ativo ? 'Ativo' : 'Inativo' });
  return { matricula, nome, filial, ativo, revision: agora, telefone };
}

// ---------- Administradores, contatos e solicitações dos gerentes (etapa 5a) ----------
async function listarAuditoria(p, ator, env) {
  if (ator !== DONO) throw new Recusa('Somente a conta principal pode consultar a auditoria.');
  const todos = Object.values((await banco(env, 'base/auditoria')).valor || {}).sort((a, b) => a.data < b.data ? 1 : -1);
  return { eventos: todos.slice(0, 150), total: todos.length };
}
async function consultarLink(matricula) {
  const url = 'https://www.martinello.com.br/parceiros/' + matricula;
  try {
    const r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(20000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; MartinelloLinkCheck/1.0)' } });
    const httpCode = r.status, destino = r.headers.get('Location') || '';
    // Só o redirecionamento (fora do localhost) prova o cadastro de parceiro. Qualquer outra resposta do site
    // (localhost, página de erro, 2xx sem redirecionar) é "sem cadastro" (status inativo). Sem resposta: erro.
    // Bloqueio do site contra o Worker é tratado em verificarLinks (teste de controle), não aqui.
    let status = 'inativo', final = url;
    if (/localhost:55191/i.test(destino)) final = destino;
    else if (httpCode >= 300 && httpCode < 400) { status = 'redirecionamento'; final = destino || url; }
    else if (httpCode >= 200 && httpCode < 300 && /localhost:55191/i.test((await r.text()).slice(0, 150000))) final = 'http://localhost:55191/';
    if (!r.bodyUsed) await r.body?.cancel();
    return { matricula, status, httpCode, destino, url: final };
  } catch (e) {
    // Motivo curto (ex.: TimeoutError, TypeError: fetch failed) para o administrador saber por que a consulta falhou.
    return { matricula, status: 'erro', httpCode: '', destino: '', url: '', motivo: String(e?.name || 'Erro') + (e?.message ? ': ' + String(e.message).slice(0, 80) : '') };
  }
}
const detalheLink = r => r.matricula + ': ' + (r.status === 'erro' ? 'sem resposta (' + (r.motivo || 'erro') + ')' : 'HTTP ' + r.httpCode);
async function verificarLinks(p, ator, env) {
  const ids = Array.isArray(p.matriculas) ? [...new Set(p.matriculas.map(v => String(v).replace(/\D/g, '')).filter(v => /^\d{2,8}$/.test(v)))] : [];
  if (!ids.length || ids.length > 30) throw new Recusa('Informe de 1 a 30 matrículas válidas por solicitação.');
  const resultados = await Promise.all(ids.map(consultarLink));
  // Se o site recusar o Worker, não apagar resultados bons com "inconclusivo".
  if (resultados.every(r => r.status === 'erro' || [403, 404, 410, 429, 500, 502, 503].includes(r.httpCode))) {
    // Vendedor sem cadastro pode devolver 404 mesmo com o site no ar (e uma verificação de um só vendedor não tem
    // "outros" para comparar). Teste de controle: um vendedor já verificado. Se ele responde, o site nos atende e o
    // resultado vale; se também falha, o site está recusando o Worker e nada é alterado.
    const situacao = (await banco(env, 'base/linksStatus')).valor || {};
    const controle = Object.keys(situacao).find(k => situacao[k] === 'LINK_VERIFICADO' && !ids.includes(k.slice(1)));
    const prova = controle ? await consultarLink(controle.slice(1)) : null;
    if (prova?.status !== 'redirecionamento')
      throw new Recusa('O site da Martinello não respondeu à verificação agora. Nada foi alterado. Detalhe: ' + resultados.slice(0, 5).map(detalheLink).join('; ')
        + (resultados.length > 5 ? '; +' + (resultados.length - 5) : '') + '. Teste de controle: ' + (prova ? detalheLink(prova) : 'nenhum vendedor verificado antes para comparar') + '.');
  }
  const verificadoEm = new Date().toISOString();
  resultados.forEach(r => { r.verificadoEm = verificadoEm; });
  await atualizarEspelho(env, core => {
    const mapa = new Map((core.links || []).map(l => [String(l.matricula), l]));
    for (const r of resultados) mapa.set(r.matricula, { matricula: r.matricula, url: 'https://www.martinello.com.br/parceiros/' + r.matricula,
      status: r.status, http: String(r.httpCode), destino: r.destino, verificadoEm, detalhe: 'Operador: ' + ator });
    core.links = [...mapa.values()];
  });
  // Situação por vendedor, pequena e rápida de ler: o portal dos gerentes usa isto para mostrar o e-commerce em dia.
  const codigo = CODIGO_LINK;
  const situacao = Object.fromEntries(resultados.filter(r => codigo[r.status]).map(r => ['m' + r.matricula, codigo[r.status]]));
  if (Object.keys(situacao).length) await banco(env, 'base/linksStatus', { metodo: 'PATCH', corpo: situacao }).catch(() => {});
  return { resultados };
}
const ACOES_PAINEL = new Set(['listarAuditoria', 'listarAdministradores', 'adicionarAdministrador', 'removerAdministrador',
  'listarContatosRecentes', 'registrarContatoRealizado', 'salvarConfigAbordagem', 'listarSolicitacoesGerentes', 'atualizarSolicitacaoGerente']);
const ABERTAS = ['PENDENTE', 'CT_TEMPORARIO', 'EM_ANALISE'];
const soDono = ator => { if (ator !== DONO) throw new Recusa('Somente a conta principal pode gerenciar os administradores.'); };

async function listarAdministradores(p, ator, env) {
  soDono(ator);
  const [lista, uids, logins] = await Promise.all([banco(env, 'base/admins'), banco(env, 'base/adminUidsVistos'), banco(env, 'base/adminUidsLogin')]);
  const mapa = JSON.parse(uids.valor || '{}');
  for (const [email, uid] of Object.values(logins.valor || {})) mapa[email] = uid;
  return { administradores: [DONO, ...Object.values(lista.valor || {}).filter(e => e !== DONO)]
    .map(email => ({ email, proprietario: email === DONO, uid: mapa[email] || '' })) };
}
async function mudarAdministrador(p, ator, env, adicionar) {
  soDono(ator);
  const email = String(p.email || '').trim().toLowerCase();
  if (!/^[a-z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) || email.length > 254) throw new Recusa('Informe um e-mail válido.');
  if (email === DONO) throw new Recusa('A conta principal não pode ser adicionada ou removida aqui.');
  const atual = await banco(env, 'base/admins', { cabecalhos: { 'X-Firebase-ETag': 'true' } });
  let lista = Object.values(atual.valor || {});
  if (!adicionar && !lista.includes(email)) throw new Recusa('Esta conta não está cadastrada como administradora.');
  lista = lista.filter(e => e !== email);
  if (adicionar) lista.push(email);
  if (lista.length > 20) throw new Recusa('Limite de 20 administradores adicionais.');
  await banco(env, 'base/admins', { metodo: 'PUT', corpo: lista, cabecalhos: { 'if-match': atual.etag } });
  if (!adicionar) await bloquearOfertas(env, email).catch(e => console.warn('Falha ao retirar permissão de ofertas:', String(e?.message || 'ERRO').slice(0, 40)));
  return listarAdministradores(p, ator, env);
}
const adicionarAdministrador = (p, ator, env) => mudarAdministrador(p, ator, env, true);
const removerAdministrador = (p, ator, env) => mudarAdministrador(p, ator, env, false);

// Convites do grupo = vendedores já abordados: toda abordagem envia o convite. Conta um por vendedor por dia (várias ofertas no mesmo dia são o mesmo convite).
function convitesDosContatos(contatos) {
  const por = new Map();
  for (const c of Object.values(contatos || {})) {
    const m = String(c?.matricula || ''), t = Date.parse(c?.confirmadoEm || '');
    if (!/^\d{2,8}$/.test(m) || c?.status !== 'MARCADO_PELO_OPERADOR' || !t) continue;
    const r = por.get(m) || { dias: new Set(), ultimo: 0 };
    r.dias.add(new Date(t - 4 * 3600000).toISOString().slice(0, 10)); r.ultimo = Math.max(r.ultimo, t); por.set(m, r);
  }
  return Object.fromEntries([...por].map(([m, r]) => ['m' + m, { n: r.dias.size, ultimo: new Date(r.ultimo).toISOString() }]));
}
async function listarContatosRecentes(p, ator, env) {
  const [lidos, entradas] = await Promise.all([banco(env, 'base/contatos'), banco(env, 'base/entradasGrupo').catch(() => ({ valor: null }))]);
  const todos = Object.values(lidos.valor || {});
  todos.sort((a, b) => a.confirmadoEm < b.confirmadoEm ? -1 : 1);
  const dias = (await banco(env, 'base/config/abordagem')).valor?.dias;
  return { contatos: todos.slice(-500).map(({ matricula, ofertaId, status, confirmadoEm }) => ({ matricula, ofertaId, status, confirmadoEm })),
    convites: convitesDosContatos(lidos.valor), entradas: entradas.valor || {},
    ...(Number.isInteger(dias) ? { abordagemDias: dias } : {}) };
}
// Por quantos dias um vendedor abordado fica fora da lista de seleção (0 = para sempre).
async function salvarConfigAbordagem(p, ator, env) {
  const dias = Number(p.dias);
  if (!Number.isInteger(dias) || dias < 0 || dias > 365) throw new Recusa('Informe de 0 (para sempre) a 365 dias.');
  await banco(env, 'base/config/abordagem', { metodo: 'PUT', corpo: { dias } });
  return { abordagemDias: dias };
}
async function registrarContatoRealizado(p, ator, env) {
  const m = String(p.matricula || '').replace(/\D/g, ''), ofertaId = String(p.ofertaId || '').trim();
  if (!/^\d{2,8}$/.test(m)) throw new Recusa('Matrícula inválida.');
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(ofertaId)) throw new Recusa('ID da oferta inválido.');
  const [todos, espelho] = await Promise.all([banco(env, 'base/vendedores'), banco(env, 'cadastroAdmin')]);
  const core = JSON.parse(espelho.valor?.json || 'null');
  if (!core) throw new Recusa('Cópia do cadastro indisponível. Atualize o painel.');
  const derivados = new Map((core.extras || []).map(r => [String(r[0]), r]));
  let ativo = null;
  const registros = Object.values(todos.valor || {}).map(lerNo).map(({ l, f }) => {
    const d = derivados.get(l[0]) || [];
    if (l[0] === m) ativo = l[7] !== 'INATIVO' && !/INATIV|DESLIG|DEMIT|REMOVID|PENDENTE_VALIDACAO/.test(l[6] || '');
    return { matricula: l[0], numero: l[4], statusTelefone: l[12], telefonesExtras: {
      pessoal: f?.[1] || d[1] || '', statusPessoal: f?.[2] || d[2], profissional: f?.[4] || d[4] || '', statusProfissional: f?.[5] || d[5] } };
  });
  if (ativo === null) throw new Recusa('Vendedor não encontrado no cadastro oficial.');
  if (!ativo) throw new Recusa('Cadastro inativo.');
  const grupo = core.grupo?.participantes || [];
  if (!grupo.length) throw new Recusa('Lista do grupo indisponível.');
  const fones = Telefones.avaliar(registros.find(v => v.matricula === m), registros, grupo);
  const fone = Telefones.preferido(fones);
  if (!fone || fones.some(f => f.conflito || f.noGrupo)) throw new Recusa('Contato inelegível ou alterado. Atualize a fila.');
  // Uma marcação por matrícula e oferta em cada dia.
  const chave = `${m}_${ofertaId}_${diaCuiaba()}`;
  try {
    await banco(env, 'base/contatos/' + chave, { metodo: 'PUT', cabecalhos: { 'if-match': 'null_etag' }, corpo: {
      matricula: m, telefone: fone.numero, ofertaId, status: 'MARCADO_PELO_OPERADOR', confirmadoEm: new Date().toISOString(), ator } });
  } catch (e) { if (e instanceof Recusa) return { registrado: false, duplicado: true, matricula: m }; throw e; }
  return { registrado: true, matricula: m, status: 'MARCADO_PELO_OPERADOR' };
}

// Cada solicitação é a mesma linha de 14 colunas da aba Solicitacoes_Gerentes.
async function lerSolicitacoes(env) {
  return Object.values((await banco(env, 'base/solicitacoes')).valor || {}).map(v => JSON.parse(v))
    .sort((a, b) => a[1] < b[1] ? -1 : 1);
}
const paraPainel = linhas => ({ pedidos: linhas.slice(-250).reverse().map(r => ({ id: r[0], criadoEm: r[1], gerenteMatricula: r[2],
  filial: r[4], matricula: r[5], nome: r[6], telefone: r[7], tipo: r[8], contratoTemporario: r[9] === 'SIM',
  status: r[10], observacao: r[11], revision: r[12],
  origem: String(r[3] || '').startsWith('VENDEDOR_') ? 'VENDEDOR' : 'GERENTE', pede: String(r[14] || '') })) });
async function listarSolicitacoesGerentes(p, ator, env) { return paraPainel(await lerSolicitacoes(env)); }
async function espelharSolicitacoes(env) {
  const pedidos = paraPainel(await lerSolicitacoes(env));
  await atualizarEspelho(env, core => { core.solicitacoesGerentes = pedidos; });
}
async function atualizarSolicitacaoGerente(p, ator, env) {
  const id = String(p.id || ''), status = String(p.status || '');
  if (!/^[A-Za-z0-9-]{10,50}$/.test(id) || !['CONCLUIDO', 'REJEITADO'].includes(status)) throw new Recusa('Pedido ou situação inválidos.');
  const atual = await banco(env, 'base/solicitacoes/' + id, { cabecalhos: { 'X-Firebase-ETag': 'true' } });
  if (!atual.valor) throw new Recusa('Solicitação não encontrada.');
  const linha = JSON.parse(atual.valor);
  if (linha[12] !== String(p.revision || '') || !ABERTAS.includes(linha[10]))
    throw new Recusa('CONFLITO: solicitação modificada. Atualize a lista antes de continuar.');
  const agora = new Date().toISOString();
  linha[10] = status; linha[12] = agora; linha[13] = ator;
  await banco(env, 'base/solicitacoes/' + id, { metodo: 'PUT', corpo: JSON.stringify(linha), cabecalhos: { 'if-match': atual.etag } });
  // Pedido de cadastro do vendedor encerrado: o portal volta a poder oferecer o pedido se ainda for preciso.
  if (String(linha[14] || '').includes('C')) await banco(env, 'base/pedidosCadastro/m' + linha[5], { metodo: 'DELETE' }).catch(() => {});
  await espelharSolicitacoes(env);
  return { id, status, revision: agora };
}
async function criarSolicitacao(p, env) {
  const gerenteMatricula = String(p.matriculaGerente ?? '').trim();
  if (!/^\d{3,8}$/.test(gerenteMatricula)) throw new Recusa('Informe a matrícula do gerente com 3 a 8 dígitos.');
  const achados = lerLinhas((await banco(env, 'base/config/gerentes')).valor).filter(r => r[0] === gerenteMatricula);
  if (achados.length !== 1 || achados[0][3] !== 'ATIVO') throw new Recusa('Matrícula não cadastrada ou desativada para acesso.');
  const filial = codigoFilial(achados[0][2]);
  const matricula = String(p.matriculaVendedor || '').replace(/\D/g, ''), ct = p.contratoTemporario === true;
  const numero = ct ? '' : Telefones.numero(String(p.telefone || '')), tipo = ct ? '' : String(p.tipo || '').toLowerCase();
  if (!/^\d{3,8}$/.test(matricula)) throw new Recusa('Informe a matrícula do vendedor.');
  if (!ct && (!numero || !['pessoal', 'profissional'].includes(tipo))) throw new Recusa('Informe um celular com DDD válido e o tipo de telefone.');
  const observacao = ct ? '' : String(p.observacao || '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 300);
  if (/^[=+\-@]/.test(observacao)) throw new Recusa('Observação inválida.');
  const no = (await banco(env, 'base/vendedores/m' + matricula)).valor;
  const vendedor = no && lerNo(no).l;
  if (!vendedor || !filial || codigoFilial(vendedor[2]) !== filial) throw new Recusa('Este vendedor não pertence à filial autorizada.');
  const todas = await lerSolicitacoes(env);
  const duplicado = todas.find(r => ABERTAS.includes(r[10]) && r[5] === matricula &&
    (ct ? r[9] === 'SIM' : r[9] !== 'SIM' && r[7] === numero && r[8] === tipo));
  if (duplicado) return { registrado: false, duplicado: true, id: duplicado[0] };
  const dia = d => new Date(Date.parse(d) - 4 * 3600000).toISOString().slice(0, 10);
  const agora = new Date().toISOString();
  if (todas.filter(r => r[2] === gerenteMatricula && dia(r[1]) === dia(agora)).length >= 40)
    throw new Recusa('Limite diário de solicitações atingido. Procure o administrador.');
  const id = crypto.randomUUID(), status = ct ? 'CT_TEMPORARIO' : 'PENDENTE';
  const linha = [id, agora, gerenteMatricula, 'MATRICULA_' + gerenteMatricula, filial, matricula,
    String(vendedor[1] || '').slice(0, 160), numero, tipo, ct ? 'SIM' : 'NAO', status, observacao, agora, ''];
  await banco(env, 'base/solicitacoes/' + id, { metodo: 'PUT', corpo: JSON.stringify(linha) });
  await espelharSolicitacoes(env);
  return { registrado: true, duplicado: false, id, status };
}
async function atenderPedidoGerente(dados, env, ctx) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  const resposta = corpo => ({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ...corpo });
  try {
    const p = dados.payload || {}, resultado = await criarSolicitacao(p, env);
    if (resultado.registrado) {
      const depois = auditar(env, 'criarSolicitacaoGerente', 'MATRICULA_' + String(p.matriculaGerente).trim(), p, resultado);
      if (ctx?.waitUntil) ctx.waitUntil(depois); else await depois;
    }
    return resposta({ ok: true, resultado });
  } catch (e) {
    if (e instanceof Recusa && /^Matrícula não cadastrada/.test(e.message)) await contarTentativa(env, dados._ip, 'gerente');
    if (!(e instanceof Recusa)) console.warn('Solicitação não registrada:', String(e?.message || 'ERRO').slice(0, 40));
    return resposta({ ok: false, erro: e instanceof Recusa ? e.message : 'Não foi possível registrar agora. Tente novamente.' });
  }
}

// ---------- Login e abertura do painel (etapa 5b) ----------
const ACOES_LEITURA = new Set(['consultarCapacidades', 'sincronizarAdmin', 'listarVendedores']);
const VERSAO_WORKER = '1.6.37';
const CAPACIDADES = { versao: '1.6.19', worker: VERSAO_WORKER, sincronizacao: true, espelho: true, edicaoCompleta: true, push: true };
// Área do painel que muda com cada gravação, para as outras telas abertas buscarem de novo.
const AREA_DA_ACAO = { salvarConfigContatos: 'contatos', registrarContatoRealizado: 'contatos', salvarConfigAbordagem: 'contatos', salvarCampanhas: 'campanhas',
  adicionarAdministrador: 'acessos', removerAdministrador: 'acessos' };

async function consultarCapacidades(p, ator, env) { return { ...CAPACIDADES, independente: true }; }
async function listarVendedores(p, ator, env) {
  if (p.apenasResumo !== true) { const c = await lerCopia(env); return { linhas: c.linhas, filiais: c.filiais || [] }; }
  return { resumo: {}, email: ator, proprietario: ator === DONO, capacidades: { ...CAPACIDADES, independente: true } };
}
async function sincronizarAdmin(p, ator, env) {
  const [marcas, copiaRev] = await Promise.all([banco(env, 'base/revisao'), banco(env, 'cadastroAdmin/revision')]);
  const conhecidas = p.revisions || {}, dados = {}, revisions = { core: copiaRev.valor || '' };
  if (!revisions.core) throw new Error('SEM_COPIA');
  for (const area of ['contatos', 'campanhas', 'dashboard', 'auditoria', 'acessos']) revisions[area] = String(marcas.valor?.[area] || '1');
  const mudou = area => conhecidas[area] !== revisions[area];
  if (mudou('core')) {
    const copia = (await banco(env, 'cadastroAdmin')).valor;
    dados.core = JSON.parse(copia.json); revisions.core = copia.revision;
  }
  if (mudou('contatos')) {
    const [config, lista] = await Promise.all([listarConfigContatos(p, ator, env), listarContatosRecentes(p, ator, env)]);
    dados.contatos = { config, contatos: lista.contatos, abordagemDias: lista.abordagemDias, convites: lista.convites, entradas: lista.entradas };
  }
  if (mudou('campanhas')) dados.campanhas = await listarCampanhas(p, ator, env);
  if (ator === DONO && mudou('acessos')) dados.acessos = await listarAdministradores(p, ator, env);
  if (mudou('dashboard')) dados.dashboard = { alterado: true };
  if (ator === DONO && mudou('auditoria')) dados.auditoria = { alterado: true };
  return { versao: '1.6.19', revisions, dados, verificadoEm: new Date().toISOString(), push: true };
}

// ---------- Cópia do cadastro ----------
async function lerCopia(env) {
  const core = JSON.parse((await banco(env, 'cadastroAdmin')).valor?.json || 'null');
  if (!core) throw new Recusa('A cópia do cadastro ainda não está disponível. Tente em um minuto.');
  return core;
}
const listarVerificacoesLinks = async (p, ator, env) => ({ resultados: (await lerCopia(env)).links || [] });
const listarTelefonesExtras = async (p, ator, env) => ({ registros: (await lerCopia(env)).extras || [] });
const listarWhatsApp = async (p, ator, env) => ({ participantes: ((await lerCopia(env)).grupo?.participantes || []).map(({ telefone, telefoneOriginal, importadoEm }) => ({ telefone, telefoneOriginal, importadoEm })) });
// Admin recusa o telefone pedido pelo vendedor (contato não encontrado no WhatsApp).
// O pedido sai da lista, o vendedor volta a ser convidado a informar um telefone e vê o aviso.
async function recusarSolicitacaoTelefone(p, ator, env) {
  const rubi = String(p.matricula || '').replace(/\D/g, ''), fone = String(p.telefone || '').replace(/\D/g, '').slice(-11);
  if (!/^\d{3,5}$/.test(rubi) || fone.length < 10) throw new Recusa('Matrícula ou telefone inválidos.');
  const agora = Date.now();
  await banco(env, 'base/pedidosRecusados/m' + rubi, { metodo: 'PUT', corpo: { t: fone, em: agora, m: 'sem_whatsapp' } });
  await banco(env, 'base/pedidosFeitos/m' + rubi, { metodo: 'DELETE' });
  await banco(env, 'base/pedidosTelefone/fone_' + rubi + '_' + fone, { metodo: 'DELETE' });
  // Libera o reenvio no mesmo dia (a trava contra toque duplo usa a mesma chave).
  await banco(env, `base/eventosVistos/${diaCuiaba()}/fone_${rubi}_${fone}`, { metodo: 'DELETE' }).catch(() => {});
  await atualizarEspelho(env, c => {
    c.recusas = { ...(c.recusas || {}), [rubi + '_' + fone]: agora };
    c.pedidos = (c.pedidos || []).filter(x => !(String(x.matricula) === rubi && String(x.telefone || '').replace(/\D/g, '').slice(-11) === fone));
  }, null, false);
  // O pedido do próprio vendedor com esse telefone: se ele também pedia cadastro, continua só com o cadastro; senão fecha.
  const aberta = (await lerSolicitacoes(env)).find(r => r[3] === 'VENDEDOR_' + rubi && ABERTAS.includes(r[10]) && String(r[7] || '').slice(-11) === fone);
  if (aberta) {
    const iso = new Date().toISOString();
    if (String(aberta[14] || '').includes('C')) { aberta[7] = ''; aberta[8] = ''; aberta[14] = 'C'; aberta[11] = 'Telefone recusado: contato não encontrado no WhatsApp'; }
    else { aberta[10] = 'REJEITADO'; aberta[11] = 'Telefone recusado: contato não encontrado no WhatsApp'; aberta[13] = ator; }
    aberta[12] = iso;
    await banco(env, 'base/solicitacoes/' + aberta[0], { metodo: 'PUT', corpo: JSON.stringify(aberta) });
    await espelharSolicitacoes(env);
  }
  return { recusado: true, matricula: rubi, telefone: fone, em: agora };
}
async function registrarAuditoriaFirebase(p) {
  return { tipo: String(p.tipo || '').slice(0, 40), alvo: String(p.alvo || '').slice(0, 100),
    campos: (Array.isArray(p.campos) ? p.campos : []).slice(0, 20).map(c => String(c).slice(0, 40)) };
}

// Entrega o texto do banco sem abrir; quem calcula é o navegador do painel.
async function atenderDerivar(dados, env, origem) {
  try {
    await conferirAdmin(dados.firebaseIdToken, env);
    const base = String(env.FIREBASE_DB_URL || BANCO_PADRAO).replace(/\/$/, '');
    const cabecalho = { Authorization: 'Bearer ' + await obterTokenServico(env) };
    const [copia, vendedores, pedidos, gerentes] = await Promise.all(['cadastroAdmin', 'base/vendedores', 'base/pedidosTelefone', 'base/config/gerentes'].map(async no => {
      const r = await fetch(`${base}/${no}.json`, { headers: cabecalho });
      if (!r.ok) throw new Error('BANCO_' + r.status);
      return r.text();
    }));
    return new Response(`{"tipo":"MART_VENDEDORES_API","requestId":${JSON.stringify(dados.requestId)},"ok":true,"resultado":{"copia":${copia},"vendedores":${vendedores},"pedidos":${pedidos},"gerentes":${gerentes}}}`,
      { status: 200, headers: responder({}, 200, origem).headers });
  } catch (e) {
    return responder({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ok: false,
      erro: e instanceof Recusa ? e.message : 'Não foi possível recalcular agora.' }, 200, origem);
  }
}
async function publicarDerivados(p, ator, env) {
  const extras = p.extras, status = p.status, filiais = p.filiais;
  if (!Array.isArray(extras) || !status || !filiais ||
      !extras.every(r => Array.isArray(r) && r.length === 8 && r.every(v => typeof v === 'string')) ||
      !Object.entries(status).every(([k, v]) => /^m\d{3,5}$/.test(k) && typeof v?.a === 'boolean' && typeof v?.t === 'boolean' && (v.g === undefined || typeof v.g === 'boolean')) ||
      !Object.entries(filiais).every(([k, v]) => /^f\d{1,6}$/.test(k) && typeof v === 'string'))
    throw new Recusa('Recálculo inválido.');
  // Gerentes no grupo (opcional: só existe com a lista do grupo importada).
  const gerentesGrupo = p.gerentesGrupo;
  if (gerentesGrupo !== undefined && !(gerentesGrupo && typeof gerentesGrupo === 'object' &&
      Object.entries(gerentesGrupo).every(([k, v]) => /^m\d{3,8}$/.test(k) && typeof v === 'boolean')))
    throw new Recusa('Recálculo inválido.');
  const core = await lerCopia(env);
  const matriculas = core.linhas.slice(1).filter(r => /^\d{3,5}$/.test(r[0])).length;
  // Um cálculo incompleto nunca substitui os indicadores que já estão certos.
  if (!matriculas || Object.keys(status).length < matriculas * 0.95 || !Object.keys(filiais).length)
    throw new Recusa('Recálculo incompleto. Nada foi alterado.');
  // Quem estava fora do grupo e agora está dentro entrou desde o último cálculo: guarda quantos convites tinha recebido.
  const antes = (await banco(env, 'statusVendedor').catch(() => ({ valor: null }))).valor || {};
  const entraram = Object.keys(status).filter(k => status[k].g === true && antes[k]?.g === false);
  const entradas = {};
  if (entraram.length) {
    const convites = convitesDosContatos((await banco(env, 'base/contatos').catch(() => ({ valor: null }))).valor), agora = new Date().toISOString();
    for (const k of entraram) entradas[k] = { em: agora, n: convites[k]?.n || 0 };
  }
  await Promise.all([
    ...(entraram.length ? [banco(env, 'base/entradasGrupo', { metodo: 'PATCH', corpo: entradas })] : []),
    banco(env, 'statusVendedor', { metodo: 'PUT', corpo: status }),
    banco(env, 'base/painelFiliais', { metodo: 'PUT', corpo: filiais }),
    ...(gerentesGrupo && Object.keys(gerentesGrupo).length ? [banco(env, 'base/gerentesGrupo', { metodo: 'PUT', corpo: gerentesGrupo })] : [])
  ]);
  const espelho = await atualizarEspelho(env, c => {
    c.extras = extras;
    // Se algo mudou depois da leitura, a marca fica e o painel calcula de novo.
    if (!(c.derivarEm > Number(p.marca || 0))) delete c.derivarEm;
  }, undefined, false);
  return { publicado: true, espelho };
}

// Registro de quem fez o quê.
const AUDITORIA = {
  salvarCadastroCompleto: ['cadastro_e_telefones_editados', p => p.matricula, () => 'Cadastro salvo'],
  importarFuncionarios: ['vendedores_importados', () => 'importacao', (p, r) => (r.novos + r.atualizados + r.inativados) + ' cadastros alterados'],
  importarWhatsApp: ['grupo_importado', () => 'grupo', (p, r) => r.total + ' participantes'],
  salvarConfigContatos: ['convite_salvo', () => 'convite', () => 'Convite do grupo salvo'],
  salvarConfigAbordagem: ['abordagem_alterada', () => 'abordagem', p => Number(p.dias) ? 'Abordado fica oculto por ' + Number(p.dias) + ' dia(s)' : 'Abordado fica oculto para sempre'],
  salvarConfigAntispam: ['antispam_alterado', () => 'antispam', p => p.ativo === true ? `Ligado: ${Number(p.max)} ofertas em ${Number(p.janelaMin)} min; bloqueios de ${Number(p.bloqueio1Min)} e ${Number(p.bloqueio2Min)} min` : 'Desligado'],
  desbloquearVendedor: ['vendedor_desbloqueado', p => p.matricula, () => 'Bloqueio do antispam retirado'],
  salvarCampanhas: ['campanhas_salvas', p => p.campanhaGeral || 'geral', () => 'Campanhas salvas'],
  salvarCadastroGerente: ['gerente_salvo', p => p.matricula, p => p.ativo === true ? 'Ativo' : 'Inativo'],
  adicionarAdministrador: ['administrador_adicionado', p => p.email, () => 'Alteração administrativa'],
  removerAdministrador: ['administrador_removido', p => p.email, () => 'Alteração administrativa'],
  recusarSolicitacaoTelefone: ['telefone_recusado', p => p.matricula, () => 'Telefone recusado: contato não encontrado no WhatsApp'],
  atualizarSolicitacaoGerente: ['solicitacao_gerente_processada', p => p.id, () => 'Solicitação de gerente processada'],
  criarSolicitacaoVendedor: ['solicitacao_vendedor_criada', p => p.matricula, (p, r) => r.atualizado ? 'Pedido do vendedor atualizado' : 'Pedido de revisão feito pelo vendedor'],
  criarSolicitacaoGerente: ['solicitacao_gerente_criada', p => p.matriculaVendedor, p => p.contratoTemporario === true ? 'Solicitação CT Temporário' : 'Solicitação de cadastro/telefone'],
  registrarAuditoriaFirebase: ['evento_firebase_declarado', (p, r) => r.alvo, (p, r) => (r.tipo + ' ' + (r.campos.length ? 'Campos: ' + r.campos.join(', ') : ''))],
  consultarBackup: ['backup_baixado', () => 'firebase', () => 'Backup completo baixado']
};
async function auditar(env, acao, ator, p, r) {
  const regra = AUDITORIA[acao];
  if (!regra) return;
  const [nome, alvo, resumo] = regra;
  try {
    await banco(env, 'base/auditoria', { metodo: 'POST', corpo: { data: new Date().toISOString(), ator,
      origem: acao === 'registrarAuditoriaFirebase' ? 'cliente_declarado' : 'servidor', acao: nome,
      alvo: String(alvo(p, r) || '').slice(0, 200), resumo: String(resumo(p, r) || '').slice(0, 200) } });
    await banco(env, 'base/revisao/auditoria', { metodo: 'PUT', corpo: String(Date.now()) });
  } catch (_) { console.warn('Auditoria não registrada.'); }
}

const diaDe = ts => 'd' + new Date(ts - 4 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
// Uma vez por dia, aproveitando a abertura do painel: apaga o que passou do prazo.
async function limparAntigos(env) {
  try {
    const agora = Date.now(), hoje = diaDe(agora);
    if ((await banco(env, 'base/limpeza')).valor === hoje) return;
    const dias = (de, ate) => Object.fromEntries(Array.from({ length: ate - de }, (_, i) => [diaDe(agora - (de + i) * 86400000), null]));
    const semD = o => Object.fromEntries(Object.keys(o).map(k => [k.slice(1), null]));
    for (const [no, corpo] of [['base/eventos', dias(91, 181)], ['base/rankingDia', dias(31, 91)],
      ['base/eventosVistos', semD(dias(1, 31))], ['base/limite', semD(dias(1, 31))], ['base/cheio', semD(dias(1, 31))]])
      await banco(env, no, { metodo: 'PATCH', corpo });
    const corte = new Date(agora - 90 * 86400000).toISOString();
    // O prazo de "abordado" (0 = para sempre, até 365 dias) nunca pode ser maior que a guarda dos contatos.
    const abordagem = Number((await banco(env, 'base/config/abordagem')).valor?.dias);
    const guarda = abordagem === 0 ? 400 : Math.max(90, (Number.isInteger(abordagem) ? abordagem : 0) + 1);
    const corteContatos = new Date(agora - guarda * 86400000).toISOString();
    for (const [no, velho] of [['base/contatos', c => c.confirmadoEm < corteContatos], ['base/auditoria', r => r.data < corte], ['base/alertasSpam', r => Number(r.em) < agora - 90 * 86400000],
      ['base/solicitacoes', v => { const r = JSON.parse(v); return r[12] < corte && !ABERTAS.includes(r[10]); }]]) {
      const apagar = Object.fromEntries(Object.entries((await banco(env, no)).valor || {}).filter(([, v]) => velho(v)).map(([k]) => [k, null]));
      if (Object.keys(apagar).length) await banco(env, no, { metodo: 'PATCH', corpo: apagar });
    }
    await banco(env, 'base/tentativas', { metodo: 'DELETE' }).catch(() => {});
    await banco(env, 'base/antispam', { metodo: 'DELETE' }).catch(() => {});
    await banco(env, 'base/limpeza', { metodo: 'PUT', corpo: hoje });
  } catch (_) { console.warn('Limpeza adiada.'); }
}

const LIMITES_DIA = { inicio_compartilhamento: Infinity, acesso_portal: 4000, clique_link: 4000, pedido_telefone: 250 };
// Oferta mais compartilhada nos últimos 30 dias, somando os contadores diários.
async function totaisRanking(env) {
  const base = String(env.FIREBASE_DB_URL || BANCO_PADRAO).replace(/\/$/, '');
  const r = await fetch(`${base}/base/rankingDia.json?orderBy=%22%24key%22&startAt=%22${diaDe(Date.now() - 30 * 86400000)}%22`,
    { headers: { Authorization: 'Bearer ' + await obterTokenServico(env) } });
  if (!r.ok) throw new Error('BANCO_' + r.status);
  const totais = {};
  for (const dia of Object.values(await r.json() || {}))
    for (const [o, n] of Object.entries(dia)) totais[o] = (totais[o] || 0) + Number(n || 0);
  return totais;
}
// ---------- Pedido de revisão feito pelo próprio vendedor (portal) ----------
// Só matrícula que está na base. O telefone é obrigatório quando ainda não está validado; com telefone validado o
// vendedor pede o cadastro sem digitar nada. Entra na mesma lista de solicitações dos gerentes (origem VENDEDOR).
const ATIVO_NA_LINHA = l => l[7] !== 'INATIVO' && !/INATIV|DESLIG|DEMIT|REMOVID|PENDENTE_VALIDACAO/.test(l[6] || '');
// Quatro últimos dígitos do telefone validado, só para o vendedor reconhecer o número na consulta pública.
// Nunca devolve o número inteiro, o tipo nem o nome. Sem número validado legível no cadastro, devolve ''.
async function finalDoFoneValidado(env, rubi) {
  const no = (await banco(env, 'base/vendedores/m' + rubi)).valor;
  if (!no) return '';
  const { l, f } = lerNo(no);
  const v = { matricula: rubi, numero: l[4], statusTelefone: l[12], telefonesExtras: {
    pessoal: f?.[1] || '', statusPessoal: f?.[2], profissional: f?.[4] || '', statusProfissional: f?.[5] } };
  const ordem = { profissional: 0, pessoal: 1, legado: 2 };
  const fone = Telefones.campos(v).filter(c => c.status === 'VALIDADO' && c.numero).sort((a, b) => ordem[a.tipo] - ordem[b.tipo])[0];
  return fone ? fone.numero.slice(-4) : '';
}
async function solicitarRevisao(p, env) {
  const rubi = String(p.get('matricula') || '');
  if (!/^\d{3,5}$/.test(rubi)) throw new Recusa('Matrícula inválida.');
  const no = (await banco(env, 'base/vendedores/m' + rubi)).valor, linha = no && lerNo(no).l;
  if (!linha) throw new Recusa('Esta matrícula não está no cadastro. Fale com o seu gerente.');
  const status = (await banco(env, 'statusVendedor/m' + rubi)).valor;
  const ativo = status ? status.a === true : ATIVO_NA_LINHA(linha), telefoneOk = status?.t === true;
  const numero = Telefones.numero(String(p.get('telefone') || '')), tipo = String(p.get('tipoTelefone') || '').toLowerCase();
  // Telefone já validado: só aceita um número novo como PEDIDO DE ALTERAÇÃO (o administrador revisa; nada muda sozinho).
  const alteracao = telefoneOk && p.get('alterarTelefone') === 'true' && !!numero;
  const linkOk = ativo && await linkVerificado(env, rubi);
  const precisaCadastro = !(ativo && linkOk), precisaTelefone = !telefoneOk || alteracao;
  const comTelefone = !!numero && ['pessoal', 'profissional'].includes(tipo);
  const agora = new Date().toISOString(), todas = await lerSolicitacoes(env);
  const aberta = todas.find(r => r[3] === 'VENDEDOR_' + rubi && ABERTAS.includes(r[10]));
  // Quem já mandou o telefone (pedido aberto ou envio anterior em análise) pede o cadastro sem digitar de novo.
  const telefoneEnviado = !!(aberta && aberta[7]) || (await banco(env, 'base/pedidosFeitos/m' + rubi)).valor === true;
  if (precisaTelefone && !comTelefone && !telefoneEnviado) throw new Recusa('Informe um celular com DDD válido e o tipo de telefone.');
  const ordenar = t => [...new Set(t)].sort().join('');
  const pede = ordenar((precisaTelefone && (comTelefone || aberta?.[7]) ? 'F' : '') + (precisaCadastro && p.get('pedeCadastro') === 'true' ? 'C' : ''));
  if (!pede) return { registrado: false, nada: true, matricula: rubi };
  // Marca pública e mínima: o portal não oferece o pedido de cadastro de novo enquanto houver um aberto.
  if (pede.includes('C')) await banco(env, 'base/pedidosCadastro/m' + rubi, { metodo: 'PUT', corpo: true });
  const observacao = alteracao ? 'ALTERAÇÃO de número já validado.' : '';
  const efeitosTelefone = async () => {
    if (!(comTelefone && precisaTelefone)) return;
    await banco(env, 'base/pedidosTelefone/fone_' + rubi + '_' + numero, { metodo: 'PUT', corpo: [rubi, numero, tipo] });
    await banco(env, 'base/pedidosFeitos/m' + rubi, { metodo: 'PUT', corpo: true });
    await banco(env, 'base/pedidosRecusados/m' + rubi, { metodo: 'DELETE' }).catch(() => {});
  };
  if (aberta) {
    const juntas = ordenar(String(aberta[14] || '') + pede);
    const mesmoFone = !(comTelefone && precisaTelefone) || aberta[7] === numero;
    if (juntas === String(aberta[14] || '') && mesmoFone) return { registrado: false, duplicado: true, matricula: rubi };
    aberta[14] = juntas; aberta[12] = agora;
    if (comTelefone && precisaTelefone) { aberta[7] = numero; aberta[8] = tipo; aberta[11] = observacao; }
    await banco(env, 'base/solicitacoes/' + aberta[0], { metodo: 'PUT', corpo: JSON.stringify(aberta) });
    await efeitosTelefone();
    await espelharSolicitacoes(env);
    return { registrado: false, atualizado: true, matricula: rubi, pede: juntas };
  }
  const id = crypto.randomUUID();
  const nova = [id, agora, '', 'VENDEDOR_' + rubi, codigoFilial(linha[2]), rubi, String(linha[1] || '').slice(0, 160),
    comTelefone && precisaTelefone ? numero : '', comTelefone && precisaTelefone ? tipo : '', 'NAO', 'PENDENTE', observacao, agora, '', pede];
  await banco(env, 'base/solicitacoes/' + id, { metodo: 'PUT', corpo: JSON.stringify(nova) });
  await efeitosTelefone();
  await espelharSolicitacoes(env);
  return { registrado: true, matricula: rubi, pede };
}
async function pedirRevisao(p, request, env, retorno, ctx) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return retorno({ ok: false, erro: 'Indisponível agora.' }, 503);
  const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
  try {
    if (await excedeu(env, ip, 'revisao')) return retorno({ ok: false, erro: ERRO_MUITAS }, 429);
    await contarTentativa(env, ip, 'revisao');
    const r = await solicitarRevisao(p, env);
    if (r.registrado || r.atualizado) {
      const depois = auditar(env, 'criarSolicitacaoVendedor', 'MATRICULA_' + r.matricula, { matricula: r.matricula }, r);
      if (ctx?.waitUntil) ctx.waitUntil(depois); else await depois;
    }
    return retorno({ ok: true, ...r });
  } catch (e) {
    if (e instanceof Recusa) return retorno({ ok: false, erro: e.message });
    console.warn('Pedido de revisão não registrado:', String(e?.message || 'ERRO').slice(0, 40));
    return retorno({ ok: false, erro: 'Não foi possível enviar agora. Tente novamente.' }, 503);
  }
}
// Coloca o pedido de telefone na lista do painel.
async function registrarPedidoNoPainel(env, chave, e) {
  await banco(env, 'base/pedidosTelefone/' + chave, { metodo: 'PUT', corpo: [e.rubi, e.telefone, e.tipoTelefone] });
  await atualizarEspelho(env, c => {
    c.pedidos = [{ id: chave + '_' + e.ts, criadoEm: new Date(e.ts).toISOString(), matricula: e.rubi, telefone: e.telefone,
      tipoTelefone: e.tipoTelefone, declaradoNoGrupo: e.declaraGrupo === 'SIM', resolvido: false }]
      .concat((c.pedidos || []).filter(x => x.matricula !== e.rubi || x.telefone !== e.telefone)).slice(0, 200);
  });
}

async function atenderBase(dados, env, ctx) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  const resposta = corpo => ({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ...corpo });
  try {
    const inicio = Date.now();
    // A conferência da conta corre junto com a leitura da chave.
    const conta = conferirAdmin(dados.firebaseIdToken, env);
    conta.catch(() => {});
    const ator = await conta;
    const executar = { salvarCadastroCompleto: salvarNaBase, importarFuncionarios: importarNaBase,
      importarWhatsApp: importarGrupo,
      listarConfigContatos, salvarConfigContatos, listarCampanhas, salvarCampanhas, listarCadastroGerentes, salvarCadastroGerente,
      listarAdministradores, adicionarAdministrador, removerAdministrador, listarContatosRecentes,
      registrarContatoRealizado, salvarConfigAbordagem, listarSolicitacoesGerentes, atualizarSolicitacaoGerente,
      consultarCapacidades, listarVendedores, sincronizarAdmin, listarAuditoria, verificarLinks,
      publicarDerivados, registrarAuditoriaFirebase, listarVerificacoesLinks, listarTelefonesExtras,
      listarWhatsApp, recusarSolicitacaoTelefone, listarBloqueios, desbloquearVendedor,
      listarConfigAntispam, salvarConfigAntispam }[dados.action];
    const resultado = await executar(dados.payload || {}, ator, env, ctx);
    const area = AREA_DA_ACAO[dados.action];
    if (area) await banco(env, 'base/revisao/' + area, { metodo: 'PUT', corpo: String(Date.now()) }).catch(() => {});
    const depois = [auditar(env, dados.action, ator, dados.payload || {}, resultado)];
    if (dados.action === 'sincronizarAdmin') depois.push(limparAntigos(env));
    if (ctx?.waitUntil) ctx.waitUntil(Promise.all(depois)); else await Promise.all(depois);
    console.log(dados.action + ' em ' + (Date.now() - inicio) + ' ms');
    return resposta({ ok: true, resultado });
  } catch (e) {
    if (!(e instanceof Recusa)) console.warn('Base indisponível:', String(e?.message || 'ERRO').slice(0, 40));
    return resposta({ ok: false, erro: e instanceof Recusa ? e.message : 'Não foi possível salvar agora. Confira o cadastro e tente novamente.' });
  }
}

// ---------- Limite de tentativas por IP (consultas públicas) ----------
// Os limites são folgados porque uma loja inteira pode sair pelo mesmo IP.
const TENTATIVAS = { gerente: { max: 10, janela: 600000 }, consulta: { max: 900, janela: 600000 }, revisao: { max: 12, janela: 3600000 } };
async function noLimite(env, ip, escopo) {
  const { max, janela } = TENTATIVAS[escopo];
  const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip))), b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  return `base/tentativas/${escopo}/j${Math.floor(Date.now() / janela)}/i${h}`;
}
// Sem banco, não bloqueia ninguém (falha aberta): o limite protege, não pode derrubar o portal.
async function excedeu(env, ip, escopo) {
  try { return Number((await banco(env, await noLimite(env, ip, escopo))).valor || 0) >= TENTATIVAS[escopo].max; } catch (_) { return false; }
}
async function contarTentativa(env, ip, escopo) {
  try { await banco(env, await noLimite(env, ip, escopo), { metodo: 'PUT', corpo: { '.sv': { increment: 1 } } }); } catch (_) { /* sem banco: segue */ }
}
const ERRO_MUITAS = 'Muitas tentativas. Aguarde alguns minutos e tente novamente.';

// ---------- Coletor público ----------
const diaCuiaba = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');

// Só o link de parceiros VERIFICADO (a página /parceiros/<matrícula> redireciona) atribui a venda ao vendedor.
// A situação vem da última verificação (base/linksStatus); sem ela, usa a do espelho do cadastro e a guarda.
const CODIGO_LINK = { redirecionamento: 'LINK_VERIFICADO', inativo: 'LINK_NAO_LOCALIZADO', ativo: 'INCONCLUSIVO', inconclusivo: 'INCONCLUSIVO' };
async function linkVerificado(env, rubi) {
  const gravado = (await banco(env, 'base/linksStatus/m' + rubi).catch(() => ({ valor: null }))).valor;
  if (gravado) return gravado === 'LINK_VERIFICADO';
  try {
    const core = JSON.parse((await lerComCache(env, 'cadastroAdmin', 60000)).valor?.json || 'null');
    const l = (core?.links || []).find(x => String(x.matricula) === rubi);
    const codigo = CODIGO_LINK[l?.status] || 'INCONCLUSIVO';
    if (l) await banco(env, 'base/linksStatus/m' + rubi, { metodo: 'PUT', corpo: codigo }).catch(() => {});
    return codigo === 'LINK_VERIFICADO';
  } catch (_) { return false; }
}
async function consultaRapida(url, env, retorno) {
  const acao = String(url.searchParams.get('action') || ''), conf = PORTAL_ACOES[acao];
  const req = String(url.searchParams.get('requestId') || ''), rubi = String(url.searchParams.get('matricula') || '');
  if (!conf || !new RegExp('^' + conf.prefix + '[A-Za-z0-9_-]{8,48}$').test(req)) return retorno({ erro: 'Consulta inválida.' }, 400);
  const base = { ok: true, requestId: req, disponivel: true };
  if (acao === 'consultarMatricula' || acao === 'consultarTelefone') {
    if (!/^\d{3,5}$/.test(rubi)) return retorno({ erro: 'Matrícula inválida.' }, 400);
    const [statusLido, bloqueadoAte] = await Promise.all([banco(env, 'statusVendedor/m' + rubi),
      acao === 'consultarMatricula' ? bloqueioAtivo(env, rubi, Date.now()).catch(() => 0) : 0]);
    let status = statusLido.valor, naBase = !!status;
    // Sem indicador publicado: decide pelo próprio cadastro.
    if (!status) {
      // Cadastro recém-criado, antes do recálculo: decide pelo próprio cadastro.
      const no = (await banco(env, 'base/vendedores/m' + rubi)).valor, l = no && lerNo(no).l;
      naBase = !!l;
      status = { a: !!l && l[7] !== 'INATIVO' && !/INATIV|DESLIG|DEMIT|REMOVID|PENDENTE_VALIDACAO/.test(l[6] || ''), t: false };
    }
    if (acao === 'consultarMatricula') {
      const ativo = status?.a === true;
      // Situação completa da matrícula para o modal do portal: telefone, pedido de cadastro e grupo.
      const [feito, recusa, pedidoCadastro] = await Promise.all([banco(env, 'base/pedidosFeitos/m' + rubi), 
        status?.t === true ? { valor: null } : banco(env, 'base/pedidosRecusados/m' + rubi),
        banco(env, 'base/pedidosCadastro/m' + rubi)]);
      const fone = status?.t === true ? 'validado' : feito.valor === true ? 'solicitado' : recusa.valor?.m ? 'recusado' : 'pendente';
      // Só informa o grupo quando o telefone está validado e a lista do grupo existe (g publicado pelo painel).
      const noGrupo = fone === 'validado' && typeof status?.g === 'boolean' ? status.g : null;
      const linkGrupo = noGrupo === false ? String((await banco(env, 'base/config/contatos')).valor?.linkGrupo || '') : '';
      const foneFinal = fone === 'validado' ? await finalDoFoneValidado(env, rubi).catch(() => '') : '';
      return retorno({ ...base, ativo, naBase, linkVerificado: ativo ? await linkVerificado(env, rubi) : false,
        fone, cadastroSolicitado: pedidoCadastro.valor === true, ...(noGrupo === null ? {} : { noGrupo }),
        ...(foneFinal ? { foneFinal } : {}),
        ...(linkGrupo ? { linkGrupo } : {}), ...(bloqueadoAte ? { bloqueadoAte } : {}) });
    }
    const pedido = (await banco(env, 'base/pedidosFeitos/m' + rubi)).valor;
    const recusa = pedido === true || status?.t === true ? null : (await banco(env, 'base/pedidosRecusados/m' + rubi)).valor;
    return retorno({ ...base, validado: status?.t === true, solicitado: pedido === true,
      ...(recusa?.m ? { recusado: true, motivoRecusa: String(recusa.m) } : {}) });
  }
  if (acao === 'consultarCampanha') {
    const c = (await banco(env, 'base/config/campanhas')).valor;
    return retorno({ ...base, campanha: c.campanhaGeral || '', utmSource: c.utmSource, utmId: c.utmId });
  }
  const ids = String(url.searchParams.get('ids') || '').split(',');
  if (ids.length > 40 || !ids.every(id => /^[A-Za-z0-9_-]{1,40}$/.test(id))) return retorno({ erro: 'Identificadores de oferta inválidos.' }, 400);
  const totais = await totaisRanking(env);
  let lider = '', maior = 0;
  for (const id of ids.sort()) { const n = Number(totais['o' + id] || 0); if (n > maior) { maior = n; lider = id; } }
  return retorno({ ...base, ofertaId: lider });
}

// Devolve o evento pronto para a fila, ou null se os dados não servem.
function idUnico(enviado, agora) {
  const id = String(enviado || '');
  return /^ev_[A-Za-z0-9_-]{8,60}$/.test(id) ? id : `ev_${agora}_${Math.random().toString(36).slice(2, 12)}`;
}
function montarEvento(p) {
  const acao = p.get('action'), rubi = String(p.get('matricula') || ''), agora = Date.now();
  const texto = (nome, max) => String(p.get(nome) || '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max);
  const oferta = texto('ofertaId', 41), campanha = slug(p.get('campanha'));
  const rubiOk = /^\d{3,5}$/.test(rubi), ofertaOk = /^[A-Za-z0-9_-]{1,40}$/.test(oferta);
  if (acao === 'registrar' && rubiOk && ofertaOk)
    // Cada início conta. A chave é única por envio (o portal manda um identificador por clique); só o MESMO
    // identificador repetido (reenvio da rede) é descartado.
    return { chave: idUnico(p.get('requestId'), agora),
      evento: { tipo: 'inicio_compartilhamento', ts: agora, oferta, rubi, campanha, origem: 'portal', titulo: texto('tituloOferta', 100) || 'Oferta' } };
  if (acao === 'registrarClique' && rubiOk && ofertaOk && /^clk_[A-Za-z0-9_-]{8,48}$/.test(p.get('clickId') || ''))
    return { chave: p.get('clickId'),
      evento: { tipo: 'clique_link', ts: agora, oferta, rubi, campanha, origem: 'link_vendedor', titulo: texto('tituloOferta', 100) } };
  if (acao === 'registrarVisita' && /^vis_[A-Za-z0-9_-]{8,38}$/.test(p.get('sessionId') || '')) {
    const fonte = ['whatsapp_grupo', 'direto', 'outro'].includes(p.get('origemCampanha')) ? p.get('origemCampanha') : 'outro';
    return { chave: p.get('sessionId'), evento: { tipo: 'acesso_portal', ts: agora, campanha, origem: fonte, sessao: p.get('sessionId') } };
  }
  const fone = Telefones.numero(String(p.get('telefone') || '')), tipoTelefone = p.get('tipoTelefone');
  if (acao === 'solicitarTelefone' && rubiOk && fone && ['pessoal', 'profissional'].includes(tipoTelefone))
    return { chave: `fone_${rubi}_${fone}`, evento: { tipo: 'pedido_telefone', ts: agora, rubi, telefone: fone, tipoTelefone,
      declaraGrupo: p.get('declaraGrupo') === 'true' ? 'SIM' : 'NAO' } };
  return null;
}

const mesDoPainel = ts => new Date(ts - 3 * 3600000).toISOString().slice(0, 7);

// Leitura com memória curta: vários gerentes consultando ao mesmo tempo não repetem a mesma leitura grande.
const CACHE_LEITURA = new Map();
async function lerComCache(env, caminho, ttlMs) {
  const ok = CACHE_LEITURA.get(caminho);
  if (ok && Date.now() - ok.t < ttlMs) return ok.r;
  const r = await banco(env, caminho);
  CACHE_LEITURA.set(caminho, { t: Date.now(), r });
  if (CACHE_LEITURA.size > 40) CACHE_LEITURA.delete(CACHE_LEITURA.keys().next().value);
  return r;
}
// Solicitações do próprio gerente já resolvidas nos últimos 14 dias (para o aviso no portal dele).
function solicitacoesResolvidas(valor, gerente, agora) {
  return Object.values(valor || {}).map(v => { try { return JSON.parse(v); } catch (_) { return null; } })
    .filter(r => Array.isArray(r) && r[2] === gerente && ['CONCLUIDO', 'REJEITADO'].includes(r[10]) && agora - Date.parse(r[12]) < 14 * 86400000)
    .sort((a, b) => (a[12] < b[12] ? 1 : -1)).slice(0, 20)
    .map(r => ({ id: r[0], matricula: r[5], nome: r[6], ct: r[9] === 'SIM', status: r[10], atualizadoEm: r[12] }));
}
// Junta a lista pronta da filial com os contadores do mês. null = segue pelos caminhos antigos.
async function painelContado(payload, env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  const matricula = String(payload?.matriculaGerente ?? '').trim(), mes = String(payload?.mes || '');
  const campanha = String(payload?.campanha || '').trim();
  const todos = mes === 'todos'; // todo o período: soma todos os meses contados
  if (!/^\d{3,8}$/.test(matricula) || (!todos && !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes))) return null;
  if (campanha && campanha !== '__sem__' && !/^[a-z0-9_-]{1,60}$/.test(campanha)) return null;
  try {
    const desde = (await banco(env, 'base/contagemDesde')).valor;
    if (!desde || (!todos && (mes < desde || mes > mesDoPainel(Date.now())))) return null;
    const gerentes = lerLinhas((await banco(env, 'base/config/gerentes')).valor).filter(r => r[0] === matricula);
    if (gerentes.length !== 1 || gerentes[0][3] !== 'ATIVO') return null;
    const filial = codigoFilial(gerentes[0][2]);
    const [lista, contagem, ligacoes, pedidos, gerenteGrupo, contatosLidos] = await Promise.all([banco(env, 'base/painelFiliais/f' + filial),
      lerComCache(env, 'base/contagem' + (todos ? '' : '/' + mes), 20000),
      // Situação do link no e-commerce, sempre a mais recente (a lista da filial pode demorar a ser recalculada).
      banco(env, 'base/linksStatus').catch(() => ({ valor: null })), banco(env, 'base/solicitacoes').catch(() => ({ valor: null })),
      banco(env, 'base/gerentesGrupo/m' + matricula).catch(() => ({ valor: null })),
      lerComCache(env, 'base/contatos', 60000).catch(() => ({ valor: null }))]);
    const noGrupo = typeof gerenteGrupo.valor === 'boolean' ? gerenteGrupo.valor : null;
    if (!lista.valor) return null;
    const dados = JSON.parse(lista.valor), campanhas = new Set(), ofertas = new Set();
    // O convite do grupo só sai quando alguém da filial (o gerente ou um vendedor ativo) está fora do grupo.
    const alguemFora = noGrupo === false || dados.vendedores.some(v => v.ativo !== false && v.noGrupo === false);
    const contatos = alguemFora ? (await banco(env, 'base/config/contatos').catch(() => ({ valor: null }))).valor || {} : {};
    const linkGrupo = noGrupo === false ? String(contatos.linkGrupo || '') : '';
    const convites = alguemFora ? convitesDosContatos(contatosLidos.valor) : {};
    // Um mês: só ele. Todo o período: cada mês contado a partir de contagemDesde (nunca antes, o mais antigo é incompleto).
    const meses = todos ? Object.entries(contagem.valor || {}).filter(([m]) => m >= desde).map(([, v]) => v || {}) : [contagem.valor || {}];
    const vendedores = dados.vendedores.map(v => {
      let compartilhamentos = 0, ultimaAtividade = 0;
      for (const mesContado of meses) for (const [campo, c] of Object.entries(mesContado['m' + v.matricula] || {})) {
        const nome = campo === '_sem' ? '' : campo;
        if (nome) campanhas.add(nome);
        if (campanha && (campanha === '__sem__' ? nome : nome !== campanha)) continue;
        compartilhamentos += c.n || 0; ultimaAtividade = Math.max(ultimaAtividade, c.u || 0);
        Object.keys(c.o || {}).forEach(o => ofertas.add(o));
      }
      // Vendedor fora do grupo: quantas vezes já foi abordado (cada abordagem leva o convite): prova de que foi convidado.
      const convite = v.ativo !== false && v.noGrupo === false ? { convites: convites['m' + v.matricula] || { n: 0, ultimo: '' } } : {};
      return { ...v, ...convite, eCommerce: ligacoes.valor?.['m' + v.matricula] || v.eCommerce, compartilhamentos, ultimaAtividade };
    }).sort((a, b) => b.compartilhamentos - a.compartilhamentos || a.nome.localeCompare(b.nome, 'pt-BR'));
    return { localidadeFilial: dados.localidade, mes, campanha, atualizadoEm: new Date().toISOString(),
      campanhas: [...campanhas].sort(), truncado: false,
      totais: { vendedores: vendedores.length, ativos: vendedores.filter(v => v.ativo).length,
        usando: vendedores.filter(v => v.compartilhamentos > 0).length,
        compartilhamentos: vendedores.reduce((n, v) => n + v.compartilhamentos, 0), ofertas: ofertas.size },
      vendedores, solicitacoes: solicitacoesResolvidas(pedidos.valor, matricula, Date.now()),
      ...(alguemFora && contatos.linkGrupo ? { convite: { link: String(contatos.linkGrupo), mensagem: String(contatos.mensagemConvite || '').slice(0, 600) } } : {}),
      gerente: { nome: gerentes[0][1], matricula, filial, localidade: dados.localidade, ...(noGrupo === null ? {} : { noGrupo }), ...(linkGrupo ? { linkGrupo } : {}) } };
  } catch (e) {
    console.warn('Painel por contadores indisponível:', String(e?.message || 'ERRO').slice(0, 40));
    return null;
  }
}

function eventoDoPainel(chave, e) {
  const base = { id: `${chave}_${e.ts}`, tipo: e.tipo, iniciadoEm: e.ts, campanha: e.campanha || '' };
  if (e.tipo === 'acesso_portal') return { ...base, sessao: e.sessao, origem: e.origem };
  return { ...base, ofertaId: e.oferta, matricula: e.rubi, tituloOferta: e.titulo };
}

// Entrega o texto do banco sem abrir: milhares de eventos sem gastar o tempo do Worker.
async function atenderEventos(dados, env, origem) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  try {
    await conferirAdmin(dados.firebaseIdToken, env);
    const periodo = String(dados.payload?.periodo || '30');
    if (!['hoje', '7', '30', '90'].includes(periodo)) return null;
    const desde = new Date(Date.now() - 4 * 3600000 - (periodo === 'hoje' ? 0 : Number(periodo)) * 86400000)
      .toISOString().slice(0, 10).replace(/-/g, '');
    const base = String(env.FIREBASE_DB_URL || BANCO_PADRAO).replace(/\/$/, '');
    const r = await fetch(`${base}/base/eventos.json?orderBy=%22%24key%22&startAt=%22d${desde}%22`,
      { headers: { Authorization: 'Bearer ' + await obterTokenServico(env) } });
    if (!r.ok) throw new Error('BANCO_' + r.status);
    const corpo = `{"tipo":"MART_VENDEDORES_API","requestId":${JSON.stringify(dados.requestId)},"ok":true,"resultado":{"periodo":"${periodo}","dias":${await r.text()}}}`;
    return new Response(corpo, { status: 200, headers: responder({}, 200, origem).headers });
  } catch (e) {
    if (e instanceof Recusa) return responder({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ok: false, erro: e.message }, 200, origem);
    console.warn('Eventos indisponíveis:', String(e?.message || 'ERRO').slice(0, 40));
    return null;
  }
}

// Backup completo da base, só para a conta principal. Entregue sem abrir, para não gastar processamento.
async function atenderBackup(dados, env, origem) {
  const falha = erro => responder({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ok: false, erro }, 200, origem);
  try {
    if (await conferirAdmin(dados.firebaseIdToken, env) !== DONO) return falha('Somente a conta principal pode baixar o backup.');
    const base = String(env.FIREBASE_DB_URL || BANCO_PADRAO).replace(/\/$/, '');
    const cabecalho = { Authorization: 'Bearer ' + await obterTokenServico(env) };
    const [banco_, copia] = await Promise.all(['base', 'cadastroAdmin'].map(async no => {
      const r = await fetch(`${base}/${no}.json`, { headers: cabecalho });
      if (!r.ok) throw new Error('BANCO_' + r.status);
      return r.text();
    }));
    await auditar(env, 'consultarBackup', DONO, {}, {});
    return new Response(`{"tipo":"MART_VENDEDORES_API","requestId":${JSON.stringify(dados.requestId)},"ok":true,"resultado":{"base":${banco_},"cadastroAdmin":${copia}}}`,
      { status: 200, headers: responder({}, 200, origem).headers });
  } catch (e) {
    console.warn('Backup indisponível:', String(e?.message || 'ERRO').slice(0, 40));
    return falha(e instanceof Recusa ? e.message : 'Não foi possível gerar o backup agora.');
  }
}

// ---------- Antispam: muitos inícios seguidos de uma mesma matrícula ----------
// Passou do limite de ofertas na janela, a matrícula é bloqueada: 1º bloqueio do dia, 2º (maior) e, a partir do 3º,
// só um administrador libera (valores padrão: 20 em 10 min; 30 min; 2 h). O aviso vai para o painel (Dashboard) e para o vendedor, na próxima consulta.
// As regras ficam em base/config/antispam e o administrador as altera em Configurações; valem estes padrões.
const ANTISPAM_PADRAO = { ativo: true, max: 20, janelaMin: 10, bloqueio1Min: 30, bloqueio2Min: 120 };
const ATE_LIBERAR = 31536000000;
let cacheAntispam = { em: 0, valor: null };
const inteiro = (v, min, max, padrao) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : padrao; };
function normalizarAntispam(c) {
  c = c || {};
  return { ativo: c.ativo !== false, max: inteiro(c.max, 2, 500, ANTISPAM_PADRAO.max), janelaMin: inteiro(c.janelaMin, 1, 120, ANTISPAM_PADRAO.janelaMin),
    bloqueio1Min: inteiro(c.bloqueio1Min, 1, 1440, ANTISPAM_PADRAO.bloqueio1Min), bloqueio2Min: inteiro(c.bloqueio2Min, 1, 1440, ANTISPAM_PADRAO.bloqueio2Min) };
}
async function configAntispam(env, agora = Date.now()) {
  if (cacheAntispam.valor && agora - cacheAntispam.em < 30000) return cacheAntispam.valor;
  const valor = normalizarAntispam((await banco(env, 'base/config/antispam')).valor);
  cacheAntispam = { em: agora, valor };
  return valor;
}
async function bloqueioAtivo(env, rubi, agora) {
  if (!(await configAntispam(env, agora)).ativo) return 0;
  const b = (await banco(env, 'base/bloqueios/m' + rubi)).valor;
  return b && Number(b.ate) > agora ? Number(b.ate) : 0;
}
async function listarConfigAntispam(p, ator, env) { cacheAntispam = { em: 0, valor: null }; return await configAntispam(env); }
async function salvarConfigAntispam(p, ator, env) {
  if (typeof p.ativo !== 'boolean') throw new Recusa('Informe se o antispam fica ligado.');
  const lim = [['max', 2, 500, 'Limite de ofertas: de 2 a 500.'], ['janelaMin', 1, 120, 'Janela: de 1 a 120 minutos.'],
    ['bloqueio1Min', 1, 1440, '1º bloqueio: de 1 a 1440 minutos.'], ['bloqueio2Min', 1, 1440, '2º bloqueio: de 1 a 1440 minutos.']];
  for (const [campo, min, max, msg] of lim) if (!Number.isInteger(Number(p[campo])) || Number(p[campo]) < min || Number(p[campo]) > max) throw new Recusa(msg);
  const cfg = normalizarAntispam(p);
  await banco(env, 'base/config/antispam', { metodo: 'PUT', corpo: cfg });
  cacheAntispam = { em: Date.now(), valor: cfg };
  return cfg;
}
// Devolve até quando a matrícula fica bloqueada (0 = pode seguir). Sem banco, não bloqueia ninguém.
async function conferirAntispam(env, rubi, agora) {
  try {
    const ate = await bloqueioAtivo(env, rubi, agora);
    if (ate) return ate;
    const cfg = await configAntispam(env, agora);
    if (!cfg.ativo) return 0;
    const no = `base/antispam/j${Math.floor(agora / (cfg.janelaMin * 60000))}/m${rubi}`;
    const n = Number((await banco(env, no)).valor || 0);
    if (n < cfg.max) { await banco(env, no, { metodo: 'PUT', corpo: n + 1 }); return 0; }
    const antes = (await banco(env, 'base/bloqueios/m' + rubi)).valor, dia = diaDe(agora);
    const nivel = antes?.dia === dia ? Math.min(Number(antes.nivel || 0) + 1, 3) : 1;
    const novoAte = agora + [cfg.bloqueio1Min * 60000, cfg.bloqueio2Min * 60000, ATE_LIBERAR][nivel - 1];
    await banco(env, 'base/bloqueios/m' + rubi, { metodo: 'PUT', corpo: { ate: novoAte, nivel, dia, n, em: agora } });
    await banco(env, 'base/alertasSpam', { metodo: 'POST', corpo: { rubi, em: agora, ate: novoAte, nivel, n } });
    await banco(env, 'base/revisao/dashboard', { metodo: 'PUT', corpo: String(agora) }).catch(() => {});
    return novoAte;
  } catch (_) { console.warn('Antispam indisponível.'); return 0; }
}
// Painel: bloqueios em vigor e alertas recentes (mais novos primeiro).
async function listarBloqueios(p, ator, env) {
  const agora = Date.now();
  const [b, a] = await Promise.all([banco(env, 'base/bloqueios'), banco(env, 'base/alertasSpam')]);
  const ativos = Object.entries(b.valor || {}).filter(([, v]) => Number(v.ate) > agora)
    .map(([k, v]) => ({ matricula: k.slice(1), ate: Number(v.ate), nivel: Number(v.nivel || 1), n: Number(v.n || 0), em: Number(v.em || 0) }))
    .sort((x, y) => y.em - x.em);
  const alertas = Object.values(a.valor || {}).map(v => ({ matricula: String(v.rubi), em: Number(v.em), nivel: Number(v.nivel || 1), n: Number(v.n || 0) }))
    .sort((x, y) => y.em - x.em).slice(0, 50);
  const cfg = await configAntispam(env);
  return { ativos, alertas, limite: { ativo: cfg.ativo, max: cfg.max, minutos: cfg.janelaMin, bloqueio1Min: cfg.bloqueio1Min, bloqueio2Min: cfg.bloqueio2Min } };
}
async function desbloquearVendedor(p, ator, env) {
  const rubi = String(p.matricula || '');
  if (!/^\d{3,5}$/.test(rubi)) throw new Recusa('Matrícula inválida.');
  await banco(env, 'base/bloqueios/m' + rubi, { metodo: 'DELETE' });
  await banco(env, 'base/antispam', { metodo: 'DELETE' }).catch(() => {});
  return { matricula: rubi };
}

async function registrarEvento(request, env, retorno, ctx) {
  const corpo = await request.text();
  if (corpo.length > 2000) return retorno({ ok: false }, 413);
  if (new URLSearchParams(corpo).get('action') === 'solicitarRevisao') return pedirRevisao(new URLSearchParams(corpo), request, env, retorno, ctx);
  const montado = montarEvento(new URLSearchParams(corpo));
  if (!montado) return retorno({ ok: false }, 400);
  const { chave, evento } = montado, dia = diaCuiaba();
  try {
    const contador = `base/limite/${dia}/${evento.tipo}`;
    const cheio = Number((await banco(env, contador)).valor || 0) >= LIMITES_DIA[evento.tipo];
    if (cheio) return retorno({ ok: false, gravado: false });
    if (!evento.campanha && evento.tipo !== 'pedido_telefone')
      evento.campanha = (await banco(env, 'base/config/campanhas')).valor?.campanhaGeral || '';
    // Só grava se a chave ainda não existe hoje: barra toque duplo e reenvio.
    try { await banco(env, `base/eventosVistos/${dia}/${chave}`, { metodo: 'PUT', corpo: true, cabecalhos: { 'if-match': 'null_etag' } }); }
    catch (e) { if (e instanceof Recusa) return retorno({ ok: true, gravado: false, repetido: true }); throw e; }
    if (evento.tipo === 'inicio_compartilhamento') {
      const bloqueadoAte = await conferirAntispam(env, evento.rubi, evento.ts);
      if (bloqueadoAte) return retorno({ ok: true, gravado: false, bloqueado: true, bloqueadoAte });
    }
    await banco(env, contador, { metodo: 'PUT', corpo: { '.sv': { increment: 1 } } });
    if (evento.tipo !== 'pedido_telefone')
      await banco(env, `base/eventos/d${dia}/${chave}_${evento.ts}`, { metodo: 'PUT', corpo: eventoDoPainel(chave, evento) });
    // Contador pronto do portal dos gerentes: o banco soma, sem ler nada antes.
    if (evento.tipo === 'inicio_compartilhamento') {
      const campo = evento.campanha || '_sem';
      await banco(env, `base/contagem/${mesDoPainel(evento.ts)}/m${evento.rubi}`, { metodo: 'PATCH', corpo: {
        [campo + '/n']: { '.sv': { increment: 1 } }, [campo + '/u']: evento.ts, [campo + '/o/' + evento.oferta]: true } });
      await banco(env, `base/rankingDia/d${dia}`, { metodo: 'PATCH', corpo: { ['o' + evento.oferta]: { '.sv': { increment: 1 } } } });
    }
    if (evento.tipo === 'pedido_telefone') await banco(env, 'base/pedidosFeitos/m' + evento.rubi, { metodo: 'PUT', corpo: true });
    if (evento.tipo === 'pedido_telefone') await banco(env, 'base/pedidosRecusados/m' + evento.rubi, { metodo: 'DELETE' }).catch(() => {});
    if (evento.tipo === 'pedido_telefone') {
      const depois = registrarPedidoNoPainel(env, chave, evento).catch(() => console.warn('Pedido fora da lista do painel.'));
      if (ctx?.waitUntil) ctx.waitUntil(depois); else await depois;
    } else await banco(env, 'base/revisao/dashboard', { metodo: 'PUT', corpo: String(Math.floor(evento.ts / 300000)) });
    return retorno({ ok: true, gravado: true });
  } catch (e) {
    console.warn('Evento não registrado:', String(e?.message || 'ERRO').slice(0, 40));
    return retorno({ ok: false }, 503);
  }
}

// ---------- Verificação automática dos links (gatilho agendado do Cloudflare) ----------
const DIA_MS = 24 * 3600000, LINKS_POR_RODADA = 30; // 30 = limite por rodada no plano gratuito (50 consultas)
// Quem precisa ser conferido agora, do mais urgente ao menos: nunca verificados; inativos/erro/inconclusivos há
// mais de 1 dia (podem ter sido cadastrados); ativos e redirecionados há mais de 7 dias. Só vendedores ativos.
function proximosLinks(core, agora, limite = LINKS_POR_RODADA) {
  const feitos = new Map((core?.links || []).map(l => [String(l.matricula), l]));
  const fila = [];
  for (const r of (core?.linhas || []).slice(1)) {
    const m = String(r?.[0] ?? '').replace(/\D/g, '');
    if (!/^\d{2,8}$/.test(m) || String(r[7]).toUpperCase() === 'INATIVO') continue;
    const l = feitos.get(m), quando = Date.parse(l?.verificadoEm || '') || 0;
    const prioridade = !l || !quando ? 0 : ['ativo', 'redirecionamento'].includes(l.status) ? (agora - quando > 7 * DIA_MS ? 2 : -1) : (agora - quando > DIA_MS ? 1 : -1);
    if (prioridade >= 0) fila.push({ m, prioridade, quando });
  }
  return fila.sort((a, b) => a.prioridade - b.prioridade || a.quando - b.quando).slice(0, limite).map(x => x.m);
}
async function verificarLinksAgendado(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return { ignorado: true };
  const core = JSON.parse((await banco(env, 'cadastroAdmin')).valor?.json || 'null');
  const ids = proximosLinks(core, Date.now());
  if (!ids.length) return { verificados: 0 };
  try { await verificarLinks({ matriculas: ids }, 'verificação automática', env); return { verificados: ids.length }; }
  catch (e) { if (e instanceof Recusa) return { recusado: e.message }; throw e; }
}

export default {
  // Gatilho Cron (Cloudflare): confere os links que mais precisam, sem ninguém abrir o admin.
  async scheduled(evento, env, ctx) {
    ctx.waitUntil(limparAntigos(env));
    ctx.waitUntil(verificarLinksAgendado(env).catch(e => console.warn('Verificação automática dos links falhou:', String(e?.message || 'ERRO').slice(0, 60))));
  },
  async fetch(request, env, ctx) {
    // Aberto de propósito (só o número da versão): serve para conferir no navegador qual Worker está no ar.
    if (request.method === 'GET' && new URL(request.url).pathname === '/versao') return responder({ ok: true, worker: VERSAO_WORKER }, 200, ORIGEM_PERMITIDA);
    // A origem é uma restrição adicional; a autenticação REAL acontece na API.
    const origem = validarOrigem(request, env);
    if (!origem) return new Response('Origem não autorizada.', { status: 403 });
    const retorno = (corpo, status = 200) => responder(corpo, status, origem);
    if (request.method === 'OPTIONS') return retorno({ ok: true });
    const caminho=new URL(request.url).pathname;
    if(caminho==='/portal-status'){
      if(request.method!=='GET')return retorno({erro:'Método não permitido.'},405);
      const ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
      if (env.FIREBASE_SERVICE_ACCOUNT) {
        if (await excedeu(env, ip, 'consulta')) return retorno({ erro: ERRO_MUITAS }, 429);
        const contar = contarTentativa(env, ip, 'consulta');
        if (ctx?.waitUntil) ctx.waitUntil(contar);
      }
      try{return await consultaRapida(new URL(request.url),env,retorno);}
      catch(e){
        console.warn('Consulta rápida indisponível:',String(e?.message||'ERRO').slice(0,40));
        return retorno({erro:'Consulta indisponível agora. Tente novamente em instantes.'},502);
      }
    }
    if (request.method !== 'POST') return retorno({ erro: 'Método não permitido.' }, 405);
    if (caminho === '/portal-evento') return registrarEvento(request, env, retorno, ctx);

    const length = Number(request.headers.get('Content-Length') || 0);
    if (length > LIMITE_BYTES) return retorno({ erro: 'Solicitação muito grande.' }, 413);

    let dados;
    try {
      const texto = await request.text();
      if (texto.length > LIMITE_BYTES) return retorno({ erro: 'Solicitação muito grande.' }, 413);
      dados = JSON.parse(texto);
    } catch (_) { return retorno({ erro: 'JSON inválido.' }, 400); }

    if (!dados || typeof dados !== 'object' ||
        typeof dados.action !== 'string' || !/^[A-Za-z]{2,40}$/.test(dados.action) ||
        typeof dados.firebaseIdToken !== 'string' || dados.firebaseIdToken.length > 6000 ||
        typeof dados.requestId !== 'string' || !/^req_[A-Za-z0-9_]+$/.test(dados.requestId)) {
      return retorno({ erro: 'Campos inválidos.' }, 400);
    }

    // Somente as duas ações limitadas do gerente funcionam sem login.
    // Uma matrícula identifica a filial, mas NÃO autentica a pessoa.
    const consultaGerente = dados.action === 'consultarPainelGerente';
    const pedidoGerente = dados.action === 'criarSolicitacaoGerente';
    const publicoGerente = consultaGerente || pedidoGerente;
    if (publicoGerente) {
      if (dados.firebaseIdToken !== '' || JSON.stringify(dados.payload || {}).length > 2500)
        return retorno({ erro: 'Requisição de gerente inválida.' }, 400);
    } else if (dados.firebaseIdToken.length < 200) {
      return retorno({ erro: 'Login administrativo obrigatório.' }, 401);
    }

    dados._ip = request.headers.get('CF-Connecting-IP') || 'sem-ip';
    if (publicoGerente && env.FIREBASE_SERVICE_ACCOUNT && await excedeu(env, dados._ip, 'gerente'))
      return retorno({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ok: false, erro: ERRO_MUITAS }, 429);

    if (dados.action === 'consultarBackup' && env.FIREBASE_SERVICE_ACCOUNT) return atenderBackup(dados, env, origem);
    if (dados.action === 'consultarParaDerivar') return atenderDerivar(dados, env, origem);

    if (dados.action === 'listarEventosPortal') {
      const eventos = await atenderEventos(dados, env, origem);
      if (eventos) return eventos;
    }

    if (ACOES_BASE.has(dados.action)) {
      const atendido = await atenderBase(dados, env, ctx);
      if (atendido) return retorno(atendido);
    }

    if (pedidoGerente) {
      const atendido = await atenderPedidoGerente(dados, env, ctx);
      if (atendido) return retorno(atendido);
    }

    if (consultaGerente) {
      const resultado = await painelContado(dados.payload, env) || await painelRapido(dados.payload, env);
      if (resultado) return retorno({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ok: true, resultado });
    }

    // Nada foi atendido: ação desconhecida ou falha. Nunca há outro servidor para tentar.
    let erro = 'Não foi possível concluir agora. Tente novamente em instantes.';
    if (consultaGerente) {
      try {
        const m = String(dados.payload?.matriculaGerente ?? '').trim();
        const achados = lerLinhas((await banco(env, 'base/config/gerentes')).valor).filter(r => r[0] === m);
        if (achados.length !== 1 || achados[0][3] !== 'ATIVO') {
          erro = 'Matrícula não cadastrada ou desativada para acesso.';
          await contarTentativa(env, dados._ip, 'gerente');
        } else erro = 'Não há dados deste mês no portal. Escolha um mês mais recente.';
      } catch (_) { /* banco indisponível: mantém a mensagem genérica */ }
    }
    return retorno({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ok: false, erro });
  }
};

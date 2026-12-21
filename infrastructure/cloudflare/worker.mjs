/**
 * Gateway administrativo Martinello v1.6.21 — com rota pública do coletor.
 * Variáveis: APPS_SCRIPT_URL (admin), COLETOR_APPS_SCRIPT_URL (coletor), PAGES_ORIGIN (opcional).
 * A autenticação administrativa permanece no Apps Script; somente duas ações de gerente são públicas.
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

const pausa = ms => new Promise(resolve => setTimeout(resolve, ms));

async function receberJsonGoogle(upstream, campos) {
  // Nunca repetir o POST: operações como importação/edição não são idempotentes.
  const inicio = await fetch(upstream, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body: campos.toString()
  }).catch(() => { throw new Error('FALHA_POST_GOOGLE'); });

  let resposta = inicio;
  if ([301, 302, 303].includes(inicio.status)) {
    const destino = inicio.headers.get('Location') || '';
    let url;
    try { url = new URL(destino); } catch (_) { throw new Error('REDIRECT_INVALIDO'); }
    if (url.protocol !== 'https:' || url.hostname !== 'script.googleusercontent.com') {
      throw new Error('REDIRECT_INVALIDO');
    }
    // O ContentService fornece o resultado por um URL de uso temporário.
    // Caso esse GET dê 404, repetir somente o GET do MESMO endereço.
    // Isso não executa novamente o doPost nem duplica alterações.
    for (const espera of [0, 500, 1400, 2800]) {
      if (espera) await pausa(espera);
      resposta = await fetch(url.href, { method: 'GET', redirect: 'manual' })
        .catch(() => { throw new Error('FALHA_GET_REDIRECIONAMENTO'); });
      if (resposta.status !== 404) break;
    }
  }

  if (!resposta.ok) {
    throw new Error('HTTP_APPS_SCRIPT_' + resposta.status);
  }
  try { return JSON.parse(await resposta.text()); }
  catch (_) {
    const tipo = String(resposta.headers.get('content-type') || '').toLowerCase();
    let host = '';
    try { host = new URL(resposta.url).hostname; } catch (_) {}
    const origem = host === 'script.googleusercontent.com' ? 'REDIRECIONAMENTO_GOOGLE'
      : host === 'script.google.com' ? 'APPS_SCRIPT' : 'OUTRO';
    const formato = tipo.includes('html') ? 'HTML' : tipo.includes('json') ? 'JSON' : 'OUTRO';
    // Nunca inclui a resposta, identificadores de planilha, token ou URL do Google.
    throw new Error('RESPOSTA_NAO_JSON_' + origem + '_' + formato);
  }
}

// Leitura pública limitada do COLETOR, SEM alterar as rotas administrativas.
// A proteção de origem é adicional, NÃO uma autenticação. O Apps Script já expõe
// os mesmos booleanos/campanha via JSONP. Nenhum nome ou telefone é retornado.
const PORTAL_ACOES = Object.freeze({
  consultarMatricula: {prefix:'ma_', callback:'MartinelloMatriculaReceber'},
  consultarTelefone: {prefix:'q_', callback:'MartinelloTelefoneReceber'},
  consultarCampanha: {prefix:'cp_', callback:'MartinelloCampanhaReceber'},
  rankingOfertas: {prefix:'rk_', callback:'MartinelloRankingReceber'}
});

async function consultarColetorPublico(request, env, retorno) {
  const url=new URL(request.url);
  const acao=String(url.searchParams.get('action')||'');
  const conf=PORTAL_ACOES[acao];
  if(!conf)return retorno({erro:'Ação pública não permitida.'},400);
  const req=String(url.searchParams.get('requestId')||'');
  if(!req.startsWith(conf.prefix)||!new RegExp('^'+conf.prefix+'[A-Za-z0-9_-]{8,48}$').test(req))
    return retorno({erro:'Identificador de consulta inválido.'},400);
  const upstream=String(env.COLETOR_APPS_SCRIPT_URL||'').trim();
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(upstream))
    return retorno({erro:'Configure COLETOR_APPS_SCRIPT_URL no Worker.'},503);

  // Somente parâmetros conhecidos. Nunca permitir URLs, ações administrativas,
  // nomes, telefones ou redirecionamento arbitrário nos dados solicitados.
  const qs=new URLSearchParams({action:acao,requestId:req});
  if(acao==='consultarMatricula'||acao==='consultarTelefone'){
    const matricula=String(url.searchParams.get('matricula')||'');
    if(!/^\d{3,5}$/.test(matricula))return retorno({erro:'Matrícula inválida.'},400);
    qs.set('matricula',matricula);
  }else if(acao==='rankingOfertas'){
    const ids=String(url.searchParams.get('ids')||'');
    const partes=ids.split(',');
    if(!ids||ids.length>1600||partes.length>40||
       !partes.every(id=>/^[A-Za-z0-9_-]{1,40}$/.test(id)))
      return retorno({erro:'Identificadores de oferta inválidos.'},400);
    qs.set('ids',ids);
  }
  if([...url.searchParams.keys()].some(k=>!['action','requestId','matricula','ids'].includes(k)))
    return retorno({erro:'Parâmetro público não permitido.'},400);

  const destino=new URL(upstream);
  destino.search=qs.toString();
  let resposta;
  try {
    // Google ContentService pode responder 302 e uma URL temporária; em alguns
    // celulares/logins esse redirecionamento é bloqueado. Aqui o Worker o resolve.
    const inicio=await fetch(destino.href,{method:'GET',redirect:'manual'});
    resposta=inicio;
    if([301,302,303].includes(inicio.status)){
      let temp;
      try{temp=new URL(inicio.headers.get('Location')||'');}catch(_){throw Error('REDIRECT_INVALIDO');}
      if(temp.protocol!=='https:'||temp.hostname!=='script.googleusercontent.com')
        throw Error('REDIRECT_INVALIDO');
      for(const espera of [0,400,1100,2400]){
        if(espera)await pausa(espera);
        resposta=await fetch(temp.href,{method:'GET',redirect:'manual'});
        if(resposta.status!==404)break;
      }
    }
    if(!resposta.ok)throw Error('HTTP_GOOGLE_'+resposta.status);
    const txt=await resposta.text();
    if(txt.length>160000)throw Error('RESPOSTA_EXCESSIVA');
    // JSONP transformado em JSON por leitura de texto. Nunca executar eval!
    const prefixo='window.'+conf.callback+'&&window.'+conf.callback+'(';
    const js=txt.trim();
    if(!js.startsWith(prefixo)||!js.endsWith(');'))throw Error('JSONP_INVALIDO');
    const dados=JSON.parse(js.slice(prefixo.length,-2));
    if(dados?.requestId!==req||
       (acao!=='rankingOfertas'&&typeof dados.disponivel!=='boolean'))
      throw Error('JSONP_INVALIDO');
    const resultado={ok:true,requestId:req,disponivel:acao==='rankingOfertas'?true:dados.disponivel};
    if(acao==='consultarMatricula'){
      if(typeof dados.ativo!=='boolean')throw Error('STATUS_INVALIDO');
      resultado.ativo=dados.ativo;
    }else if(acao==='consultarTelefone'){
      if(typeof dados.validado!=='boolean')throw Error('STATUS_INVALIDO');
      resultado.validado=dados.validado;
      if(typeof dados.solicitado==='boolean')resultado.solicitado=dados.solicitado;
    }else if(acao==='consultarCampanha'){
      if(typeof dados.campanha!=='string'||typeof dados.utmSource!=='string'||typeof dados.utmId!=='string')
        throw Error('CAMPANHA_INVALIDA');
      resultado.campanha=dados.campanha;
      resultado.utmSource=dados.utmSource;
      resultado.utmId=dados.utmId;
    }else{
      if(typeof dados.ofertaId!=='string')throw Error('RANKING_INVALIDO');
      resultado.ofertaId=dados.ofertaId;
    }
    return retorno(resultado);
  } catch(e) {
    // Não incluir request URL, matrícula, corpo da resposta ou tokens em logs.
    const tipo=String(e?.message||'INDEFINIDO');
    console.warn('Coletor público indisponível:',tipo.slice(0,65));
    return retorno({erro:'O coletor não respondeu corretamente. Verifique a implantação do Apps Script e tente novamente.'},502);
  }
}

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

// Devolve null sempre que não puder responder com segurança: segue pelo Apps Script.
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
/* Fonte única: navegador, testes e Apps Script (copiada pelo script de preparação). */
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
  function criarIndice(base, participantes = [], identificacoes = []) {
    const titulares=new Map(),grupo=new Map(),manuais=new Map();
    const adicionar=(map,n,valor)=>{if(!n)return;if(!map.has(n))map.set(n,[]);map.get(n).push(valor);};
    for(const v of base)for(const f of campos(v)){
      if(!f.numero)continue;
      if(!titulares.has(f.numero))titulares.set(f.numero,new Set());
      titulares.get(f.numero).add(String(v.matricula));
    }
    for(const p of participantes)adicionar(grupo,numero(String(p.telefone||'')),p);
    for(const i of identificacoes)adicionar(manuais,numero(String(i.telefone||'')),i);
    return {titulares,grupo,manuais};
  }
  function avaliar(v, base, participantes = [], identificacoes = [], listaDisponivel = true, indice = null) {
    const matricula = String(v.matricula);
    return campos(v).map(f => {
      const n = f.numero;
      const presentes = indice ? (indice.grupo.get(n)||[]) : participantes.filter(p=>n&&numero(String(p.telefone||''))===n);
      const grupo = listaDisponivel && !!n && presentes.length>0;
      const titulares = indice?.titulares.get(n);
      const outros = indice ? !!titulares&&(titulares.size>1||!titulares.has(matricula)) :
        !!n&&base.some(o=>String(o.matricula)!==matricula&&campos(o).some(x=>x.numero===n));
      const manuais = indice ? (indice.manuais.get(n)||[]) : identificacoes.filter(i => n && numero(String(i.telefone || '')) === n);
      const rubis = presentes.map(p => (String(p.nome || '').match(/\((\d{3,5})\)/) || [])[1]).filter(Boolean);
      const divergencia = outros || manuais.some(i => i.tipo !== 'VENDEDOR' || String(i.matricula) !== matricula)
        || rubis.some(r => r !== matricula);
      const evidencia = f.status === 'VALIDADO' || manuais.some(i => i.tipo === 'VENDEDOR' && String(i.matricula) === matricula)
        || (grupo && rubis.includes(matricula));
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
  function associarSolicitacoes(base, pedidos, participantes, identificacoes) {
    // Associação derivada: conserva o histórico e nunca ocupa um campo já preenchido.
    // O tipo vem da solicitação explícita, a titularidade vem de evidência independente.
    const copia=base.map(v=>({...v,telefonesExtras:{...(v.telefonesExtras||{})}}));
    for(const v of copia)for(const tipo of ['profissional','pessoal']){
      if(v.telefonesExtras[tipo])continue;
      const candidatos=[...new Set(pedidos.filter(p=>String(p.matricula)===String(v.matricula)&&p.tipoTelefone===tipo)
        .map(p=>numero(String(p.telefone||''))).filter(Boolean))];
      if(candidatos.length!==1)continue;
      const n=candidatos[0],status=tipo==='pessoal'?'statusPessoal':'statusProfissional';
      const alvo={...v,telefonesExtras:{...v.telefonesExtras,[tipo]:n,[status]:'PENDENTE'}};
      const f=avaliar(alvo,copia,participantes,identificacoes).find(f=>f.tipo===tipo);
      if(f?.noGrupo&&f.validado&&!f.conflito){v.telefonesExtras[tipo]=n;v.telefonesExtras[status]='PENDENTE';v.telefonesExtras[tipo+'Origem']='solicitacao_associada';}
    }
    return copia;
  }
  return {ddds, digitos, normalizar, erro, valido, numero, formato, campos, criarIndice, avaliar, preferido, associarSolicitacoes};
})();
// <<< fim da cópia

// ---------- Cadastro de vendedores no Firebase (etapa 1 da saída do Apps Script) ----------
// Ligado por base/ativo (só o Apps Script liga/desliga). Desligado: tudo segue como antes.
// base/ não tem regra de leitura nem escrita: só a conta de serviço acessa.
const ACOES_WHATSAPP = new Set(['importarWhatsApp', 'salvarIdentificacaoWhatsApp', 'normalizarWhatsApp']);
const ACOES_CONFIG = new Set(['listarConfigContatos', 'salvarConfigContatos', 'listarCampanhas', 'salvarCampanhas',
  'listarCadastroGerentes', 'salvarCadastroGerente']);
const ACOES_BASE = new Set(['salvarCadastroCompleto', 'recusarSolicitacaoTelefone', 'importarFuncionarios', ...ACOES_WHATSAPP, ...ACOES_CONFIG,
  'consultarCapacidades', 'sincronizarAdmin', 'listarVendedores',
  'listarAdministradores', 'adicionarAdministrador', 'removerAdministrador', 'listarContatosRecentes',
  'registrarContatoRealizado', 'salvarConfigAbordagem', 'listarSolicitacoesGerentes', 'atualizarSolicitacaoGerente', 'listarAuditoria', 'verificarLinks',
  // Só atendidas depois de desligar o Apps Script (base/independente).
  'consultarParaDerivar', 'publicarDerivados', 'registrarAuditoriaFirebase', 'criarBackupPlanilha',
  'listarVerificacoesLinks', 'listarTelefonesExtras', 'listarWhatsApp', 'listarSolicitacoesTelefone']);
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
  // Lista atual de administradores, publicada pelo Apps Script a cada minuto.
  const { valor } = await banco(env, 'base/admins');
  if (!Object.values(valor || {}).includes(email)) throw new Recusa('Esta conta Google não tem permissão para administrar a base.');
  // O UID aparece na tela de acessos, para liberar as ofertas nas regras do Firebase.
  if (/^[A-Za-z0-9_-]{6,128}$/.test(u.localId || ''))
    await banco(env, 'base/adminUidsLogin/' + btoa(email).replace(/[^A-Za-z0-9]/g, '_'), { metodo: 'PUT', corpo: [email, u.localId] }).catch(() => {});
  return email;
}

const lerNo = no => ({ l: JSON.parse(no.l), f: no.f ? JSON.parse(no.f) : null });
const gravarNo = (l, f) => (f ? { l: JSON.stringify(l), f: JSON.stringify(f) } : { l: JSON.stringify(l) });

// Atualiza na hora a cópia que o painel lê. Se falhar, o dado já está salvo e a cópia chega depois.
async function atualizarEspelho(env, mudar, jaLido, marcar = true) {
  try {
    // Sem Apps Script, o painel aberto recalcula o que deriva do cadastro.
    const recalcular = marcar && await independente(env);
    for (let tentativa = 0; tentativa < 2; tentativa++) {
      // Reaproveita a cópia já lida; só relê se alguém a mudou nesse meio tempo.
      const atual = (!tentativa && jaLido) || await banco(env, 'cadastroAdmin', { cabecalhos: { 'X-Firebase-ETag': 'true' } });
      const core = JSON.parse(atual.valor?.json || 'null');
      if (!core) return false;
      const agora = Date.now();
      mudar(core, 'w_' + agora);
      if (recalcular) core.derivarEm = agora;
      try {
        await banco(env, 'cadastroAdmin', { metodo: 'PUT', cabecalhos: { 'if-match': atual.etag },
          corpo: { revision: 'w_' + agora, publicadoEm: agora, origem: 'worker', json: JSON.stringify(core) } });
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
  const avaliados = Telefones.avaliar(candidato, registros.concat(candidato), core.grupo?.participantes || [], core.grupo?.identificacoes || []);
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
  // Marca antes de gravar: se a segunda gravação falhar, a planilha só é reescrita igual.
  await banco(env, 'base/pendentes/m' + m, { metodo: 'PUT', corpo: { t: Date.now(), ator, acao: 'salvarCadastroCompleto' } });
  await banco(env, 'base/vendedores/m' + m, { metodo: 'PUT', corpo: gravarNo(linha, extra), cabecalhos: { 'if-match': atual.etag } });
  const copia = atualizarEspelho(env, (c, marca) => cadastroNoEspelho(c, marca, linha, extra), espelho);
  // Com ctx, responde já; o painel mostra o que salvou e recebe a cópia em seguida.
  let espelhoOk = false;
  if (ctx?.waitUntil) ctx.waitUntil(copia); else espelhoOk = await copia;
  return { matricula: m, atualizadoEm: agora, camposAlterados: ['cadastro', 'telefones'], legadoPreservado: true, espelho: espelhoOk };
}

// Mesmas regras de importarFuncionariosV153_ (Code.gs).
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
  const agora = new Date().toISOString(), marca = { t: Date.now(), ator, acao: 'importarFuncionarios' }, troca = {};
  const mudados = [];
  const gravar = (m, l, f) => { troca['vendedores/m' + m] = gravarNo(l, f); troca['pendentes/m' + m] = marca; mudados.push(l); };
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
  const semScript = !!filiais.size && await independente(env);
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
const participanteDe = r => ({ telefone: r[0], nome: r[1], telefoneOriginal: r[2] || r[0], importadoEm: r[3] });
const identificacaoDe = r => ({ telefone: r[0], nome: r[1], tipo: r[2], matricula: r[3], observacao: r[4], atualizadoEm: r[7] });

async function importarGrupo(p, ator, env) {
  if (p.confirmado !== true) throw new Recusa('Confirme a substituição da lista antes de importar.');
  if (String(p.origem || 'colar') !== 'colar') throw new Recusa('Importe a lista pelo administrador usando arquivo ou texto.');
  const entrada = Array.isArray(p.registros) ? p.registros : [];
  if (!entrada.length || entrada.length > 1500) throw new Recusa('Informe de 1 a 1.500 participantes com nome e telefone válidos.');
  const mapa = new Map();
  entrada.forEach((r, i) => {
    const fone = Telefones.numero(typeof r.telefone === 'string' ? r.telefone : '');
    if (!fone) throw new Recusa('Telefone inválido no participante ' + (i + 1) + '. Inclua DDD e número.');
    const nome = String(r.nome ?? '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 180);
    if (!nome || /^[=+@-]/.test(nome)) throw new Recusa('Nome inválido ou semelhante a uma fórmula. Revise a lista importada.');
    if (!mapa.has(fone)) mapa.set(fone, [fone, nome, String(r.telefoneOriginal || r.telefone || '').replace(/[\x00-\x1f\x7f]/g, '').slice(0, 35)]);
  });
  const anteriores = lerLinhas((await banco(env, 'base/grupo')).valor).length;
  if (anteriores >= 20 && mapa.size < anteriores * 0.7 && p.aceitarReducao !== true)
    throw new Recusa('A nova lista é 30% menor que a anterior. Confirme explicitamente a redução antes de substituir.');
  const agora = new Date().toISOString(), lote = String(Date.now());
  const linhas = [...mapa.values()].map(r => [...r, agora, lote]);
  await banco(env, 'base', { metodo: 'PATCH', corpo: { grupo: JSON.stringify(linhas),
    whatsappPendente: { t: Date.now(), ator, acao: 'grupo_importado', alvo: 'grupo', resumo: linhas.length + ' participantes' } } });
  const espelhoOk = await atualizarEspelho(env, c => {
    c.grupo = { ...c.grupo, disponivel: true, participantes: linhas.map(participanteDe) };
  });
  return { total: linhas.length, anteriores, duplicados: entrada.length - mapa.size, origem: 'colar', importadoEm: agora, espelho: espelhoOk };
}

async function salvarIdentificacao(p, ator, env) {
  const telefone = Telefones.numero(typeof p.telefone === 'string' ? p.telefone : '');
  if (!telefone) throw new Recusa('Telefone inválido. Use DDD e número de celular.');
  const tipo = String(p.tipo || '').toUpperCase();
  if (!['VENDEDOR', 'GERENTE', 'FUNCIONARIO', 'OUTRO', 'REMOVER'].includes(tipo)) throw new Recusa('Classificação inválida.');
  if (p.atualizarTelefone === true) throw new Recusa('Associe a pessoa e use os campos pessoal/profissional no cadastro. O histórico não será substituído.');
  const matricula = String(p.matricula || '').replace(/\D/g, '');
  if (tipo === 'VENDEDOR' && !/^\d{2,8}$/.test(matricula)) throw new Recusa('Informe uma matrícula válida.');
  const observacao = String(p.observacao || '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, 220);
  if (/^[=+@-]/.test(observacao)) throw new Recusa('Observação inválida.');
  const [atual, grupo, espelho] = await Promise.all([
    banco(env, 'base/identificacoes', { cabecalhos: { 'X-Firebase-ETag': 'true' } }), banco(env, 'base/grupo'), banco(env, 'cadastroAdmin')
  ]);
  const core = JSON.parse(espelho.valor?.json || 'null');
  if (!core) throw new Recusa('A cópia do cadastro ainda não está disponível. Tente em um minuto.');
  if (String(p.revision || '') !== String(core.revisoesIdentificacoes?.[telefone] || ''))
    throw new Recusa('CONFLITO: a identificação mudou. Reabra para revisar.');
  const participante = lerLinhas(grupo.valor).find(r => r[0] === telefone);
  if (!participante && tipo !== 'REMOVER') throw new Recusa('Número não existe na lista atual do WhatsApp. Atualize a lista.');
  if (tipo === 'VENDEDOR' && !(await banco(env, 'base/vendedores/m' + matricula)).valor)
    throw new Recusa('Matrícula não encontrada na base oficial.');
  const linhas = lerLinhas(atual.valor), i = linhas.findIndex(r => r[0] === telefone), agora = new Date().toISOString();
  const nova = tipo === 'REMOVER' ? null : [telefone, participante[1], tipo, tipo === 'VENDEDOR' ? matricula : '', observacao,
    ator, linhas[i]?.[6] || agora, agora];
  if (i >= 0) nova ? linhas.splice(i, 1, nova) : linhas.splice(i, 1); else if (nova) linhas.push(nova);
  await banco(env, 'base/whatsappPendente', { metodo: 'PUT',
    corpo: { t: Date.now(), ator, acao: 'identificacao_whatsapp', alvo: matricula || 'grupo', resumo: tipo } });
  await banco(env, 'base/identificacoes', { metodo: 'PUT', corpo: JSON.stringify(linhas), cabecalhos: { 'if-match': atual.etag } });
  const espelhoOk = await atualizarEspelho(env, (c, marca) => {
    c.grupo = { ...c.grupo, identificacoes: linhas.map(identificacaoDe) };
    c.revisoesIdentificacoes = { ...c.revisoesIdentificacoes, [telefone]: marca };
  });
  if (tipo === 'REMOVER') return { telefone, removido: true, espelho: espelhoOk };
  return { telefone, tipo, matricula: nova[3], atualizadoEm: agora, telefoneAtualizado: false, espelho: espelhoOk };
}

// No Firebase os números já entram padronizados; não há o que converter.
async function normalizarBase(p, ator, env) {
  const [grupo, ids] = await Promise.all([banco(env, 'base/grupo'), banco(env, 'base/identificacoes')]);
  return { participantes: lerLinhas(grupo.valor).length, identificacoes: lerLinhas(ids.valor).length,
    alteracoesGrupo: 0, alteracoesManuais: 0, duplicadosGrupo: 0, invalidos: [], conflitos: [],
    ...(p.confirmado === true && p.simular !== true ? { concluido: true } : {}) };
}

// ---------- Convite, campanhas e cadastro de gerentes (etapa 3) ----------
// Mesma impressão digital usada no Apps Script (mart19_hash_).
async function impressao(v) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(v)));
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
}
const lerConfig = (env, nome) => banco(env, 'base/config/' + nome, { cabecalhos: { 'X-Firebase-ETag': 'true' } });
async function gravarConfig(env, nome, valor, etag, marca) {
  await banco(env, 'base/configPendente/' + nome, { metodo: 'PUT', corpo: { t: Date.now(), ...marca } });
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
    let status = 'inconclusivo', final = url;
    if (/localhost:55191/i.test(destino)) { status = 'inativo'; final = destino; }
    else if (httpCode >= 300 && httpCode < 400) { status = 'redirecionamento'; final = destino || url; }
    else if (httpCode === 404 || httpCode === 410) status = 'inativo';
    else if (httpCode >= 200 && httpCode < 300) {
      if (/localhost:55191/i.test((await r.text()).slice(0, 150000))) { status = 'inativo'; final = 'http://localhost:55191/'; }
      else status = 'ativo';
    }
    if (!r.bodyUsed) await r.body?.cancel();
    return { matricula, status, httpCode, destino, url: final };
  } catch (_) { return { matricula, status: 'erro', httpCode: '', destino: '', url: '' }; }
}
async function verificarLinks(p, ator, env) {
  const ids = Array.isArray(p.matriculas) ? [...new Set(p.matriculas.map(v => String(v).replace(/\D/g, '')).filter(v => /^\d{2,8}$/.test(v)))] : [];
  if (!ids.length || ids.length > 30) throw new Recusa('Informe de 1 a 30 matrículas válidas por solicitação.');
  const resultados = await Promise.all(ids.map(consultarLink));
  // Se o site recusar o Worker, não apagar resultados bons com "inconclusivo".
  if (resultados.every(r => r.status === 'erro' || [403, 429, 500, 502, 503].includes(r.httpCode)))
    throw new Recusa('O site da Martinello não respondeu à verificação agora. Nada foi alterado.');
  const verificadoEm = new Date().toISOString();
  resultados.forEach(r => { r.verificadoEm = verificadoEm; });
  await marcarPainel(env, 'l_' + Date.now(), { tipo: 'links', ator, resultados: JSON.stringify(resultados) });
  await atualizarEspelho(env, core => {
    const mapa = new Map((core.links || []).map(l => [String(l.matricula), l]));
    for (const r of resultados) mapa.set(r.matricula, { matricula: r.matricula, url: 'https://www.martinello.com.br/parceiros/' + r.matricula,
      status: r.status, http: String(r.httpCode), destino: r.destino, verificadoEm, detalhe: 'Operador: ' + ator });
    core.links = [...mapa.values()];
  });
  // Situação por vendedor, pequena e rápida de ler: o portal dos gerentes usa isto para mostrar o e-commerce em dia.
  const codigo = { redirecionamento: 'LINK_VERIFICADO', inativo: 'LINK_NAO_LOCALIZADO', ativo: 'INCONCLUSIVO', inconclusivo: 'INCONCLUSIVO' };
  const situacao = Object.fromEntries(resultados.filter(r => codigo[r.status]).map(r => ['m' + r.matricula, codigo[r.status]]));
  if (Object.keys(situacao).length) await banco(env, 'base/linksStatus', { metodo: 'PATCH', corpo: situacao }).catch(() => {});
  return { resultados };
}
const ACOES_PAINEL = new Set(['listarAuditoria', 'listarAdministradores', 'adicionarAdministrador', 'removerAdministrador',
  'listarContatosRecentes', 'registrarContatoRealizado', 'salvarConfigAbordagem', 'listarSolicitacoesGerentes', 'atualizarSolicitacaoGerente']);
const ABERTAS = ['PENDENTE', 'CT_TEMPORARIO', 'EM_ANALISE'];
const ACOES_SEM_SCRIPT = new Set(['publicarDerivados', 'registrarAuditoriaFirebase', 'criarBackupPlanilha',
  'listarVerificacoesLinks', 'listarTelefonesExtras', 'listarWhatsApp', 'listarSolicitacoesTelefone']);
// Marca o que o Apps Script ainda precisa copiar para a planilha e auditar.
const marcarPainel = (env, chave, marca) =>
  banco(env, 'base/painelPendente/' + chave, { metodo: 'PUT', corpo: { t: Date.now(), ...marca } });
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
  await marcarPainel(env, 'admins', { tipo: 'admins', ator, acao: adicionar ? 'administrador_adicionado' : 'administrador_removido',
    alvo: email, resumo: 'Alteração administrativa' });
  await banco(env, 'base/admins', { metodo: 'PUT', corpo: lista, cabecalhos: { 'if-match': atual.etag } });
  return listarAdministradores(p, ator, env);
}
const adicionarAdministrador = (p, ator, env) => mudarAdministrador(p, ator, env, true);
const removerAdministrador = (p, ator, env) => mudarAdministrador(p, ator, env, false);

async function listarContatosRecentes(p, ator, env) {
  const todos = Object.values((await banco(env, 'base/contatos')).valor || {});
  todos.sort((a, b) => a.confirmadoEm < b.confirmadoEm ? -1 : 1);
  const dias = (await banco(env, 'base/config/abordagem')).valor?.dias;
  return { contatos: todos.slice(-500).map(({ matricula, ofertaId, status, confirmadoEm }) => ({ matricula, ofertaId, status, confirmadoEm })),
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
  const fones = Telefones.avaliar(registros.find(v => v.matricula === m), registros, grupo, core.grupo?.identificacoes || []);
  const fone = Telefones.preferido(fones);
  if (!fone || fones.some(f => f.conflito || f.noGrupo)) throw new Recusa('Contato inelegível ou alterado. Atualize a fila.');
  // Uma marcação por matrícula e oferta em cada dia.
  const chave = `${m}_${ofertaId}_${diaCuiaba()}`;
  await marcarPainel(env, 'c_' + chave, { tipo: 'contato', id: chave });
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
  status: r[10], observacao: r[11], revision: r[12] })) });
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
  await marcarPainel(env, 's_' + id, { tipo: 'solicitacao', id, ator, acao: 'solicitacao_gerente_processada', alvo: id, resumo: 'Solicitação de gerente processada' });
  await banco(env, 'base/solicitacoes/' + id, { metodo: 'PUT', corpo: JSON.stringify(linha), cabecalhos: { 'if-match': atual.etag } });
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
  await marcarPainel(env, 's_' + id, { tipo: 'solicitacao', id, ator: 'MATRICULA_' + gerenteMatricula, acao: 'solicitacao_gerente_criada',
    alvo: matricula, resumo: ct ? 'Solicitação CT Temporário' : 'Solicitação de cadastro/telefone' });
  await banco(env, 'base/solicitacoes/' + id, { metodo: 'PUT', corpo: JSON.stringify(linha) });
  await espelharSolicitacoes(env);
  return { registrado: true, duplicado: false, id, status };
}
// null = desligado; o pedido segue pelo Apps Script como antes.
async function atenderPedidoGerente(dados, env, ctx) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  const resposta = corpo => ({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ...corpo });
  try {
    if ((await banco(env, 'base/painel')).valor !== true) return null;
    const p = dados.payload || {}, resultado = await criarSolicitacao(p, env);
    if (resultado.registrado && await independente(env)) {
      const depois = auditar(env, 'criarSolicitacaoGerente', 'MATRICULA_' + String(p.matriculaGerente).trim(), p, resultado);
      if (ctx?.waitUntil) ctx.waitUntil(depois); else await depois;
    }
    return resposta({ ok: true, resultado });
  } catch (e) {
    if (!(e instanceof Recusa)) console.warn('Solicitação não registrada:', String(e?.message || 'ERRO').slice(0, 40));
    return resposta({ ok: false, erro: e instanceof Recusa ? e.message : 'Não foi possível registrar agora. Tente novamente.' });
  }
}

// ---------- Login e abertura do painel (etapa 5b) ----------
const ACOES_LEITURA = new Set(['consultarCapacidades', 'sincronizarAdmin', 'listarVendedores']);
const CAPACIDADES = { versao: '1.6.19', sincronizacao: true, espelho: true, edicaoCompleta: true, push: true };
// Área do painel que muda com cada gravação, para as outras telas abertas buscarem de novo.
const AREA_DA_ACAO = { salvarConfigContatos: 'contatos', registrarContatoRealizado: 'contatos', salvarConfigAbordagem: 'contatos', salvarCampanhas: 'campanhas',
  adicionarAdministrador: 'acessos', removerAdministrador: 'acessos' };

async function consultarCapacidades(p, ator, env) { return { ...CAPACIDADES, independente: await independente(env) }; }
async function listarVendedores(p, ator, env) {
  const semScript = await independente(env);
  if (p.apenasResumo !== true) { const c = await lerCopia(env); return { linhas: c.linhas, filiais: c.filiais || [] }; }
  return { resumo: {}, email: ator, proprietario: ator === DONO, capacidades: { ...CAPACIDADES, independente: semScript } };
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
    dados.contatos = { config, contatos: lista.contatos, abordagemDias: lista.abordagemDias };
  }
  if (mudou('campanhas')) dados.campanhas = await listarCampanhas(p, ator, env);
  if (ator === DONO && mudou('acessos')) dados.acessos = await listarAdministradores(p, ator, env);
  if (mudou('dashboard')) dados.dashboard = { alterado: true };
  if (ator === DONO && mudou('auditoria')) dados.auditoria = { alterado: true };
  return { versao: '1.6.19', revisions, dados, verificadoEm: new Date().toISOString(), push: true };
}

// ---------- Sem Apps Script (etapa 6b) ----------
// Ligado por base/independente. Desligado, tudo segue como antes.
async function independente(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return false;
  try { return (await banco(env, 'base/independente')).valor === true; } catch (_) { return false; }
}
async function lerCopia(env) {
  const core = JSON.parse((await banco(env, 'cadastroAdmin')).valor?.json || 'null');
  if (!core) throw new Recusa('A cópia do cadastro ainda não está disponível. Tente em um minuto.');
  return core;
}
const listarVerificacoesLinks = async (p, ator, env) => ({ resultados: (await lerCopia(env)).links || [] });
const listarTelefonesExtras = async (p, ator, env) => ({ registros: (await lerCopia(env)).extras || [] });
const listarWhatsApp = async (p, ator, env) => (await lerCopia(env)).grupo || { participantes: [], identificacoes: [] };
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
  return { recusado: true, matricula: rubi, telefone: fone, em: agora };
}
const listarSolicitacoesTelefone = async (p, ator, env) => ({ pedidos: (await lerCopia(env)).pedidos || [] });
async function criarBackupPlanilha() { throw new Recusa('A planilha deixou de ser a base. Use BAIXAR BACKUP em Configurações.'); }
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
    const [copia, vendedores, pedidos] = await Promise.all(['cadastroAdmin', 'base/vendedores', 'base/pedidosTelefone'].map(async no => {
      const r = await fetch(`${base}/${no}.json`, { headers: cabecalho });
      if (!r.ok) throw new Error('BANCO_' + r.status);
      return r.text();
    }));
    return new Response(`{"tipo":"MART_VENDEDORES_API","requestId":${JSON.stringify(dados.requestId)},"ok":true,"resultado":{"copia":${copia},"vendedores":${vendedores},"pedidos":${pedidos}}}`,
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
      !Object.entries(status).every(([k, v]) => /^m\d{3,5}$/.test(k) && typeof v?.a === 'boolean' && typeof v?.t === 'boolean') ||
      !Object.entries(filiais).every(([k, v]) => /^f\d{1,6}$/.test(k) && typeof v === 'string'))
    throw new Recusa('Recálculo inválido.');
  const core = await lerCopia(env);
  const matriculas = core.linhas.slice(1).filter(r => /^\d{3,5}$/.test(r[0])).length;
  // Um cálculo incompleto nunca substitui os indicadores que já estão certos.
  if (!matriculas || Object.keys(status).length < matriculas * 0.95 || !Object.keys(filiais).length)
    throw new Recusa('Recálculo incompleto. Nada foi alterado.');
  await Promise.all([
    banco(env, 'statusVendedor', { metodo: 'PUT', corpo: status }),
    banco(env, 'base/painelFiliais', { metodo: 'PUT', corpo: filiais })
  ]);
  const espelho = await atualizarEspelho(env, c => {
    c.extras = extras;
    // Se algo mudou depois da leitura, a marca fica e o painel calcula de novo.
    if (!(c.derivarEm > Number(p.marca || 0))) delete c.derivarEm;
  }, undefined, false);
  return { publicado: true, espelho };
}

// Registro de quem fez o quê, antes escrito pelo Apps Script.
const AUDITORIA = {
  salvarCadastroCompleto: ['cadastro_e_telefones_editados', p => p.matricula, () => 'Cadastro salvo'],
  importarFuncionarios: ['vendedores_importados', () => 'importacao', (p, r) => (r.novos + r.atualizados + r.inativados) + ' cadastros alterados'],
  importarWhatsApp: ['grupo_importado', () => 'grupo', (p, r) => r.total + ' participantes'],
  salvarIdentificacaoWhatsApp: ['identificacao_whatsapp', p => p.matricula || 'grupo', p => p.tipo],
  salvarConfigContatos: ['convite_salvo', () => 'convite', () => 'Convite do grupo salvo'],
  salvarConfigAbordagem: ['abordagem_alterada', () => 'abordagem', p => Number(p.dias) ? 'Abordado fica oculto por ' + Number(p.dias) + ' dia(s)' : 'Abordado fica oculto para sempre'],
  salvarCampanhas: ['campanhas_salvas', p => p.campanhaGeral || 'geral', () => 'Campanhas salvas'],
  salvarCadastroGerente: ['gerente_salvo', p => p.matricula, p => p.ativo === true ? 'Ativo' : 'Inativo'],
  adicionarAdministrador: ['administrador_adicionado', p => p.email, () => 'Alteração administrativa'],
  removerAdministrador: ['administrador_removido', p => p.email, () => 'Alteração administrativa'],
  recusarSolicitacaoTelefone: ['telefone_recusado', p => p.matricula, () => 'Telefone recusado: contato não encontrado no WhatsApp'],
  atualizarSolicitacaoGerente: ['solicitacao_gerente_processada', p => p.id, () => 'Solicitação de gerente processada'],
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
    for (const [no, corpo] of [['base/eventos', dias(91, 121)], ['base/rankingDia', dias(31, 61)],
      ['base/eventosVistos', semD(dias(1, 31))], ['base/limite', semD(dias(1, 31))], ['base/cheio', semD(dias(1, 31))]])
      await banco(env, no, { metodo: 'PATCH', corpo });
    const corte = new Date(agora - 90 * 86400000).toISOString();
    for (const [no, velho] of [['base/contatos', c => c.confirmadoEm < corte], ['base/auditoria', r => r.data < corte],
      ['base/solicitacoes', v => { const r = JSON.parse(v); return r[12] < corte && !ABERTAS.includes(r[10]); }]]) {
      const apagar = Object.fromEntries(Object.entries((await banco(env, no)).valor || {}).filter(([, v]) => velho(v)).map(([k]) => [k, null]));
      if (Object.keys(apagar).length) await banco(env, no, { metodo: 'PATCH', corpo: apagar });
    }
    await banco(env, 'base/limpeza', { metodo: 'PUT', corpo: hoje });
  } catch (_) { console.warn('Limpeza adiada.'); }
}

const LIMITES_DIA = { inicio_compartilhamento: 2000, acesso_portal: 4000, clique_link: 4000, pedido_telefone: 250 };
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
// Coloca o pedido de telefone na lista do painel, como o Apps Script fazia.
async function registrarPedidoNoPainel(env, chave, e) {
  await banco(env, 'base/pedidosTelefone/' + chave, { metodo: 'PUT', corpo: [e.rubi, e.telefone, e.tipoTelefone] });
  await atualizarEspelho(env, c => {
    c.pedidos = [{ id: chave + '_' + e.ts, criadoEm: new Date(e.ts).toISOString(), matricula: e.rubi, telefone: e.telefone,
      tipoTelefone: e.tipoTelefone, declaradoNoGrupo: e.declaraGrupo === 'SIM', resolvido: false }]
      .concat((c.pedidos || []).filter(x => x.matricula !== e.rubi || x.telefone !== e.telefone)).slice(0, 200);
  });
}

// null = a base no Firebase está desligada; segue pelo Apps Script como antes.
async function atenderBase(dados, env, ctx) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return null;
  const resposta = corpo => ({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ...corpo });
  try {
    const inicio = Date.now();
    // A conferência da conta corre junto com a leitura da chave.
    const conta = conferirAdmin(dados.firebaseIdToken, env);
    conta.catch(() => {});
    if ((await banco(env, 'base/ativo')).valor !== true) return null;
    if (ACOES_WHATSAPP.has(dados.action) && (await banco(env, 'base/whatsapp')).valor !== true) return null;
    if (ACOES_CONFIG.has(dados.action) && (await banco(env, 'base/config/ativo')).valor !== true) return null;
    if (ACOES_PAINEL.has(dados.action) && (await banco(env, 'base/painel')).valor !== true) return null;
    if (ACOES_LEITURA.has(dados.action) && (await banco(env, 'base/leitura')).valor !== true) return null;
    if (dados.action === 'listarAuditoria' && (await banco(env, 'base/dashboard')).valor !== true) return null;
    if (dados.action === 'verificarLinks' && (await banco(env, 'base/links')).valor !== true) return null;
    const semScript = await independente(env);
    if (ACOES_SEM_SCRIPT.has(dados.action) && !semScript) return null;
    // Com o Apps Script ligado, a lista completa continua nele; aqui só a conferência do login.
    if (dados.action === 'listarVendedores' && dados.payload?.apenasResumo !== true && !semScript) return null;
    const ator = await conta;
    const executar = { salvarCadastroCompleto: salvarNaBase, importarFuncionarios: importarNaBase,
      importarWhatsApp: importarGrupo, salvarIdentificacaoWhatsApp: salvarIdentificacao, normalizarWhatsApp: normalizarBase,
      listarConfigContatos, salvarConfigContatos, listarCampanhas, salvarCampanhas, listarCadastroGerentes, salvarCadastroGerente,
      listarAdministradores, adicionarAdministrador, removerAdministrador, listarContatosRecentes,
      registrarContatoRealizado, salvarConfigAbordagem, listarSolicitacoesGerentes, atualizarSolicitacaoGerente,
      consultarCapacidades, listarVendedores, sincronizarAdmin, listarAuditoria, verificarLinks,
      publicarDerivados, registrarAuditoriaFirebase, criarBackupPlanilha, listarVerificacoesLinks, listarTelefonesExtras,
      listarWhatsApp, listarSolicitacoesTelefone, recusarSolicitacaoTelefone }[dados.action];
    const resultado = await executar(dados.payload || {}, ator, env, ctx);
    const area = AREA_DA_ACAO[dados.action];
    if (area) await banco(env, 'base/revisao/' + area, { metodo: 'PUT', corpo: String(Date.now()) }).catch(() => {});
    if (semScript) {
      const depois = [auditar(env, dados.action, ator, dados.payload || {}, resultado)];
      if (dados.action === 'sincronizarAdmin') depois.push(limparAntigos(env));
      if (ctx?.waitUntil) ctx.waitUntil(Promise.all(depois)); else await Promise.all(depois);
    }
    console.log(dados.action + ' em ' + (Date.now() - inicio) + ' ms');
    return resposta({ ok: true, resultado });
  } catch (e) {
    // Nunca cair no Apps Script depois de um erro: criaria duas bases.
    if (!(e instanceof Recusa)) console.warn('Base indisponível:', String(e?.message || 'ERRO').slice(0, 40));
    // Só em leitura: o Apps Script ainda sabe responder.
    if (!(e instanceof Recusa) && ACOES_LEITURA.has(dados.action)) return null;
    return resposta({ ok: false, erro: e instanceof Recusa ? e.message : 'Não foi possível salvar agora. Confira o cadastro e tente novamente.' });
  }
}

// ---------- Coletor público (etapa 4) ----------
// Ligado por base/coletor. Desligado ou com o banco fora, segue para o Apps Script como antes.
async function coletorLigado(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT) return false;
  try { return (await banco(env, 'base/coletor')).valor === true; } catch (_) { return false; }
}
const diaCuiaba = () => new Date(Date.now() - 4 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');

async function consultaRapida(url, env, retorno) {
  const acao = String(url.searchParams.get('action') || ''), conf = PORTAL_ACOES[acao];
  const req = String(url.searchParams.get('requestId') || ''), rubi = String(url.searchParams.get('matricula') || '');
  if (!conf || !new RegExp('^' + conf.prefix + '[A-Za-z0-9_-]{8,48}$').test(req)) return retorno({ erro: 'Consulta inválida.' }, 400);
  const base = { ok: true, requestId: req, disponivel: true };
  if (acao === 'consultarMatricula' || acao === 'consultarTelefone') {
    if (!/^\d{3,5}$/.test(rubi)) return retorno({ erro: 'Matrícula inválida.' }, 400);
    let status = (await banco(env, 'statusVendedor/m' + rubi)).valor;
    // Sem indicador publicado, quem responde é o coletor atual (nunca presumir inativo).
    if (!status) {
      if (!await independente(env)) throw new Error('SEM_STATUS');
      // Cadastro recém-criado, antes do recálculo: decide pelo próprio cadastro.
      const no = (await banco(env, 'base/vendedores/m' + rubi)).valor, l = no && lerNo(no).l;
      status = { a: !!l && l[7] !== 'INATIVO' && !/INATIV|DESLIG|DEMIT|REMOVID|PENDENTE_VALIDACAO/.test(l[6] || ''), t: false };
    }
    if (acao === 'consultarMatricula') return retorno({ ...base, ativo: status?.a === true });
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
  const totais = await independente(env) ? await totaisRanking(env) : (await banco(env, 'base/ranking')).valor || {};
  let lider = '', maior = 0;
  for (const id of ids.sort()) { const n = Number(totais['o' + id] || 0); if (n > maior) { maior = n; lider = id; } }
  return retorno({ ...base, ofertaId: lider });
}

// Devolve o evento pronto para a fila, ou null se os dados não servem.
function montarEvento(p) {
  const acao = p.get('action'), rubi = String(p.get('matricula') || ''), agora = Date.now();
  const texto = (nome, max) => String(p.get(nome) || '').replace(/[\x00-\x1f\x7f]+/g, ' ').trim().slice(0, max);
  const oferta = texto('ofertaId', 41), campanha = slug(p.get('campanha'));
  const rubiOk = /^\d{3,5}$/.test(rubi), ofertaOk = /^[A-Za-z0-9_-]{1,40}$/.test(oferta);
  if (acao === 'registrar' && rubiOk && ofertaOk)
    return { chave: `ev_${oferta}_${rubi}_${Math.floor(agora / 600000)}`,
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
    const [lista, contagem, ligacoes, pedidos] = await Promise.all([banco(env, 'base/painelFiliais/f' + filial),
      lerComCache(env, 'base/contagem' + (todos ? '' : '/' + mes), 20000),
      // Situação do link no e-commerce, sempre a mais recente (a lista da filial pode demorar a ser recalculada).
      banco(env, 'base/linksStatus').catch(() => ({ valor: null })), banco(env, 'base/solicitacoes').catch(() => ({ valor: null }))]);
    if (!lista.valor) return null;
    const dados = JSON.parse(lista.valor), campanhas = new Set(), ofertas = new Set();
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
      return { ...v, eCommerce: ligacoes.valor?.['m' + v.matricula] || v.eCommerce, compartilhamentos, ultimaAtividade };
    }).sort((a, b) => b.compartilhamentos - a.compartilhamentos || a.nome.localeCompare(b.nome, 'pt-BR'));
    return { localidadeFilial: dados.localidade, mes, campanha, atualizadoEm: new Date().toISOString(),
      campanhas: [...campanhas].sort(), truncado: false,
      totais: { vendedores: vendedores.length, ativos: vendedores.filter(v => v.ativo).length,
        usando: vendedores.filter(v => v.compartilhamentos > 0).length,
        compartilhamentos: vendedores.reduce((n, v) => n + v.compartilhamentos, 0), ofertas: ofertas.size },
      vendedores, solicitacoes: solicitacoesResolvidas(pedidos.valor, matricula, Date.now()),
      gerente: { nome: gerentes[0][1], matricula, filial, localidade: dados.localidade } };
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
    if ((await banco(env, 'base/dashboard')).valor !== true) return null;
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
    await marcarPainel(env, 'b_' + Date.now(), { tipo: 'auditoria', ator: DONO, acao: 'backup_baixado', alvo: 'firebase',
      resumo: 'Backup completo baixado' }).catch(() => {});
    if (await independente(env)) await auditar(env, 'consultarBackup', DONO, {}, {});
    return new Response(`{"tipo":"MART_VENDEDORES_API","requestId":${JSON.stringify(dados.requestId)},"ok":true,"resultado":{"base":${banco_},"cadastroAdmin":${copia}}}`,
      { status: 200, headers: responder({}, 200, origem).headers });
  } catch (e) {
    console.warn('Backup indisponível:', String(e?.message || 'ERRO').slice(0, 40));
    return falha(e instanceof Recusa ? e.message : 'Não foi possível gerar o backup agora.');
  }
}

async function registrarEvento(request, env, retorno, ctx) {
  const corpo = await request.text();
  if (corpo.length > 2000) return retorno({ ok: false }, 413);
  if (!await coletorLigado(env)) {
    const upstream = String(env.COLETOR_APPS_SCRIPT_URL || '').trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(upstream)) return retorno({ ok: false }, 503);
    await fetch(upstream, { method: 'POST', redirect: 'manual', body: corpo,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' } });
    return retorno({ ok: true });
  }
  const montado = montarEvento(new URLSearchParams(corpo));
  if (!montado) return retorno({ ok: false }, 400);
  const { chave, evento } = montado, dia = diaCuiaba();
  try {
    const semScript = await independente(env), contador = `base/limite/${dia}/${evento.tipo}`;
    const cheio = semScript ? Number((await banco(env, contador)).valor || 0) >= LIMITES_DIA[evento.tipo]
      : (await banco(env, `base/cheio/${dia}/${evento.tipo}`)).valor === true;
    if (cheio) return retorno({ ok: false, gravado: false });
    if (!evento.campanha && evento.tipo !== 'pedido_telefone')
      evento.campanha = (await banco(env, 'base/config/campanhas')).valor?.campanhaGeral || '';
    // Só grava se a chave ainda não existe hoje: barra toque duplo e reenvio.
    try { await banco(env, `base/eventosVistos/${dia}/${chave}`, { metodo: 'PUT', corpo: true, cabecalhos: { 'if-match': 'null_etag' } }); }
    catch (e) { if (e instanceof Recusa) return retorno({ ok: true, gravado: false, repetido: true }); throw e; }
    // A fila só existe para a cópia na planilha.
    if (semScript) await banco(env, contador, { metodo: 'PUT', corpo: { '.sv': { increment: 1 } } });
    else await banco(env, `base/fila/${chave}_${evento.ts}`, { metodo: 'PUT', corpo: evento });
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
    if (semScript) {
      if (evento.tipo === 'pedido_telefone') {
        const depois = registrarPedidoNoPainel(env, chave, evento).catch(() => console.warn('Pedido fora da lista do painel.'));
        if (ctx?.waitUntil) ctx.waitUntil(depois); else await depois;
      } else await banco(env, 'base/revisao/dashboard', { metodo: 'PUT', corpo: String(Math.floor(evento.ts / 300000)) });
    }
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
  if (!env.FIREBASE_SERVICE_ACCOUNT || (await banco(env, 'base/links')).valor !== true) return { ignorado: true };
  const core = JSON.parse((await banco(env, 'cadastroAdmin')).valor?.json || 'null');
  const ids = proximosLinks(core, Date.now());
  if (!ids.length) return { verificados: 0 };
  try { await verificarLinks({ matriculas: ids }, 'verificação automática', env); return { verificados: ids.length }; }
  catch (e) { if (e instanceof Recusa) return { recusado: e.message }; throw e; }
}

export default {
  // Gatilho Cron (Cloudflare): confere os links que mais precisam, sem ninguém abrir o admin.
  async scheduled(evento, env, ctx) {
    ctx.waitUntil(verificarLinksAgendado(env).catch(e => console.warn('Verificação automática dos links falhou:', String(e?.message || 'ERRO').slice(0, 60))));
  },
  async fetch(request, env, ctx) {
    // A origem é uma restrição adicional; a autenticação REAL acontece na API.
    const origem = validarOrigem(request, env);
    if (!origem) return new Response('Origem não autorizada.', { status: 403 });
    const retorno = (corpo, status = 200) => responder(corpo, status, origem);
    if (request.method === 'OPTIONS') return retorno({ ok: true });
    const caminho=new URL(request.url).pathname;
    if(caminho==='/portal-status'){
      if(request.method!=='GET')return retorno({erro:'Método não permitido.'},405);
      if(await coletorLigado(env)){
        try{return await consultaRapida(new URL(request.url),env,retorno);}
        catch(e){console.warn('Consulta rápida indisponível:',String(e?.message||'ERRO').slice(0,40));}
      }
      return consultarColetorPublico(request,env,retorno);
    }
    if (request.method !== 'POST') return retorno({ erro: 'Método não permitido.' }, 405);
    if (caminho === '/portal-evento') return registrarEvento(request, env, retorno, ctx);

    const upstream = String(env.APPS_SCRIPT_URL || '').trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(upstream)) {
      return retorno({ erro: 'Configure a variável APPS_SCRIPT_URL com o /exec da API administrativa.' }, 503);
    }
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

    if (dados.action === 'consultarBackup' && env.FIREBASE_SERVICE_ACCOUNT) return atenderBackup(dados, env, origem);
    if (dados.action === 'consultarParaDerivar' && await independente(env)) return atenderDerivar(dados, env, origem);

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

    // Sem Apps Script, nada segue para o Google: a planilha está parada e responderia dado velho.
    if (await independente(env)) {
      let erro = 'Não foi possível concluir agora. Tente novamente em instantes.';
      if (consultaGerente) {
        const m = String(dados.payload?.matriculaGerente ?? '').trim();
        const achados = lerLinhas((await banco(env, 'base/config/gerentes')).valor).filter(r => r[0] === m);
        erro = achados.length !== 1 || achados[0][3] !== 'ATIVO' ? 'Matrícula não cadastrada ou desativada para acesso.'
          : 'Não há dados deste mês no portal. Escolha um mês mais recente.';
      }
      return retorno({ tipo: 'MART_VENDEDORES_API', requestId: dados.requestId, ok: false, erro });
    }

    const campos = new URLSearchParams({
      action: dados.action,
      firebaseIdToken: dados.firebaseIdToken,
      requestId: dados.requestId,
      parentOrigin: ORIGEM_PERMITIDA,
      transport: 'proxy',
      payload: JSON.stringify(dados.payload || {})
    });

    try {
      const json = await receberJsonGoogle(upstream, campos);
      if (json.tipo !== 'MART_VENDEDORES_API' || json.requestId !== dados.requestId || typeof json.ok !== 'boolean') {
        return retorno({ erro: 'Resposta inesperada da API. Confira a versão publicada do Code.gs.' }, 502);
      }
      return retorno(json);
    } catch (erro) {
      const motivo = String(erro && erro.message || 'DESCONHECIDO');
      if (motivo.startsWith('RESPOSTA_NAO_JSON_') ||
          motivo === 'FALHA_POST_GOOGLE' || motivo === 'FALHA_GET_REDIRECIONAMENTO' ||
          motivo === 'REDIRECT_INVALIDO') {
        return retorno({ erro: 'Diagnóstico: ' + motivo }, 502);
      }
      if (motivo.startsWith('HTTP_APPS_SCRIPT_')) {
        const status = motivo.slice('HTTP_APPS_SCRIPT_'.length);
        return retorno({ erro: `O Google devolveu HTTP ${status}. Confira a implantação do Apps Script e os registros de execução.` }, 502);
      }
      return retorno({ erro: 'Não foi possível obter a resposta JSON do Apps Script. Confira o Code.gs publicado e as execuções.' }, 502);
    }
  }
};

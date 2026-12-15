/* Regras públicas puras; nenhuma matrícula é transmitida por este módulo. */
const PortalPreferencias = (()=>{
  const DIA=86400000,BASE=new Date('2026-01-01T00:00').getTime();
  const hm=t=>{const m=/^(\d{1,2}):([0-5]\d)$/.exec(String(t||'').trim());return m&&Number(m[1])<=23?Number(m[1])*60+Number(m[2]):null;};
  // Configuração do rodízio: null quando ausente ou inválida (vale a regra antiga: o destaque mais recente).
  function configuracao(r){
    if(!r||typeof r!=='object')return null;
    const base={embaralhar:r.embaralhar===true,ordem:Array.isArray(r.ordem)?r.ordem.map(String):[]};
    if(r.modo==='intervalo'){
      const horas=Number(r.horas);if(!(horas>=1&&horas<=168))return null;
      const ancora=Number.isInteger(r.ancora)&&r.ancora>=0&&r.ancora<1440?r.ancora:0;
      return {...base,modo:'intervalo',horas:Math.floor(horas),ancora};
    }
    if(r.modo==='horarios'){
      const m=[...new Set((Array.isArray(r.horarios)?r.horarios:[]).map(hm).filter(x=>x!==null))].sort((a,b)=>a-b);
      if(!m.length||m.length>12)return null;
      return {...base,modo:'horarios',minutos:m,horarios:m.map(x=>String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0'))};
    }
    return null;
  }
  function candidatos(ativas,agora){
    return [...ativas].filter(o=>o.destaqueDia===true&&agora>=new Date(o.destaqueInicio||o.dataInicio)&&agora<=new Date(o.destaqueFim||o.dataFim));
  }
  function ordenar(lista,ordem){
    const pos=new Map((ordem||[]).map((id,i)=>[String(id),i]));
    return [...lista].sort((a,b)=>{
      const pa=pos.has(String(a.id))?pos.get(String(a.id)):1e9,pb=pos.has(String(b.id))?pos.get(String(b.id)):1e9;
      if(pa!==pb)return pa-pb;
      return String(a.destaqueInicio||a.dataInicio||'').localeCompare(String(b.destaqueInicio||b.dataInicio||''))||String(a.id).localeCompare(String(b.id));
    });
  }
  function inicioDoPeriodo(cfg,n){
    if(cfg.modo==='intervalo')return BASE+cfg.ancora*60000+n*cfg.horas*3600000;
    const k=cfg.minutos.length,d=Math.floor(n/k),i=n-d*k;
    return BASE+d*DIA+cfg.minutos[i]*60000;
  }
  // Período (número inteiro crescente) em que o relógio está.
  function periodo(cfg,t){
    if(cfg.modo==='intervalo')return Math.floor((t-BASE-cfg.ancora*60000)/(cfg.horas*3600000));
    const k=cfg.minutos.length,d=Math.floor((t-BASE)/DIA),min=Math.floor((t-BASE-d*DIA)/60000);
    let i=-1;cfg.minutos.forEach((m,j)=>{if(m<=min)i=j;});
    return d*k+i;
  }
  function semente(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
  // Ordem embaralhada de cada ciclo: todos passam uma vez antes de qualquer repetir.
  // Com 3 ou mais, o primeiro do novo ciclo nunca é o último do anterior.
  function permutacao(N,ciclo){
    const p=[...Array(N).keys()],r=semente(ciclo*2654435761+N*97+12345);
    for(let i=N-1;i>0;i--){const j=Math.floor(r()*(i+1));[p[i],p[j]]=[p[j],p[i]];}
    if(N>=3&&ciclo>0){
      const q=[...Array(N).keys()],s=semente((ciclo-1)*2654435761+N*97+12345);
      for(let i=N-1;i>0;i--){const j=Math.floor(s()*(i+1));[q[i],q[j]]=[q[j],q[i]];}
      if(p[0]===q[N-1])[p[0],p[1]]=[p[1],p[0]];
    }
    return p;
  }
  function escolher(lista,cfg,n){
    const N=lista.length,pos=((n%N)+N)%N,ciclo=Math.floor(n/N);
    return lista[cfg.embaralhar&&N>=3?permutacao(N,ciclo)[pos]:pos];
  }
  function destaque(ativas,agora,rodizio){
    const cand=candidatos(ativas,agora);
    if(cand.length<2)return cand[0]||null;
    const cfg=configuracao(rodizio);
    if(!cfg)return cand.sort((a,b)=>String(b.destaqueInicio||b.dataInicio||'').localeCompare(String(a.destaqueInicio||a.dataInicio||'')))[0];
    return escolher(ordenar(cand,cfg.ordem),cfg,periodo(cfg,agora.getTime()));
  }
  // Linha do tempo: quem fica em destaque, e quando muda, nos próximos dias.
  function proximos(ofertas,agora,rodizio,dias=7,ativa=(typeof isOfertaAtiva==='function'?isOfertaAtiva:null)){
    const cfg=configuracao(rodizio),ini=agora.getTime(),fim=ini+dias*DIA,t=new Set([ini]);
    if(cfg){let n=periodo(cfg,ini)+1;for(let c=0;c<500;c++,n++){const x=inicioDoPeriodo(cfg,n);if(x>fim)break;t.add(x);}}
    for(const o of ofertas)for(const c of ['dataInicio','dataFim','destaqueInicio','destaqueFim']){
      const x=o[c]?new Date(o[c]).getTime():NaN;if(x>ini&&x<=fim)t.add(c.endsWith('Fim')?x+1000:x);
    }
    const saida=[];let ultimo;
    for(const x of [...t].sort((a,b)=>a-b)){
      const d=new Date(x),vivas=ofertas.filter(o=>o.oculta!==true&&o.rascunho!==true&&(ativa?ativa(o,d):true));
      const o=destaque(vivas,d,rodizio),id=o?String(o.id):'';
      if(id!==ultimo){saida.push({em:d,oferta:o||null});ultimo=id;}
    }
    return saida;
  }
  function inicial(ativas,lider,atual,manual,agora,aleatorio=Math.random,rodizio){
    const existente=ativas.find(o=>String(o.id)===String(atual?.id));
    if(manual&&existente)return existente;
    return destaque(ativas,agora,rodizio)||ativas.find(o=>String(o.id)===String(lider))||existente||ativas[Math.floor(aleatorio()*ativas.length)]||null;
  }
  function dia(data=new Date()){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(data);}
  function deveAvisar(storage,chave,hoje){try{if(storage.getItem(chave)===hoje)return false;storage.setItem(chave,hoje);}catch(_){}return true;}
  return {destaque,inicial,dia,deveAvisar,configuracao,candidatos,ordenar,proximos,periodo};
})();
if(typeof module!=='undefined')module.exports=PortalPreferencias;

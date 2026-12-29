const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
// Garante que todo domínio externo usado pelo site está liberado na política de segurança das páginas.
test('a política de segurança de conteúdo cobre os domínios externos usados',()=>{
  const arquivos=[...['index.html','admin.html','gerentes.html'],...['model','presenter','view','shared'].flatMap(d=>fs.readdirSync(d).map(f=>d+'/'+f))];
  const usados=new Set();
  for(const a of arquivos){const t=fs.readFileSync(a,'utf8');
    for(const m of t.matchAll(/<(?:script[^>]+src|link[^>]+href)="(https:\/\/[^"\/]+)/g))usados.add(m[1]);
    for(const m of t.matchAll(/(?:createElement\('script'\)[\s\S]{0,200}?src\s*=\s*|@import\s+url\()['"]?(https:\/\/[^'"\/)]+)/g))usados.add(m[1]);
    for(const m of t.matchAll(/https:\/\/(fonts\.googleapis\.com|cdn\.sheetjs\.com)/g))usados.add('https://'+m[1]);}
  for(const pagina of ['index.html','admin.html','gerentes.html']){
    const csp=fs.readFileSync(pagina,'utf8').match(/Content-Security-Policy" content="([^"]*)"/)[1];
    const diretivas=Object.fromEntries(csp.split(';').map(x=>x.trim().split(/\s+/)).map(([k,...v])=>[k,v]));
    for(const dominio of usados){
      const emScript=(diretivas['script-src']||[]).includes(dominio),emStyle=(diretivas['style-src']||[]).includes(dominio);
      assert.ok(emScript||emStyle,pagina+': '+dominio+' não está liberado');
    }
    assert.ok(diretivas['font-src'].includes('https://fonts.gstatic.com'),'fontes do Google');
    assert.ok(diretivas['style-src'].includes('https://fonts.googleapis.com'));
    assert.ok(diretivas['script-src'].includes('https://cdn.sheetjs.com'));
    // Sem WebSocket (rede da empresa), o Firebase troca para long polling, que injeta scripts de *.firebaseio.com.
    assert.ok(diretivas['script-src'].includes('https://*.firebaseio.com'),'long polling do Firebase');
  }
});

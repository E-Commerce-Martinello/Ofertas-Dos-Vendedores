const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function carregar(armazenado){
  let forcou=0;
  const firebase={apps:[],initializeApp(){this.apps.push({options:{projectId:'p'}});},app:()=>({options:{projectId:'p'}}),
    database:Object.assign(()=>({ref:()=>({})}),{INTERNAL:{forceLongPolling(){forcou++;}}})};
  const c=vm.createContext({firebase,window:{localStorage:{getItem:k=>armazenado&&k==='firebase:previous_websocket_failure'?'1':null},sessionStorage:{getItem:()=>null}},
    CONFIG:{environment:'OFICIAL',portalRole:'PRINCIPAL',firebaseConfig:{apiKey:'a',authDomain:'d',projectId:'p',appId:'i',messagingSenderId:'m',databaseURL:'https://x'}}});
  vm.runInContext(fs.readFileSync('model/firebase-config.js','utf8'),c);
  return forcou;
}
test('depois de uma falha de WebSocket, vai direto para o modo alternativo',()=>{assert.equal(carregar(true),1);});
test('sem falha anterior, o Firebase decide sozinho',()=>{assert.equal(carregar(false),0);});
test('páginas usam o Firebase 10.x e têm ícone de aba',()=>{
  for(const h of ['index.html','admin.html']){const t=fs.readFileSync(h,'utf8');
    assert.ok(!t.includes('firebasejs/9.'),h);assert.equal((t.match(/firebasejs\/10\.14\.1\//g)||[]).length,3);}
  for(const h of ['index.html','admin.html','gerentes.html'])assert.match(fs.readFileSync(h,'utf8'),/rel="icon"/);
});

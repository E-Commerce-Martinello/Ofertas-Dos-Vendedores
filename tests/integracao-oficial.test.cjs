/* Regressões de compatibilidade com o ambiente oficial v1.6.18 enviado pelo responsável.
   Somente arquivos locais e simulações: NUNCA acessa produção. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const get=p=>JSON.parse(read(p));

test('regras oficiais: sincronização e status privados, sem nó legado',()=>{
  const r=get('infrastructure/firebase/database.rules.OFICIAL.json').rules;
  assert.equal(r['.read'],false);assert.equal(r['.write'],false);
  assert.equal(r.ofertasMartinello['.read'],true);
  assert.equal(r.gestaoVendedores,undefined,'nó legado removido');
  assert.equal(r.statusVendedor['.read'],false);
  assert.equal(r.adminUids.$uid['.validate'],'newData.val() === true');
  assert.equal(r.aparenciaPortal['.read'],true);
  assert.ok(r.rascunhosOfertas['.write'].includes('email_verified'));
  assert.equal(r.adminSync['.read'],r.cadastroAdmin['.read']);
  assert.equal(r.adminSync['.write'],false);
  assert.ok(!Object.keys(r).some(k=>k.endsWith('_TESTE')));
});

test('Worker não fala com o Google Apps Script e recusa sem login',async()=>{
  const {default:worker}=await import(pathToFileURL(path.join(root,'infrastructure/cloudflare/worker.mjs')).href);
  const original=globalThis.fetch;
  const origin='https://e-commerce-martinello.github.io';
  const env={APPS_SCRIPT_URL:'https://script.google.com/macros/s/TEST_APPS_SCRIPT/exec'};
  const request=(action,token='x'.repeat(250))=>new Request('https://worker-exemplo.workers.dev/',{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({action,firebaseIdToken:token,requestId:'req_teste1234',payload:{}})
  });
  try{
    let calls=0;globalThis.fetch=async()=>{calls++;return new Response('{}');};
    assert.equal((await worker.fetch(request('salvarVendedor',''),env)).status,401);
    const sem=await (await worker.fetch(request('listarVendedores'),env)).json();
    assert.equal(sem.ok,false);
    const gerente=await (await worker.fetch(request('consultarPainelGerente',''),env)).json();
    assert.equal(gerente.ok,false);
    assert.equal(calls,0,'nenhuma chamada de rede: não existe mais outro servidor');
  }finally{globalThis.fetch=original;}
});

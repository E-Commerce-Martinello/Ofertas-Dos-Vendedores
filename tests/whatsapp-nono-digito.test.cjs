const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const Telefones=require('../shared/telefones.js');
const ctx={Telefones};vm.createContext(ctx);
const codigo=fs.readFileSync('model/whatsapp.js','utf8').split('const WhatsAppPresenter')[0];
vm.runInContext(codigo+';this.M=GrupoWhatsAppModel;',ctx);
test('completa o nono dígito somente em celular com DDI 55',()=>{
  assert.equal(ctx.M.telefone('+556581234567'),'65981234567');
  assert.equal(ctx.M.telefone('+556591234567'),'65991234567');
  assert.equal(ctx.M.telefone('+5565991234567'),'65991234567');
  assert.equal(ctx.M.telefone('+556532345678'),'');
  assert.equal(ctx.M.telefone('6581234567'),'');
});

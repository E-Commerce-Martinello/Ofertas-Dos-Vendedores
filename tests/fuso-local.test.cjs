const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const F=new Function(fs.readFileSync(path.join(__dirname,'..','model/horario.js'),'utf8')+';return FusoLocal;')();
const em=z=>{const f=Object.create(F);f.zona=()=>z;return f;};
test('Mato Grosso: o que se digita vira Brasília (+1h) e volta igual',()=>{
  const mt=em('America/Cuiaba');
  assert.equal(mt.paraBrasilia('2026-12-15T09:00'),'2026-12-15T10:00');
  assert.equal(mt.deBrasilia('2026-12-15T10:00'),'2026-12-15T09:00');
  assert.equal(mt.deBrasilia(mt.paraBrasilia('2026-12-15T13:37')),'2026-12-15T13:37');
});
test('vira o dia e o mês corretamente',()=>{
  const mt=em('America/Cuiaba');
  assert.equal(mt.paraBrasilia('2026-12-31T23:30'),'2027-01-01T00:30');
  assert.equal(mt.deBrasilia('2027-01-01T00:30'),'2026-12-31T23:30');
});
test('mesmo fuso de Brasília não altera nada, e vazio continua vazio',()=>{
  const sp=em('America/Sao_Paulo');
  assert.equal(sp.paraBrasilia('2026-12-15T09:00'),'2026-12-15T09:00');
  assert.equal(em('America/Cuiaba').paraBrasilia(''),'');assert.equal(em('America/Cuiaba').deBrasilia(undefined),'');
});
test('outros fusos e horários fixos do rodízio',()=>{
  assert.equal(em('America/Manaus').paraBrasilia('2026-12-15T08:00'),'2026-12-15T09:00');
  assert.equal(em('America/Rio_Branco').paraBrasilia('2026-12-15T08:00'),'2026-12-15T10:00');
  const mt=em('America/Cuiaba');
  assert.equal(mt.horaParaBrasilia('08:00'),'09:00');assert.equal(mt.horaDeBrasilia('09:00'),'08:00');assert.equal(mt.horaParaBrasilia('23:30'),'00:30');
});
test('rótulo amigável',()=>{assert.equal(em('America/Cuiaba').rotulo('America/Cuiaba'),'Mato Grosso');assert.equal(F.rotulo('America/Tegucigalpa'),'Tegucigalpa');});

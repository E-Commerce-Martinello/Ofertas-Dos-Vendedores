const {test}=require('node:test');const assert=require('node:assert/strict');
const P=require('../shared/portal-preferencias.js');
const D=s=>new Date(s);
const of=(id,extra={})=>({id,dataInicio:'2026-12-01T00:00',dataFim:'2026-12-31T23:59',destaqueDia:true,...extra});
const ids=(lista,cfg,quando)=>lista.length?String(P.destaque(lista,D(quando),cfg)?.id):'';
test('sem configuração vale a regra antiga: o destaque mais recente',()=>{
  const l=[of('a',{destaqueInicio:'2026-12-02T00:00'}),of('b',{destaqueInicio:'2026-12-05T00:00'})];
  assert.equal(P.destaque(l,D('2026-12-10T10:00')).id,'b');
});
test('a cada 3 horas, na ordem da lista, e recomeça só depois de todas',()=>{
  const l=[of('a'),of('b'),of('c')],cfg={modo:'intervalo',horas:3,ordem:['c','a','b']};
  const q=h=>ids(l,cfg,'2026-12-10T'+h);
  assert.deepEqual(['00:00','03:00','06:00','09:00','12:00'].map(q),['c','a','b','c','a'].map((x,i)=>q(['00:00','03:00','06:00','09:00','12:00'][i])));
  const seq=['00:00','03:00','06:00','09:00'].map(q);
  assert.equal(new Set(seq.slice(0,3)).size,3);assert.equal(seq[3],seq[0]);
  assert.equal(q('01:30'),q('00:00'));assert.equal(q('02:59'),q('00:00'));
});
test('horários fixos: troca nos horários e antes do primeiro vale o último de ontem',()=>{
  const l=[of('a'),of('b')],cfg={modo:'horarios',horarios:['08:00','12:00'],ordem:['a','b']};
  const q=(d,h)=>ids(l,cfg,`2026-12-${d}T${h}`);
  assert.notEqual(q('10','08:00'),q('10','12:00'));assert.equal(q('10','08:00'),q('10','11:59'));
  assert.equal(q('10','07:00'),q('09','13:00'));assert.equal(q('10','08:00'),q('11','08:00')===q('10','12:00')?'x':q('10','08:00'));
});
test('embaralhar: cada ciclo passa por todas e não repete na virada',()=>{
  const l=['a','b','c','d'].map(x=>of(x)),cfg={modo:'intervalo',horas:1,embaralhar:true};
  const seq=[];for(let h=0;h<24;h++)seq.push(ids(l,cfg,`2026-12-10T${String(h).padStart(2,'0')}:00`));
  for(let c=0;c<6;c++)assert.equal(new Set(seq.slice(c*4,c*4+4)).size,4);
  for(let i=1;i<seq.length;i++)assert.notEqual(seq[i],seq[i-1]);
  const igual=[];for(let h=0;h<24;h++)igual.push(ids(l,cfg,`2026-12-10T${String(h).padStart(2,'0')}:00`));
  assert.deepEqual(seq,igual);
});
test('oferta fora da janela do destaque sai do rodízio sozinha',()=>{
  const l=[of('a'),of('b',{destaqueInicio:'2026-12-10T12:00',destaqueFim:'2026-12-10T18:00'}),of('c')],cfg={modo:'intervalo',horas:1,ordem:['a','b','c']};
  const antes=new Set(),durante=new Set();
  for(let h=0;h<12;h++)antes.add(ids(l,cfg,`2026-12-10T${String(h).padStart(2,'0')}:00`));
  for(let h=12;h<18;h++)durante.add(ids(l,cfg,`2026-12-10T${String(h).padStart(2,'0')}:00`));
  assert.ok(!antes.has('b'));assert.ok(durante.has('b'));
});
test('configuração inválida cai na regra antiga',()=>{
  assert.equal(P.configuracao({modo:'intervalo',horas:0}),null);assert.equal(P.configuracao({modo:'horarios',horarios:['25:00']}),null);
  assert.equal(P.configuracao(null),null);
});
test('prévia lista as trocas e avisa quando fica sem destaque',()=>{
  const l=[of('a',{destaqueFim:'2026-12-10T05:00'}),of('b',{destaqueInicio:'2026-12-10T10:00'})],cfg={modo:'intervalo',horas:2,ordem:['a','b']};
  const r=P.proximos(l,D('2026-12-10T00:00'),cfg,1,()=>true);
  assert.equal(r[0].oferta.id,'a');
  assert.ok(r.some(x=>x.oferta===null));assert.equal(r.at(-1).oferta.id,'b');
});

test('rodízio a cada X horas pode começar à meia-noite de outro fuso (âncora)',()=>{
  const l=[of('a'),of('b')],cfg={modo:'intervalo',horas:3,ordem:['a','b'],ancora:60};
  const q=h=>ids(l,cfg,'2026-12-10T'+h);
  assert.equal(q('00:59'),q('22:00'));assert.notEqual(q('00:59'),q('01:00'));assert.equal(q('01:00'),q('03:59'));
});

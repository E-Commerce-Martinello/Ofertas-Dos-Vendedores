// Atualiza o ?v= de cada script/estilo local nas páginas com o hash do conteúdo do arquivo,
// e o identificador de build (meta martinello-build) com o hash de todos eles.
// Uso: node scripts/versionar.cjs        (reescreve as páginas)
//      node scripts/versionar.cjs --conferir   (só confere; sai com erro se algo estiver defasado)
const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
const raiz=path.join(__dirname,'..'),paginas=['index.html','admin.html','gerentes.html'];
const hash=b=>crypto.createHash('sha1').update(b).digest('hex').slice(0,8);
const conferir=process.argv.includes('--conferir');
const defasados=[];
for(const pagina of paginas){
  let html=fs.readFileSync(path.join(raiz,pagina),'utf8');
  const hashes=[];
  html=html.replace(/((?:src|href)=")([^"?#]+\.(?:js|css))(?:\?v=[^"]*)?(")/g,(todo,a,arq,c)=>{
    if(/^(?:https?:)?\/\//i.test(arq))return todo;
    const h=hash(fs.readFileSync(path.join(raiz,arq)));hashes.push(h);
    return `${a}${arq}?v=${h}${c}`;
  });
  html=html.replace(/(<meta name="martinello-build" content=")[^"]*(")/,`$1${hash(hashes.join(''))}$2`);
  const atual=fs.readFileSync(path.join(raiz,pagina),'utf8');
  if(html!==atual){defasados.push(pagina);if(!conferir)fs.writeFileSync(path.join(raiz,pagina),html);}
}
if(conferir&&defasados.length){console.error('Versões defasadas em: '+defasados.join(', ')+'. Rode: node scripts/versionar.cjs');process.exit(1);}
console.log(defasados.length?'Atualizado: '+defasados.join(', '):'Nada a atualizar.');

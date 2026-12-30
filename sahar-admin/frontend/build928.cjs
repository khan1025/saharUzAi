const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Cashier928.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--cashier928-->'
const bundle=mark+'<style>'+read('cashier928.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('"Kassa nazorati"].map','"Kassa nazorati","Kassalar markazi"].map')
rep('h===9&&e.default.createElement(Guard924.Guard','h===10&&e.default.createElement(Guard924.Guard,{React:e.default,title:"Kassalar markazi"},e.default.createElement(Cashier925.Monitor,{React:e.default,team:t,sites:ca})),h===9&&e.default.createElement(Guard924.Guard')
rep('window.lookup926=code=>','window.monitor928=date=>api("/api/v1/pos/shifts?day="+encodeURIComponent(date));window.lookup926=code=>')
rep('ops:[{ref:z.ref,at927:', 'ops:[{refund928:z.kind==="Qaytarish"&&!Cashier925.demo?crypto.randomUUID():null,ref:z.ref,at927:')
}
fs.writeFileSync(path,s)

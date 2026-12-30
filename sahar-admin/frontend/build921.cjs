const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Analytic921.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--analytic921-->'
const bundle=mark+'<style>'+read('analytics.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('b:L,rows:N,local80,today80})','b:L,rows:N,local80,today80,history921,days921,start921})')
rep('rows:ta,local80:i,today80:Ne(Date.now())','rows:ta,local80:i,today80:Ne(Date.now()),history921:J,days921:H,start921:A')
rep('i===2&&e.default.createElement("article",{className:"card"},e.default.createElement("div",{className:"tools21"}','i===2&&e.default.createElement(Analytic921.Panel,{React:e.default,products:X,data:v,days:days921,branch:L,history:history921,period:n,site:o,localData:()=>{const history=local80.receipts.map(row=>({...row,d:u8(row.date)})).concat(local80.ops.filter(row=>row.kind==="Qaytarish"&&!row.online).map(gb)).filter(row=>L<0||row.b===L),rows=history.filter(row=>row.d>=start921&&row.d<start921+days921),s=To(rows,[]);return{history,count:rows.length,data:Array.from({length:days921},(_,d)=>To(rows.filter(row=>row.d===start921+d),[])),products:X.map((p,k)=>({...p,u:s.units[k],v:s.revenue[k],profit:s.revenue[k]-s.pc[k]}))}}}),i===2&&e.default.createElement("article",{className:"card"},e.default.createElement("div",{className:"tools21"}')
}
fs.writeFileSync(path,s)

const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Crm919.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--crm919-->'
const bundle=mark+'<style>'+read('crm.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('u===3&&e.default.createElement(CRM82.Panel,{React:e.default,w:t,today:Ta()})','u===3&&e.default.createElement(Crm919.Panel,{React:e.default,w:t,today:Ta(),open:id=>G(5,id),code:Fi,save:i,goods:qa})')
const start=s.indexOf('let Q=s.map(()=>[]);return r.forEach(sa=>{if(sa.sale)')
const end=s.indexOf('s.map((sa,Y)=>{let ua=Q[Y]',start)
if(start<0||end<start||end-start>450)throw Error('crm history')
rep(s.slice(start,end),'let Q=Crm919.analyze(s,t.receipts||[],t.ops||[],Ta(1-d),Ta()).rows.map(row=>row.history);return ')
rep(',[o,d]),H=B[v],A=B.filter',',[o,d,t.ops,t.receipts]),H=B[v],A=B.filter')
rep('CRM analitika · 8.2','CRM analitika')
const first=s.indexOf('function analyze(members,receipts,ops,from,to){')
const last=s.indexOf('function Panel({React,w,today})',first)
if(first<0||last<first||last-first>1900)throw Error('legacy')
rep(s.slice(first,last),'function analyze(...args){return root.Crm919.analyze(...args)}\n')
}
fs.writeFileSync(path,s)

const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Cashier930.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const marker='<!--cashier930-->'
const styles=[925,926,928,929].map(n=>read('cashier'+n+'.css')).join('\n')
const block=marker+'<style>'+styles+'</style><script>'+code+'</script>'+marker
if(!s.includes(marker)){
 for(const n of [925,926,928,929]){
  const tag='<!--cashier'+n+'-->',parts=s.split(tag)
  if(parts.length!==3)throw Error(tag)
  s=parts[0]+parts[2]
 }
 rep('<body><div id=root>',block+'<body><div id=root>')
 const i=s.lastIndexOf('const eq=(a,b)=>{const norm='),j=s.indexOf('for(const k of new Set',i)
 if(i<0||j<i)throw Error('merge')
 s=s.slice(0,i)+'const eq=same930;'+s.slice(j)
 rep('JSON.stringify(m.result)!==JSON.stringify(data)','!same930(m.result,data)')
 rep('JSON.stringify(m.result)!==JSON.stringify(local)','!same930(m.result,local)')
 rep('JSON.stringify(normalized924(local[k]))===JSON.stringify(normalized924(remote[k]))','same930(local[k],remote[k])')
 rep('function restore(data){','function restore(data){checkRestore930(data);')
 rep('if(!p.backed||!confirm(', 'checkRestore930(p.remote);if(!p.backed||!confirm(')
 rep('function normalized924(value){','/*safety930*/\n/*safety930*/\nfunction normalized924(value){')
 rep("async function api(path,method='GET',body){const r=", "async function api(path,method='GET',body){const owner=token;const r=")
 rep('if(r.status===401&&token)reset924();','if(owner!==token)throw Error("Sessiya o‘zgardi.");if(r.status===401&&token)reset924();')
}else{
 const parts=s.split(marker)
 if(parts.length!==3)throw Error('markers')
 s=parts[0]+block+parts[2]
}
const tag='/*safety930*/',parts=s.split(tag)
if(parts.length!==3)throw Error('guard')
s=parts[0]+tag+'\n'+read('safety930.js')+tag+parts[2]
if(s.split('window.Cashier925=').length!==2)throw Error('duplicate POS')
fs.writeFileSync(path,s)

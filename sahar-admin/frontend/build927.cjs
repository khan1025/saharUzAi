const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Close927.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--close927-->'
const bundle=mark+'<style>'+read('close927.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('"Kassirlar savdosi"].map','"Kassirlar savdosi","Kassa nazorati"].map')
rep('h===8&&e.default.createElement(Guard924.Guard','h===9&&e.default.createElement(Guard924.Guard,{React:e.default,title:"Kassa nazorati"},e.default.createElement(Close927.Daily,{React:e.default,team:t})),h===8&&e.default.createElement(Guard924.Guard')
rep('reason:$.reason.trim()},k({...t,shifts:R}', 'reason:$.reason.trim()},R[ma].z927=Close927.seal(R[ma],ma+1),k({...t,shifts:R}')
rep('ops:[{no:z.no,kind:z.kind','ops:[{ref:z.ref,at927:Date.now(),no:z.no,kind:z.kind')
rep('function Gd(){$&&(g(', 'function Gd(){$&&(window.checkout927=Date.now(),g(')
rep('txn:{q:sa,pay:L','txn:{checkout927:Date.now()-window.checkout927,q:sa,pay:L')
rep('let Rh={ref:It.id,name926:', 'let Rh={checkout927:Number.isSafeInteger(fa.checkout927)&&fa.checkout927>0?fa.checkout927:null,ref:It.id,name926:')
const embed=x=>JSON.stringify(x).slice(1,-1)
rep(embed('ul(null),Ze({q:{}}),d("")'),embed(`if(window.pending)return;const why=prompt("Savatni tozalash sababi");if(!why?.trim())return;window.pending=true;const done=ev=>{if(ev.source!==parent||!ev.data?.clear927)return;removeEventListener("message",done);window.pending=false;if(ev.data.error)return alert(ev.data.error);ul(null);Ze({q:{}});d("")};addEventListener("message",done);parent.postMessage({txn:{clear927:why.trim().slice(0,200),total:$}},"*")`))
rep('ra.source.postMessage({completed:!0,error:mt,context:Eo}', 'ra.source.postMessage({clear927:!!fa.clear927,completed:!fa.clear927,error:mt,context:Eo}')
rep('let wa,xt;try{[wa,xt]=a2(i,Ia,fa.q)}',`if(fa.clear927){
 if(typeof fa.clear927!=="string"||!fa.clear927.trim()||!Number.isSafeInteger(fa.total)||fa.total<=0)return Za("Savatni tekshiring.");
 const note={time:Date.now(),why:fa.clear927.trim().slice(0,200),amount:fa.total,login:Cashier925.login()};
 const shifts=i.team.shifts.map(s=>s===ee?{...s,clears927:[note,...s.clears927||[]]}:s);
 return Za(Kt(l2({...i.team,shifts},Ae.name+" · Savat tozalandi",ee.id),"Savat tozalandi")?"":"Saqlanmadi. Sahifani yangilang.")
}let wa,xt;try{[wa,xt]=a2(i,Ia,fa.q)}`)
}
fs.writeFileSync(path,s)

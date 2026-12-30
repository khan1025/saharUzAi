const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Cashier926.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--cashier926-->'
const bundle=mark+'<style>'+read('cashier926.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('window.logoutForCashier925=reset924;', 'window.lookup926=code=>api("/api/v1/pos/sales?code="+encodeURIComponent(code));window.logoutForCashier925=reset924;')
rep('h===2&&!Cashier925.demo&&e.default.createElement(Cashier925.Fields','h===2&&e.default.createElement(Cashier925.Counter,{React:e.default,edit:I,update:M}),h===2&&!Cashier925.demo&&e.default.createElement(Cashier925.Fields')
rep('employee:ee.id,cashier:Ae.name,position925:', 'uuid926:Cashier925.demo?null:crypto.randomUUID(),start926:ee.start,employee:ee.id,cashier:Ae.name,position925:')
rep('let Rh={ref:It.id,login925:', 'let Rh={ref:It.id,name926:It.cashier,position925:It.position925,uuid926:It.uuid926,login925:')
rep('g(mt=>[It,...mt]),Za("",','Cashier925.sync(),g(mt=>[It,...mt]),Za("",')
rep('shift:It.shift,ref:It.id}}','shift:It.shift,ref:It.id+(It.uuid926?" · "+It.uuid926.slice(0,8):"")}}')
}
fs.writeFileSync(path,s)

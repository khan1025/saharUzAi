const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Cashier929.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--cashier929-->'
const bundle=mark+'<style>'+read('cashier929.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('"Kassalar markazi"].map','"Kassalar markazi","Kassa xavfsizligi"].map')
rep('h===10&&e.default.createElement(Guard924.Guard','h===11&&e.default.createElement(Guard924.Guard,{React:e.default,title:"Kassa xavfsizligi"},e.default.createElement(Cashier925.Security,{React:e.default})),h===10&&e.default.createElement(Guard924.Guard')
rep('xe(A)&&e.default.createElement(f8,{team:c,id:C','(A.kind!=="Qaytarish"||Cashier925.demo)&&xe(A)&&e.default.createElement(f8,{team:c,id:C')
rep('disabled:!!xe(A)&&!C,onClick:be','disabled:(A.kind!=="Qaytarish"||Cashier925.demo)&&!!xe(A)&&!C,onClick:be')
rep('window.monitor928=date=>','window.manager929=body=>api("/api/v1/users","POST",body);window.control929=body=>body?api("/api/v1/pos/control/limit","POST",body):api("/api/v1/pos/control");window.monitor928=date=>')
rep('function be(){let z=A;if(!z)return;if(xe(z))','async function be(){let z=A;if(!z)return;if(z.kind==="Qaytarish"&&!Cashier925.demo){const ok=await Cashier925.approve(z,Q,U);if(!ok)return;z={...z,approvedBy:ok.approver,approval929:ok.id}}else if(xe(z))')
rep('refund928:z.kind==="Qaytarish"&&!Cashier925.demo?crypto.randomUUID():null','refund928:z.approval929||null')
rep('let U8=m8(fa.q),It=', 'if(!Cashier925.within(Pt.cut,Pt.gross))return Za("Chegirma kassir limitidan yuqori.");let U8=m8(fa.q),It=')
}
fs.writeFileSync(path,s)

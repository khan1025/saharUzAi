const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Staff923.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--staff923-->'
const bundle=mark+'<style>'+read('staff.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('"Sozlamalar","Jadval va KPI"].map','"Sozlamalar","Jadval va KPI","Davomat va maosh"].map')
rep('onClick:()=>w($)},j))),g&&e.default.createElement("div",{role:"alert",className:"werr"},g)','onClick:()=>w($)},j))),h===7&&e.default.createElement(Staff923.Panel,{React:e.default,team:t,sites:ca,commit:k}),g&&e.default.createElement("div",{role:"alert",className:"werr"},g)')
}
fs.writeFileSync(path,s)

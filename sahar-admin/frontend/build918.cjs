const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Stock918.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--stock918-->'
const bundle=mark+'<style>'+read('stock.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('t==="pricing"&&e.default.createElement("p",null,"Narxini','["products","pricing","barcode_sku"].includes(t)&&e.default.createElement(Stock918.Prices,{React:e.default,list:ta,edit:oa}),t==="pricing"&&e.default.createElement("p",null,"Narxini')
rep('h==="inventory"&&e.default.createElement(Inventory81.Panel','h==="inventory"&&e.default.createElement(Stock918.Panel,{React:e.default,w:a,goods:qa,branches:ca,today:Ta(),branch:Sa,choose:ka}),h==="inventory"&&e.default.createElement(Inventory81.Panel')
rep('async function synchronize(){if(!token',`window.readStock918=async()=>{
 if(location.protocol==='file:')throw Error('Solishtirish uchun panelni Spring Boot serveri orqali oching.')
 if(!token)throw Error('Avval Server tugmasi orqali tizimga kiring.')
 const data=await Promise.all(['branches','products','stock'].map(name=>api('/api/v1/'+name)))
 if(!data.every(Array.isArray))throw Error('Server javobi mos emas.')
 return data
};
async function synchronize(){if(!token`)
}
fs.writeFileSync(path,s)

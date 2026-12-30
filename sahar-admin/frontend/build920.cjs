const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Dispatch920.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--dispatch920-->'
const bundle=mark+'<style>'+read('dispatch.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('className:"desk"},e.default.createElement("div",{className:"ordbar"}','className:"desk"},s&&e.default.createElement(Dispatch920.Board,{React:e.default,records:a,fleet:i,branch:y,sites:ca,now:E,open:id=>{ta();C("Faol");J(id);requestAnimationFrame(()=>document.querySelector(".sheetO")?.scrollIntoView({block:"start"}))},update:n}),e.default.createElement("div",{className:"ordbar"}')
rep('!na&&k.stage<4&&e.default.createElement("div",{className:"row assign"}','!na&&k.stage<4&&e.default.createElement(Dispatch920.Geo,{React:e.default,order:k,save:V,key:k.i}),!na&&k.stage<4&&e.default.createElement("div",{className:"row assign"}')
rep('className:"wh firms fleet"},e.default.createElement','className:"wh firms fleet"},o===0&&!r&&e.default.createElement(Dispatch920.Team,{React:e.default,team:O,records:t,cap:a.cap}),e.default.createElement')
rep('if(!o&&r.phone&&!/^998','if(!o&&!r.active&&Cr(t,J)>0)return v("Avval faol buyurtmalarni boshqa kuryerga o‘tkazing.");if(!o&&r.phone&&!/^998')
rep('if(!B(y)||!B(h,1,20))','if(O.some(driver=>driver.load>+h))return v("Limit joriy yuklamadan kam. Avval topshiriqlarni taqsimlang.");if(!B(y)||!B(h,1,20))')
rep('let Aa=be.map(q=>hl[q.stage]);','function current920(){const saved=Ru();if(saved&&JSON.stringify(saved.records)===JSON.stringify(be)&&JSON.stringify(saved.fleet)===JSON.stringify(re))return true;ga("Buyurtmalar boshqa oynada o‘zgargan. Sahifani yangilang.");return false}let Aa=be.map(q=>hl[q.stage]);')
rep('function Ka(q,F){try{if((JSON.parse(localStorage.getItem("SaharCatalog30")','function Ka(q,F){if(!current920())return false;try{if((JSON.parse(localStorage.getItem("SaharCatalog30")')
rep('function Me(q,F,ra){if(be[q.i]','function Me(q,F,ra){if(!current920())return;if(F.runner&&(!re.team.some(person=>person.active&&person.name===F.runner)||Cr(be,F.runner)>=re.cap))return ga("Kuryer smenada emas yoki band.");if(be[q.i]')
rep('onAdd:q=>{nt(F=>F.concat(q))','onAdd:q=>{if(!current920())return false;nt(F=>F.concat(q))')
rep('let aa=a.length;o({...g,...$u','let aa=a.length;if(o({...g,...$u')
rep('runner:""}),ta(),J(aa),S(null)','runner:""})===false)return;ta(),J(aa),S(null)')
}
fs.writeFileSync(path,s)

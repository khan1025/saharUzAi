const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Guard924.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--guard924-->'
const bundle=mark+'<style>'+read('security.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('h===7&&e.default.createElement(Staff923.Panel,{React:e.default,team:t,sites:ca,commit:k})','h===7&&e.default.createElement(Guard924.Guard,{React:e.default},e.default.createElement(Staff923.Panel,{React:e.default,team:t,sites:ca,commit:k}))')
const start=s.indexOf('ka==="audit"&&e.default.createElement(e.default.Fragment,null,e.default.createElement("p",null,"Sinov davomida')
const end=s.indexOf('):e.default.createElement(e.default.Fragment,null',start)
if(start<0||end-start>450||end<start)throw Error('audit')
rep(s.slice(start,end),'ka==="audit"&&e.default.createElement(Guard924.Audit,{React:e.default,items:[...Ma,...M.map(q=>q.t+" · "+q.id+" · "+Ca(q.total)+" so‘m")]})')
}
const from=s.lastIndexOf("const panel=document.createElement('dialog');panel.style"),to=s.indexOf("window.readStock918=",from)
if(from<0||to<from)throw Error('panel')
s=s.slice(0,from)+"const panel=document.createElement('dialog');panel.style.cssText='padding:20px;border:1px solid #ddd;border-radius:20px;background:white;color:#222;z-index:99999';\n"+read('server924.js')+'\n'+s.slice(to)
if(!s.includes('window.admin924=')){
rep('if(!r.ok)throw Error(r.status===409?', 'if(r.status===401&&token)reset924();if(!r.ok)throw Error(r.status===409?')
const i=s.lastIndexOf("panel.addEventListener('click',async e=>"),j=s.indexOf("const b=document.createElement('button');b.textContent='Server'",i)
if(i<0||j<i)throw Error('handler')
s=s.slice(0,i)+`window.admin924=()=>role924==='ADMIN'&&Date.now()<until924;
render924()
setInterval(()=>{if(token)render924()},1000)
panel.addEventListener('click',async e=>{
 const a=e.target.dataset.a
 if(!a)return
 if(a==='close'){panel.close();return}
 if(busy){say('Oldingi so‘rov tugashini kuting.');return}
 busy=true
 try{await action924(a,e.target)}
 catch(err){revision=null;serverData=null;say(err.message)}
 finally{busy=false;render924()}
})
`+s.slice(j)
}
fs.writeFileSync(path,s)

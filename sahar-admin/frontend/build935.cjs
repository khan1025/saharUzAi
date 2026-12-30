require('./build934.cjs')
const fs=require('fs')
function launch(){
 const now=Date.now(),h=3600000
 const staff=['Bahodir Karimov','Madina Olimova','Aziz Rahimov'].map((name,i)=>({name,b:i===1?1:0}))
 let n=0
 const shifts=[[0,8,4,12,80000,0],[1,7,1,14,55000,-5000],[2,4,0,9,65000,0],[0,82,76,20,45000,10000],[1,245,240,13,50000,0]].map(([id,a,b,k,v,d],i)=>{
 const {name:worker,b:site}=staff[id],start=now-a*h,end=b?now-b*h:null
 const sales=Array.from({length:k},(_,j)=>({time:start+(j+1)*(a-b)*h/(k+1),ref:'S-'+(++n),total:v,cash:v,position925:'Kassir'}))
 const ops=i===0?[{kind:'Qaytarish',amount:40000,delta:-40000,ref:'S-1',why:'Sinov qaytarishi'}]:[]
 return {plan:i+1,goal:[800000,800000,600000,850000,600000][i],id,b:site,worker,start,end,sales,ops,demo:true,opening:100000,...end?{counted:100000+v*k+d-(ops.length?40000:0),diff:d,reason:d?'Sinov sanog‘i':''}:{}}
 }).sort((a,b)=>a.start-b.start)
 window.sample935={staff,shifts,now}
 window.addEventListener('load',()=>{
 let steps=0
 const timer=setInterval(()=>{
 const q=s=>document.querySelector(s)
 if(++steps>60)return clearInterval(timer)
 if(q('.report925')){clearInterval(timer);q('.report925').scrollIntoView();return}
 const tab=[...document.querySelectorAll('.firms>.tabs button')].find(x=>x.textContent==='Kassirlar savdosi')
 if(tab)tab.click()
 else if(!q('html[data-nav69=open]'))q('.hamb')?.click()
 else (q('.mini61 .collapse61')||q('.expandAll61[aria-pressed=false]')||q('[data-entry$="-pos_employees"]'))?.click()
 },150)
 })
}
const html=fs.readFileSync('../src/main/resources/static/index.html','utf8')
fs.writeFileSync('../Sahar-Kassirlar-9.3.7.html',html.replace('<body><div id=root>',()=>'<body><div id=root><script>('+launch.toString()+')()</script>'))
fs.writeFileSync('../Sahar-KPI-9.3.7.html',fs.readFileSync('../Sahar-Kassirlar-9.3.7.html','utf8').replace('window.sample935={staff,shifts,now}','window.kpi936=true;window.sample935={staff,shifts,now}'))
function watch(){
 const at=Date.now()
 const accounts=['Bahodir Karimov','Madina Olimova','Aziz Rahimov'].map((full_name,i)=>({full_name,employee_id:i,username:['bahodir','madina','aziz'][i],active:i===0,discount_limit:[10,5,8][i]}))
 const shifts=accounts.map((x,i)=>({actor:x.username,full_name:x.full_name,site_id:i%2,started:at-(i+2)*3600000,age_seconds:[7,85,200][i],checks:12+i,gross:620000+i*100000,...i===2?{ended:at-200000,difference:-5000}:{}}))
 const events=accounts.map((x,i)=>({id:i,actor:x.username,action:i===2?'Smena yopildi':'Smena ochildi',detail:'Sinov yozuvi',at_time:shifts[i].ended||shifts[i].started})).sort((a,b)=>b.at_time-a.at_time)
 window.watch937={accounts,shifts,events,at,warnings:0}
}
const start=launch.toString().replace("q('.report925')","q('.watch937')").replace("q('.report925')","q('.watch937')").replace('Kassirlar savdosi','Kassa xavfsizligi').replace('window.sample935={staff,shifts,now}','')
fs.writeFileSync('../Sahar-Nazorat-9.3.7.html',html.replace('<body><div id=root>',()=>'<body><div id=root><script>('+watch.toString()+')();('+start+')()</script>'))

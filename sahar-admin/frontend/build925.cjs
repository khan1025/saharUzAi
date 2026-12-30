const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path)
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
const code=require('esbuild').buildSync({entryPoints:['Cashier925.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const mark='<!--cashier925-->'
const bundle=mark+'<style>'+read('cashier925.css')+'</style><script>'+code+'</script>'+mark
if(s.includes(mark)){let parts=s.split(mark);if(parts.length!==3)throw Error('markers');s=parts[0]+bundle+parts[2]}
else{
rep('<body><div id=root>',bundle+'<body><div id=root>')
rep('window.admin924=()',`window.logoutForCashier925=reset924;window.addCashier925=body=>{if(!window.admin924())throw Error("Admin sessiyasi tugadi.");return api("/api/v1/users/cashier","POST",body)};
window.admin924=()`)
rep('"Davomat va maosh"].map','"Davomat va maosh","Kassirlar savdosi"].map')
rep('h===7&&e.default.createElement(Guard924.Guard','h===8&&e.default.createElement(Guard924.Guard,{React:e.default,title:"Kassirlar savdosi"},e.default.createElement(Cashier925.Report,{React:e.default,team:t,sites:ca})),h===7&&e.default.createElement(Guard924.Guard')
rep('onSubmit:Sa},h===0||h===4','onSubmit:h===2?ev=>Cashier925.submit(ev,Sa,I,t,S):Sa},h===2&&!Cashier925.demo&&e.default.createElement(Cashier925.Fields,{React:e.default}),h===0||h===4')
rep('ya("amount","Boshlang',`Cashier925.last(t,I.b)&&e.default.createElement(e.default.Fragment,null,e.default.createElement("p",null,"Oldingi smenada topshirilgan naqd · ",Z(Cashier925.last(t,I.b).counted)),I.amount!==""&&+I.amount!==Cashier925.last(t,I.b).counted&&ya("reason925","Qabuldagi farq sababi")),ya("amount","Boshlang`)
rep('value:I[j],maxLength:100','value:I[j]??"",maxLength:100')
rep('R.push({id:$.id,b:$.b,opening:Q',`let prev925=Cashier925.last(t,$.b),diff925=prev925?Q-prev925.counted:0;if(diff925&&!$.reason925?.trim())return S("Qabuldagi farq sababini yozing.");R.push({login925:$.login925,handover925:prev925?{from:R.indexOf(prev925)+1,diff:diff925,reason:diff925?$.reason925.trim():""}:null,id:$.id,b:$.b,opening:Q`)
rep('R[ma]={...sa,end:Date.now()', 'R[ma]={...sa,closedBy925:$.login925,end:Date.now()')
const frame='e.default.createElement("iframe",{ref:B,title:"Sahar POS",srcDoc:yl})'
rep(frame,'e.default.createElement(Cashier925.Gate,{React:e.default,shift:Qa,worker:ae,key:Qa?.start},'+frame+')')
rep('if(!Ae?.active||!i.team.sites[Ia].active','if(!Cashier925.allowed(ee)||!Ae?.active||!i.team.sites[Ia].active')
rep('employee:ee.id,cashier:Ae.name','employee:ee.id,cashier:Ae.name,position925:mn[Ae.role],login925:Cashier925.login()')
rep('let Rh={ref:It.id,time:','let Rh={ref:It.id,login925:It.login925,time:')
rep('Za("",t8(wa,Ia,_8.allowBonus))','Za("",{...t8(wa,Ia,_8.allowBonus),stamp925:{name:It.cashier,position:It.position925,shift:It.shift,ref:It.id}})')
rep('m({...Ff,promo:Qe?.name','m({...Ff,stamp925:b.data.context?.stamp925,promo:Qe?.name')
rep('window.crm.cashier),i.default.createElement','a.stamp925?a.stamp925.name+" · "+a.stamp925.position+" · №"+a.stamp925.shift:window.crm.cashier),i.default.createElement'.replaceAll('"','\\"'))
rep('Ud(l)),i.default.createElement','a.stamp925?.ref||Ud(l)),i.default.createElement')
rep('S.cashier," ', 'S.cashier,S.position925?" · "+S.position925:""," ')
}
fs.writeFileSync(path,s)

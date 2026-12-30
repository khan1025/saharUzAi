// Existing saharUzAi API. Keep payment data and admin profile out of Telegram and AI.
export function siteSummary(data,date){
 const d=data?.dashboard,t=d?.totals,o=d?.offline,w=d?.online
 if(data?.success!==true||d?.startDate!==date||d.endDate!==date||!o||!w||!t)throw Error('Site report')
 const values=[o.revenue,o.transactionsCount,o.refundsAmount,w.realizedRevenue,w.realizedOrdersCount,w.refundsAmount,t.totalTransactions,t.realizedRevenue,t.refundedAmount]
 if(values.some(x=>!Number.isSafeInteger(x)||x<0)||
    o.revenue+w.realizedRevenue!==t.realizedRevenue||
    o.transactionsCount+w.realizedOrdersCount!==t.totalTransactions||
    o.refundsAmount+w.refundsAmount!==t.refundedAmount)throw Error('Site totals')
 return {source:'site',stats:{checks:t.totalTransactions,net:t.realizedRevenue,returned:t.refundedAmount,online:w.realizedRevenue,offline:o.revenue}}
}
export function siteApi(env,port=3000){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error("Site port")
 const telegramId=env.SITE_TELEGRAM_ID?.trim()||undefined
 if(telegramId&&!/^[1-9]\d{0,15}$/.test(telegramId))throw Error("Site Telegram ID")
 const base='http://127.0.0.1:'+port+'/api'
 let token,blockedUntil=0
 async function login(){
  if(Date.now()<blockedUntil)throw Error('Site login')
  blockedUntil=Date.now()+300000
  const r=await fetch(base+'/auth/super-admin/login',{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
   headers:{'Content-Type':'application/json'},body:JSON.stringify({login:env.SAHAR_USER,password:env.SAHAR_PASSWORD,telegramId})})
  if(!r.ok)throw Error('Site login')
  const a=await r.json()
  if(a.success!==true||a.role!=='super_admin'||typeof a.token!=='string'||!a.token.trim())throw Error('Site login')
  token=a.token
  blockedUntil=0
 }
 return async (date,mode,branch)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Site read only')
  if(!token)await login()
  const routes=new Map([["branches","/admin/branches"],["employees","/admin/pos-employees"],["shifts","/pos/shifts"]])
  if(mode==="stock"){
   if(!branch||branch==="."||branch==="..")throw Error("Branch")
   routes.set("stock","/admin/branches/"+encodeURIComponent(branch)+"/inventory")
  }
  const route=routes.has(mode)?routes.get(mode):mode==="history"?"/pos/sales-history?startDate="+date+"&endDate="+date:"/pos/dashboard?date="+date
  const get=()=>fetch(base+route,{headers:{authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(12000)})
  let r=await get()
  if(r.status===401){token=null;await login();r=await get();if(r.status===401)blockedUntil=Date.now()+300000}
  if(!r.ok)throw Error('Site report')
  if(routes.has(mode)||mode==="history")return r.json()
  return siteSummary(await r.json(),date)
 }
}
export function siteReport(today,prior,date){
 if(prior.source!=='site')throw Error('Source mismatch')
 const t=today.stats,p=prior.stats
 const money=x=>x.toLocaleString('ru-RU')+' so‘m'
 const growth=p.net>0?((t.net-p.net)*100/p.net).toFixed(1)+'%':'hisoblanmadi'
 const report=['SAHAR AI · '+date+' · Sayt POS','Tranzaksiyalar · '+t.checks,'Kassa · '+money(t.offline),'Onlayn · '+money(t.online),'Qaytarish · '+money(t.returned),'Sof savdo · '+money(t.net),'Oldingi kun · '+money(p.net)+' · O‘zgarish '+growth].join('\n')
 const tasks=[]
 if(t.returned)tasks.push('Qaytarishlarni asl cheklar bilan solishtiring.')
 if(!t.checks)tasks.push('Saytga yangi savdolar kelayotganini tekshiring.')
 else if(t.checks<p.checks)tasks.push('Mijozlar oqimini kunning bir xil soatlari bo‘yicha solishtiring.')
 if(!tasks.length)tasks.push('Onlayn va kassadagi savdoni alohida kuzating.')
 return {report,stats:t,previousNet:p.net,tasks}
}

import {syncOperations} from './operations.mjs'
import {api} from './owner.mjs'
import {siteApi} from './site.mjs'
import {pathToFileURL} from 'node:url'

export function snapshot(day,revision,history,stats){
 if(!history?.success||!Array.isArray(history.sales)||history.sales.length!==history.count||history.count>50000)throw Error('History')
 const ids=new Set()
 let checks=0,offline=0,online=0,returned=0
 const entries=history.sales.map(s=>{
  const channel=s.channel
  if(!['ONLINE','OFFLINE'].includes(channel)||day!==s.businessDate||!['string','number'].includes(typeof s.id)||
     (typeof s.id==='number'&&!Number.isSafeInteger(s.id))||!String(s.id).trim()||typeof s.branch!=='string'||!s.branch.trim())throw Error('History')
  const id=String(s.id),key=channel+':'+id
  if(ids.has(key))throw Error('Duplicate')
  ids.add(key)
  const cancelled=['CANCELLED','CANCELED'].includes(String(s.saleStatus).toUpperCase())
  const net=s.netRealizedAmount,refund=cancelled?0:s.refundedAmount
  if(![net,refund].every(x=>Number.isSafeInteger(x)&&x>=0)||cancelled&&net!==0)throw Error('History')
  const counted=channel==='ONLINE'?net>0:!cancelled&&s.saleStatus!=='REFUNDED'
  if(counted)checks++
  if(channel==='ONLINE')online+=net
  else offline+=net
  returned+=refund
  return {day,channel,id,branch:s.branch,net,returned:refund,counted}
 })
 if(online!==stats.online||offline!==stats.offline||online+offline!==stats.net||returned!==stats.returned||checks!==stats.checks)throw Error('Mismatch')
 return {revision,checks,offline,online,returned,entries}
}
export async function syncDay(day,site,java){
 const before=await java('site-read',{day})
 const history=await site(day,'history')
 const {stats}=await site(day)
 const data=snapshot(day,before.revision,history,stats)
 const after=await java('site-sync',{day,snapshot:data})
 return {day,receipts:data.entries.length,net:stats.net,revision:after.revision}
}
async function run(){
 const e=process.env
 if(![e.SITE_LOGIN,e.SITE_PASSWORD,e.JAVA_LOGIN,e.JAVA_PASSWORD].every(Boolean))throw Error('Login')
 const site=siteApi({SITE_TELEGRAM_ID:e.SITE_TELEGRAM_ID,SAHAR_USER:e.SITE_LOGIN,SAHAR_PASSWORD:e.SITE_PASSWORD})
 const java=api({SAHAR_USER:e.JAVA_LOGIN,SAHAR_PASSWORD:e.JAVA_PASSWORD})
 const range=Number(e.SYNC_DAYS||2)
 if(!Number.isInteger(range)||range<1||range>31)throw Error('Range')
 do{
  const now=Date.now()+18000000
  let failures=0
  for(let i=0;i<range;i++){
   const day=new Date(now-i*86400000).toISOString().slice(0,10)
   try{
    const r=await syncDay(day,site,java)
    console.log(day,'· Yozuvlar',r.receipts,'· Sof savdo',r.net,'· Versiya',r.revision)
   }catch(err){
    failures++
    console.error(day,({'HTTP 409':'Chek yetishmayapti yoki parallel yangilanish bor.',Mismatch:'POS va tarix summalari yoki soni mos emas.',Duplicate:'Takroriy chek aniqlandi.',History:'Tarix to‘liq emas.'})[err.message]||'Manba yoki server javobini tekshiring.')
    if(!['Mismatch','History','Duplicate','HTTP 409'].includes(err.message))break
   }
  }
  if(e.SYNC_OPERATIONS==='ha'){
   try{
    const x=await syncOperations(new Date(now).toISOString().slice(0,10),site,java)
    console.log('Filial',x.branches,'· Mahsulot',x.products,'· Xodim',x.employees,'· Smena',x.shifts,'· Versiya',x.revision)
   }catch(err){
    failures++
    console.error('Ombor va jamoa yangilanmadi.',err.message==='HTTP 409'?'Versiya yoki oldingi smenalar bilan ziddiyat.':'Filial, ruxsat, qoldiq va smenalarni tekshiring.')
   }
  }
  if(e.SYNC_REPEAT!=='ha'){process.exitCode=failures?1:0;return}
  await new Promise(resolve=>setTimeout(resolve,300000))
 }while(true)
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)run().catch(()=>{console.error('Loginlar va kunlar sonini tekshiring.');process.exitCode=1})

import {verifyService} from './service.mjs'
import {operationsPages} from './operations.mjs'
import {branchPages} from './branches.mjs'
import {siteApi,siteReport} from './site.mjs'
import {ready,dial} from './calls.mjs'
import {listen} from './commands.mjs'
import {candidate,verified,resultText} from './campaigns.mjs'
import {scan,pages} from './inventory.mjs'
import {randomUUID} from 'node:crypto'
import fs from 'node:fs'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
const local=t=>new Date(t+18000000).toISOString()
const day=t=>local(t).slice(0,10)
const minute=t=>local(t).slice(11,16)
const money=n=>n.toLocaleString('ru-RU')+' so‘m'
const request=(url,options={})=>fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),...options})
async function json(url,body,headers={}){
 const r=await request(url,{method:body?'POST':'GET',headers:{'content-type':'application/json',...headers},body:body?JSON.stringify(body):undefined})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
}
export function digest(data){
 if(data.source==='site')return data.stats
 const {summary:s,shifts}=data
 const [checks,gross,returned,warnings,differences]=['checks','gross','returned','warnings','discrepancies'].map(k=>{
  if(!/^\d+$/.test(String(s[k]))||!Number.isSafeInteger(+s[k]))throw Error('Invalid summary')
  return +s[k]
 })
 const stale=shifts.filter(x=>x.ended==null&&x.age_seconds>45)
 return {checks,gross,returned,net:gross-returned,warnings,differences,stale:stale.length}
}
export function analyze(today,prior,date){
 if(today.source==='site')return siteReport(today,prior,date)
 const t=digest(today),p=digest(prior)
 const growth=p.net>0?((t.net-p.net)*100/p.net).toFixed(1)+'%':'hisoblanmadi'
 const tasks=[]
 if(t.stale)tasks.push('Kassalar aloqasini tekshiring. Uzilish paytidagi cheklar serverga kelganini solishtiring.')
 if(t.differences)tasks.push('Farqli smenalar bo‘yicha sanalgan pulni Z-hisobot bilan solishtiring.')
 if(t.warnings)tasks.push('Belgilangan cheklar bo‘yicha kassa jurnalini tekshiring.')
 if(t.returned)tasks.push('Qaytarilgan tovarlarni asl cheklar bilan solishtiring va takroriy sabablarni ajrating.')
 if(!t.checks)tasks.push('Savdo yozuvlari kelmagan. Chegirma belgilashdan oldin kassalar sinxronizatsiyasini tekshiring.')
 else if(t.checks<p.checks)tasks.push('Cheklar kamaygan. Xaridorlar oqimi va eng ko‘p sotiladigan mahsulotlar qoldig‘ini tekshiring.')
 else if(p.checks&&t.gross/t.checks<p.gross/p.checks)tasks.push('O‘rtacha chek tushgan. Birga sotiladigan mahsulotlarni yonma-yon joylashtirishni sinang.')
 else tasks.push('Eng ko‘p sotilgan mahsulotlar qoldig‘ini tekshiring va javonlarni to‘ldiring.')
 const report=['SAHAR AI · '+date+' · Serverga kelgan yozuvlar','Cheklar · '+t.checks,'Yalpi savdo · '+money(t.gross),'Qaytarish · '+money(t.returned),'Sof savdo · '+money(t.net),'Oldingi kun · '+money(p.net)+' · O‘zgarish '+growth,'Farqli smenalar · '+t.differences+' · Chek ogohlantirishlari · '+t.warnings,'Hozir aloqasi eskirgan kassalar · '+t.stale].join('\n')
 return {report,tasks,stats:t,previousNet:p.net}
}
export function api(env){
 if(env.SAHAR_SOURCE==='site')return siteApi(env)
 let token,until=0
 const host=new URL(env.SAHAR_URL||'http://127.0.0.1:8080')
 if(host.protocol!=='https:'&&!(host.protocol==='http:'&&['localhost','127.0.0.1'].includes(host.hostname)))throw Error('HTTPS')
 return async (date,body)=>{
  if(!token||until<Date.now()){
   const a=await json(host.origin+'/api/auth/login',{username:env.SAHAR_USER,password:env.SAHAR_PASSWORD})
   if(a.role!=='ADMIN'||!a.access_token)throw Error('Role')
   token=a.access_token;until=Date.now()+840000
  }
  if(['ops-version','ops-read','ops-write'].includes(date))return json(host.origin+'/api/v1/site-operations'+(date==='ops-read'?'?full=true':''),date==='ops-write'?body:null,{authorization:'Bearer '+token})
  if(date==='site-read'||date==='site-sync')return json(host.origin+'/api/v1/site-sales/'+body.day,date==='site-sync'?body.snapshot:null,{authorization:'Bearer '+token})
  if(date==='stop')return json(host.origin+'/api/v1/pos/campaigns/'+encodeURIComponent(body)+'/stop',{},{authorization:'Bearer '+token})
  if(date==='activate'||date==='result')return json(host.origin+'/api/v1/pos/campaigns'+(date==='result'?'/'+encodeURIComponent(body):''),date==='activate'?body:null,{authorization:'Bearer '+token})
  return json(host.origin+(date==='inventory'?'/api/v1/snapshot':'/api/v1/pos/shifts?day='+date),null,{authorization:'Bearer '+token})
 }
}
export function telegram(env){
 return async (method,data)=>{
  const url='https://api.telegram.org/bot'+env.SAHAR_OWNER_TOKEN+'/'+method
  const r=data instanceof FormData?await (await request(url,{method:'POST',body:data})).json():await json(url,data)
  if(!r.ok)throw Error('Telegram')
  return r.result
 }
}
async function voice(env,tg,text){
 const region=env.SAHAR_SPEECH_REGION
 if(!env.SAHAR_SPEECH_KEY||!region)return
 if(!/^[a-z0-9]+$/.test(region))throw Error()
 const escaped=text.replace(/[&<>]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[k]))
 const r=await request('https://'+region+'.tts.speech.microsoft.com/cognitiveservices/v1',{method:'POST',headers:{'Ocp-Apim-Subscription-Key':env.SAHAR_SPEECH_KEY,'Content-Type':'application/ssml+xml','X-Microsoft-OutputFormat':'audio-24khz-48kbitrate-mono-mp3','User-Agent':'SaharAdmin'},body:'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="uz-UZ"><voice name="uz-UZ-MadinaNeural">'+escaped+'</voice></speak>'})
 if(!r.ok)throw Error()
 const body=new FormData();body.set('chat_id',env.SAHAR_OWNER_ID);body.set('voice',new Blob([await r.arrayBuffer()],{type:'audio/mpeg'}),'hisobot.mp3')
 const delivered=await tg('sendVoice',body)
 if(!delivered?.message_id||String(delivered.chat?.id)!==env.SAHAR_OWNER_ID)throw Error('Voice delivery')
}
export async function advice(env,r){
 if(!env.SAHAR_AI_URL)return ''
 if(new URL(env.SAHAR_AI_URL).protocol!=='https:'||!env.SAHAR_AI_KEY||!env.SAHAR_AI_MODEL)throw Error()
 const data=await json(env.SAHAR_AI_URL,{model:env.SAHAR_AI_MODEL,messages:[{role:'system',content:'Sahar.uz menejeriga o‘zbekcha 2 jumlada savdo tahlili va bitta tavsiya ber. Faqat berilgan raqamlarga tayan. Hech qanday amal bajarilganini aytma. Narx o‘zgartirma.'},{role:'user',content:JSON.stringify({today:r.stats,previousNet:r.previousNet})}]},{authorization:'Bearer '+env.SAHAR_AI_KEY})
 const text=data.choices[0].message.content
 if(typeof text!=='string'||!text.trim())throw Error()
 return '\n\nAI tavsiyasi · '+text.slice(0,600)
}
export function worker({env,read,stock=()=>read("inventory"),tg,now=Date.now,file,model=advice,speak=voice,recognize=listen,phone=dial,pairing}){
 const id=env.SAHAR_OWNER_ID
 if(!/^[1-9]\d*$/.test(id))throw Error('Owner')
 let state=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{owner:id}
 if(state.owner!==id)throw Error('State owner mismatch')
 const save=patch=>{
  const next={...state,...patch}
  fs.writeFileSync(file+'.tmp',JSON.stringify(next),{mode:0o600});fs.renameSync(file+'.tmp',file);state=next
 }
 if(pairing){
  if(state.botId && state.botId!==pairing.botId)throw Error("Bot mismatch")
  save({offset:pairing.offset,botId:pairing.botId})
 }
 async function send(text,buttons){
  const m=await tg('sendMessage',{chat_id:id,text,...(buttons?{reply_markup:{inline_keyboard:buttons}}:{})})
  if(!m?.message_id||String(m.chat?.id)!==id)throw Error('Delivery')
  return m.message_id
 }
 const report=async t=>analyze(await read(day(t)),await read(day(t-86400000)),day(t))
 async function callOwner(t,r){
  if(!ready(env)||state.callDay===day(t))return false
  save({callDay:day(t),callRequest:null,callStatus:'So‘rov yuborilmoqda'})
  try{
   await phone(env,r)
   save({callStatus:'Operator qo‘ng‘iroq so‘rovini qabul qildi. Ulanish tasdiqlanmagan.'})
  }catch{
   save({callStatus:'Qo‘ng‘iroq tasdiqlanmadi. Takroriy terish o‘chirildi. /hisobot orqali tekshiring.'})
  }
  await send(state.callStatus).catch(()=>{})
  return true
 }
 async function schedule(){
  const t=now(),date=day(t),time=minute(t),p=state.plan
  const a=state.action
  if(a?.status==='approved'&&(a.deal.day<date||a.deal.day===date&&time>='08:00')){
   let active=false
   if(a.deal.day===date&&time<'09:00'&&env.SAHAR_CAMPAIGNS==='yes'){
    const snapshot=await stock()
    if(a.deal.budget>0&&a.deal.budget<=Number(env.SAHAR_CAMPAIGN_BUDGET)&&verified(a.deal,snapshot,t)){
     const confirmed=await read('activate',a.deal)
     if(confirmed.id!==a.deal.id)throw Error('Activation')
     active=true
    }
   }
   save({action:{...a,status:active?'live':'skipped'},...(active?{running:a.deal}:{})})
   await send(active?'Aksiya yoqildi · '+a.deal.sku+' · '+a.deal.price+' so‘m · 20:00 gacha. /aksiya':'Aksiya o‘tkazib yuborildi. Muddat, ombor nusxasi yoki narx shartlarini tekshiring.')
  }
  const live=state.running
  if(live&&(live.day<date||time>='20:00'||time>='14:00'&&!state.middayDone)){
   const final=live.day<date||time>='20:00'
   try{
    await send(resultText(live,await read('result',live.id),final))
    save(final?{running:null,middayDone:false,lastDeal:live}:{middayDone:true})
   }catch{console.error('Aksiya hisoboti olinmadi')}
  }
  if(p?.date===date&&p.status==='yes'&&!p.sent&&time>='08:00'){
   let reminder=p.list
   if(p.offer){
    const fresh=await scan(stock,t)
    if(!fresh.issues.some(x=>x.rank>=2&&x.key===p.offerKey&&x.text===p.offer))reminder=reminder.replace(p.offer,'Kechagi taklifni qo‘llamang. Yangilangan ma’lumot uchun /ombor.')
   }
   await send('SAHAR AI · Tasdiqlangan ishlar · '+date+'\n'+reminder)
   save({plan:{...p,sent:true}})
  }
  if(time>='21:00'&&state.evening!==date){
   const r=await report(t),nonce=randomUUID(),tomorrow=day(t+86400000)
   const warehouse=env.SAHAR_SOURCE==='site'?{issues:[],head:'Sayt rejimi · Ombor va aksiyalar ulanmagan.'}:await scan(stock,t)
   const urgent=warehouse.issues.filter(x=>x.rank<2)
   const offers=warehouse.issues.filter(x=>x.rank>=2)
   const budget=Number(env.SAHAR_CAMPAIGN_BUDGET)
   const proposal=env.SAHAR_CAMPAIGNS==='yes'&&!state.running&&Number.isSafeInteger(budget)&&budget>0&&budget<=1e12?candidate(warehouse):null
   const deal=proposal&&budget>=proposal.deal.base-proposal.deal.price?{...proposal.deal,budget,id:randomUUID(),day:tomorrow}:null
   const summary=[warehouse.head,warehouse.note,...urgent.slice(0,2).map(x=>x.text),...(warehouse.issues.length>urgent.slice(0,2).length?['Barcha tafsilotlar · /ombor']:[])].filter(Boolean).join('\n')
   if(proposal)offers.unshift(proposal)
   if(offers.length)r.tasks.push('Qoldiq va muddatni qayta tekshiring. '+offers[0].text)
   if(urgent.length)r.tasks.unshift('Ajratilgan partiyalar savdoga qaytmaganini tekshiring.')
   const list=r.tasks.map((v,i)=>(i+1)+'. '+v).join('\n')
   const ai=await model(env,r).catch(()=> '\nAI xizmati javob bermadi. Qoidalar asosidagi reja saqlandi.')
   const text=r.report+'\nBugun '+time+' gacha, kechagi to‘liq kun bilan solishtirildi.'+ai+'\n\n'+summary+'\n\n'+tomorrow+' · Ertangi ishlar\n'+list+'\nEslatma tugmasi faqat 08:00 dagi xabarni yoqadi. Javob muddati 23:59.'
   const buttons=[['Eslatma','Rad etish'].map((text,i)=>({text,callback_data:nonce+':'+i}))]
   let extra=''
   if(deal){
    extra='\n\nAlohida aksiya · '+deal.sku+' · '+tomorrow+' 08:00–20:00\nChegirma budjeti · '+money(deal.budget)+'\n'+proposal.text+'\n“Aksiyani yoqish” faqat shu mahsulotga, shu filialda, kun davomida barcha mos savdolarga amal qiladi.'
    buttons.push(['Aksiyani yoqish','Aksiyani rad etish'].map((text,i)=>({text,callback_data:nonce+':promo'+i})))
   }
   if(day(now())!==date)return
   const msg=await send(text+extra,buttons)
   save({evening:date,action:deal?{deal,status:'pending'}:null,plan:{nonce,msg,date:tomorrow,list,status:'pending',offer:offers[0]?.text,offerKey:offers[0]?.key},stockTime:t,urgent:urgent.map(x=>x.text)})
   if(env.SAHAR_AUTO_CALL==='yes'&&minute(now())>='21:00'&&minute(now())<'21:15'&&day(now())===date)await callOwner(now(),r)
   await speak(env,tg,text).catch(()=>console.error('Ovozli xabar yuborilmadi'))
  }
  if(time>='00:05'&&state.daily!==date){
   const r=await report(t-86400000)
   await send(r.report+'\nKun yakuni · 00:05 dan keyingi hisob')
   save({daily:date})
  }
  if(env.SAHAR_SOURCE==='site')return
  if(!state.stockTime||t-state.stockTime>=900000){
   const w=await scan(stock,t)
   const urgent=w.issues.filter(x=>x.rank<2).map(x=>x.text)
   const added=urgent.filter(v=>!state.urgent?.includes(v))
   if(added.length)await send('SAHAR AI · Omborni hozir tekshiring · '+added.length+'\n'+added.slice(0,4).join('\n')+'\nBarcha partiyalar · /ombor')
   save({stockTime:t,...(w.unavailable?{}:{urgent})})
  }
  if(!state.checked||t-state.checked>=60000){
   const r=digest(await read(date))
   const key=[date,r.warnings,r.differences,r.stale].join('/')
   if((r.warnings||r.differences||r.stale)&&key!==state.last&&(!state.alert||t-state.alert>=900000)){
    await send('SAHAR AI · Tekshirish kerak\nAloqasi eskirgan kassalar · '+r.stale+'\nFarqli smenalar · '+r.differences+'\nBelgilangan cheklar · '+r.warnings+'\nJamoa → Kassa xavfsizligi')
    save({alert:t,last:key})
   }
   save({checked:t,...(!(r.warnings||r.differences||r.stale)?{last:null}:{})})
  }
 }
 async function poll(){
  const updates=await tg('getUpdates',{offset:state.offset||0,timeout:0,allowed_updates:['message','callback_query']})
  for(const u of updates){
   if(u.update_id<(state.offset||0))continue
   const q=u.callback_query,m=q?.message||u.message,p=state.plan
   const owner=m?.chat?.type==='private'&&String(m.chat.id)===id&&String((q||m).from?.id)===id
   if(q){
    const call=state.callRequest
    if(owner&&call&&call.msg===m.message_id&&call.expires>now()&&call.day===day(now())&&[call.nonce+':dial',call.nonce+':cancel'].includes(q.data)){
     save({callRequest:null,offset:u.update_id+1})
     const yes=q.data===call.nonce+':dial'
     await tg('answerCallbackQuery',{callback_query_id:q.id,text:yes?'So‘rov qabul qilindi.':'Bekor qilindi.'}).catch(()=>{})
     if(yes){
      try{
       const r=await report(now())
       if(now()>=call.expires||day(now())!==call.day||!await callOwner(now(),r))await send('Qo‘ng‘iroq so‘rovi faol emas.')
      }catch{await send('Hisobot olinmadi. Qo‘ng‘iroq boshlanmadi.')}
     }
     continue
    }
    const stop=state.stop
    if(owner&&stop&&stop.msg===m.message_id&&stop.expires>now()&&stop.id===state.running?.id&&[stop.nonce+':stop',stop.nonce+':keep'].includes(q.data)){
     let text='Aksiya davom etadi.'
     if(q.data===stop.nonce+':stop'){
      try{
       const res=await read('stop',stop.id)
       if(!res.stopped||res.id!==stop.id)throw Error()
       save({lastDeal:state.running,running:null,middayDone:false,action:{...state.action,status:'stopped'},stop:null,offset:u.update_id+1})
       text='Aksiya to‘xtatildi. Yangi chegirmalar band qilinmaydi.'
      }catch{text='To‘xtatish tasdiqlanmadi. /stop buyrug‘ini takrorlang.'}
     }
     save({stop:null,offset:u.update_id+1})
     await tg('answerCallbackQuery',{callback_query_id:q.id,text}).catch(()=>{})
     await send(text)
     continue
    }
    if(owner&&state.action?.status==='pending'&&p&&state.evening===day(now())&&m.message_id===p.msg&&[p.nonce+':promo0',p.nonce+':promo1'].includes(q.data)){
     const yes=q.data.endsWith('0')
     save({action:{...state.action,status:yes?'approved':'rejected'},offset:u.update_id+1})
     await tg('answerCallbackQuery',{callback_query_id:q.id,text:yes?'Aksiya tasdiqlandi. Ertalab qayta tekshiriladi.':'Aksiya rad etildi.'}).catch(()=>{})
     continue
    }
    const valid=owner&&p?.status==='pending'&&state.evening===day(now())&&m.message_id===p.msg&&[p.nonce+':0',p.nonce+':1'].includes(q.data)
    const yes=valid&&q.data.endsWith(':0')
    if(valid)save({plan:{...p,status:yes?'yes':'no'},offset:u.update_id+1})
    await tg('answerCallbackQuery',{callback_query_id:q.id,text:valid?(yes?'Tasdiqlandi. 08:00 da eslataman.':'Rad etildi.'):'Tugma faol emas.'}).catch(()=>{})
   }else if(owner&&(m.text||m.voice)){
    try{
     const cmd=m.voice?await recognize(env,tg,m.voice):m.text
     const reply=async text=>{
      await send(text)
      if(m.voice)await speak(env,tg,text.slice(0,1300)).catch(()=>{})
     }
     if(env.SAHAR_SOURCE==='site'&&['/ombor','/aksiya','/stop'].includes(cmd))await send('Sayt rejimida faqat savdo hisoboti mavjud. Ombor va aksiya uchun Java serveri kerak.')
     else if(cmd==='/call'){
      if(!ready(env))await send('Telefon xizmati sozlanmagan. /hisobot orqali ma’lumot olishingiz mumkin.')
      else if(state.callDay===day(now()))await send(state.callStatus+' Kunlik limit 1 ta.')
      else{
       const nonce=randomUUID()
       const msg=await send('Telefon orqali suhbat · …'+env.SAHAR_OWNER_PHONE.slice(-4)+' · Pullik bo‘lishi mumkin. '+(env.SAHAR_CALL_TOTALS==='yes'?'Savdo raqamlari ovozli xizmatga beriladi.':'Savdo raqamlari berilmaydi.')+' 2 daqiqa ichida tasdiqlang.',[[{text:'Qo‘ng‘iroq qilish',callback_data:nonce+':dial'},{text:'Bekor qilish',callback_data:nonce+':cancel'}]])
       save({callRequest:{nonce,msg,day:day(now()),expires:now()+120000}})
      }
     }
     else if(cmd==='/disabled')await send('Ovozli buyruqlar sozlanmagan.')
     else if(cmd==='/length')await send('30 soniya va 1,5 MB gacha ovozli xabar yuboring.')
     else if(cmd==='/maslahat'){
      const r=await report(now())
      const ai=await model(env,r).catch(()=>'')
      await reply(ai.trim()||r.tasks.join('\n'))
     }
     else if(cmd==='/stop'){
      if(!state.running)await send('Faol aksiya yo‘q.')
      else{
       const nonce=randomUUID()
       const msg=await send(state.running.sku+' · Aksiyani to‘xtatish tasdiqlansinmi? Tugma 2 daqiqa amal qiladi.',[[{text:'To‘xtatish',callback_data:nonce+':stop'},{text:'Davom ettirish',callback_data:nonce+':keep'}]])
       save({stop:{nonce,msg,id:state.running.id,expires:now()+120000}})
      }
     }
     else if(['/qoldiq','/smena','/jamoa'].includes(cmd)){
      if(env.SAHAR_SOURCE==='site')await send('Sinxronlangan hisobotlar uchun Java rejimini tanlang.')
      else for(const page of operationsPages(await read('ops-read'),cmd,day(now()),now()))await send(page)
     }
     else if(cmd==='/filial'){
      if(env.SAHAR_SOURCE==='site')await send('Filiallar uchun Java rejimini tanlang va Sahar-Sinxron.command ni ishga tushiring.')
      else {
       const date=day(now())
       for(const page of branchPages(await read('site-read',{day:date}),date))await send(page)
      }
     }
     else if(cmd==='/ovoz'){
      if(!env.SAHAR_SPEECH_KEY||!env.SAHAR_SPEECH_REGION)await send('Azure Speech yoqilmagan. Matn uchun /hisobot yuboring.')
      else {
       const text=(await report(now())).report
       await speak(env,tg,text).catch(()=>send('Ovoz yuborilmadi.\n'+text))
      }
     }
     else if(cmd==='/hisobot')await reply((await report(now())).report+'\nBugungi oraliq hisob va kechagi to‘liq kun.')
     else if(cmd==='/aksiya'){
      const c=state.running||state.lastDeal
      if(c)await reply(resultText(c,await read('result',c.id),!state.running))
      if(!state.running)await send('Aksiya · '+({stopped:'To‘xtatilgan',pending:'Tasdiq kutilmoqda',approved:'Ertalab tekshiriladi',rejected:'Rad etilgan',skipped:'O‘tkazib yuborilgan'}[state.action?.status]||'Faol aksiya yo‘q'))
     }
     else if(cmd==='/ombor'){
      const list=pages(await scan(stock,now()))
      await reply(list[0])
      for(const page of list.slice(1))await send(page)
     }else if(cmd==='/reja')await reply(p?p.date+' · '+(p.status==='yes'?'Tasdiqlangan':p.status==='no'?'Rad etilgan':state.evening===day(now())?'Kutilmoqda':'Muddati o‘tgan')+'\n'+p.list:'Reja hali tayyor emas.')
     else await send('SAHAR AI · /hisobot · /filial · /qoldiq · /smena · /jamoa · /ovoz · /reja · /ombor · /aksiya · /stop · /call · /maslahat')
    }catch{await send('Hisobot olinmadi. Server aloqasini tekshiring.')}
   }
   save({offset:u.update_id+1})
  }
 }
 return {schedule,poll}
}
export async function main(env=process.env,pairing,read=api(env)){
 if(env.SAHAR_LIVE!=='yes'||!['SAHAR_OWNER_TOKEN','SAHAR_USER','SAHAR_PASSWORD','SAHAR_OWNER_ID'].every(k=>env[k]))throw Error()
 const tg=telegram(env),dir=path.dirname(fileURLToPath(import.meta.url))
 const file=path.join(env.SAHAR_STATE_DIR||dir,env.SAHAR_SOURCE==='site'?'.owner.site.json':'.owner.json')
 await verifyService(env,tg,file)
 const w=worker({env,read,tg,file,pairing})
 const info=await tg('getWebhookInfo',{})
 if(info.url)throw Error('Webhook')
 let next=0,delay=60000
 for(;;){
  try{await w.poll()}catch{console.error('Telegram ulanishida xato')}
  if(Date.now()>=next){
   try{await w.schedule();delay=60000}
   catch{console.error('SAHAR · Hisobot yangilanmadi');delay=Math.min(900000,delay*2)}
   next=Date.now()+delay
  }
  await new Promise(resolve=>setTimeout(resolve,4000))
 }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{console.error('Ishga tushmadi. Sozlamalar, bot, webhook va holat faylini tekshiring.');process.exitCode=1})

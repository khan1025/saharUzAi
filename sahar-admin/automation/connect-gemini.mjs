import fs from 'node:fs'
import path from 'node:path'
import {verifyService} from './service.mjs'
export async function savedPair(tg,file){
 if(!fs.existsSync(file))return null
 const stat=fs.lstatSync(file)
 if(!stat.isFile()||(stat.mode & 0o077)!==0||stat.uid!==process.getuid())throw Error('Private file')
 const state=JSON.parse(fs.readFileSync(file,'utf8'))
 if(!/^[1-9]\d*$/.test(state.owner)||typeof state.owner!=='string'||!Number.isSafeInteger(state.botId))throw Error('Private file')
 await verifyService({SAHAR_STATE_DIR:path.dirname(file),SAHAR_OWNER_ID:state.owner},tg,file)
 if((await tg('getWebhookInfo',{})).url!=='')throw Error('Webhook')
 return {owner:state.owner,botId:state.botId,offset:state.offset||0}
}
import {options} from './options.mjs'
import {randomBytes} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {pathToFileURL} from 'node:url'
import {api,digest,telegram,main,advice,problem} from './owner-gemini.mjs'

export async function probeServer(env,read=api(env)){
 const date=new Date(Date.now()+18000000).toISOString().slice(0,10)
 return digest(await read(date))
}

export async function pair(tg,display,now=Date.now){
 const bot=await tg('getMe',{})
 if(!bot.is_bot||!Number.isSafeInteger(bot.id)||!/^\w+$/.test(bot.username||''))throw Error('Bot')
 if((await tg('getWebhookInfo',{})).url!=='')throw Error('Webhook')
 const code=randomBytes(16).toString('hex')
 const deadline=now()+120000
 display('https://t.me/'+bot.username+'?start='+code)
 let offset=0
 while(now()<deadline){
  const batch=await tg('getUpdates',{offset,timeout:5,allowed_updates:['message','callback_query']})
  for(const u of batch){
   if(!Number.isSafeInteger(u.update_id)||u.update_id<offset)continue
   offset=u.update_id+1
   const m=u.message,id=m?.chat?.id
   if(m?.text!=='/start '+code||m.chat?.type!=='private'||!Number.isSafeInteger(id)||id<=0||
      m.from?.id!==id||m.from.is_bot!==false||m.forward_origin)continue
   if(now()>=deadline)throw Error('Expired')
   const chat=await tg('getChat',{chat_id:id})
   if(chat.type!=='private'||chat.id!==id)throw Error('Chat')
   return {owner:String(id),botId:bot.id,offset}
  }
 }
 throw Error('Expired')
}

let stage='Sozlamalar'
async function connect(){
 const {SAHAR_USER,SAHAR_PASSWORD}=process.env
 const clean=x=>(x||'').replace(/^[\s\u200B]+|[\s\u200B]+$/g,'')
 const SAHAR_OWNER_TOKEN=clean(process.env.SAHAR_OWNER_TOKEN)
 const SAHAR_AI_KEY=clean(process.env.SAHAR_AI_KEY)
 const SAHAR_AI_MODEL=clean(process.env.SAHAR_AI_MODEL)||'gemini-helium'
 if(!SAHAR_AI_KEY)throw Error('Missing key')
 const env={...options(process.env),SAHAR_FALLBACK:process.env.SAHAR_FALLBACK,SAHAR_USER,SAHAR_PASSWORD,SAHAR_OWNER_TOKEN}
 if(!SAHAR_PASSWORD||!SAHAR_OWNER_TOKEN)throw Error()
 if(process.env.SAHAR_SOURCE==='site'){env.SAHAR_SOURCE='site';delete env.SAHAR_CAMPAIGNS}
 const read=api(env)
 stage='Sahar serveri'
 await probeServer(env,read)
 console.log('Sahar serveri va admin hisoboti tekshirildi.')
 stage='Gemini'
 if(SAHAR_AI_KEY){
  console.log('Gemini tekshirilmoqda. Har bir modelga 90 soniyagacha vaqt beriladi.')
  Object.assign(env,{SAHAR_AI_KEY,SAHAR_AI_MODEL,SAHAR_AI_URL:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'})
  try{let used=SAHAR_AI_MODEL;await advice({...env,used:name=>{used=name},status:(name,i)=>{if(i)console.log('Zaxira model · '+name)}}, {stats:{checks:2,net:10000},previousNet:8000})
  env.AI_TEST='Sinovga javob berdi · '+used
  }catch(e){env.AI_TEST=problem(e)}
  console.log(env.AI_TEST)
 }
 stage='Telegram'
 const tg=telegram(env)
 const file=path.resolve('automation',env.SAHAR_SOURCE==='site'?'.owner.site.json':'.owner.json')
 const prior=await savedPair(tg,file)
 if(prior)console.log('Saqlangan bot va shaxsiy chat tasdiqlandi. Havola kerak emas.')
 const linked=prior||await pair(tg,url=>{
  console.log('2 daqiqa ichida o‘z botingizga quyidagi qatorni kod bilan to‘liq yuboring. Kodni ulashmang.')
  console.log('/start '+new URL(url).searchParams.get('start'))
 })
 const rl=createInterface({input:process.stdin,output:process.stdout})
 let answer
 try{
  answer=await rl.question('Telegram ID '+linked.owner+'. Ushbu shaxsiy chatga savdo hisobotlarini avtomatik yuborishga rozilik uchun ID ni qayta kiriting. Bekor qilish uchun Enter → ')
 }finally{rl.close()}
 if(answer!==linked.owner)return console.log('Bekor qilindi.')
 if(prior){
  const last=await tg('getUpdates',{offset:-1,limit:1,timeout:0,allowed_updates:['message','callback_query']})
  if(last.length&&Number.isSafeInteger(last[0].update_id))linked.offset=last[0].update_id+1
 }
 env.SAHAR_OWNER_ID=linked.owner
 env.SAHAR_LIVE='yes'

 await main(env,linked,read)
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 connect().catch(e=>{
  console.error(stage+" · "+(safeError(e)||({'Private file':'Saqlangan holat faylini tekshiring. Uni o‘chirmang.', 'Chat mismatch':'Shaxsiy chat mos kelmadi.', 'Bot mismatch':'Avvalgi bot tokenini kiriting.', 'Site login':'Sayt super_admin loginini tekshiring.','Site report':'Sayt POS hisoboti olinmadi.','Site totals':'Saytdagi jami va kanallar summasi mos emas.',Speech:'Azure Speech sozlamalarini tekshiring.',STT:'STT manzili, kaliti va modelini tekshiring.',Phone:'Telefon raqami va agent sozlamalarini tekshiring.',Budget:'Budjet 1 dan 1 trilliongacha butun so‘m bo‘lsin.',Webhook:'Bot boshqa tizimga ulangan. Alohida bot tanlang.',Expired:'Havola eskirdi. Qayta ishga tushiring.',
   'State owner mismatch':'Saqlangan egasi boshqa.','Bot mismatch':'Saqlangan bot boshqa.'})[e.message]||
   'Ulanmadi. Oxirgi bosqichdagi server, login, AI modeli yoki bot tokenini tekshiring.'))
  process.exitCode=1
 })

export function safeError(e){
 if(e?.name==='TimeoutError')return 'Javobni kutish vaqti tugadi.'
 if(e?.message==='Missing key')return 'Gemini API kalitini kiriting.'
 if(e?.message==='Empty')return 'HTTP 200 · Matnli javob kelmadi.'
 if(e?.message==='Format')return 'Kalit yoki model nomida yaroqsiz belgi bor.'
 if(e?.message==='fetch failed')return 'Tarmoq orqali ulanish amalga oshmadi.'
 if(e?.message==='HTTP 409')return 'HTTP 409 · Boshqa bot jarayoni ishlab turibdi. Uni to‘xtating.'
 if(/^HTTP [0-9]{3}$/.test(e?.message))return e.message
 return ''
}

import {options} from './options.mjs'
import {randomBytes} from 'node:crypto'
import {createInterface} from 'node:readline/promises'
import {pathToFileURL} from 'node:url'
import {api,digest,telegram,main,advice} from './owner.mjs'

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

async function connect(){
 const {SAHAR_USER,SAHAR_PASSWORD,SAHAR_OWNER_TOKEN,SAHAR_AI_KEY,SAHAR_AI_MODEL}=process.env
 const env={...options(process.env),SAHAR_USER,SAHAR_PASSWORD,SAHAR_OWNER_TOKEN}
 if(!SAHAR_PASSWORD||!SAHAR_OWNER_TOKEN)throw Error()
 if(process.env.SAHAR_SOURCE==='site'){env.SAHAR_SOURCE='site';delete env.SAHAR_CAMPAIGNS}
 const read=api(env)
 await probeServer(env,read)
 console.log('Sahar serveri va admin hisoboti tekshirildi.')
 if(SAHAR_AI_KEY){
  Object.assign(env,{SAHAR_AI_KEY,SAHAR_AI_MODEL,SAHAR_AI_URL:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'})
  await advice(env,{stats:{checks:2,net:10000},previousNet:8000})
  console.log('Gemini sinov raqamlariga javob berdi.')
 }
 const linked=await pair(telegram(env),url=>console.log('2 daqiqa ichida havolani oching va Start tugmasini bosing. Havolani ulashmang.\n'+url))
 const rl=createInterface({input:process.stdin,output:process.stdout})
 let answer
 try{
  answer=await rl.question('Telegram ID '+linked.owner+'. Ushbu shaxsiy chatga savdo hisobotlarini avtomatik yuborishga rozilik uchun ID ni qayta kiriting. Bekor qilish uchun Enter → ')
 }finally{rl.close()}
 if(answer!==linked.owner)return console.log('Bekor qilindi.')
 env.SAHAR_OWNER_ID=linked.owner
 env.SAHAR_LIVE='yes'
 console.log('Bot ishga tushmoqda. Telegramda /hisobot yuboring. To‘xtatish uchun Ctrl+C.')
 await main(env,linked,read)
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)
 connect().catch(e=>{
  console.error(({'Site login':'Sayt super_admin loginini tekshiring.','Site report':'Sayt POS hisoboti olinmadi.','Site totals':'Saytdagi jami va kanallar summasi mos emas.',Speech:'Azure Speech sozlamalarini tekshiring.',STT:'STT manzili, kaliti va modelini tekshiring.',Phone:'Telefon raqami va agent sozlamalarini tekshiring.',Budget:'Budjet 1 dan 1 trilliongacha butun so‘m bo‘lsin.',Webhook:'Bot boshqa tizimga ulangan. Alohida bot tanlang.',Expired:'Havola eskirdi. Qayta ishga tushiring.',
   'State owner mismatch':'Saqlangan egasi boshqa.','Bot mismatch':'Saqlangan bot boshqa.'})[e.message]||
   'Ulanmadi. Oxirgi bosqichdagi server, login, AI modeli yoki bot tokenini tekshiring.')
  process.exitCode=1
 })

import {snapshot} from './sample.mjs'
import {worker} from './owner.mjs'
import fs from 'node:fs'
import os from 'node:os'
const dir=fs.mkdtempSync(os.tmpdir()+'/sahar-')
let t=Date.parse('2026-12-29T21:00:00+05:00'),msg=0,button
const chat={id:11,type:'private'}
const bot=worker({env:{SAHAR_OWNER_ID:'11',SAHAR_CAMPAIGNS:"yes",SAHAR_CAMPAIGN_BUDGET:"50000"},file:dir+'/state',now:()=>t,stock:async()=>snapshot(undefined,t),read:async (date,b)=>date==="activate"?{id:b.id}:date==="result"?{checks:7,budget:50000,reserved:5500,returned:15000,net:300000,pending_count:1,pending_amount:1000,baskets:315000,discounts:4500}:({
 summary:{gross:date==='2026-12-29'?3450000:3000000,checks:99,warnings:1,returned:45000,discrepancies:0},shifts:[]}),
 tg:async(method,p)=>{
 if(method==='sendMessage'){
 console.log('\n'+p.text)
 if(p.reply_markup)button=p.reply_markup.inline_keyboard[1][0].callback_data
 return {chat,message_id:++msg}
 }
 if(method==='getUpdates')return [{update_id:1,callback_query:{id:'demo',data:button,from:{id:11},message:{chat,message_id:1}}}]
 console.log(p.text)
 }})
try{
 console.log('SAHAR.UZ · NAMUNA · Telegramga yuborilmagan')
 await bot.schedule();await bot.poll();for(const hours of [11,6,6]){t+=hours*3600000;await bot.schedule()}
}finally{fs.rmSync(dir,{recursive:true,force:true})}

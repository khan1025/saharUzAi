import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {transformSync} from 'esbuild';
async function compile(src){
 const out=transformSync(src,{loader:'ts',format:'esm',platform:'node'}).code;
 return import('data:text/javascript;base64,'+Buffer.from(out).toString('base64'));
}
const {createDirector,summarize,reviewBooks}=await compile(readFileSync('src/telegram/director.ts','utf8'));
const code=readFileSync('src/services/database.ts','utf8');
const method=name=>code.split('  public '+name+'(')[1].split('\n  }\n')[0];
const day='2026-12-30';
const {Demo}=await compile(`
const getTashkentDateString=()=>'2026-12-30',toCanonicalStatus=s=>s;
export class Demo {
 getDefaultBranchId(){return 'A'}
 getActivePosShift(){return null}
 getOrders(){return ['CANCELLED','NEW','DELIVERED','COMPLETED'].map((status,i)=>({
   status,business_date:'2026-12-30',total:5000,payment_status:i===3?'PAID':'PENDING',items:[],payment_method:'CARD'
 }))}
 getOfflineSales(){return [{netPaidAmount:38000,refundedAmount:8000,paymentMethod:'CASH',items:[]},
 {status:'CANCELLED',totalAmount:60000},{status:'REFUNDED',totalAmount:1000}]}
 isOnlineOrderRealizedPaid(${method('isOnlineOrderRealizedPaid')}
 }
 getPosDashboardReport(${method('getPosDashboardReport')}
 }
}`);
const data=(date=day)=>new Demo().getPosDashboardReport({date});
test('POS net, cancelled, full + partial refunds, inferred online',()=>{
 const d=data();
 assert.equal(d.totals.realizedRevenue,40000);
 assert.equal(d.totals.refundedAmount,9000);
 assert.equal(d.inferredPayments,5000);
 assert.equal(d.totals.totalTransactions,3);
 const r=summarize(d,day,'21:00');
 assert.match(r,/40 000/);assert.match(r,/5 000 so‘m yetkazilish/);assert.match(r,/Naqd 30 000/);
 assert.throws(()=>summarize(d,'2026-12-31','21:00'));
 d.totals.realizedRevenue=NaN;assert.throws(()=>summarize(d,day,'21:00'));
});
function setup(t,pages=undefined,notices=undefined){
 const dir=mkdtempSync(join(tmpdir(),'sahar-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const env={SAHAR_DIRECTOR:'yes',SAHAR_OWNER_ID:'22',SUPER_ADMIN_ID:'22',TELEGRAM_BOT_TOKEN:'test',
 SAHAR_PHONE:'yes',SAHAR_OWNER_PHONE:'+998000000000',SAHAR_TWILIO_NUMBER_ID:'n',SAHAR_AGENT_ID:'a',
 ELEVENLABS_API_KEY:'e',AZURE_SPEECH_KEY:'fake',AZURE_SPEECH_REGION:'eastus',SAHAR_DIRECTOR_STATE:dir,SAHAR_VOICE_AT:'21:00'};
 const state={time:Date.parse(day+'T16:00:00Z'),active:true,fail:false};
 const texts=[],calls=[],voice=[];
 const api=async(url,o)=>{
 if(url.includes('speech.microsoft.com'))return new Response('audio',{status:state.fail?503:200,headers:{'content-type':'audio/mpeg'}});
 if(url.includes('elevenlabs.io'))calls.push(JSON.parse(o.body));
 else {assert.equal(o.body.get('chat_id'),'22');assert.equal(o.body.get('protect_content'),'true');
 if(url.endsWith('sendVoice'))voice.push(o.body.get('voice'));else texts.push(o.body.get('text'));}
 return Response.json({ok:true,success:true});
 };
 const make=()=>createDirector(env,data,()=>state.active,api,()=>state.time,pages,notices);
 const d=make();
 const send=(text,m={})=>d.handle({text,from:{id:22},chat:{id:22,type:'private'},date:state.time/1000,...m});
 const confirm=()=>texts.at(-1).match(/\/tasdiq \d{6}/)[0];
 return {make,d,env,state,send,texts,calls,voice,confirm};
}
test('existing commands pass through, group / stranger / stale / revoked denied',async t=>{
 const {send,state,texts,env}=setup(t);
 for(const cmd of ['/start','/hisobot','/orders','/jarvis'])assert.equal(await send(cmd),false);
 for(const m of [{date:1},{from:{id:23}},{chat:{id:22,type:'group'}},{chat:{id:21,type:'private'}}])await send('/kunlik',m);
 state.active=false;await send('/kunlik');assert.equal(texts.length,0);
 state.active=true; await send('/kunlik');assert.match(texts[0],/40 000/);
 env.SAHAR_DIRECTOR='no';assert.equal(await send('/kunlik'),false);
});
test('voice file and rate limit',async t=>{
 const {send,voice}=setup(t);await send('/ovoz');await send('/ovoz');assert.equal(voice.length,1);assert.equal(voice[0].type,'audio/mpeg');
});
test('voice failure falls back to text',async t=>{
 const {send,state,texts}=setup(t);state.fail=true;await send('/ovoz');assert.match(texts[0],/40 000/);
});
test('Tashkent schedule once across restart',async t=>{
 const {make,d,state,voice}=setup(t);state.time-=60000;await d.tick();assert.equal(voice.length,0);
 state.time+=60000;await Promise.all([d.tick(),make().tick()]);await make().tick();assert.equal(voice.length,1);
});
test('cancel, expiry, bad pin, disabled',async t=>{
 const {send,state,calls,confirm,env}=setup(t);
 await send('/call');let cmd=confirm();await send('/call_bekor');await send(cmd);
 await send('/call');cmd=confirm();state.time+=121000;await send(cmd);
 await send('/call');await send('/tasdiq 0');env.SAHAR_PHONE='no';await send('/call');assert.equal(calls.length,0);
});
test('fixed destination, replay, daily cap, totals private',async t=>{
 const {send,calls,confirm,env}=setup(t);await send('/call +000');const cmd=confirm();
 assert.equal(calls.length,0);await send(cmd);await send(cmd);await send('/call');await send(confirm());
 assert.equal(calls.length,1);assert.equal(calls[0].to_number,env.SAHAR_OWNER_PHONE);
 assert.ok(!JSON.stringify(calls).includes('40 000'));
});
test('opted in totals',async t=>{
 const {send,calls,confirm,env}=setup(t);env.SAHAR_CALL_TOTALS='yes';await send('/call');await send(confirm());
 assert.match(calls[0].conversation_initiation_client_data.dynamic_variables.sahar_report,/40 000/);
});
const register={id:'1',business_date:day,branch:'Chilonzor',status:'CLOSED',total_sales:90000,shift:'kunlik',cash_difference:0};
const closing={id:'2',date:day,status:'CLOSED',total_sales:90000,expenses_total:15000,cash_difference:-1200};
const accounts={closings:[closing],registers:[register],entries:[]};
test('missing POS does not erase daily closing or invent zero sales',()=>{
 const s=data();s.books=accounts;s.inferredPayments=0;s.offline.revenue=0;s.online.realizedRevenue=0;
 for(const k in s.totals)s.totals[k]=0;
 const msg=summarize(s,day,'22:00');
 assert.match(msg,/yopishdagi savdo 90 000/);assert.match(msg,/manfiy 1 200/);
 assert.doesNotMatch(msg,/savdo 0 so‘m|180 000|O‘rtacha xarid/);
});
test('POS variance, cancelled and unrelated records',()=>{
 const other={...register,id:'3',total_sales:77777};
 const msg=reviewBooks({...accounts,registers:[register,{...other,status:'CANCELLED'},{...other,business_date:'2026-12-28'}]},day,40000,3);
 assert.match(msg,/tafovut 50 000/);assert.match(msg,/1 ta kassa hisobotida 90 000/);
 assert.doesNotMatch(msg,/77 777|130 000/);
});
test('overlapping shifts, duplicate closings or negative figures do not produce totals',()=>{
 for(const row of [{...register,id:'2',shift:'AM'},register,{...register,total_sales:-5,id:'2',branch:'B'}]){
 const msg=reviewBooks({...accounts,closings:[closing,closing],registers:[register,row]},day,0,0);
 assert.match(msg,/qo‘shilmadi/);assert.doesNotMatch(msg,/90 000/);
 }
});
test('distinct shifts, confirmed entries and reversals',()=>{
 const tx={id:'a',status:'COMPLETED',date:day};
 const msg=reviewBooks({closings:[],registers:[{...register,shift:'AM'},{...register,id:'2',shift:'PM'}],
 entries:[tx,tx,{...tx,id:'b'},{...tx,id:'c',reverses_transaction_id:'b'},{...tx,id:'d',status:'PENDING'}]},day,0,0);
 assert.match(msg,/180 000/);assert.match(msg,/operatsiyalari 1 ta/);
});
test('yesterday rolls back across Tashkent new year',async t=>{
 const {state,send,texts}=setup(t);state.time=Date.parse('2026-12-31T19:05:00Z');
 await send('/kecha');assert.match(texts[0],/2026-12-31/);assert.doesNotMatch(texts[0],/00:05/);
});
test('only owner reads Java reports and receives every page',async t=>{
 const reads=[];
 const {send,texts}=setup(t,async (cmd,date)=>{reads.push([cmd,date]);return ['a','b']});
 for(const cmd of ['filial','jamoa','smena','qoldiq']){
   await send('/'+cmd,{from:{id:33}});
   await send('/'+cmd,{chat:{type:'group',id:22}});
   await send('/'+cmd);
 }
 assert.deepEqual(reads,['filial','jamoa','smena','qoldiq'].map(c=>[c,day]));
 assert.deepEqual(texts,Array(4).fill(['a','b']).flat());
});
test('tomorrow plan and voice independent across restart and year boundary',async t=>{
 const {send,make,d,env,state,texts,voice}=setup(t);
 env.SAHAR_PLAN_AT='21:00';
 state.time+=86400000;
 await d.tick();await make().tick();
 assert.equal(texts.length,1);assert.equal(voice.length,1);
 assert.match(texts[0],/2027-01-01/);assert.match(texts[0],/9 000/);
 await send('/reja');assert.equal(texts.length,2);
 state.time-=86400000;await send('/reja');assert.match(texts.at(-1),/5 000/);
});
test('private Gemini request is opt-in and never blocks local commands',async()=>{
 const messages=[],requests=[];
 const env={SAHAR_DIRECTOR:'yes',SAHAR_OWNER_ID:'22',SUPER_ADMIN_ID:'22',TELEGRAM_BOT_TOKEN:'test',GEMINI_API_KEY:'fake',SAHAR_GEMINI_MODEL:'fixture'};
 let done;
 const pending=new Promise(resolve=>done=resolve);
 const now=Date.parse(day+'T16:00:00Z');
 const d=createDirector(env,data,()=>true,async(url,o)=>{
  if(url.includes('googleapis.com')){requests.push(o.body);await pending;return Response.json({candidates:[{content:{parts:[{thought:true,text:'hidden'},{text:'Advice'}]}}]});}
  messages.push(o.body.get('text'));return Response.json({ok:true});
 },()=>now);
 const send=(text,id=22)=>d.handle({text,from:{id},chat:{type:'private',id},date:now/1000});
 const flush=()=>new Promise(r=>setImmediate(r));
 await send('/savol test');await flush();assert.equal(requests.length,0);
 env.SAHAR_GEMINI='yes';
 await send('/savol stranger',23);await send('/savol salom');await flush();
 await send('/kunlik');assert.match(messages.at(-1),/40 000/);
 assert.equal(requests.length,1);assert.match(requests[0],/salom/);assert.doesNotMatch(requests[0],/40 000|stranger/);
 done();await flush();assert.match(messages.at(-1),/Advice/);assert.doesNotMatch(messages.at(-1),/hidden/);
 await send('/maslahat');await flush();assert.match(requests[1],/40 000/);
});
test('chat keeps three pairs only, excludes strangers and expires',async()=>{
 let now=Date.parse(day+'T16:00:00Z');
 const requests=[];
 const env={SAHAR_DIRECTOR:'yes',SAHAR_OWNER_ID:'22',SUPER_ADMIN_ID:'22',TELEGRAM_BOT_TOKEN:'test',SAHAR_GEMINI:'yes',GEMINI_API_KEY:'test',SAHAR_GEMINI_MODEL:'fixture'};
 const d=createDirector(env,data,()=>true,async(url,o)=>{
   if(!url.includes('googleapis.com'))return Response.json({ok:true});
   requests.push(JSON.parse(o.body).contents);
   return Response.json({candidates:[{content:{parts:[{text:'reply'}]}}]});
 },()=>now);
 async function send(text,id=22){
   const result=await d.handle({text,from:{id},chat:{id,type:'private'},date:now/1000});
   await new Promise(resolve=>setImmediate(resolve));return result;
 }
 assert.equal(await send('private'),false);
 await send('/suhbat');await send('other',33);await send('/kunlik');
 for(let i=0;i<5;i++)await send('question'+i);
 assert.deepEqual(requests.map(x=>x.length),[1,3,5,7,7]);
 assert.equal(requests.at(-1)[0].parts[0].text,'question1');
 await send('/tozalash');await send('again');assert.equal(requests.at(-1).length,1);
 now+=900000;assert.equal(await send('late'),false);
 await send('/suhbat');await send('/yopish');assert.equal(await send('closed'),false);
});
test('private alerts: urgent orders, text before voice, dedup after restart, no personal data',async t=>{
 const item={createdAt:day+'T15:45:00Z',bodyUz:'private',data:{audience:'ADMIN',eventKey:'order_delayed'}};
 const rows=[item,{...item,read:true},{...item,customerId:'c'},{...item,isArchived:true},
   {...item,data:{...item.data,isTest:true}},{...item,createdAt:'2025-01-01'},
   {...item,priority:'CRITICAL',data:{audience:'ADMIN',category:'system',eventKey:'private'}}];
 const {send,make,d,env,state,texts,voice,calls}=setup(t,undefined,()=>rows);
 env.SAHAR_VOICE_AT='';env.SAHAR_ALERTS='voice';
 await Promise.all([d.tick(),d.tick()]);
 assert.equal(texts.length,1);assert.match(texts[0],/2 ta. Shoshilinch 1 ta/);
 assert.doesNotMatch(texts[0],/private/);assert.equal(voice.length,1);
 await make().tick();assert.equal(texts.length,1);
 state.time+=61000;state.fail=true;
 rows.push({...item,createdAt:new Date(state.time).toISOString()});
 await d.tick();assert.equal(texts.length,2);assert.equal(voice.length,1);
 await send('/muammo',{from:{id:23}});assert.equal(texts.length,2);
 await send('/muammo');assert.match(texts[2],/3 ta/);assert.equal(calls.length,0);
});

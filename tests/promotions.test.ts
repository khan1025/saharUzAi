import test from 'node:test';
import assert from 'node:assert/strict';
import {promotions} from '../src/telegram/promotions';
import {snapshot,sample} from '../sahar-admin/automation/sample.mjs';
const day='2026-12-29';
function make(){
 let clock=Date.parse(day+'T10:00:00+05:00');
 const stock={...snapshot(sample(),clock),revision:1};
 const writes:any[]=[];
 const env={SAHAR_CAMPAIGNS:'yes',SAHAR_CAMPAIGN_BUDGET:'10000'};
 const handle=promotions(env,async(path,body:any,allowed)=>{
   if(path==='snapshot')return stock;
   assert.ok(allowed?.());writes.push(body);return {id:body.id};
 },()=>clock);
 const send=(cmd:string,arg='')=>handle(cmd,day,arg,()=>true);
 const code=async()=> (await send('aksiya'))[0].match(/aksiya_ha (\d{6})/)![1];
 return {stock,env,handle,writes,send,code,advance:()=>clock+=120000};
}
test('campaign requires fresh one-use approval and respects cost floor',async()=>{
 const {handle,code,writes,send}=make();
 await assert.rejects(handle('aksiya',day));
 const pin=await code();assert.equal(writes.length,0);
 await send('aksiya_ha',pin);await send('aksiya_ha',pin);
 assert.equal(writes.length,1);assert.equal(writes[0].sku,'SH-1');assert.equal(writes[0].price,9500);
});
for(const why of ['expired','price','cancel','budget','revision','wrong']){
 test('campaign is blocked on '+why,async()=>{
  const {code,writes,send,advance,stock,env}=make();
  const pin=await code();
  if(why==='expired')advance();
  if(why==='price')stock.data=stock.data.replaceAll('10000','12000');
  if(why==='cancel')await send('aksiya_yoq');
  if(why==='budget')env.SAHAR_CAMPAIGN_BUDGET='8000';
  if(why==='revision')stock.revision++;
  if(why==='wrong')await send('aksiya_ha','000000');
  await send('aksiya_ha',pin);assert.equal(writes.length,0);
 });
}

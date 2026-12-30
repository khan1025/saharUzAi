// Only dial the preconfigured owner. Never infer a destination from a message.
export function ready(e){
 return e.SAHAR_LIVE==='yes'&&e.SAHAR_PHONE==='yes'&&/^\+[1-9]\d{7,14}$/.test(e.SAHAR_OWNER_PHONE||'')&&
  [e.ELEVENLABS_API_KEY,e.SAHAR_AGENT_ID,e.SAHAR_TWILIO_NUMBER_ID].every(v=>typeof v==='string'&&v.trim().length>0)
}
export function briefing(r,includeTotals){
 if(!includeTotals)return 'Hisobot uchun Telegramdagi shaxsiy chatda /hisobot buyrug‘ini tavsiya eting. Raqamlarni aytmang. Savdo rejalari haqida umumiy maslahat bering.'
 return r.report+'\nBugungi oraliq hisob kechagi to‘liq kun bilan solishtirilgan.\nTavsiya: '+r.tasks.slice(0,3).join(' ')
}
export async function dial(e,r){
 if(!ready(e))throw Error('Phone disabled')
 const data={agent_id:e.SAHAR_AGENT_ID,agent_phone_number_id:e.SAHAR_TWILIO_NUMBER_ID,to_number:e.SAHAR_OWNER_PHONE,
  call_recording_enabled:false,conversation_initiation_client_data:{dynamic_variables:{sahar_report:briefing(r,e.SAHAR_CALL_TOTALS==='yes')}}}
 const response=await fetch('https://api.elevenlabs.io/v1/convai/twilio/outbound-call',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),
  headers:{'content-type':'application/json','xi-api-key':e.ELEVENLABS_API_KEY},body:JSON.stringify(data)})
 if(!response.ok||(await response.json()).success!==true)throw Error('Call not confirmed')
}

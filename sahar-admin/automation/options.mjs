import {ready} from './calls.mjs'
export function options(input){
 const out={}
 if(input.SAHAR_SPEECH_REGION!==undefined||input.SAHAR_SPEECH_KEY!==undefined){
  if(!/^[a-z0-9]+$/.test(input.SAHAR_SPEECH_REGION||'')||!input.SAHAR_SPEECH_KEY?.trim())throw Error('Speech')
  out.SAHAR_SPEECH_REGION=input.SAHAR_SPEECH_REGION
  out.SAHAR_SPEECH_KEY=input.SAHAR_SPEECH_KEY
 }
 if([input.SAHAR_STT_URL,input.SAHAR_STT_KEY,input.SAHAR_STT_MODEL].some(x=>x!==undefined)){
  let u
  try{u=new URL(input.SAHAR_STT_URL)}catch{throw Error('STT')}
  if(u.protocol!=='https:'||u.username||u.password||!input.SAHAR_STT_KEY?.trim()||!input.SAHAR_STT_MODEL?.trim())throw Error('STT')
  for(const k of ['SAHAR_STT_URL','SAHAR_STT_KEY','SAHAR_STT_MODEL'])out[k]=input[k]
 }
 if(input.SAHAR_PHONE==='yes'){
  if(!ready({...input,SAHAR_LIVE:'yes'}))throw Error('Phone')
  for(const k of ['SAHAR_PHONE','SAHAR_OWNER_PHONE','SAHAR_AGENT_ID','SAHAR_TWILIO_NUMBER_ID','ELEVENLABS_API_KEY','SAHAR_AUTO_CALL','SAHAR_CALL_TOTALS'])out[k]=input[k]
 }
 if(input.SAHAR_CAMPAIGNS==='yes'){
  const budget=input.SAHAR_CAMPAIGN_BUDGET
  if(!/^[1-9]\d*$/.test(budget)||Number(budget)>1e12)throw Error('Budget')
  Object.assign(out,{SAHAR_CAMPAIGNS:'yes',SAHAR_CAMPAIGN_BUDGET:budget})
 }
 return out
}

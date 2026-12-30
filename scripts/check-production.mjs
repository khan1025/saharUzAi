import {existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export function issues(e){
  const errors=[];
  for(const key of ['TELEGRAM_BOT_TOKEN','SUPER_ADMIN_LOGIN','SUPER_ADMIN_ID','SUPER_ADMIN_PASSWORD_HASH','CUSTOMER_SESSION_SECRET','TELEGRAM_WEBAPP_URL']){
    if(!e[key]?.trim())errors.push(key);
  }
  if(!/^[1-9]\d{0,15}$/.test(e.SUPER_ADMIN_ID||''))errors.push('SUPER_ADMIN_ID');
  if(!/^[0-9a-f]{64}$/i.test(e.SUPER_ADMIN_PASSWORD_HASH||''))errors.push('SUPER_ADMIN_PASSWORD_HASH');
  if(!/^\d+:[\w-]{30,}$/.test(e.TELEGRAM_BOT_TOKEN||''))errors.push('TELEGRAM_BOT_TOKEN');
  for(const key of ['CUSTOMER_SESSION_SECRET','JWT_SECRET','POSTGRES_PASSWORD','JAVA_PASSWORD']){
    if((e[key]?.trim().length||0)<24)errors.push(key);
  }
  if(new Set([e.JWT_SECRET,e.CUSTOMER_SESSION_SECRET,e.POSTGRES_PASSWORD,e.JAVA_PASSWORD]).size!==4)errors.push('duplicate secrets');
  for(const key of ['SAHAR_PLAN_AT','SAHAR_VOICE_AT'])if(e[key]&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(e[key]))errors.push(key);
  if(e.SAHAR_VOICE_AT&&(!e.AZURE_SPEECH_KEY||!e.AZURE_SPEECH_REGION))errors.push('Azure Speech');
  if(e.SAHAR_GEMINI==='yes'&&(!e.GEMINI_API_KEY||!/^[a-zA-Z0-9._-]{1,100}$/.test(e.SAHAR_GEMINI_MODEL||'')))errors.push('Gemini');
  if(e.SAHAR_PHONE==='yes'&&(!e.ELEVENLABS_API_KEY||!e.SAHAR_AGENT_ID||!e.SAHAR_TWILIO_NUMBER_ID||!/^\+[1-9]\d{7,14}$/.test(e.SAHAR_OWNER_PHONE||'')))errors.push('Phone');
  const budget=Number(e.SAHAR_CAMPAIGN_BUDGET);
  if(e.SAHAR_CAMPAIGNS==='yes'&&(!Number.isSafeInteger(budget)||budget<=0||budget>1e12))errors.push('SAHAR_CAMPAIGN_BUDGET');
  if(e.SAHAR_WEB_CAMPAIGNS==='yes'){
    try{
      const sites=JSON.parse(e.SAHAR_WEB_SITES||'{}');
      const values=Object.values(sites);
      if(e.SAHAR_CAMPAIGNS!=='yes'||Array.isArray(sites)||!values.length||
        values.some(n=>!Number.isSafeInteger(n)||n<0)||new Set(values).size!==values.length)errors.push('SAHAR_WEB_SITES');
    }catch{errors.push('SAHAR_WEB_SITES')}
  }
  if(e.SAHAR_TEST_APP_ONLY==='1')errors.push('SAHAR_TEST_APP_ONLY');
  return [...new Set(errors)];
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const errors=issues(process.env);
  const {vpsOrigin}=await import('../src/telegram/vpsOrigin.ts');
  try{vpsOrigin({...process.env,SAHAR_VPS:'yes'})}catch{errors.push('TELEGRAM_WEBAPP_URL')}
  if(!existsSync('data/sahar_central_db.json'))errors.push('data/sahar_central_db.json');
  if(errors.length){console.error('Tekshiring',errors.join(', '));process.exitCode=1}
  else console.log('Mahalliy sozlamalar mavjud. Tashqi xizmatlar hali tekshirilmadi.');
}

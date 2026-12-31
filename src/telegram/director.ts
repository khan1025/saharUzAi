import {randomInt} from 'node:crypto';
import {existsSync, readFileSync, renameSync, mkdirSync, writeFileSync} from 'node:fs';
import {join, isAbsolute} from 'node:path';

type Books = {
  closings: {id:string;date:string;status:string;total_sales:number;expenses_total:number;cash_difference:number}[];
  registers: {id:string;business_date:string;status:string;total_sales:number;cash_difference:number;branch:string;branch_id?:string;shift?:string}[];
  entries: {date:string;id:string;status?:string;is_reversal?:boolean;reverses_transaction_id?:string}[];
};

export function reviewBooks(b:Books,day:string,net:number,count:number){
  const lines:string[]=[];
  const amount=(n:number)=>Number.isFinite(n)&&n>=0;
  const closed=b.closings.filter(c=>c.date===day);
  if(closed.length>1)lines.push('Bir kunga bir nechta yopish topildi. Yakuniy summa aniqlanmadi.');
  else if(closed[0]?.status==='CLOSED'){
    const c=closed[0];
    if(!amount(c.total_sales))lines.push('Yopishdagi savdo summasini tekshiring.');
    else{
      lines.push('Kunlik yopishdagi savdo '+money(c.total_sales)+'.');
      if(count>0 && Math.abs(c.total_sales-net)>=0.5)
        lines.push('Panel bilan tafovut '+money(Math.abs(c.total_sales-net))+'. Qaytarish va onlayn to‘lovlarni solishtiring.');
    }
    if(amount(c.expenses_total))lines.push('Yopishdagi xarajatlar '+money(c.expenses_total)+'.');
    if(Number.isFinite(c.cash_difference)&&c.cash_difference!==0)
      lines.push('Kassa farqi '+(c.cash_difference>0?'musbat ':'manfiy ')+money(Math.abs(c.cash_difference))+'.');
  }else lines.push(closed.length?'Kun yopilmagan.':'Kunlik yopish topilmadi.');
  const rows=b.registers.filter(r=>r.business_date===day&&r.status!=='CANCELLED');
  const final=rows.filter(r=>r.status==='CLOSED'||r.status==='RECONCILED');
  if(rows.length!==final.length)lines.push('Yakunlanmagan kassa hisobotlari '+(rows.length-final.length)+' ta.');
  if(final.length){
    const seen=new Set<string>(), shifts=new Map<string,Set<string>>();
    let sum=0, conflicts=false, discrepancies=0;
    for(const r of final){
      const branch=(r.branch_id||r.branch||'').trim().toLowerCase();
      const shift=(r.shift||'').trim().toLowerCase();
      const daily=['','all','kunlik'].includes(shift);
      const group=shifts.get(branch)||new Set<string>();
      if(!r.id || seen.has(r.id)||!branch || ['all','barcha filiallar'].includes(branch)&&final.length>1 ||
         group.has(shift)||group.has('kunlik')||(daily&&group.size>0)||!amount(r.total_sales)){
        conflicts=true;break;
      }
      seen.add(r.id);group.add(daily?'kunlik':shift);shifts.set(branch,group);
      sum+=r.total_sales;
      if(Number.isFinite(r.cash_difference)&&r.cash_difference!==0)discrepancies++;
    }
    if(final.some(r=>!!r.branch_id)!==final.every(r=>!!r.branch_id))conflicts=true;
    if(conflicts||!Number.isFinite(sum))lines.push('Kassa hisobotlarida takrorlanish yoki noaniqlik bor. Summalar qo‘shilmadi.');
    else{
      lines.push('Yakunlangan '+final.length+' ta kassa hisobotida '+money(sum)+'.');
      if(discrepancies)lines.push('Kassa farqi bor hisobotlar '+discrepancies+' ta.');
    }
  }
  const reversed=new Set(b.entries.map(e=>e.reverses_transaction_id).filter(Boolean));
  const ids=new Set(b.entries.filter(e=>e.date===day&&e.id&&e.status==='COMPLETED'&&!e.is_reversal&&
    !e.reverses_transaction_id&&!reversed.has(e.id)).map(e=>e.id));
  if(ids.size)lines.push('Tasdiqlangan buxgalteriya operatsiyalari '+ids.size+' ta.');
  if(final.length||closed.length||ids.size)lines.push('Manbalar alohida ko‘rsatilgan. Ularni bir-biriga qo‘shmang.');
  return lines.join('\n');
}

type Snapshot = {
  books?:Books;
  bridge?:{checks:number;gross:number;returned:number;differences:number}|null;
  startDate:string; endDate:string; inferredPayments:number;
  offline:{revenue:number};
  online:{realizedRevenue:number; pendingOrdersCount:number; cancelledOrdersCount:number};
  totals:{realizedRevenue:number; totalTransactions:number; refundedAmount:number; averageCheck:number;
    cashAmount:number; cardAmount:number; clickAmount:number; paymeAmount:number; otherAmount:number};
};
type Message = {from?:{id:number;is_bot?:boolean};chat:{id:number;type:string};date:number;text?:string};
const money = (v:number) => Math.round(v).toLocaleString('en-US').replaceAll(',', ' ')+' so‘m';
function clock(ms:number){
  const local = new Date(ms + 5*3600000).toISOString(); // Asia/Tashkent UTC+5
  return {day:local.slice(0,10),time:local.slice(11,16)};
}
export function summarize(s:Snapshot, day:string, time:string){
  const t=s.totals, o=s.online, off=s.offline.revenue;
  const methods=[t.cashAmount,t.cardAmount,t.clickAmount,t.paymeAmount,t.otherAmount];
  if(s.startDate!==day || s.endDate!==day ||
    [off,o.realizedRevenue,o.pendingOrdersCount,o.cancelledOrdersCount,s.inferredPayments,
      t.realizedRevenue,t.refundedAmount,t.averageCheck,t.totalTransactions,...methods]
      .some(v=>!Number.isFinite(v)||v<0) ||
    Math.abs(t.realizedRevenue-off-o.realizedRevenue)>0.01 || s.inferredPayments>o.realizedRevenue)
    throw Error('Invalid snapshot');
  const delta=t.realizedRevenue-methods.reduce((a,b)=>a+b,0);
  const b=s.bridge;
  const brief=[
    'SAHAR. '+day+(time?', Toshkent vaqti '+time:'')+'. Barcha filiallar.',
    b===null?'Kassa 9.3.7 ma’lumotlari o‘qilmadi. Zaxirani tekshiring.':
    b && (b.checks || b.returned || b.differences)
      ? 'Kassa 9.3.7 alohida. Serverga kelgan cheklar '+b.checks+' ta. Yalpi '+money(b.gross)+
        ', qaytarish '+money(b.returned)+', sof '+money(b.gross-b.returned)+'. Farqli smenalar '+b.differences+
        ' ta. Takroriy hisobdan saqlanish uchun panel summasiga qo‘shilmadi.':'',
    s.books?reviewBooks(s.books,day,t.realizedRevenue,t.totalTransactions):'',
    t.totalTransactions>0?'Paneldagi sof savdo '+money(t.realizedRevenue)+'. Bu foyda emas.':'POS va onlayn panelda hisoblangan savdo yo‘q. Kunlik tushum tasdiqlanmagan.',
    t.totalTransactions>0?'POS savdosi '+money(off)+', onlayn '+money(o.realizedRevenue)+'.':'',
    t.totalTransactions>0?'Savdolar soni '+t.totalTransactions+'. O‘rtacha xarid '+money(t.averageCheck)+'.':'',
    t.refundedAmount>0?'Shu savdolarga qaytarishlar '+money(t.refundedAmount)+'.':'',
    'Jarayonda '+o.pendingOrdersCount+' ta, bekor qilingan '+o.cancelledOrdersCount+' ta onlayn buyurtma.',
    s.inferredPayments>0 ? 'Diqqat. Onlayn savdodan '+money(s.inferredPayments)+' yetkazilish holatiga ko‘ra hisoblangan. To‘lovni tekshiring.' : '',
    Math.abs(delta)>=0.5 ? 'To‘lov turlari va savdo o‘rtasida '+money(Math.abs(delta))+' farq bor. Kassani solishtiring.' : '',
    t.totalTransactions===0 ? 'Kassalar ulanishini tekshiring.' : ''
  ].filter(Boolean).join('\n');
  if(!t.totalTransactions)return brief;
  return brief+'\n'+methods.map((v,i)=>['Naqd','Karta','Click','Payme','Boshqa'][i]+' '+money(v)).join('. ')+'.';
}
export function createDirector(e:NodeJS.ProcessEnv, read:(day:string)=>Snapshot,
  active:(id:string)=>boolean, request:typeof fetch=fetch, now:()=>number=Date.now,
  pages?:(cmd:string,day:string,arg?:string,allowed?:()=>boolean)=>Promise<string[]>,
  notices:()=>Array<{createdAt:string;data?:Record<string,unknown>;customerId?:string;priority?:string;read?:boolean;status?:string;isArchived?:boolean}>=()=>[]){
  const id=e.SAHAR_OWNER_ID?.trim()||'';
  const allowed=()=>e.SAHAR_DIRECTOR==='yes' && /^[1-9]\d{0,15}$/.test(id) &&
    id===(e.SUPER_ADMIN_ID||e.SUPER_ADMIN_TELEGRAM_ID||'').trim() &&
    !!e.TELEGRAM_BOT_TOKEN?.trim() && active(id);
  let ticket:{pin:string;expires:number;day:string;report:string}|undefined;
  let busy=false, next=0, started=false;
  function claim(key:string){
    const dir=e.SAHAR_DIRECTOR_STATE;
    if(!dir || !isAbsolute(dir)) throw Error('No private state directory');
    mkdirSync(dir,{recursive:true,mode:0o700});
    try {writeFileSync(join(dir,key),'attempt',{mode:0o600,flag:'wx'});return true;}
    catch(err){if((err as NodeJS.ErrnoException).code==='EEXIST')return false;throw err;}
  }
  async function telegram(text:string,audio?:Blob){
    if(!allowed())throw Error('Disabled');
    const form=new FormData();
    form.set('chat_id',id);
    form.set('protect_content','true');
    if(audio)form.set('voice',audio,'sahar.mp3');
    else form.set('text',text);
    const res=await request('https://api.telegram.org/bot'+e.TELEGRAM_BOT_TOKEN+'/'+(audio?'sendVoice':'sendMessage'),
      {method:'POST',body:form,redirect:'error',signal:AbortSignal.timeout(15000)});
    if(!res.ok || (await res.json()).ok!==true)throw Error('Telegram');
  }
  const incidentHints:Record<string,string> = {
    order_delayed:'Buyurtma kechikdi. Operator bilan holatini tekshiring.',
    delivery_delayed:'Yetkazish kechikdi. Kuryer bilan bog‘laning.',
    product_low_stock:'Mahsulot kamaydi. Ombor qoldig‘ini tekshiring.',
    product_out_of_stock:'Mahsulot tugadi. Ta’minotni tekshiring.',
    payment_failed:'To‘lov amalga oshmadi. Qayta undirishdan oldin bank holatini tekshiring.',
    cash_discrepancy:'Kassada tafovut bor. Smena va cheklar bilan solishtiring.',
    critical_api_error:'Server xatosi. Xizmatlar holatini tekshiring.',
    system_error:'Tizim xatosi. Server jurnalini tekshiring.',
    multiple_failed_logins:'Kirishda takroriy xatolar. Hisob xavfsizligini tekshiring.',
    branch_daily_report_failed:'Filial hisoboti kelmadi. Sinxronlashni tekshiring.'
  };
  const categories:Record<string,string> = {orders:'Buyurtmalar',inventory:'Ombor',products:'Mahsulotlar',
    finance:'Moliya',pos:'Kassa',branches:'Filiallar',customers:'Mijozlar',delivery:'Yetkazish',admins:'Jamoa',
    reports:'Hisobotlar',system:'Tizim',security:'Xavfsizlik',ai:'SAHAR AI'};
  // Keep customer details, raw messages and arbitrary content out of Telegram and TTS.
  function digest(ms:number,since:number){
    const groups=new Map<string,number>();
    let count=0, critical=0;
    for(const n of notices()){
      const at=Date.parse(n.createdAt);
      if(!Number.isFinite(at)||at<=since||at>ms||n.customerId||n.data?.audience!=='ADMIN'||n.data.isTest||
         n.read||n.status==='read'||n.isArchived)continue;
      const key=String(n.data.eventKey), cat=String(n.data.category);
      const known=Object.hasOwn(incidentHints,key);
      if(!known && n.priority!=='HIGH' && n.priority!=='CRITICAL')continue;
      const hint=key==='POS937_DIFFERENCE'?'Kassa 9.3.7 smenasida pul farqi bor. Nazorat bo‘limini tekshiring.':known?incidentHints[key]:(Object.hasOwn(categories,cat)?categories[cat]:'Tizim')+' bo‘limini tekshiring.';
      groups.set(hint,(groups.get(hint)||0)+1);
      count++;
      if(n.priority==='CRITICAL')critical++;
    }
    if(!count)return '';
    return ['SAHAR AI. O‘qilmagan muhim bildirishnomalar '+count+' ta. Shoshilinch '+critical+' ta.',
      ...Array.from(groups,([label,n])=>n+' ta. '+label),'Tafsilotlar admin panelidagi Bildirishnomalar bo‘limida.'].join('\n');
  }
  const monitoring=()=>e.SAHAR_ALERTS==='text'||e.SAHAR_ALERTS==='voice';
  let checking=false,checkAfter=0;
  async function checkNotices(ms:number){
    if(!monitoring()||checking||ms<checkAfter)return;
    checking=true;
    checkAfter=ms+60000;
    try{
      const dir=e.SAHAR_DIRECTOR_STATE;
      if(!dir||!isAbsolute(dir))throw Error('Missing state');
      mkdirSync(dir,{recursive:true,mode:0o700});
      const file=join(dir,'owner-'+id+'-alerts.json');
      let since=ms-86400000;
      if(existsSync(file)){
        const cursor=Number(readFileSync(file,'utf8'));
        if(!Number.isSafeInteger(cursor)||cursor>ms)throw Error('Invalid alert cursor');
        since=Math.max(since,cursor);
      }
      const summary=digest(ms,since);
      if(!summary)return;
      await telegram(summary);
      writeFileSync(file+'.tmp',String(ms),{mode:0o600});
      renameSync(file+'.tmp',file);
      if(e.SAHAR_ALERTS==='voice')await reportVoice(summary,true);
    }finally{checking=false;}
  }
  async function reportVoice(report:string,alreadySent=false){
    if(!allowed())return;
    const key=e.AZURE_SPEECH_KEY, region=e.AZURE_SPEECH_REGION;
    if(!key||!region||!/^[a-z0-9]{2,32}$/.test(region))return alreadySent?undefined:telegram('Ovoz sozlanmagan.\n'+report);
    try{
      const res=await request('https://'+region+'.tts.speech.microsoft.com/cognitiveservices/v1',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'Ocp-Apim-Subscription-Key':key,'Content-Type':'application/ssml+xml',
          'X-Microsoft-OutputFormat':'audio-16khz-32kbitrate-mono-mp3','User-Agent':'SaharDirector'},
        body:
          '<speak version="1.0" xml:lang="uz-UZ"><voice name="uz-UZ-MadinaNeural">' +
          report.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;') +
          '</voice></speak>'
      });
      if(!res.ok||!/^audio\//i.test(res.headers.get('content-type')||''))throw Error();
      const audio=await res.blob();
      if(!audio.size||audio.size>5000000)throw Error();
      await telegram('',audio);
    }catch{if(!alreadySent)await telegram('Ovoz yetkazilishi tasdiqlanmadi.\n'+report);}
  }
  const ready=()=>e.SAHAR_PHONE==='yes' && !!e.ELEVENLABS_API_KEY && !!e.SAHAR_AGENT_ID &&
    !!e.SAHAR_TWILIO_NUMBER_ID && /^\+[1-9]\d{7,14}$/.test(e.SAHAR_OWNER_PHONE||'');
  async function call(day:string,report:string){
    if(!allowed()||!ready()||clock(now()).day!==day)return;
    if(!claim(day+'-call'))return telegram('Bugun qo‘ng‘iroqqa urinish bo‘lgan. Takrorlanmaydi.');
    let ok=false;
    try{
      const res=await request('https://api.elevenlabs.io/v1/convai/twilio/outbound-call',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{'xi-api-key':e.ELEVENLABS_API_KEY!,'Content-Type':'application/json'},
        body:JSON.stringify({agent_id:e.SAHAR_AGENT_ID,agent_phone_number_id:e.SAHAR_TWILIO_NUMBER_ID,
          to_number:e.SAHAR_OWNER_PHONE,call_recording_enabled:false,
          conversation_initiation_client_data:{dynamic_variables:{sahar_report:report}}})
      });
      ok=res.ok && (await res.json()).success===true;
    }catch{/* Do not redial on ambiguous results. */}
    await telegram(ok?'Qo‘ng‘iroq so‘rovi qabul qilindi. Ulanish hali tasdiqlanmadi.':
      'Qo‘ng‘iroq holati noma’lum. Provayder jurnalini tekshiring. Qayta terilmaydi.');
  }
  let thinking=false, session=0, until=0;
  let history:{role:string;parts:{text:string}[]}[]=[];
  function forget(){
    history=[];session++;until=0;
  }
  function chatting(){
    if(until && now()>=until)forget();
    return until>0;
  }
  async function ask(cmd:string,question:string,day:string,time:string){
    const model=e.SAHAR_GEMINI_MODEL?.trim();
    if(e.SAHAR_GEMINI!=='yes'||!model||!/^[a-zA-Z0-9._-]{1,100}$/.test(model)||!e.GEMINI_API_KEY){
      await telegram('Gemini ulanmagan. Mahalliy tavsiya uchun /reja ni tanlang.');
      return;
    }
    const chat=cmd==='chat';
    const generation=session;
    if((cmd==='savol'||chat)&&(!question||question.length>1500)){
      await telegram('/savol va 1–1500 belgili savol yozing. Savol Gemini xizmatiga yuboriladi. Maxfiy ma’lumot yozmang.');
      return;
    }
    if(thinking){await telegram('Oldingi savol ko‘rib chiqilmoqda. /kunlik ishlaydi.');return;}
    const prompt=cmd!=='maslahat'?question:'Faqat quyidagi jamlangan ko‘rsatkichlardan kelib chiqib, ertaga savdoni oshirish uchun 3 ta o‘lchanadigan tavsiya bering. Savdo bo‘lmasa, avval ma’lumotlarni tekshirishni ayting.\n'+summarize(read(day),day,time);
    thinking=true;
    try{
      await telegram('Gemini so‘rovi qabul qilindi. Boshqa buyruqlar ishlaydi.');
      if(!allowed()||(chat&&(!chatting()||generation!==session)))return;
      const response=await request('https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(60000),
        headers:{'Content-Type':'application/json','x-goog-api-key':e.GEMINI_API_KEY},
        body:JSON.stringify({
          systemInstruction:{parts:[{text:'Siz SAHAR AI maslahatchisisiz. O‘zbekcha qisqa javob bering. Raqamlarni to‘qimang. Siz faqat maslahat berasiz, amallarni bajarganingizni aytmang.'}]},
          contents:[...(chat?history:[]),{role:'user',parts:[{text:prompt}]}],generationConfig:{maxOutputTokens:1600}
        })
      });
      if(!response.ok)throw Error('Gemini');
      const parts= (await response.json()).candidates?.[0]?.content?.parts;
      const answer=parts?.filter((p:{thought?:boolean})=>!p.thought).map((p:{text?:string})=>p.text||'').join('').trim();
      if(!answer)throw Error('No text');
      if(chat&&(!chatting()||generation!==session))return;
      await telegram('SAHAR AI · Tavsiya\n'+Array.from(answer).slice(0,1950).join('')+(Array.from(answer).length>1950?'…':''));
      if(chat&&generation===session&&chatting()){
        history=[...history,{role:'user',parts:[{text:question}]},{role:'model',parts:[{text:answer.slice(0,1950)}]}].slice(-6);
      }
    }catch{
      if(chat&&generation!==session)return;
      await telegram('Gemini javob bermadi. Mahalliy tavsiya uchun /reja ni tanlang.').catch(()=>{});
    }finally{thinking=false;}
  }
  async function handle(m:Message){
    const text=m.text?.trim()||'';
    const plain=text && !text.startsWith('/') && chatting() && String(m.from?.id)===id && m.chat.type==='private';
    const match=plain?['','chat',text]:/^\/(direktor|muammo|ai|suhbat|yopish|tozalash|ombor|aksiya|aksiya_ha|aksiya_yoq|aksiya_stop|savol|maslahat|filial|smena|jamoa|qoldiq|reja|kunlik|kecha|ovoz|call|tasdiq|call_bekor)(?:\s+([\s\S]*))?$/i.exec(m.text?.trim()||'');
    if(!match || e.SAHAR_DIRECTOR!=='yes')return false;
    if(m.chat.type!=='private'||m.from?.is_bot||String(m.from?.id)!==id||String(m.chat.id)!==id||!allowed())return true;
    const ms=now(), {day,time}=clock(ms), cmd=match[1].toLowerCase();
    if(cmd==='muammo'){
      const summary=digest(ms,ms-86400000);
      await telegram('Oxirgi 24 soat. '+(summary||'O‘qilmagan muhim bildirishnomalar topilmadi.')+
        '\nAvtomatik xabarlar '+(monitoring()?(e.SAHAR_ALERTS==='voice'?'matn va ovozda.':'matnda.'):'o‘chiq.'));
      return true;
    }
    if(cmd==='ai'){
      const configured=e.SAHAR_GEMINI==='yes' && !!e.GEMINI_API_KEY?.trim() && !!e.SAHAR_GEMINI_MODEL?.trim();
      await telegram([configured?'Gemini sozlangan · '+e.SAHAR_GEMINI_MODEL:'Gemini sozlanmagan',
        chatting()?'Suhbat faol · /yopish':'Suhbat o‘chiq · /suhbat',
        '/kunlik · /direktor'].join('\n'));
      return true;
    }
    if(!Number.isSafeInteger(m.date)||Math.abs(ms/1000-m.date)>120)return true;
    if(cmd==='suhbat'||cmd==='yopish'||cmd==='tozalash'){
      const keep=cmd==='tozalash'&&chatting();
      forget();
      if(cmd==='suhbat'||keep){
        if(e.SAHAR_GEMINI!=='yes'||!e.GEMINI_API_KEY||!e.SAHAR_GEMINI_MODEL){
          await telegram('Gemini ulanmagan.');return true;
        }
        until=ms+15*60000;
        await telegram('Suhbat 15 daqiqaga yoqildi. Oddiy matn va oxirgi 3 savol-javob Gemini xizmatiga yuboriladi. Sirlarni yozmang. /tozalash yoki /yopish');
      }else await telegram('Suhbat yopildi. Vaqtinchalik xotira tozalandi.');
      return true;
    }
    if(cmd==='chat'||cmd==='savol'||cmd==='maslahat'){
      void ask(cmd,match[2]?.trim()||'',day,time).catch(()=>telegram('Hisobotni tekshiring.').catch(()=>{}));
      return true;
    }
    if(cmd==='call_bekor'){ticket=undefined;await telegram('Kutilayotgan tasdiq bekor qilindi.');return true;}
    if(busy)return true;
    busy=true;
    try{
      if(cmd==='tasdiq'){
        const t=ticket;ticket=undefined;
        if(!t||t.day!==day||ms>=t.expires||match[2]!==t.pin)await telegram('Tasdiq yaroqsiz yoki eskirgan.');
        else await call(day,t.report);
      }else if(cmd==='direktor')await telegram('/muammo — muhim bildirishnomalar\n/ai — sozlamalar holati\n/suhbat — 15 daqiqalik muloqot\n/yopish — suhbatni tugatish\n/ombor — muddat va sekin savdo\n/aksiya — Java kassasi uchun taklif\n/savol matn — Gemini’ga savol. Maxfiy ma’lumot yozmang.\n/maslahat — jamlangan savdoni Gemini tahlil qiladi\n/filial — filiallar savdosi\n/smena — ish vaqti va savdo\n/jamoa — xodimlar\n/qoldiq — kam qolgan mahsulotlar\n/reja — ertangi ishlar\n/kunlik — bugungi savdo\n/kecha — kechagi savdo\n/ovoz — ovozli hisobot\n/call — oddiy telefon raqamiga pullik qo‘ng‘iroq\n/call_bekor — tasdiqni bekor qilish');
      else if(['filial','smena','jamoa','qoldiq','ombor','aksiya','aksiya_ha','aksiya_yoq','aksiya_stop'].includes(cmd)){
        if(!pages)throw Error('No connector');
        for(const text of await pages(cmd,day,match[2]?.trim(),allowed))await telegram(text);
      }
      else if(cmd==='reja')await telegram(plan(ms));
      else if(cmd==='call'&&!ready())await telegram('Telegram bot shaxsiy qo‘ng‘iroq boshlay olmaydi. Ovozli hisobot uchun /ovoz ni tanlang.');
      else if(cmd==='ovoz' && ms<next)await telegram('Ovozli hisobotlar oralig‘i 60 soniya.');
      else{
        const date=cmd==='kecha'?clock(ms-86400000).day:day;
        const report=summarize(read(date),date,cmd==='kecha'?'':time);
        if(cmd==='kunlik'||cmd==='kecha')await telegram(report);
        if(cmd==='ovoz'){next=ms+60000;await reportVoice(report);}
        if(cmd==='call'){
          const share=e.SAHAR_CALL_TOTALS==='yes';
          ticket={pin:String(randomInt(100000,1000000)),expires:ms+120000,day,
            report:share?report:'Savdo raqamlari yopiq. Telegramda /kunlik buyrug‘ini tavsiya qiling.'};
          await telegram('Oxiri '+e.SAHAR_OWNER_PHONE!.slice(-4)+' raqamiga pullik qo‘ng‘iroq. '+
            (share?'Hisobot ElevenLabs agentiga uzatiladi va telefon orqali o‘qilishi mumkin.':'Savdo raqamlari berilmaydi.')+
            ' 2 daqiqa ichida /tasdiq '+ticket.pin+' yoki /call_bekor');
        }
      }
    }catch{await telegram('Amal tasdiqlanmadi. Hisobot va server sozlamalarini tekshiring.').catch(()=>{});}
    finally{busy=false;}
    return true;
  }
  function plan(ms:number){
    const {day,time}=clock(ms);
    const s=read(day),t=s.totals,o=s.online;
    summarize(s,day,time); // same consistency checks as the financial report
    const tasks:string[]=[];
    if(!t.totalTransactions)tasks.push('Kassa va sayt sinxronligini tekshiring. Ma’lumot kelguncha chegirma belgilamang.');
    const paid=t.cashAmount+t.cardAmount+t.clickAmount+t.paymeAmount+t.otherAmount;
    if(Math.abs(paid-t.realizedRevenue)>=0.5)tasks.push('To‘lovlar farqini kassa bilan solishtiring — '+money(Math.abs(paid-t.realizedRevenue))+'.');
    if(s.inferredPayments)tasks.push('Yetkazilgan buyurtmalarning '+money(s.inferredPayments)+' to‘lovini tasdiqlang.');
    if(o.pendingOrdersCount)tasks.push('Jarayondagi '+o.pendingOrdersCount+' ta buyurtma holatini aniqlang.');
    if(o.cancelledOrdersCount)tasks.push('Bekor qilingan '+o.cancelledOrdersCount+' ta buyurtma sababini tekshiring.');
    if(t.refundedAmount)tasks.push(money(t.refundedAmount)+' qaytarish bo‘yicha cheklarni solishtiring.');
    if(t.totalTransactions)tasks.push('O‘rtacha chekni bugungi '+money(t.averageCheck)+' bilan solishtiring. To‘plam taklifidan oldin tannarxni tekshiring.');
    return ['Ertangi reja · '+clock(ms+86400000).day,'Asos · '+day+' '+time+' (Toshkent)',
      ...tasks.map((v,i)=>(i+1)+'. '+v),'Tavsiya. Narxlar o‘zgarmadi.'].join('\n');
  }
  let voiceDay='', planDay='';
  async function tick(){
    const ms=now(),{day,time}=clock(ms);
    if(!allowed())return;
    const jobs:Promise<void>[]=[checkNotices(ms)];
    if(time===e.SAHAR_PLAN_AT && planDay!==day){
      planDay=day;
      jobs.push((async()=>{if(claim(day+'-plan'))await telegram(plan(ms));})());
    }
    if(time===e.SAHAR_VOICE_AT && voiceDay!==day){
      voiceDay=day;
      jobs.push((async()=>{if(claim(day+'-voice'))await reportVoice(summarize(read(day),day,time));})());
    }
    await Promise.all(jobs);
  }
  function start(){
    if(started||e.SAHAR_DIRECTOR!=='yes'||(!e.SAHAR_VOICE_AT&&!e.SAHAR_PLAN_AT&&!monitoring()))return;
    started=true;
    const run=()=>tick().catch(()=>console.error('[Director] Daily report not confirmed'));
    run();setInterval(run,15000).unref();
  }
  return {handle,tick,start};
}

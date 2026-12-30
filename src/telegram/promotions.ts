import {randomInt,randomUUID} from 'node:crypto';
import {inventory,pages} from '../../sahar-admin/automation/inventory.mjs';
import {candidate,verified} from '../../sahar-admin/automation/campaigns.mjs';

type Offer={id:string;day:string;budget:number;site:number;item:number;sku:string;base:number;price:number;rate:number};
type LocalApi=(path:string,body?:object,authorized?:()=>boolean)=>Promise<any>;
export const campaignCommands=['ombor','aksiya','aksiya_ha','aksiya_yoq','aksiya_stop'];
export function promotions(env:NodeJS.ProcessEnv,api:LocalApi,now=Date.now){
  let pending:{code:string;until:number;revision:number;deal:Offer}|undefined;
  return async (cmd:string,day:string,arg='',allowed=()=>false):Promise<string[]>=>{
    if(!allowed())throw Error('Owner required');
    if(cmd==='aksiya_yoq'){pending=undefined;return ['Taklif bekor qilindi.'];}
    if(cmd==='ombor')return pages(inventory(await api('snapshot'),now()));
    if(cmd==='aksiya_stop'){
      if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(arg))return ['Aksiya ID sini kiriting.'];
      const r=await api('pos/campaigns/'+arg+'/stop',{},allowed);
      if(r.id!==arg||!r.stopped)throw Error('Stop failed');
      return ['Java kassasidagi aksiya to‘xtatildi.'];
    }
    const budget=Number(env.SAHAR_CAMPAIGN_BUDGET);
    if(env.SAHAR_CAMPAIGNS!=='yes'||!Number.isSafeInteger(budget)||budget<1||budget>1e12)
      return ['Aksiya yoqilmagan yoki budjet belgilanmagan. /ombor orqali tavsiyalarni ko‘ring.'];
    const previous=pending;
    pending=undefined;
    if(cmd==='aksiya_ha'&&(!previous||previous.code!==arg||previous.until<=now()||previous.deal.day!==day))
      return ['Tasdiq eskirgan yoki noto‘g‘ri. /aksiya orqali qayta tekshiring.'];
    const snapshot=await api('snapshot');
    const t=now(), local=new Date(t+18000000).toISOString();
    if(local.slice(0,10)!==day||local.slice(11,16)<'08:00'||local.slice(11,16)>='20:00')
      return ['Aksiya Toshkent vaqti bilan 08:00–20:00 oralig‘ida yoqiladi.'];
    if(!Number.isSafeInteger(snapshot.revision)||snapshot.revision<1||!(t-Date.parse(snapshot.changed_at)>=0&&t-Date.parse(snapshot.changed_at)<=3600000))
      return ['Java ombor nusxasini yangilang. Narx o‘zgarmadi.'];
    const item=candidate(inventory(snapshot,t));
    if(!item?.deal||budget<item.deal.base-item.deal.price)
      return ['Shartlarga mos taklif yo‘q. /ombor orqali sabablarni tekshiring.'];
    if(cmd==='aksiya'){
      const deal={...item.deal,id:randomUUID(),day,budget};
      const code=String(randomInt(100000,1000000));
      pending={code,until:t+120000,revision:snapshot.revision,deal};
      return [`Java kassasi · ${day} · 20:00 gacha\n${item.text}\n${deal.sku} · ${deal.base} → ${deal.price} so‘m · budjet ${budget} so‘m\nID ${deal.id}\n2 daqiqa ichida /aksiya_ha ${code} yoki /aksiya_yoq`];
    }
    if(cmd!=='aksiya_ha'||!previous||previous.until<=t||previous.revision!==snapshot.revision||
      previous.deal.budget!==budget||!verified(previous.deal,snapshot,t))
      return ['Taklif shartlari o‘zgardi. /aksiya orqali yangilang.'];
    const deal=previous.deal;
    const valid=()=>allowed()&&now()<previous.until&&env.SAHAR_CAMPAIGNS==='yes'&&Number(env.SAHAR_CAMPAIGN_BUDGET)===budget;
    try{
      const result=await api('pos/campaigns',deal,valid);
      if(result.id!==deal.id)throw Error('Unconfirmed');
      return [`Java kassasi · ${deal.sku} aksiyasi yoqildi. To‘xtatish uchun /aksiya_stop ${deal.id}`];
    }catch{
      return [`Aksiya holatini Java panelida tekshiring. Qayta yoqmang. To‘xtatish uchun /aksiya_stop ${deal.id}`];
    }
  };
}

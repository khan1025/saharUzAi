import {toCanonicalStatus} from "../types";
import {javaSession} from '../telegram/adminReports';
import type {db as database} from '../services/database';

type CartItem={productId:string;quantity:number;variantId?:string;bundleId?:string};
type Catalog=Pick<typeof database,'getProducts'|'getProductBranchView'|'getActivePromotions'>;
export function webCampaign(env:NodeJS.ProcessEnv,db:Catalog,api=javaSession(env)){
  const configured=()=>env.SAHAR_WEB_CAMPAIGNS==='yes' && env.SAHAR_CAMPAIGNS==='yes' &&
    !!env.SAHAR_JAVA_LOGIN && !!env.SAHAR_JAVA_PASSWORD;
  async function quote(branch:string,items:CartItem[],alreadyReserved=false){
    if(!configured()||!branch||typeof branch!=='string'||!Array.isArray(items)||!items.length||items.length>200)return null;
    const sites=JSON.parse(env.SAHAR_WEB_SITES||'{}');
    if(!Object.hasOwn(sites,branch)||!Number.isSafeInteger(sites[branch]))return null;
    const quantities=new Map<string,number>();
    for(const i of items){
      if(!i?.productId||i.variantId||i.bundleId||!Number.isFinite(i.quantity)||i.quantity<=0)return null;
      quantities.set(i.productId,(quantities.get(i.productId)||0)+i.quantity);
    }
    const offer=await api('web-campaign');
    if(!offer?.id||offer.site!==sites[branch]||!offer.sku)return null;
    const matches=db.getProducts().filter(p=>p.sku===offer.sku);
    if(matches.length!==1)return null;
    const productId=matches[0].id;
    const qty=quantities.get(productId)||0;
    if(!Number.isSafeInteger(qty)||qty<=0||qty>1000000)return null;
    const p=db.getProductBranchView(branch,productId);
    const base=offer.base_price,price=offer.promo_price;
    if(!p||p.branch_id!==branch||p.branch_status==='INACTIVE'||p.price!==base||!Number.isSafeInteger(price)||price<=0||price>=base||
       !Number.isFinite(p.cost_price)||!(Number(p.cost_price)>0&&price>Number(p.cost_price))||
       !(alreadyReserved?p.branch_reserved>=qty:p.branch_available>=qty)||p.variants?.length)return null;
    if(db.getActivePromotions().some(x=>x.productId===productId||x.productIds?.includes(productId)||
      (x.categoryId&&(x.categoryId===p.categoryId||x.categoryId===(p as any).category_id))))return null;
    const discount=(base-price)*qty;
    if(!Number.isSafeInteger(discount)||!(offer.remaining>=discount))return null;
    return {id:offer.id,branch,productId,quantity:qty,base,price,discount,site:offer.site,sku:offer.sku};
  }
  async function reserve(branch:string,items:CartItem[],expected:any,alreadyReserved=false){
    const q=await quote(branch,items,alreadyReserved);
    if(!q||!expected||!Object.entries(q).every(([k,v])=>expected[k]===v)||
       !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(expected.orderKey))throw Error('Invalid offer');
    const {id,quantity,site,sku,base,price}=q;
    const orderKey=expected.orderKey;
    const r=await api('web-campaign',{id,orderKey,quantity,site,sku,base,price},configured);
    if(r.id!==id||r.orderKey!==orderKey||r.discount!==q.discount||r.replay!==false)throw Error('Unconfirmed hold');
    return q.discount;
  }
  type Lookup=(id:string)=>{id:string;status:string;discount_amount?:number;payment_status?:string}|undefined;
  let after='',busy=false,started=false;
  async function reconcile(lookup:Lookup){
    if(!configured()||busy)return 0;
    busy=true;
    let released=0;
    try{
      const rows=await api('web-campaign/pending'+(after?'?after='+encodeURIComponent(after):''));
      if(!Array.isArray(rows))throw Error('Invalid campaign response');
      for(const row of rows){
        const id='ord-'+row.order_key;
        const reason=()=>{
          const order=lookup(id);
          if(order?.id!==id||order.discount_amount!==row.discount||
             !['PENDING','FAILED','REFUNDED'].includes(order.payment_status||''))return;
          const state=order.status==='REJECTED'?'REJECTED':toCanonicalStatus(order.status);
          if(state==='CANCELLED'||state==='REJECTED')return state;
        };
        const status=reason();
        if(!status)continue;
        const result=await api('web-campaign/release',{
          orderKey:row.order_key,id:row.campaign_id,discount:row.discount,reason:status
        },()=>configured()&&reason()===status);
        if(result.orderKey===row.order_key&&result.released===true)released++;
      }
      after=rows.length===200?rows.at(-1).order_key:'';
      return released;
    }finally{busy=false}
  }
  function startReconciliation(lookup:Lookup){
    if(started||!configured())return;
    started=true;
    const run=()=>reconcile(lookup).catch(()=>console.warn('[Campaign] Budget check incomplete, retry scheduled'));
    run();
    setInterval(run,60000).unref();
  }
  return {quote,reserve,reconcile,startReconciliation};
}

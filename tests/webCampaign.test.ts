import test from 'node:test';
import assert from 'node:assert/strict';
import {webCampaign} from '../src/server/webCampaign';
import {randomUUID} from 'node:crypto';

function setup(){
 const product:any={id:'p',sku:'A',price:10000,cost_price:8000,branch_id:'north',branch_available:4,branch_reserved:0,branch_status:'ACTIVE'};
 const env={SAHAR_WEB_CAMPAIGNS:'yes',SAHAR_CAMPAIGNS:'yes',SAHAR_JAVA_LOGIN:'test',SAHAR_JAVA_PASSWORD:'test',SAHAR_WEB_SITES:'{"north":0}'};
 const promos:any[]=[];
 const db:any={getProducts:()=>[product],getProductBranchView:()=>product,getActivePromotions:()=>promos};
 const offer={id:randomUUID(),site:0,sku:'A',base_price:10000,promo_price:9000,remaining:3000};
 const api=async (_:string,body?:any)=>body?{id:offer.id,orderKey:body.orderKey,discount:1000*body.quantity,replay:false}:offer;
 const cart=[{productId:'p',quantity:2}];
 const service=webCampaign(env,db,api);
 return {product,env,promos,db,offer,cart,service};
}
test('offer is restricted to the mapped branch and unique SKU',async()=>{
 const {service,cart,db,product,env}=setup();
 assert.equal(await service.quote('south',cart),null);
 assert.equal((await service.quote('north',cart))?.discount,2000);
 db.getProducts=()=>[product,product];
 assert.equal(await service.quote('north',cart),null);
 env.SAHAR_WEB_CAMPAIGNS='no';
 assert.equal(await service.quote('north',cart),null);
});
test('block concurrent discounts, unknown cost, insufficient margin, variants and excess budget',async()=>{
 const {service,cart,product,promos,offer}=setup();
 const quote=()=>service.quote('north',cart);
 for(const cost of [undefined,0,9000,13000]){product.cost_price=cost;assert.equal(await quote(),null)}
 product.cost_price=8000;
 promos.push({productId:'p'});assert.equal(await quote(),null);promos.pop();
 assert.equal(await service.quote('north',[{...cart[0],variantId:'v'}]),null);
 offer.remaining=1999;assert.equal(await quote(),null);
});
test('offer is validated again after stock reservation',async()=>{
 const {service,cart,product}=setup();
 const offer={...await service.quote('north',cart),orderKey:randomUUID()};
 product.branch_available=0;product.branch_reserved=2;product.branch_status='OUT_OF_STOCK';
 assert.equal(await service.reserve('north',cart,offer,true),2000);
 product.price=12000;
 await assert.rejects(service.reserve('north',cart,offer,true));
});
test('budget release skips missing, mismatched, active and unsettled paid orders',async()=>{
 const {db,env}=setup();
 const key=randomUUID(),id='ord-'+key;
 const writes:object[]=[];
 const service=webCampaign(env,db,async(_,body)=>{
   if(!body)return [{order_key:key,campaign_id:randomUUID(),discount:1000}];
   writes.push(body);return {orderKey:key,released:true};
 });
 const cancelled={id,status:'CANCELLED',discount_amount:1000,payment_status:'PENDING'};
 for(const order of [undefined,{...cancelled,id:'different'},{...cancelled,discount_amount:900},
   {...cancelled,status:'NEW'},{...cancelled,payment_status:'PAID'},{...cancelled,payment_status:'PARTIALLY_REFUNDED'}]){
   assert.equal(await service.reconcile(()=>order),0);
 }
 assert.equal(writes.length,0);
 assert.equal(await service.reconcile(()=>({...cancelled,payment_status:'REFUNDED'})),1);
 assert.equal(writes.length,1);
});

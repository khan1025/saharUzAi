import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseEngine } from '../src/services/database';
import { basketSavings, exactOrder, loyaltyCredit, reorderKey, suggestForBasket } from '../src/utils/storeBasket';

const cola:any = {id:'cola',nameUz:'Cola',price:12500,oldPrice:15200,categoryId:'drinks',stockQuantity:10};
const cart:any = [{product:cola,quantity:2}];
const pack:any = {...cola,variants:[{id:'small',price:5000,oldPrice:6000,stockQuantity:1},{id:'big',price:16000,stockQuantity:3}]};

test('discount savings use the actual pack and skip bundles',()=>{
  assert.equal(basketSavings(cart),5400);
  assert.equal(basketSavings([{product:{...pack,price:5000},variantId:'small',quantity:1} as any]),1000);
  assert.equal(basketSavings([{...cart[0],bundle_id:'bundle'}]),0);
});

test('basket pairs rank above category and exclude hidden, duplicate and sold out items',()=>{
  const chips = {...cola,id:'a',nameUz:'Chips',categoryId:'snacks'};
  const result = suggestForBasket(cart,[cola,{...cola,id:'b'},{...chips,id:'x',stockQuantity:0},
    {...chips,id:'y',customer_visibility:'HIDDEN'},chips,chips]);
  assert.deepEqual(result.map(p=>p.id),['a','b']);
});

test('loyalty signs and order numbers do not mislead customers',()=>{
  for(const type of ['EXPIRED','REDEEMED'] as const) assert.equal(loyaltyCredit({type,points:20}),false);
  assert.equal(loyaltyCredit({type:'BONUS',points:-10}),false);
  const orders:any=[{id:'order',order_number:'SHR-101'}];
  assert.equal(exactOrder(orders,'#101'),orders[0]);
  assert.equal(exactOrder(orders,'10'),undefined);
});

test('reorder validates ownership, stock and pack identity before replacing a cart',()=>{
  const lines:any[]=[{product_id:'other'}];
  const order={id:'ord',customer_id:'c',status:'Yetkazildi',items:['small','big'].map(variant_id=>({
    product_id:'cola',variant_id,quantity:2,price_snapshot:100
  }))};
  const engine:DatabaseEngine=Object.assign(Object.create(DatabaseEngine.prototype),{
    getOrderById:()=>order,getProductById:()=>pack,getCustomerMatches:(id:string)=>new Set([id]),
    getCartItems:()=>lines,clearCart:()=>{lines.length=0},
    setCartItemQuantity:(_:string,product_id:string,quantity:number,variant_id:string)=>lines.push({product_id,quantity,variant_id})
  });
  assert.equal(engine.validateReorder('ord','other').valid,false);
  const valid=engine.validateReorder('ord','c');
  assert.equal(valid.calculatedSubtotal,37000);
  const payload={orderId:'ord',customerId:'c',mode:'replace' as const};
  assert.equal(engine.executeReorder({...payload,selectedProductIds:['stale']}).success,false);
  assert.equal(lines[0].product_id,'other');
  const keys=valid.items.map(reorderKey);
  assert.notEqual(keys[0],keys[1]);
  assert.ok(engine.executeReorder({...payload,selectedProductIds:[keys[1]]}).success);
  assert.deepEqual(lines,[{product_id:'cola',quantity:2,variant_id:'big'}]);
});

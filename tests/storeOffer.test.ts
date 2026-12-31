import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {Product,ProductVariant} from '../src/types';
import {storeOffer, packInfo} from '../src/utils/storeOffer';
import {variantQuote} from '../src/server/orderVariants';

const pack = {id:'pack', price:9000, stockQuantity:3, variantName:'450 g'} as ProductVariant;
test('only a sellable pack provides starting price and discount',()=>{
 const p={price:15000,oldPrice:19000,variants:[{...pack,price:2000,stockQuantity:0},pack]} as Product;
 assert.equal(storeOffer(p).price,9000);
 assert.equal(storeOffer(p).old,undefined);
 assert.equal(packInfo(p,9000,pack)?.per,20000);
});
test('inactive packs cannot be ordered even with a positive stock record',()=>{
 for(const flag of [{isAvailable:false},{status:'pending'},{status:'out_of_stock'}]){
   const p={variants:[{...pack,...flag}]} as Product;
   assert.equal(storeOffer(p).available,false);
   assert.equal(variantQuote()({productId:'x',variantId:'pack',quantity:1},p),null);
 }
});
test('pack conversion supports fractional litres and skips ambiguous quantities',()=>{
 for(const [name,amount] of [['Cola 1,5 L',8000],['Choy 500 мл',24000],['Qand 0.25 kg',48000],
 ['Cola 6 x 330 ml',undefined],['Sharbat 500 ml + 200 ml',undefined],['Suv 0 L',undefined]] as const){
   assert.equal(packInfo({nameUz:name} as Product,12000)?.per,amount);
 }
});

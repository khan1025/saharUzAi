import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Product } from '../src/types';
import {searchStore} from '../src/utils/storeSearch';

const items=[
 {nameUz:'Coca-Cola Classic 1.5 L',sku:'CC-150'},
 {nameRu:'Кола зеро',barcode:'4780123456789'},
 {nameUz:'Chocolate',variants:[{barcode:'4780111122223'}]},
 {nameUz:'Kartoshka'}
] as Product[];
test('mixed script cola aliases exclude chocolate',()=>{
 for(const q of ['kola','cola','КОЛА']) assert.deepEqual(searchStore(items,q).items,items.slice(0,2));
});
test('spelling hints never autocorrect or invent unavailable results',()=>{
 for(const q of ['cloa','colla','cila']) assert.deepEqual(searchStore(items,q),{items:[],suggestion:'cola'});
 assert.equal(searchStore(items,'kartoshak').suggestion,'kartoshka');
 assert.equal(searchStore(items.slice(0,1),'kartoshak').suggestion,'');
});
test('barcode and variant codes are not corrected',()=>{
 assert.deepEqual(searchStore(items,'4780111122223').items,[items[2]]);
 assert.equal(searchStore(items,'4780111122224').suggestion,'');
 assert.deepEqual(searchStore(items,'cc-150').items,[items[0]]);
});

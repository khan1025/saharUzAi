import test from 'node:test';
import assert from 'node:assert/strict';
import {compare} from '../scripts/mac-check.mjs';
const products=[{id:'a',sku:'A',price:9000}];
const site={branches:[{id:'north'}],products,branch_inventory:[{product_id:'a',branch_id:'north',sale_price:10000}]};
const catalog={goods:[{sku:'A',price:10000}],w:{team:{sites:[{name:'Branch'}]}}};
test('Mac comparison uses branch price and fails on duplicate SKU or incorrect mapping',()=>{
 assert.equal(compare(site,catalog,{north:0}).ok,true);
 assert.equal(compare({...site,branch_inventory:[]},catalog,{north:0}).priceMismatch,1);
 assert.equal(compare({...site,products:[...products,...products]},catalog,{north:0}).duplicate,1);
 assert.equal(compare(site,catalog,{other:0}).ok,false);
 assert.equal(compare(site,catalog,{north:1}).ok,false);
 assert.throws(()=>compare(site,catalog,{}));
});

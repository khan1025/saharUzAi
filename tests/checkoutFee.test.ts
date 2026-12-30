import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deliveryPrice} from '../src/utils/checkoutFee';

const branch = {eligible:true, delivery_fee:15000, is_default_branch:true};
test('default branch uses road tariff only after distance is available', () => {
  assert.equal(deliveryPrice('standard',10000,20000,branch,false),15000);
  assert.equal(deliveryPrice('standard',10000,20000,branch,true),10000);
  assert.equal(deliveryPrice('express_30min',10000,20000,branch,true),20000);
});
test('branch quote preserves free delivery and pickup is always free', () => {
  assert.equal(deliveryPrice('standard',10000,20000,{...branch,is_default_branch:false,delivery_fee:0},true),0);
  assert.equal(deliveryPrice('pickup',10000,20000,branch,true),0);
  assert.equal(deliveryPrice('express_30min',10000,20000,{...branch,eligible:false},false),20000);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { variantQuote } from '../src/server/orderVariants';
import { idempotencyService } from '../src/server/idempotencyService';
import type { Product } from '../src/types';

const item = { productId: 'tea', variantId: 'green', quantity: 2 };
const other = { ...item, variantId: 'black' };
const product = { variants: ['green','black'].map(id => ({id, price: 12500, stockQuantity:3})) } as Product;
test('variant quote separates stock and counts duplicate lines', () => {
  const quote = variantQuote();
  assert.equal(quote(item, product), 12500);
  assert.equal(quote(other, product), 12500);
  assert.equal(quote(item, product), null);
  assert.equal(quote({...item,variantId:undefined},product), undefined);
});
test('missing, unavailable and unpriced variants cannot fall back to base price', () => {
  assert.equal(variantQuote()(item, {}), null);
  for (const change of [{isAvailable:false},{price:0},{stockQuantity:1}]) {
    assert.equal(variantQuote()(item, { variants:[{...product.variants![0], ...change}]}), null);
  }
});
test('same price variants differ on retry, row order does not matter', () => {
  const key = (...lines: typeof item[]) => idempotencyService.generateFingerprint('c', lines, 25000);
  assert.notEqual(key(item),key(other));
  assert.equal(key(item,other),key(other,item));
});

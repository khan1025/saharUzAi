const {analyze,score}=require('./rfm.cjs'),assert=require('node:assert/strict')
const people=[{name:'A'},{name:'B'},{name:'C'}]
const sales=[{id:1,total:500,cid:0,date:'2026-12-20'},{id:2,total:700,cid:0,date:'2026-12-28'},{id:3,total:55,cid:1,date:'2026-10-15'},{id:4,total:2000,cid:null,date:'2026-12-21'}]
const refunds=[{kind:'Qaytarish',date:'2026-12-28',amount:100,ref:2}]
const run=()=>analyze(people,sales,refunds,'2026-12-01','2026-12-28')
let a=score(run(),1000)
assert.deepEqual(a.map(x=>x.group),['VIP','Qayta jalb qilish','Xaridsiz'])
assert.deepEqual([a[0].R,a[0].F,a[0].M,a[0].net],[3,2,3,1100])
refunds.push({...refunds[0],amount:600})
a=score(run(),1000)
assert.equal(a[0].visits,1);assert.equal(a[0].last,'2026-12-20')
assert.equal(a[0].net,500);assert.equal(a[0].age,8)
sales.push({...sales[0]}, {...sales[0],id:6,date:'2026-02-30'})
refunds.push({...refunds[0],amount:1})
assert.equal(run().invalid,3)
console.log('RFM, full and partial refunds, invalid dates, duplicates, over-refunds OK')
const {favorite}=require('./rfm.cjs')
const record={history:[{b:1,q:{0:5,1:3},returned:{0:4}}]}
const goods=['A','B'].map(name=>({name,price:100,active:true}))
const lots=[{b:1,i:1,qty:2,exp:'2026-12-29'},{b:1,i:0,qty:1,exp:''}]
assert.equal(favorite(record,goods,lots,'2026-12-28'),'B')
assert.equal(favorite(record,goods,lots,'2026-12-30'),'A')
assert.equal(favorite(record,goods,[],'2026-12-30'),'')
console.log('Product choice, returns, availability and expiry OK')

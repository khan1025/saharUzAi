const {report,quote}=require('./suppliers.cjs'),assert=require('node:assert/strict')
const vendors=[{name:'One'},{name:'Two'},{name:'Three'}]
const bill=(v,date,cost)=>({v,date,no:'B'+v+date,due:'2026-12-27',total:10000,paid:0,parts:[{i:1,cost,qty:2}]})
const bills=[bill(0,'2026-12-20',90),bill(0,'2026-12-01',60),bill(1,'2026-12-19',100),bill(2,'2026-03-01',50)]
bills[0].parts.push({i:1,cost:120,qty:1});bills[0].paid=3000
const payments=[{id:0,value:3000}]
const run=()=>report({vendors,bills,payments},'2026-12-28')
let r=run()
assert.equal(r.issues.length,0);assert.equal(r.debts[0].left,7000);assert.equal(r.debts[0].days,-1)
assert.equal(quote(r.prices,1,2).sum,200)
assert.equal(quote(r.prices,1,2,2),null)
assert.equal(r.rates[0].score,100);assert.equal(r.rates[2].score,null)
bills[2].parts[0].cost=125;assert.equal(run().rates[1].score,80)
payments[0].value=1200;assert(run().debts[0].mismatch)
console.log('Latest invoice, weighted cost, stale prices, debt, rating and payment reconciliation OK')

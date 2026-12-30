const {daily,seal,day}=require('./close927.cjs')
const assert=require('node:assert/strict')
const start=Date.parse('2026-12-27T18:20:00Z'),end=Date.parse('2026-12-27T19:10:00Z')
assert.equal(day(start),'2026-12-27')
assert.equal(day(end),'2026-12-28')
const a={id:0,worker:'Bahodir',start,end,opening:5000,counted:8500,sales:[{time:start,total:20000,cash:7000,checkout927:5000}],ops:[
 {kind:'Qaytarish',delta:-3000,amount:6000,at927:end-1},
 {kind:'Boshqa xarajat',amount:50000,delta:0,at927:end-1}
]}
const team={staff:[{name:'Bahodir'},{name:'Aziza'}],shifts:[a,{id:1,start,sales:[{time:end,total:100,cash:0}]}]}
const z=seal(a,1)
assert.equal(z.net,14000);assert.equal(z.expected,9000);assert.equal(z.diff,-500);assert.equal(z.otherNet,10000)
const first=daily(team,'0',day(start)),second=daily(team,'0',day(end))
assert.equal(first.stats.net,20000);assert.equal(first.stats.seconds,5);assert.equal(first.closed.length,0)
assert.equal(second.stats.net,-6000);assert.equal(second.stats.seconds,null);assert.equal(second.closed[0].net,14000)
assert.equal(daily(team,'',day(end)).stats.net,-5900)
console.log('Tashkent midnight, two employees, mixed refund, difference, missing duration OK')

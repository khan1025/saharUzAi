const {stamp,calculate,validate}=require('./hours.cjs'),assert=require('node:assert/strict')
const now=stamp('2026-12-28T12:00')
const start=stamp('2026-11-30T23:00'),end=stamp('2026-12-01T02:00')
const t={staff:[{name:'Test'}],rates923:{'2026-12':{0:{rate:20000,bonus:5000}}},shifts:[{id:0,start,end,sales:[{total:10000}],diff:-500},{id:0,start:end,end:now,demo:true},{id:0,start:now-1000}],plans:[{worker:0,id:4,start:end,end:end+60000}],work923:[]}
const dec=()=>calculate(t,'2026-12',now)[0]
assert.equal(dec().sum,45000)
assert.equal(dec().open,1);assert.equal(dec().demo,1);assert.equal(dec().missed,1)
assert.equal(dec().checks,0);assert.equal(dec().days,1)
assert.equal(calculate(t,'2026-11',now)[0].ms,3600000)
assert.equal(calculate(t,'2026-11',now)[0].checks,1)
assert(validate(t,0,end-60000,end+60000,now))
assert.equal(validate(t,0,end,end+60000,now),'')
assert(validate(t,0,end,now+1,now))
t.work923.push({id:0,start,end})
assert.equal(dec().sum,null)
console.log('Month split, overlap, shifts, plans, checks and pay OK')
const s=calculate({staff:[{name:'K'}],shifts:[{id:0,plan:1,expectedStart:end-60000,start:end,end:end+3600000,goal:100000,sales:[{total:40000},{total:70000}]}]},'2026-12',now)[0]
assert.equal(s.late,1);assert.equal(s.avg,55000);assert.equal(s.perHour,110000);assert.equal(s.goalPct,110)
console.log('Late start, average receipt, hourly sales and plan attainment OK')

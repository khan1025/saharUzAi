const {point,km,suggest,route}=require('./routes.cjs'),assert=require('node:assert/strict')
assert.equal(point('91,1'),null)
assert.equal(point('1,2,3'),null)
assert.deepEqual(point('41.2, 69.1'),[41.2,69.1])
assert(Math.abs(km([0,0],[0,1])-111.195)<.01)
const order=(i,geo920,minutes)=>({i,way:'Yetkazish',stage:2,runner:'A',b:0,area:'Markaz',time:0,minutes,geo920})
const jobs=[order(1,'0,0.02',70),order(2,'0,0.01',80),order(3,'0,0.03',90)]
const plan=route(jobs,[0,0],0)
assert(plan.total<3.34);assert.deepEqual(plan.stops.map(x=>x.i),[2,1,3])
jobs[0].minutes=7
assert.equal(route(jobs,[0,0],0).stops[0].i,1)
jobs[1].geo920=''
assert.equal(route(jobs,[0,0],0).total,undefined)
const fleet={team:[{name:'A',active:true},{name:'B',active:false}],cap:3}
assert.equal(suggest(jobs[0],jobs,fleet),undefined)
fleet.team[1].active=true
assert.equal(suggest(jobs[0],jobs,fleet).name,'B')
assert.equal(suggest(jobs[0],jobs.slice(0,1),fleet).name,'A')
console.log('Coordinate validation, distance, route, deadline priority, missing points, capacity and zone OK')

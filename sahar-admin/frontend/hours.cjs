const hour=3600000
const local=ms=>new Date(ms+5*hour).toISOString().slice(0,16)
function stamp(text){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(text))return NaN
 const ms=Date.parse(text+':00+05:00')
 return Number.isFinite(ms)&&local(ms)===text?ms:NaN
}
function bounds(month){
 const start=stamp(month+'-01T00:00')
 if(!Number.isFinite(start))throw Error('Oy xato')
 const next=new Date(start+5*hour);next.setUTCMonth(next.getUTCMonth()+1)
 return [start,next.getTime()-5*hour]
}
function validate(team,id,start,end,now){
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end>now||end-start>24*hour)return 'Boshlanish va tugash vaqtini tekshiring. Davomiylik 24 soatdan oshmasin, tugash kelajakda bo‘lmasin.'
 if([...team.shifts,...(team.work923||[])].some(s=>s.id===id&&!s.demo&&start<(s.end||now)&&s.start<end))return 'Bu vaqt boshqa qayd yoki kassa smenasi bilan kesishadi.'
 return ''
}
function amount(x){return /^\d{1,10}$/.test(String(x))&&+x<=1000000000}
function calculate(team,month,now){
 const [a,b]=bounds(month)
 return team.staff.map((person,id)=>{
 const pay=team.rates923?.[month]?.[id]||{}
 const logs=[],dates=new Set()
 let shiftMs=0,target=0,actual=0,ms=0,open=0,demo=0,conflict=false,total=0,checks=0,late=0,planned=0,variance=0
 function add(s,manual,index){
 if(s.id!==id||s.start>=b||(s.end||now)<=a)return
 if(s.demo){demo++;return}
 if(!s.end){open++;return}
 if(s.end<=s.start||s.end>now){conflict=true;return}
 const start=Math.max(a,s.start),end=Math.min(s.end,b)
 if(logs.some(x=>x.start<end&&x.end>start))conflict=true
 logs.push({...s,start,end,manual,index})
 ms+=end-start
 for(let d=a+Math.floor((start-a)/86400000)*86400000;d<end;d+=86400000)dates.add(d)
 if(!manual&&s.start>=a){
 shiftMs+=s.end-s.start
 if(s.plan){if(s.goal>0){target+=Number(s.goal);actual+=s.sales.reduce((a,x)=>a+x.total,0)}planned++;if(s.start-s.expectedStart>=60000)late++}
 total+=s.sales.reduce((sum,x)=>sum+x.total,0);checks+=s.sales.length
 variance+=Math.abs(s.diff||0)
 }
 }
 team.shifts.forEach((x,i)=>add(x,false,i));(team.work923||[]).forEach((x,i)=>add(x,true,i))
 const missed=(team.plans||[]).filter(p=>p.worker===id&&!p.cancelled&&p.start>=a&&p.start<b&&p.end<=now&&!team.shifts.some(s=>s.plan===p.id)).length
 const rated=amount(pay.rate)&&+pay.rate>0&&amount(pay.bonus)&&!conflict
 const base=rated?Math.round(ms/hour*pay.rate):null
 return {person,id,avg:checks?Math.round(total/checks):null,perHour:shiftMs?Math.round(total*hour/shiftMs):null,goalPct:target?Math.round(100*actual/target):null,logs:logs.sort((x,y)=>y.start-x.start),days:dates.size,ms,open,demo,missed,planned,late,total,checks,variance,conflict,pay,base,sum:rated?base+pay.bonus:null}
 })
}
module.exports={local,stamp,validate,amount,calculate}

import {inventory} from './inventory.mjs'
export function candidate(warehouse){
 return warehouse.issues.find(x=>x.deal&&x.tomorrow)
}
export function verified(proposal,snapshot,now){
 const age=now-Date.parse(snapshot.changed_at)
 if(!(age>=0&&age<=3600000))return false
 const {id,day,budget,...terms}=proposal
 return inventory(snapshot,now).issues.some(x=>x.deal&&Object.keys(terms).every(k=>x.deal[k]===terms[k]))
}
export function resultText(c,r,final=false){
 const fmt=n=>Number(n).toLocaleString('ru-RU')
 const balance=r.budget!=null?"Budjet · "+fmt(r.budget)+" so‘m · Band "+fmt(r.reserved)+" so‘m · Qoldiq "+fmt(r.budget-r.reserved)+" so‘m":"Budjet ma’lumoti yo‘q"
 const reconciliation=r.returned!=null&&r.net!=null
  ?['Qaytarilgan · '+fmt(r.returned)+' so‘m','Sof savdo · '+fmt(r.net)+' so‘m','Cheki kelmagan bandlar · '+fmt(r.pending_count)+' ta · '+fmt(r.pending_amount)+' so‘m']
  :['Serverda qaytarishlar bo‘yicha yangi hisobot mavjud emas.']
 return ['SAHAR AI · '+(final?'Aksiya yakunlandi':'Aksiya hisoboti')+' · '+c.day,c.sku+' · '+fmt(c.price)+' so‘m','Serverga kelgan aksiyali cheklar · '+fmt(r.checks),'Shu cheklarning jami · '+fmt(r.baskets)+' so‘m','Chegirmalar · '+fmt(r.discounts)+' so‘m',balance,...reconciliation,'Hisob butun savat bo‘yicha. Qo‘shimcha foyda hisoblanmagan.'].join('\n')
}

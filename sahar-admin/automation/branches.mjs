export function branchPages(data,date){
 if(!data.revision)return ['Sayt savdosi hali sinxronlanmagan. Sahar-Sinxron.command ni ishga tushiring.']
 const checked=new Date(Date.parse(data.checkedAt)+18000000).toISOString().slice(0,16).replace('T',' ')
 const heading='Sayt POS · '+date+' · Filial nomi bo‘yicha\nOxirgi tekshiruv (Toshkent) · '+checked
 let page=heading,total=0,returned=0
 const pages=[]
 for(const r of data.branches){
  const name=r.branch.replace(/[\r\n\t]/g,' ')
  const line='\n'+name+' · '+r.checks+' ta · '+r.net.toLocaleString('ru-RU')+' so‘m · Qaytarish '+r.returned.toLocaleString('ru-RU')
  if(page.length+line.length>3550){pages.push(page);page=heading}
  page+=line;total+=r.net;returned+=r.returned
 }
 pages.push(page+'\nJami sof savdo · '+total.toLocaleString('ru-RU')+' so‘m\nQaytarish · '+returned.toLocaleString('ru-RU')+' so‘m')
 return pages
}

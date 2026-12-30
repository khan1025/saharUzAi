const fs=require('fs'),path='../src/main/resources/static/index.html'
let s=fs.readFileSync(path,'utf8')
const mark='/*pos932*/'
const css=mark+fs.readFileSync('pos932.css','utf8').replaceAll('\n',' ')+mark
function rep(a,b){
 const esc=x=>JSON.stringify(x).slice(1,-1).replaceAll('<','\\u003c')
 if(s.split(esc(a)).length!==2)throw Error(a)
 s=s.replace(esc(a),()=>esc(b))
}
if(!s.includes(mark)){
 const pos=s.indexOf('\\u003c/style>',s.indexOf('window.poshtml='))
 if(pos<0)throw Error('POS missing')
 s=s.slice(0,pos)+css+s.slice(pos)
 rep('Vf=Ba.filter(C=>C.active)','[available932,choose932]=i.default.useState(false),Vf=Ba.filter(C=>C.active&&(!available932||C.stock_quantity>0))')
 rep('i.default.createElement("div",{className:"switch"},[Af,Tf]', 'i.default.createElement("button",{className:"available932",title:"Faqat mavjud mahsulotlar","aria-pressed":available932,onClick:()=>{choose932(!available932);document.querySelector(".grid").scrollTop=0}},"Mavjud"),i.default.createElement("div",{className:"switch"},[Af,Tf]')
 rep('},Vf.map(C=>{let b=C.id;', '},!Vf.length&&i.default.createElement("p",{className:"empty932",role:"status"},"Mahsulot topilmadi. Qidiruv yoki filtrni o‘zgartiring."),Vf.map(C=>{let b=C.id;')
 rep('className:"product",onClick:()=>_d(b)','className:"product",disabled:C.stock_quantity<=0,onClick:()=>_d(b)')
 rep('null,C.stock_quantity," dona",a.list?', 'null,C.stock_quantity>0?C.stock_quantity+" dona":"Tugagan",a.list?')
}else{
 const a=s.split(mark);if(a.length!==3)throw Error('css')
 s=a[0]+css+a[2]
}
fs.writeFileSync(path,s)
require('./build931.cjs')

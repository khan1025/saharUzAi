const fs=require('fs'),read=p=>fs.readFileSync(p,'utf8')
const path='../src/main/resources/static/index.html'
let s=read(path).replace('Cashier925.Security,{React:e.default}', 'Cashier925.Security,{React:e.default,sites:ca}')
function rep(a,b){if(s.split(a).length!==2)throw Error(a);s=s.replace(a,()=>b)}
if(!s.includes('Pt.best.ownerCampaign')){
 rep('Pt=hc(fa.q,qa,_8,fa.cid,fa.coupon)','Pt=hc(fa.q,qa,{..._8,offers:Cashier925.offers(_8,qa)},fa.cid,fa.coupon)')
 rep('promo:Pt.best?{source50:','promo:Pt.best?{ownerCampaign:Pt.best.ownerCampaign,source50:')
 rep('Mt=or(a.q,Ba,I,v,_f)','Mt=or(a.q,Ba,{...I,offers:parent.Cashier925?.offers(I,Ba)??I.offers},v,_f)')
}
if(!s.includes('await Cashier925.reserve(')){
 rep('let q=ra=>{if(ra.source!==B.current?.contentWindow||!ra.data?.txn)', 'let q=async ra=>{if(ra.source!==B.current?.contentWindow||!ra.data?.txn)')
 rep('wa.receipts=[It,...i.receipts]', 'if(It.promo?.ownerCampaign&&(!await Cashier925.reserve(It,ee)||ra.source!==B.current?.contentWindow))return Za("Aksiya uchun ruxsat olinmadi. Budjet va aloqa holatini tekshiring.");wa.receipts=[It,...i.receipts]')
}
const code=require('esbuild').buildSync({entryPoints:['Cashier931.jsx'],bundle:true,minify:true,write:false}).outputFiles[0].text
const marker='<!--cashier930-->'
const styles=[925,926,928,929].map(n=>read('cashier'+n+'.css')).join('\n')+read('login931.css')+read('shift934.css')+read('board935.css')+read('kpi936.css')+read('watch937.css')
const block=marker+'<style>'+styles+'</style><script>'+code+'</script>'+marker
const parts=s.split(marker)
if(parts.length!==3)throw Error('markers')
s=parts[0]+block+parts[2]
fs.writeFileSync(path,s)
const preview=`<script>window.preview931=true;window.addEventListener('load',()=>{setTimeout(()=>{document.querySelector('.railFoot .red')?.click()},160)})</script>`
fs.writeFileSync('../Sahar-Kassa-9.3.7.html',s.replace('<body><div id=root>',preview+'<body><div id=root>'))

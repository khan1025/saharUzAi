const {chromium}=require('playwright-core'),assert=require('node:assert/strict'),fs=require('fs')
;(async()=>{
 const b=await chromium.launch({executablePath:await (await import('@sparticuz/chromium')).default.executablePath(),args:['--no-sandbox']})
 try{for(const width of [1440,390,320,820]){
 const p=await b.newPage({viewport:{width,height:930},reducedMotion:'reduce'}),errors=[],requests=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(5500)
 const html=__dirname+'/../src/main/resources/static/index.html'
 let cashier=null
 await p.route('http://localhost:8080/**',route=>{
 const req=route.request(),path=new URL(req.url()).pathname
 if(path==='/')return route.fulfill({path:html,contentType:'text/html'})
 if(path==='/api/auth/login')return route.fulfill({json:{access_token:'mock',role:cashier?'CASHIER':'ADMIN',expires_in:900}})
 if(path==='/api/v1/users/cashier/me')return route.fulfill({json:cashier})
 if(path.startsWith('/api/v1/pos/control/'))return route.fulfill({json:{discount_limit:100}})
 if(path==='/api/v1/pos/sales')return route.fulfill({json:{saleId:req.postDataJSON().saleId}})
 if(path.startsWith('/api/v1/')){
 requests.push([req.method(),path,req.headers().authorization])
 const result={branches:[{name:'Chilonzor',id:5}],products:[{sku:'SH-1001',price:4500,id:6}],stock:[{branch_id:5,product_id:6,quantity:123}]}
 return route.fulfill({json:result[path.split('/').pop()]})
 }
 return route.abort()
 })
 await p.goto('http://localhost:8080/')
 const l=s=>p.locator(s).first(),c=s=>l(s).click(),nav=async (group,k)=>{
 if(!await p.locator('html[data-nav69=open]').count())await c('.hamb')
 if(await p.locator('.mini61 .collapse61').count())await c('.collapse61')
 await c('.groupTitle[title="'+group+'"]')
 await c('#sahar64-panel.open [data-entry$="-'+k+'"]')
 }
 const fit=async()=>assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow '+width)
 await nav('Mahsulotlar','products')
 await c('.price918 summary');await p.selectOption('.price918 select','all')
 assert(await p.locator('.price918 tbody tr').count()>1)
 await p.fill('.catbar input','SH-1001')
 assert.equal(await p.locator('.price918 tbody tr').count(),1)
 await fit()
 await nav('Ombor','inventory')
 await l('.stock918').waitFor()
 await fit()
 await c('.controls918 button')
 assert.match(await l('.stock918 [role=status]').innerText(),/Avval/)
 await c('[aria-label="Server sinxronizatsiyasi"]')
 await p.fill('dialog input[type=password]','test')
 await c('[data-a=login]')
 await p.getByText(/Kirish muvaffaqiyatli/).waitFor()
 await c('[data-a=close]')
 await c('.controls918 button')
 await p.getByText(/Serverdan olindi/).waitFor()
 assert.equal(requests.length,3)
 assert(requests.every(([m,path,h])=>m==='GET'&&h==='Bearer mock'))
 await p.fill('.controls918 input','SH-1001')
 assert.match(await l('.stock918 tbody').innerText(),/123/)
 await fit()
 await p.screenshot({path:'/tmp/stock918-'+width+'.png'})
 await p.selectOption('[aria-label="Ombor filiali"]','0')
 assert.equal(await p.locator('.stock918 tbody tr').count(),1)
 await p.selectOption('[aria-label="Reja muddati"]','14')
 await c('.pills918 button:nth-child(4)')
 await fit()
 await p.selectOption('[aria-label="Reja filiali"]','1')
 assert.equal(await l('[aria-label="Ombor filiali"]').inputValue(),'1')
 if(width===1440){
 await nav('Savdo','pos_workstation')
 await l('.lock925').waitFor()
 const name=await l('.lock925 h2').innerText()
 const employee_id=['Xumoyun','Admin 02','Admin 03','Aziza','Sardor'].indexOf(name)
 assert(employee_id>=0,name)
 cashier={full_name:name,employee_id,site_id:[0,1,2,1,2][employee_id],username:'stocktest'}
 await p.fill('[name=login925]','stocktest')
 await p.fill('[name=pass925]','test')
 await c('.lock925 button[type=submit]')
 const f=p.frameLocator('.pos iframe')
 await f.locator('footer .primary').click()
 await f.getByText('Karta',{exact:true}).click()
 await f.getByText('To‘lovni tasdiqlash').click()
 await f.getByText('Mijoz cheki',{exact:true}).waitFor()
 await p.evaluate(()=>{
 const data=JSON.parse(localStorage.SaharCatalog30)
 const r=data.w.receipts[0]
 r.q[0]=150
 localStorage.SaharCatalog30=JSON.stringify(data)
 })
 await p.reload();await nav('Ombor','inventory')
 await p.selectOption('[aria-label="Reja filiali"]','-1')
 await c('.pills918 button:nth-child(2)')
 const dl=p.waitForEvent('download')
 await c('.end918 button')
 const csv=fs.readFileSync(await (await dl).path(),'utf8')
 assert.match(csv,/SH-1001/);assert.match(csv,/;150;/)
 }
 assert.deepEqual(errors,[])
 console.log(width,'OK')
 await p.close()
 }}finally{await b.close()}
})()

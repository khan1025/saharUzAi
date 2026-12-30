import {spawnSync} from 'node:child_process';
import {readFileSync,existsSync} from 'node:fs';
import {parseEnv} from 'node:util';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {issues} from './check-production.mjs';

const source='data/sahar_central_db.json';
const configured=dir=>existsSync(join(dir,'.env'))?parseEnv(readFileSync(join(dir,'.env'),'utf8')):{};
export function compare(site,catalog,mapping){
  const stats={branches:0,missingBranch:0,missingSku:0,duplicate:0,priceMismatch:0,matched:0};
  const sites=catalog?.w?.team?.sites;
  if(!Array.isArray(sites)||!Array.isArray(catalog.goods)||!Array.isArray(site.branches)||
     !Array.isArray(site.products)||!Array.isArray(site.branch_inventory)||!mapping||Array.isArray(mapping)||
     typeof mapping!=='object'||!Object.keys(mapping).length)throw Error('Incomplete');
  const index=(rows,key)=>{
    const result=new Map();
    for(const row of rows){
      if(!row)continue;
      const id=key(row);
      if(id)result.set(id,result.has(id)?null:row);
    }
    return result;
  };
  const goods=catalog.goods.filter(p=>p&&p.active!==false);
  const bySku=index(site.products,p=>p.sku);
  const java=index(goods,p=>p.sku);
  const inventory=index(site.branch_inventory,r=>JSON.stringify([r.branch_id,r.product_id]));
  const used=new Set();
  for(const [id,n] of Object.entries(mapping)){
    if(!Number.isSafeInteger(n)||n<0||!sites[n]||sites[n].active===false||used.has(n)||
      site.branches.filter(b=>b.id===id&&b.is_active!==false&&!b.archived).length!==1){stats.missingBranch++;continue}
    used.add(n);stats.branches++;
    for(const g of goods){
      const product=bySku.get(g.sku);
      if(!g.sku||product===undefined){stats.missingSku++;continue}
      if(!product||!java.get(g.sku)){stats.duplicate++;continue}
      const rec=inventory.get(JSON.stringify([id,product.id]));
      if(rec===null){stats.duplicate++;continue}
      const price=Number(rec?.sale_price)>0?Number(rec.sale_price):product.price;
      if(!Number.isSafeInteger(price)||price<=0||price!==g.price){stats.priceMismatch++;continue}
      stats.matched++;
    }
  }
  return {...stats,ok:stats.matched>0&&!stats.missingBranch&&!stats.duplicate&&!stats.missingSku&&!stats.priceMismatch};
}

export function readCatalog(port='5432',database='sahar',user='sahar'){
  const sql=`BEGIN READ ONLY;
    SELECT jsonb_build_object('goods',payload->'SaharCatalog30'->'goods',
      'w',jsonb_build_object('team',jsonb_build_object('sites',payload#>'{SaharCatalog30,w,team,sites}')))
    FROM public.frontend_snapshot WHERE id=1 AND revision>0;
    COMMIT;`;
  const result=spawnSync('psql',['-X','-w','-qAt','-v','ON_ERROR_STOP=1','-c',sql],
    {encoding:'utf8',timeout:12000,maxBuffer:32000000,env:{PATH:process.env.PATH,HOME:process.env.HOME,
      PGHOST:'127.0.0.1',PGPORT:port,PGDATABASE:database,PGUSER:user,PGPASSWORD:process.env.PGPASSWORD}});
  if(result.status!==0)throw Error('Postgres');
  return JSON.parse(result.stdout);
}
async function main(){
  let missing=0;
  const report=(yes,label)=>{if(!yes)missing++;console.log((yes?'OK   ':'YO‘Q ')+label)};
  const mode=process.argv[2];
  if(mode && mode!=='--pg')throw Error('Mode');
  const dir=process.env.SAHAR_CHECK_DIR||process.cwd();
  const cfg=configured(dir);
  const data=join(dir,source);
  const env={PATH:process.env.PATH,HOME:process.env.HOME,JAVA_HOME:process.env.JAVA_HOME};
  const run=(tool,args)=>spawnSync(tool,args,{env,encoding:'utf8',timeout:8000});
  console.log('SAHAR · mahalliy tekshiruv');
  report(run('npm',['-v']).status===0,'npm');
  const java=run('java',['-version']);
  report(java.status===0&&Number(java.stderr.match(/version "(\d+)/)?.[1])>=17,'Java 17+');
  report(run('mvn',['-v']).status===0,'Maven');
  report(run('psql',['--version']).status===0,'PostgreSQL klienti');
  report(run('docker',['compose','version']).status===0,'Docker Compose');
  report(run('docker',['info','--format','{{.ServerVersion}}']).status===0,'Docker ishlayapti');
  const health=async (url,check)=>{
    try{
      const r=await fetch(url,{signal:AbortSignal.timeout(3000),redirect:'error'});
      return r.ok&&check(await r.json());
    }catch{return false}
  };
  const [web,admin]=await Promise.all([health('http://127.0.0.1:3000/ready',r=>r.ready===true),
    health('http://127.0.0.1:8080/actuator/health',r=>r.status==='UP')]);
  report(web,'Mini App · 3000');report(admin,'Java admin · 8080');
  report(existsSync(data),'Sayt bazasi fayli');
  if(existsSync(join(dir,'.env'))){
    const errors=issues(cfg);
    const {vpsOrigin}=await import('../src/telegram/vpsOrigin.ts');
    try{vpsOrigin({...cfg,SAHAR_VPS:'yes'})}catch{errors.push('TELEGRAM_WEBAPP_URL')}
    report(!errors.length,'Production sozlamalari');
    if(errors.length)console.log('Tekshiring · '+[...new Set(errors)].join(', '));
    for(const [key,label] of [['SAHAR_GEMINI','Gemini'],['SAHAR_PHONE','Telefon'],['SAHAR_WEB_CAMPAIGNS','Mini App aksiyalari']])
      console.log(label+' · '+(cfg[key]==='yes'?'yoqilgan':'o‘chiq'));
  }else report(false,'Production .env fayli');
  if(mode==='--pg'){
    try{
      const stats=compare(JSON.parse(readFileSync(data,'utf8')),readCatalog(),JSON.parse(cfg.SAHAR_WEB_SITES||'{}'));
      report(stats.ok,'Filial, SKU va narx mosligi');
      console.log('Filiallar',stats.branches,'· Mos',stats.matched,'· Filial xatosi',stats.missingBranch,
        '· SKU yo‘q',stats.missingSku,'· Takror',stats.duplicate,'· Narx farqi',stats.priceMismatch);
    }catch{report(false,'PostgreSQL, Java katalogi, sayt bazasi va SAHAR_WEB_SITES ni tekshiring')}
  }
  console.log('Mahalliy tekshiruv tugadi. Muammolar soni',missing);
  if(missing)process.exitCode=1;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  main().catch(()=>{console.error('Tekshiruv bajarilmadi. Fayllar va parametrlarni tekshiring.');process.exitCode=2});

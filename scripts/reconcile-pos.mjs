// Read-only comparison. Only counts leave this process.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

function validateDay(day){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!new Date(day).toISOString().startsWith(day))throw Error('Date');
}
export function postgresEntries(day){
  validateDay(day);
  const sql=`BEGIN READ ONLY;
    SELECT entries::text FROM public.site_sales_day WHERE business_day=DATE '${day}';
    COMMIT;`;
  const text=execFileSync('psql',['-X','-qAt','-w','-v','ON_ERROR_STOP=1','-c',sql],
    {encoding:'utf8',stdio:['ignore','pipe','pipe'],maxBuffer:64000000,timeout:30000});
  return JSON.parse(text).filter(r=>r.channel==='OFFLINE');
}
export function reconcile(day,sales,rows){
  validateDay(day);
  const result={day,offlineFirestore:0,offlinePostgres:rows.length,missingPostgres:0,missingFirestore:0,different:0};
  const stored=new Map(),seen=new Set();
  for(const r of rows){
    if(!r.id||r.day!==day||r.channel!=='OFFLINE'||stored.has(r.id))throw Error('Invalid PostgreSQL data');
    stored.set(r.id,r);
  }
  for(const s of sales){
    const raw=s.device_created_at||s.createdAt;
    const date=s.business_date||new Date(new Date(raw?.toDate?.()??raw).getTime()+18000000).toISOString().slice(0,10);
    validateDay(date);
    if(date!==day)continue;
    const gross=s.netPaidAmount??s.totalAmount,refund=s.refundedAmount??0;
    if(!s.id||seen.has(s.id)||!['COMPLETED','REFUNDED','CANCELLED','PARTIALLY_REFUNDED'].includes(s.status)||
      ![gross,refund].every(n=>Number.isSafeInteger(n)&&n>=0)||refund>gross)throw Error('Invalid Firestore data');
    seen.add(s.id);result.offlineFirestore++;
    const r=stored.get(s.id);
    if(!r){result.missingPostgres++;continue;}
    stored.delete(s.id);
    const counted=!['REFUNDED','CANCELLED'].includes(s.status);
    if(r.net!==(counted?gross-refund:0)||r.returned!==(s.status==='CANCELLED'?0:refund)||
      r.counted!==counted||r.branch!==(s.branch||'Bosh do‘kon'))result.different++;
  }
  result.missingFirestore=stored.size;
  return {...result,ok:result.offlineFirestore>0&&!stored.size&&!result.different&&!result.missingPostgres};
}
async function run(day){
  const rows=postgresEntries(day);
  const config=JSON.parse(readFileSync(new URL('../firebase-applet-config.json',import.meta.url),'utf8'));
  if(!config.projectId||!config.firestoreDatabaseId||process.env.SAHAR_COMPARE_PROJECT!==config.projectId)throw Error('Project');
  const {initializeApp,deleteApp,applicationDefault}=await import('firebase-admin/app');
  const {getFirestore}=await import('firebase-admin/firestore');
  const app=initializeApp({projectId:config.projectId,credential:applicationDefault()});
  try{
    const collection=getFirestore(app,config.firestoreDatabaseId).collection('offline_sales');
    const snap=await collection.select('business_date','device_created_at','createdAt','branch','status','netPaidAmount','totalAmount','refundedAmount').limit(50001).get();
    if(snap.size>50000)throw Error('Incomplete');
    const summary=reconcile(day,snap.docs.map(d=>({...d.data(),id:d.id})),rows);
    console.log(JSON.stringify(summary));
    if(!summary.ok)process.exitCode=1;
  }finally{await deleteApp(app)}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)
  run(process.argv[2]).catch(()=>{console.error('Solishtirish yakunlanmadi. Sana, loyiha, ruxsatlar va ma’lumotlar to‘liqligini tekshiring.');process.exitCode=1});

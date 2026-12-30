import {branchPages} from '../../sahar-admin/automation/branches.mjs';
import {operationsPages} from '../../sahar-admin/automation/operations.mjs';

// Read only the two local snapshots. Telegram input never determines the host.
export function adminReports(env:NodeJS.ProcessEnv, request:typeof fetch=fetch) {
  let token='', retryAfter=0;
  async function login(){
    if(Date.now()<retryAfter)throw Error('Login paused');
    retryAfter=Date.now()+60000;
    const response=await request('http://127.0.0.1:8080/api/auth/login',{
      method:'POST',headers:{'content-type':'application/json'},redirect:'error',
      body:JSON.stringify({username:env.SAHAR_JAVA_LOGIN,password:env.SAHAR_JAVA_PASSWORD}),
      signal:AbortSignal.timeout(5000)
    });
    if(!response.ok)throw Error('Login failed');
    const auth=await response.json();
    if(auth.role!=='ADMIN'||typeof auth.access_token!=='string'||!auth.access_token)throw Error('Role');
    token=auth.access_token;
    retryAfter=0;
  }
  return async (cmd:string,day:string):Promise<string[]>=>{
    if(!['filial','jamoa','smena','qoldiq'].includes(cmd)||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Report');
    if(env.SAHAR_JAVA_REPORTS!=='yes'||!env.SAHAR_JAVA_LOGIN||!env.SAHAR_JAVA_PASSWORD)
      return ['Java hisobotlari ulanmagan. Bugungi savdoni /kunlik orqali ko‘ring.'];
    const path=cmd==='filial'?'site-sales/'+day:'site-operations?full=true';
    for(let attempt=0;attempt<2;attempt++){
      if(!token)await login();
      const res=await request('http://127.0.0.1:8080/api/v1/'+path,{
        headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(8000)
      });
      if(res.status===401){token='';continue;}
      if(!res.ok)throw Error('Read failed');
      const data=await res.json();
      if(cmd!=='filial')return operationsPages(data,'/'+cmd,day);
      const pages=branchPages(data,day);
      if(data.revision && Date.now()-Date.parse(data.checkedAt)>900000)
        pages[0]='Eskirgan nusxa. Sinxronlashni tekshiring.\n'+pages[0];
      return pages;
    }
    retryAfter=Date.now()+60000;
    throw Error('Session expired');
  };
}

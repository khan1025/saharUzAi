const {spawnSync}=require('node:child_process')
const tests=['login931','pos932','pay933','shift934','board935','kpi936','watch937','campaign','audit930','hours','matrix','plan','rfm','routes','suppliers','totals927','security929','restore930','server','close927','clear927','demo928','stock','staff','analytics','finance','crm','dispatch','firm'].map(n=>n+'.test.cjs')
tests.push('hover.cjs','allModules.cjs')
const failed=[]
for(const test of tests){
 console.log('Running '+test)
 const result=spawnSync(process.execPath,[test],{cwd:__dirname,stdio:'inherit'})
 if(result.status!==0)failed.push(test)
}
if(failed.length){console.error('Failed',failed);process.exitCode=1}
else console.log(tests.length+' test scripts passed')

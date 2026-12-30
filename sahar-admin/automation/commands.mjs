export function command(text){
 const key=String(text).toLowerCase().replace(/[‘’ʻʼ'`]/g,'').replace(/[.,!?]/g,'').trim().replace(/\s+/g,' ')
 return new Map([['menga qongiroq qil','/call'],['qongiroq','/call'],['savdo qanday','/hisobot'],['maslahat','/maslahat'],['savdoni qanday oshiramiz','/maslahat'],['hisobot','/hisobot'],['bugungi hisobot','/hisobot'],['ombor','/ombor'],['reja','/reja'],['aksiya','/aksiya'],['aksiyani toxtat','/stop'],['aksiyani toxtating','/stop']]).get(key)||'/help'
}
export async function listen(env,tg,voice){
 if(!env.SAHAR_STT_URL||!env.SAHAR_STT_MODEL||!env.SAHAR_STT_KEY||new URL(env.SAHAR_STT_URL).protocol!=='https:')return '/disabled'
 if(!(voice.duration>0&&voice.duration<=30&&voice.file_size>0&&voice.file_size<=1500000))return '/length'
 const file=await tg('getFile',{file_id:voice.file_id})
 if(!/^[\w/-]+\.og[ga]$/.test(file.file_path)||file.file_size>1500000)throw Error()
 const options={redirect:'error',signal:AbortSignal.timeout(15000)}
 const audio=await fetch('https://api.telegram.org/file/bot'+env.SAHAR_OWNER_TOKEN+'/'+file.file_path,options)
 if(!audio.ok)throw Error()
 const blob=await audio.blob()
 if(blob.size>1500000||!blob.size)throw Error()
 const body=new FormData()
 body.set('file',blob,'command.ogg');body.set('model',env.SAHAR_STT_MODEL);body.set('language','uz')
 const result=await fetch(env.SAHAR_STT_URL,{...options,method:'POST',headers:{Authorization:'Bearer '+env.SAHAR_STT_KEY},body})
 if(!result.ok)throw Error()
 return command((await result.json()).text)
}

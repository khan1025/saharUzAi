function Icon({React,name,size=20}){
 const paths={
 user:'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
 lock:'M7 10V7a5 5 0 0 1 10 0v3 M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2M12 15v2',
 eye:'M2 12Q12-4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 off:'M3 3l18 18M9 5q7-2 13 7l-3 4M15 19q-7 2-13-7l3-4M10 10a3 3 0 0 0 4 4',
 arrow:'M4 12h16m-6-6 6 6-6 6',
 rise:'M2 18h20M5 21h14M6 15a6 6 0 0 1 12 0M12 2v4M4 6l2.5 2.5M20 6l-2.5 2.5M2 13h1M21 13h1'
 }
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]}/></svg>
}
function Dawn({React}){
 return <div className="dawn931">
 <svg className="scene931" viewBox="0 0 440 150" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
 <defs>
 <linearGradient id="sky931" x1="0" y1="0" x2="1" y2=".32"><stop stopColor="#70142f"/><stop offset=".5" stopColor="#c3474e"/><stop offset="1" stopColor="#ffb36c"/></linearGradient>
 <linearGradient id="hill931"><stop stopColor="#54132f"/><stop offset="1" stopColor="#aa344e"/></linearGradient>
 <radialGradient id="halo931"><stop stopColor="#fff5a9" stopOpacity=".93"/><stop offset="1" stopColor="#ffb062" stopOpacity="0"/></radialGradient>
 </defs>
 <path fill="url(#sky931)" d="M0 0h440v150H0z"/>
 <g className="sun931"><circle cx="319" cy="84" r="116" fill="url(#halo931)"/><circle cx="319" cy="84" r="49" fill="none" stroke="#fff7c8" strokeOpacity=".3"/><circle cx="319" cy="84" r="61" fill="none" stroke="#fff7c8" strokeOpacity=".2"/><circle cx="319" cy="84" r="36" fill="#fff4bd"/></g>
 <g className="birds931" fill="none" stroke="#76253b" strokeWidth="1.8" strokeLinecap="round"><path d="M219 50q6-2 10 4 2-6 9-7M251 34q4-1 7 3 2-4 6-4M244 62q3-1 6 3 0-3 5-4"/></g>
 <path fill="#e87956" d="M0 90Q85 33 180 81T351 88Q409 53 440 63V150H0Z"/>
 <path fill="#c0444c" d="M0 75Q56 59 146 97T323 107Q395 71 440 75V150H0Z"/>
 <path fill="#9e2943" d="M0 102Q87 79 199 111T376 102L440 90V150H0Z"/>
 <g fill="#70203a">{[12,25,39,47,66,76,361,369,391,404,414,431].map((x,i)=>{const y=x<100?99+x*.31:124-(x-360)*.32,h=[27,39,18,24,29,17,14,24,17,36,24,42][i];return <path key={x} d={'M'+x+' '+y+'q-9 0 0 -'+h+'q9 '+h+' 0 '+h} />})}</g>
 <path fill="url(#hill931)" d="M0 89Q76 100 125 122T283 128Q361 131 440 91V150H0Z"/>
 <path fill="#53152d" d="M0 116Q71 108 159 138T349 136Q399 130 440 112V150H0Z"/>
 </svg>
 <div className="word931"><Icon React={React} name="rise" size={30}/>Sahar.uz</div>
 </div>
}
export default function Login({React,worker,busy,message,login,demo}){
 const [visible,toggle]=React.useState(false)
 const icon=name=><Icon React={React} name={name}/>
 return <div className="stage931"><form className="lock925 form931" onSubmit={e=>{toggle(false);login(e)}} aria-busy={busy}>
 <Dawn React={React}/>
 <div className="inside931">
 <div className="eyebrow931">Kassaga kirish</div>
 <h2>{worker.name}</h2>
 <p className="hint931">{demo?'Sinov rejimi · Shaxsiy parolingizni kiritmang.':'Smenani boshlash uchun hisobingizga kiring.'}</p>
 <label htmlFor="login931">Shaxsiy login</label>
 <div className="input931">{icon('user')}<input id="login931" name="login925" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete={demo?'off':'username'} placeholder="Loginingizni kiriting" defaultValue={demo?'xumoyun':undefined} readOnly={demo} required disabled={busy} enterKeyHint="next"/></div>
 <label htmlFor="pass931">Parol</label>
 <div className="input931">{icon('lock')}<input id="pass931" name="pass925" type={visible?'text':'password'} autoComplete={demo?'off':'current-password'} placeholder="Parolingizni kiriting" defaultValue={demo?'demo1234':undefined} readOnly={demo} required disabled={busy} enterKeyHint="go"/>
 <button type="button" className="eye931" aria-pressed={visible} aria-label={visible?'Parolni yashirish':'Parolni ko‘rsatish'} onClick={()=>toggle(!visible)} disabled={busy}>{icon(visible?'off':'eye')}</button></div>
 {message&&<p className="err931" role="alert">{message}</p>}
 <button type="submit" className="go931 red" disabled={busy}>{busy?<><i/>Tekshirilmoqda…</>:<>{demo?'Sinov kassasini ochish':'Kassaga kirish'}{icon('arrow')}</>}</button>
 </div></form></div>
}

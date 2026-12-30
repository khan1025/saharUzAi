import fs from 'node:fs'
import path from 'node:path'

// For unattended operation require the state from the interactive pairing.
export async function verifyService(env,tg,file){
 if(!env.SAHAR_STATE_DIR)return
 if(!path.isAbsolute(env.SAHAR_STATE_DIR))throw Error('State path')
 const st=fs.lstatSync(file)
 if(!st.isFile()||(st.mode & 0o077)!==0)throw Error('State permissions')
 const state=JSON.parse(fs.readFileSync(file,'utf8'))
 if(state.owner!==env.SAHAR_OWNER_ID||!Number.isSafeInteger(state.botId))throw Error('Pair first')
 const bot=await tg('getMe',{})
 if(!bot?.is_bot||bot.id!==state.botId)throw Error('Bot mismatch')
 const chat=await tg('getChat',{chat_id:state.owner})
 if(chat?.type!=='private'||String(chat.id)!==state.owner)throw Error('Chat mismatch')
}

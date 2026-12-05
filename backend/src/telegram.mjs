// Telegram integration: explicit one-time account pairing, private reminders only.
// No prompts, chats, credentials or medical records are forwarded.
export function telegramReady(env){
 return env.FREE_PLAN_CONFIRMED==="true"&&env.FREE_TELEGRAM_CONFIRMED==="true"&&/^\d{5,20}:[A-Za-z0-9_-]{20,100}$/.test(env.TELEGRAM_BOT_TOKEN||"")&&/^[A-Za-z0-9_]{5,32}$/.test(env.TELEGRAM_BOT_NAME||"")&&/^[A-Za-z0-9_-]{32,128}$/.test(env.TELEGRAM_WEBHOOK_SECRET||"");
}
export function validReminder(title,due,t){
 return typeof title==="string"&&title.trim().length>0&&title.length<=160&&Number.isInteger(due)&&due>=t+60&&due<=t+90*86400&&!/(?:password|api.key|private.key|patient name|كلمة السر|رقم قومي)/i.test(title);
}
export async function sendTelegram(env,chatId,text){
 const r=await fetch("https://api.telegram.org/bot"+env.TELEGRAM_BOT_TOKEN+"/sendMessage",{
 method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id:chatId,text:String(text).slice(0,500),link_preview_options:{is_disabled:true}}),signal:AbortSignal.timeout(8000),redirect:"error"});
 if(!r.ok)return false;const j=await r.json();return j.ok===true;
}
export function secretEqual(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0;}
export async function deliverReminders(env,now,openWorkspace){
 if(!telegramReady(env))return;
 const rows=await env.DB.prepare("SELECT r.id,r.user_id,r.key_version,r.iv,r.ciphertext FROM study_reminders r JOIN telegram_links t ON t.user_id=r.user_id WHERE r.status='pending' AND r.due<=? AND NOT EXISTS(SELECT 1 FROM blocked_users b WHERE b.user_id=r.user_id) ORDER BY r.due LIMIT 10").bind(now).all();
 for(const row of rows.results||[]){
  const claimed=await env.DB.prepare("UPDATE study_reminders SET status='claimed' WHERE id=? AND status='pending' RETURNING id").bind(row.id).first();
  if(!claimed)continue;
  let ok=false;
  try{
   const link=await env.DB.prepare("SELECT key_version,iv,ciphertext FROM telegram_links WHERE user_id=?").bind(row.user_id).first();
   if(link){
    const reminder=await openWorkspace(env,"reminder:"+row.id,{...row,revision:1});
    const dest=await openWorkspace(env,"telegram:"+row.user_id,{...link,revision:1});
    if(typeof reminder.title==="string"&&typeof dest.chatId==="string")ok=await sendTelegram(env,dest.chatId,"Verity study reminder: "+reminder.title);
   }
  }catch(_){}
  // No automatic retry after an ambiguous network error: prevents duplicate delivery.
  await env.DB.prepare("UPDATE study_reminders SET status=? WHERE id=? AND status='claimed'").bind(ok?"sent":"failed",row.id).run();
 }
}

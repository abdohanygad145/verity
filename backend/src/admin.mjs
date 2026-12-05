/* Admin authorization is server-side and denies access unless an immutable owner ID is configured. */
export function isOwner(user,env){return !!(user&&typeof env.ADMIN_USER_ID==="string"&&/^(firebase|google):[A-Za-z0-9_-]{1,128}$/.test(env.ADMIN_USER_ID)&&user.id===env.ADMIN_USER_ID);}
export async function overview(db,t){
 const day=Math.floor(t/86400), since=t-86400;
 const statements=[
  db.prepare("SELECT COUNT(*) AS n FROM users"),
  db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE expires>?").bind(t),
  db.prepare("SELECT COALESCE(SUM(used),0) AS n FROM quota WHERE bucket=?").bind("model-global:"+day+":all"),
  db.prepare("SELECT bucket,used FROM quota WHERE bucket LIKE ? ORDER BY bucket LIMIT 20").bind("provider-day:"+day+":%"),
  db.prepare("SELECT category,COUNT(*) AS n FROM feedback WHERE created>=? GROUP BY category").bind(since),
  db.prepare("SELECT COUNT(*) AS n FROM model_leases WHERE user_id LIKE 'global-slot:%' AND expires>?").bind(t),
  db.prepare("SELECT COUNT(*) AS n FROM blocked_users")
 ];
 const r=await db.batch(statements),n=i=>Number(r[i].results?.[0]?.n||0);
 return {accounts:n(0),activeSessions:n(1),modelAttemptsToday:n(2),providers:(r[3].results||[]).map(x=>({provider:x.bucket.split(":").at(-1),attempts:x.used})),feedback:r[4].results||[],inFlight:n(5),blocked:n(6),asOf:t};
}
export async function settings(db){const r=await db.prepare("SELECT key,value FROM runtime_settings").all();return Object.fromEntries((r.results||[]).map(x=>[x.key,x.value]));}
export function validateSetting(key,value){
 const limits={LAUNCH_CHAT_5H:5000,LAUNCH_CHAT_WEEK:50000,LAUNCH_DEEP_5H:5000,LAUNCH_DEEP_WEEK:50000,LAUNCH_CLINICAL_5H:5000,LAUNCH_CLINICAL_WEEK:50000,LAUNCH_EXAM_5H:5000,LAUNCH_EXAM_WEEK:50000,LAUNCH_FILES_5H:5000,LAUNCH_FILES_WEEK:50000,GLOBAL_DAILY_CALLS:1000,GLOBAL_CONCURRENT_MODELS:20};
 if(key==="PAUSED")return ["true","false"].includes(value);
 if(!Object.hasOwn(limits,key))return false;
 return /^\d+$/.test(value)&&Number(value)>=1&&Number(value)<=limits[key];
}
export async function updateSetting(db,key,value,t){await db.prepare("INSERT INTO runtime_settings(key,value,updated) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated=excluded.updated").bind(key,value,t).run();}
export function effectiveEnv(env,overrides){
 const clean={};for(const [k,v] of Object.entries(overrides||{}))if(validateSetting(k,v)){
  // A runtime admin may reduce provider capacity, never raise the deployment's hard budget.
  if(k==="GLOBAL_DAILY_CALLS"||k==="GLOBAL_CONCURRENT_MODELS"){const ceiling=Number(env[k]|| (k==="GLOBAL_DAILY_CALLS"?150:6));clean[k]=String(Math.min(Number(v),ceiling));}
  else clean[k]=v;
 }
 return new Proxy(env,{get(target,k){return Object.hasOwn(clean,k)?clean[k]:target[k];}});
}

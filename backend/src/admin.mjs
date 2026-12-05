/* Admin authorization is server-side and denies access unless an immutable owner ID is configured. */
export function isOwner(user,env){return !!(user&&typeof env.ADMIN_USER_ID==="string"&&/^(firebase|google):[A-Za-z0-9_-]{1,128}$/.test(env.ADMIN_USER_ID)&&user.id===env.ADMIN_USER_ID);}
export async function overview(db,t){
 const day=Math.floor(t/86400), since=t-86400;
 const statements=[
  db.prepare("SELECT COUNT(*) AS n FROM users"),
  db.prepare("SELECT COUNT(DISTINCT user_id) AS n FROM sessions WHERE expires>?").bind(t),
  db.prepare("SELECT COALESCE(SUM(used),0) AS n FROM quota WHERE bucket=?").bind("model-global:"+day+":all"),
  db.prepare("SELECT bucket,used FROM quota WHERE bucket LIKE ? ORDER BY bucket LIMIT 50").bind("provider-day:"+day+":%"),
  db.prepare("SELECT category,COUNT(*) AS n FROM feedback WHERE created>=? GROUP BY category").bind(since),
  db.prepare("SELECT COUNT(*) AS n FROM model_leases WHERE user_id LIKE 'global-slot:%' AND expires>?").bind(t),
  db.prepare("SELECT COUNT(*) AS n FROM blocked_users")
 ];
 const r=await db.batch(statements),n=i=>Number(r[i].results?.[0]?.n||0);
 return {accounts:n(0),activeSessions:n(1),modelAttemptsToday:n(2),providers:(r[3].results||[]).map(x=>({provider:x.bucket.split(":").at(-1).split("/")[0],scope:x.bucket.split(":").at(-1),attempts:x.used})),feedback:r[4].results||[],inFlight:n(5),blocked:n(6),asOf:t};
}
export async function settings(db){const r=await db.prepare("SELECT key,value FROM runtime_settings").all();return Object.fromEntries((r.results||[]).map(x=>[x.key,x.value]));}
export function validateSetting(key,value){
 const limits={LAUNCH_CHAT_5H:5000,LAUNCH_CHAT_WEEK:50000,LAUNCH_DEEP_5H:5000,LAUNCH_DEEP_WEEK:50000,LAUNCH_CLINICAL_5H:5000,LAUNCH_CLINICAL_WEEK:50000,LAUNCH_EXAM_5H:5000,LAUNCH_EXAM_WEEK:50000,LAUNCH_FILES_5H:5000,LAUNCH_FILES_WEEK:50000,LAUNCH_IMAGES_5H:100,LAUNCH_IMAGES_WEEK:500,GLOBAL_DAILY_CALLS:5000,GLOBAL_CONCURRENT_MODELS:20};
 if(["PAUSED","DISABLE_GEMINI","DISABLE_GROQ","DISABLE_CEREBRAS","DISABLE_NVIDIA","DISABLE_SAMBANOVA","DISABLE_OPENROUTER","DISABLE_CLOUDFLARE"].includes(key))return ["true","false"].includes(value);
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

export const adminPage="<!doctype html><html lang=\"en\" data-theme=\"dark\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Verity owner console</title><link rel=\"stylesheet\" href=\"/assets/fonts.css\"><link rel=\"stylesheet\" href=\"/assets/styles.css\"></head><body><main class=\"doc\"><h1>Owner console</h1><p>Private aggregate service metrics. No user conversations, credentials or file contents are displayed.</p><p id=\"adminStatus\" role=\"status\">Loading…</p><button id=\"refreshAdmin\" type=\"button\" class=\"btn btn--ghost\">Refresh</button><div id=\"adminMetrics\" class=\"dash-metrics\"></div><h2>Deployment readiness</h2><button id=\"auditKeys\" type=\"button\" class=\"btn btn--ghost\">Check configured secrets</button><div id=\"keyAudit\"></div><h2>Model health</h2><p>Transport success is not a measure of factual or medical accuracy.</p><button id=\"healthRefresh\" type=\"button\" class=\"btn btn--ghost\">Refresh model health</button><div id=\"healthMetrics\"></div><h2>Provider usage</h2><div id=\"providerMetrics\"></div><h2>Feedback (last 24 hours)</h2><div id=\"feedbackMetrics\"></div><h2>Launch limits and emergency pause</h2><p>Global values can only be reduced below the deployment's hard free-tier ceilings.</p><form id=\"adminSettings\" class=\"dash-card\"><label for=\"settingKey\">Setting</label><select id=\"settingKey\"></select><label for=\"settingValue\">Value</label><input id=\"settingValue\" class=\"input\" required maxlength=\"12\"><button class=\"btn btn--primary\" type=\"submit\">Apply</button></form><h2>Technical support inbox</h2><p>Only you can read submitted support tickets. Reply using your own email client.</p><button id=\"refreshSupport\" type=\"button\" class=\"btn btn--ghost\">Load support tickets</button><div id=\"supportInbox\"></div><h2>Account access</h2><form id=\"blockForm\" class=\"dash-card\"><label for=\"blockId\">Exact immutable account ID (from Firebase console)</label><input class=\"input\" id=\"blockId\" required maxlength=\"140\" placeholder=\"firebase:UID\"><label><input type=\"checkbox\" id=\"blockFlag\" checked> Block account and revoke sessions</label><button class=\"btn btn--ghost\" type=\"submit\">Apply access change</button></form><a href=\"/index.html\">Back to workspace</a></main><script src=\"/assets/server.js\"></script><script src=\"/assets/admin.js\"></script></body></html>";

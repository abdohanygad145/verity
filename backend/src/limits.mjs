// All counters are server-side. A single SQLite UPSERT atomically reserves both
// rolling windows. Failed admitted calls count; provider retries use a separate budget.
export const FIVE_HOURS=18000, WEEK=604800;
export function limit(v,fallback,max){const n=Number(v);return Number.isInteger(n)&&n>0&&n<=max?n:fallback;}
export function policy(env){return {short:limit(env.USER_5H_CALLS,12,100),week:limit(env.USER_WEEK_CALLS,60,1000)};}
export function view(row,t,p){
 const shortActive=!!row&&row.short_reset>t,weekActive=!!row&&row.week_reset>t;
 const short={limit:p.short,remaining:Math.max(0,p.short-(shortActive?row.short_used:0)),resetAt:shortActive?row.short_reset:null};
 const week={limit:p.week,remaining:Math.max(0,p.week-(weekActive?row.week_used:0)),resetAt:weekActive?row.week_reset:null};
 const blocked=[short,week].filter(x=>x.remaining===0);
 return {short,week,retryAt:blocked.length?Math.max(...blocked.map(x=>x.resetAt)):null,serverTime:t,unit:"model_call"};
}
export async function usage(db,id,t,p){
 const row=await db.prepare("SELECT short_used,short_reset,week_used,week_reset FROM user_usage WHERE user_id=?").bind(id).first();
 return view(row,t,p);
}
export async function admit(db,id,t,p){
 const row=await db.prepare("INSERT INTO user_usage(user_id,short_used,short_reset,week_used,week_reset) VALUES(?,1,?,1,?) ON CONFLICT(user_id) DO UPDATE SET short_used=CASE WHEN short_reset<=? THEN 1 ELSE short_used+1 END,short_reset=CASE WHEN short_reset<=? THEN excluded.short_reset ELSE short_reset END,week_used=CASE WHEN week_reset<=? THEN 1 ELSE week_used+1 END,week_reset=CASE WHEN week_reset<=? THEN excluded.week_reset ELSE week_reset END WHERE (short_reset<=? OR short_used<?) AND (week_reset<=? OR week_used<?) RETURNING short_used,short_reset,week_used,week_reset").bind(id,t+FIVE_HOURS,t+WEEK,t,t,t,t,t,p.short,t,p.week).first();
 return row?{ok:true,usage:view(row,t,p)}:{ok:false,usage:await usage(db,id,t,p)};
}
export async function acquire(db,id,t,token){
 const r=await db.prepare("INSERT INTO model_leases(user_id,token,expires) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET token=excluded.token,expires=excluded.expires WHERE expires<=? RETURNING token").bind(id,token,t+150,t).first();
 return !!r;
}
export async function release(db,id,token){await db.prepare("DELETE FROM model_leases WHERE user_id=? AND token=?").bind(id,token).run();}

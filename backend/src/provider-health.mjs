// Aggregate operational metrics only. No prompts, responses, credentials or user identifiers.
export function cooldown(status){return status===429?60:[401,403,404].includes(status)?600:status>=500||status===0?30:0;}
export async function healthRows(db){const r=await db.prepare("SELECT provider,model,attempts,successes,total_ms,last_status,blocked_until FROM provider_health LIMIT 100").all();return r.results||[];}
export function availableByHealth(list,rows,t){const map=new Map(rows.map(r=>[r.provider+"|"+r.model,r]));return list.filter(p=>Number(map.get(p.id+"|"+p.model)?.blocked_until||0)<=t);}
export async function recordHealth(db,p,status,ms,t){
 const ok=status===200?1:0,until=t+cooldown(status),delay=Math.max(0,Math.min(120000,Math.round(ms)||0));
 await db.prepare("INSERT INTO provider_health(provider,model,attempts,successes,total_ms,last_status,blocked_until,updated) VALUES(?,?,1,?,?,?,?,?) ON CONFLICT(provider,model) DO UPDATE SET attempts=attempts+1,successes=successes+excluded.successes,total_ms=total_ms+excluded.total_ms,last_status=excluded.last_status,blocked_until=excluded.blocked_until,updated=excluded.updated").bind(p.id,p.model,ok,delay,status,until,t).run();
}

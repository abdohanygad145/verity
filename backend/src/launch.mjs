import {view,usage,admit,acquire,release} from "./limits.mjs";
// Launch ceilings, not guaranteed provider capacity. All categories have separate windows.
export const CATEGORIES=Object.freeze({
 chat:{short:150,week:1500,stages:1},
 deep:{short:50,week:300,stages:3},
 clinical:{short:50,week:300,stages:3},
 exam:{short:20,week:100,stages:2},
 files:{short:20,week:100,stages:0},
 images:{short:5,week:25,stages:0}
});
export function launchPolicy(env,category){
 const base=CATEGORIES[category];if(!base)return null;
 function n(value,fallback,max){const x=Number(value);return Number.isInteger(x)&&x>=1&&x<=max?x:fallback;}
 const prefix="LAUNCH_"+category.toUpperCase();
 return {short:n(env[prefix+"_5H"],base.short,5000),week:n(env[prefix+"_WEEK"],base.week,50000),stages:base.stages};
}
export function key(id,category){return JSON.stringify([id,category]);}
export async function allUsage(db,id,t,env){
 const ids=Object.keys(CATEGORIES),result=await db.batch(ids.map(c=>db.prepare("SELECT short_used,short_reset,week_used,week_reset FROM user_usage WHERE user_id=?").bind(key(id,c))));
 const categories={};ids.forEach((c,i)=>{categories[c]={...view(result[i].results?.[0]||null,t,launchPolicy(env,c)),unit:c==="files"?"file":"operation"};});
 return {categories,serverTime:t,unit:"operation",short:categories.chat.short,week:categories.chat.week,retryAt:null};
}
export async function begin(db,id,t,env,category,files,token,tokenHash){
 if(!Object.hasOwn(CATEGORIES,category)||["files","images"].includes(category)||!Number.isInteger(files)||files<0||files>4)return {ok:false,code:"bad_operation"};
 if(!await acquire(db,id,t,token))return {ok:false,code:"request_in_progress",retryAt:t+5};
 try{
  const existing=await db.prepare("SELECT expires FROM study_operations WHERE user_id=? AND expires>?").bind(id,t).first();
  if(existing)return {ok:false,code:"request_in_progress",retryAt:Math.min(existing.expires,t+15)};
  const p=launchPolicy(env,category),fp=launchPolicy(env,"files");
  const current=await usage(db,key(id,category),t,p),f=await usage(db,key(id,"files"),t,fp);
  if(current.retryAt)return {ok:false,code:"user_limit",retryAt:current.retryAt,category};
  if(files>f.short.remaining||files>f.week.remaining){
   const reset=[files>f.short.remaining?f.short.resetAt:0,files>f.week.remaining?f.week.resetAt:0].filter(Boolean);
   return {ok:false,code:"file_limit",category:"files",retryAt:reset.length?Math.max(...reset):t+18000};
  }
  // Serialised by the same account lease used by model calls. Conservative charges:
  // if a subsequent database action fails, no counter is rolled back or refunded.
  for(let i=0;i<files;i++){const r=await admit(db,key(id,"files"),t,fp);if(!r.ok)return {ok:false,code:"file_limit",category:"files",retryAt:r.usage.retryAt};}
  const q=await admit(db,key(id,category),t,p);
  if(!q.ok)return {ok:false,code:"user_limit",category,retryAt:q.usage.retryAt};
  await db.prepare("INSERT INTO study_operations(user_id,token_hash,category,remaining,expires,files) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,category=excluded.category,remaining=excluded.remaining,expires=excluded.expires,files=excluded.files WHERE study_operations.expires<=?").bind(id,tokenHash,category,p.stages,t+600,files,t).run();
  return {ok:true,category,remaining:p.stages,expires:t+600};
 }finally{await release(db,id,token).catch(()=>{});}
}
export async function takeStage(db,id,tokenHash,t){
 return db.prepare("UPDATE study_operations SET remaining=remaining-1 WHERE user_id=? AND token_hash=? AND expires>? AND remaining>0 RETURNING category,remaining,expires,files").bind(id,tokenHash,t).first();
}
export async function finish(db,id,tokenHash){await db.prepare("DELETE FROM study_operations WHERE user_id=? AND token_hash=?").bind(id,tokenHash).run();}

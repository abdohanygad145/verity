import {healthRows,availableByHealth,recordHealth} from "./provider-health.mjs";
import {orderedModels,publicInventory,budgetScope} from "./model-pool.mjs";
import {imageModels,validPrompt,generate} from "./images.mjs";
import {validateTicket,notifyOwner} from "./support.mjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { acquire, release, admit, usage } from "./limits.mjs";
import { allUsage, begin, takeStage, finish, launchPolicy, key } from "./launch.mjs";
import {isOwner,overview,settings,validateSetting,updateSetting,effectiveEnv,adminPage} from "./admin.mjs";
import {safeURL,browserReady,browsePublic} from "./browser.mjs";
import {telegramReady,validReminder,sendTelegram,secretEqual,deliverReminders} from "./telegram.mjs";

// Same-origin staging backend. No third-party credentials are returned to clients.
// Deploy only after configuring a separate D1 database, secrets and OAuth redirect.
const enc = new TextEncoder(), dec = new TextDecoder();
const GOOGLE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"), { timeoutDuration: 8000, cooldownDuration: 30000 });
const FIREBASE_KEYS = createRemoteJWKSet(new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"), {timeoutDuration:8000,cooldownDuration:30000});
const SESSION = "__Host-verity_session", FLOW = "__Host-verity_flow";
const MAX_BODY = 2 * 1024 * 1024, MAX_WORKSPACE = 480 * 1024;
const AUTH_SECONDS = 24 * 60 * 60;
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https://identitytoolkit.googleapis.com https://generativelanguage.googleapis.com https://api.groq.com https://api.cloudflare.com https://api.z.ai https://integrate.api.nvidia.com https://api.x.ai https://openrouter.ai https://en.wikipedia.org https://ar.wikipedia.org https://api.duckduckgo.com https://google.serper.dev https://developer.mozilla.org https://wsearch.nlm.nih.gov https://eutils.ncbi.nlm.nih.gov https://verity.verity-study.workers.dev; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function now(){return Math.floor(Date.now()/1000);}
function fail(status,code,details){const e=Error(code);e.status=status;e.details=details;throw e;}
function b64(data){let s="";for(let i=0;i<data.length;i+=16384)s+=String.fromCharCode(...data.subarray(i,i+16384));return btoa(s);}
function unb64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function b64url(data){return b64(data).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
function random(){return b64url(crypto.getRandomValues(new Uint8Array(32)));}
async function hash(s){return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(s))));}
function bounded(raw,fallback,min,max){const n=Number(raw);return Number.isInteger(n)&&n>=min&&n<=max?n:fallback;}
function cookie(req,name){return (req.headers.get("Cookie")||"").split(";").map(s=>s.trim()).find(s=>s.startsWith(name+"="))?.slice(name.length+1)||"";}
function cookieValue(name,value,maxAge){return name+"="+value+"; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age="+maxAge;}
function protect(response,api=true,ocr=false,local=false,hybrid=false){
 const h=new Headers(response.headers);
 h.set("X-Content-Type-Options","nosniff");h.set("X-Frame-Options","DENY");
 h.set("Referrer-Policy","no-referrer");h.set("Cross-Origin-Opener-Policy","same-origin");
 h.set("Permissions-Policy","camera=(), microphone=(), geolocation=(), payment=()");
 h.set("Strict-Transport-Security","max-age=31536000");const localCSP="default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data:; font-src 'self'; worker-src 'self'; connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://*.xethub.hf.co https://raw.githubusercontent.com https://github.com https://*.githubusercontent.com https://en.wikipedia.org https://ar.wikipedia.org https://api.duckduckgo.com https://eutils.ncbi.nlm.nih.gov; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
 const hybridCSP=CSP.replace("script-src 'self'","script-src 'self' 'wasm-unsafe-eval'").replace("connect-src 'self'","connect-src 'self' https://huggingface.co https://*.huggingface.co https://*.hf.co https://*.xethub.hf.co https://raw.githubusercontent.com https://github.com https://*.githubusercontent.com");
 h.set("Content-Security-Policy",local?localCSP:hybrid?hybridCSP:ocr?CSP.replace("script-src 'self'","script-src 'self' 'wasm-unsafe-eval'"):CSP);
 if(api)h.set("Cache-Control","no-store");return new Response(response.body,{status:response.status,headers:h});
}
function json(data,status=200,extra={}){return protect(new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...extra}}));}
function redirect(url,cookies=[]){const h=new Headers({Location:url});cookies.forEach(c=>h.append("Set-Cookie",c));return protect(new Response(null,{status:303,headers:h}));}
function sameOrigin(req,env){if(req.headers.get("Origin")!==env.APP_ORIGIN)fail(403,"origin_rejected");}
async function body(req,limit=MAX_BODY){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get("Content-Type")||""))fail(415,"json_required");
 if(Number(req.headers.get("Content-Length")||0)>limit)fail(413,"too_big");
 if(!req.body)fail(400,"missing_body");
 const reader=req.body.getReader();let parts=[],size=0;
 try{for(;;){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>limit){await reader.cancel();fail(413,"too_big");}parts.push(r.value);}}finally{reader.releaseLock();}
 const all=new Uint8Array(size);let pos=0;for(const p of parts){all.set(p,pos);pos+=p.byteLength;}
 try{const o=JSON.parse(dec.decode(all));if(!o||typeof o!=="object"||Array.isArray(o))fail(400,"bad_request");return o;}catch(_){fail(400,"bad_json");}
}
async function session(req,env){
 const raw=cookie(req,SESSION);if(!/^[A-Za-z0-9_-]{43}$/.test(raw))return null;
 return env.DB.prepare("SELECT user_id AS id, token_hash FROM sessions WHERE token_hash=? AND expires>? AND NOT EXISTS(SELECT 1 FROM blocked_users WHERE blocked_users.user_id=sessions.user_id)").bind(await hash(raw),now()).first();
}
function requireUser(u){if(!u)fail(401,"sign_in_required");return u;}
async function ipId(req,env){
 const secret=env.QUOTA_SECRET;
 if(typeof secret!=="string"||secret.length<32)fail(503,"not_configured");
 const ip=req.headers.get("CF-Connecting-IP")||"unknown";
 const key=await crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 return b64url(new Uint8Array(await crypto.subtle.sign("HMAC",key,enc.encode(ip))));
}
async function reserve(env,kind,id,limit,period=86400){
 const time=now(),window=Math.floor(time/period),bucket=kind+":"+window+":"+id;
 const row=await env.DB.prepare("INSERT INTO quota(bucket,used,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET used=used+1 WHERE used<? RETURNING used").bind(bucket,(window+1)*period+3600,limit).first();
 if(!row)fail(429,"daily_limit",{retryAt:(window+1)*period});return row.used;
}
async function login(req,env){
 if(!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET)fail(503,"sign_in_unavailable");
 await reserve(env,"oauth",await ipId(req,env),12,600);
 const state=random(),nonce=random(),verifier=random();
 await env.DB.prepare("INSERT INTO oauth_flows(state_hash,nonce,verifier,expires) VALUES(?,?,?,?)").bind(await hash(state),nonce,verifier,now()+600).run();
 const u=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 u.search=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,redirect_uri:env.APP_ORIGIN+"/auth/callback",response_type:"code",scope:"openid email",state,nonce,code_challenge:await hash(verifier),code_challenge_method:"S256"}).toString();
 return redirect(u.href,[cookieValue(FLOW,state,600)]);
}
async function callback(req,env,url){
 const state=url.searchParams.get("state")||"",code=url.searchParams.get("code")||"";
 if(!/^[A-Za-z0-9_-]{43}$/.test(state)||state!==cookie(req,FLOW)||!code||code.length>4096)fail(400,"invalid_login_state");
 const flow=await env.DB.prepare("DELETE FROM oauth_flows WHERE state_hash=? AND expires>? RETURNING nonce,verifier").bind(await hash(state),now()).first();
 if(!flow)fail(400,"expired_login");
 const response=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({code,client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,redirect_uri:env.APP_ORIGIN+"/auth/callback",grant_type:"authorization_code",code_verifier:flow.verifier}),signal:AbortSignal.timeout(15000),redirect:"error"});
 if(!response.ok)fail(401,"login_failed");const token=await response.json();
 if(typeof token.id_token!=="string"||token.id_token.length>20000)fail(401,"login_failed");
 let claims;try{claims=(await jwtVerify(token.id_token,GOOGLE_KEYS,{issuer:["https://accounts.google.com","accounts.google.com"],audience:env.GOOGLE_CLIENT_ID,algorithms:["RS256"],requiredClaims:["sub","exp","iat","nonce"],maxTokenAge:"10m",clockTolerance:30})).payload;}catch(_){fail(401,"invalid_identity");}
 if(claims.nonce!==flow.nonce||claims.email_verified!==true||typeof claims.sub!=="string"||!/^[A-Za-z0-9_-]{1,255}$/.test(claims.sub)||(claims.azp&&claims.azp!==env.GOOGLE_CLIENT_ID))fail(401,"invalid_identity");
 let id="google:"+claims.sub;
 if(firebaseReady(env)){
   // Use the same Firebase identity namespace for password and Google accounts.
   const account=await firebaseCall(env,"signInWithIdp",{postBody:new URLSearchParams({id_token:token.id_token,providerId:"google.com"}).toString(),requestUri:env.APP_ORIGIN+"/auth/callback",returnSecureToken:true,returnIdpCredential:true});
   id=await firebaseIdentity(env,account.idToken);
 }
 return establishSession(req,env,id);
}
async function establishSession(req,env,id){
 if(await env.DB.prepare("SELECT 1 AS ok FROM blocked_users WHERE user_id=?").bind(id).first())fail(403,"account_blocked");
 const raw=random(),old=await session(req,env);
 if(old)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(old.token_hash).run();
 await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO users(id,created) VALUES(?,?)").bind(id,now()),env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)").bind(await hash(raw),id,now()+AUTH_SECONDS)]);
 return redirect(env.APP_ORIGIN+"/index.html",[cookieValue(FLOW,"",0),cookieValue(SESSION,raw,AUTH_SECONDS)]);
}
function firebaseReady(env){return /^[a-z0-9-]{3,80}$/.test(env.FIREBASE_PROJECT_ID||"")&&typeof env.FIREBASE_WEB_API_KEY==="string"&&env.FIREBASE_WEB_API_KEY.length>15;}
async function firebaseCall(env,action,data){
 if(!firebaseReady(env))fail(503,"email_auth_unavailable");
 const res=await fetch("https://identitytoolkit.googleapis.com/v1/accounts:"+action+"?key="+encodeURIComponent(env.FIREBASE_WEB_API_KEY),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:AbortSignal.timeout(10000),redirect:"error"});
 if(!res.ok)fail(res.status===429?429:401,"identity_provider_rejected");
 return res.json();
}
async function firebaseIdentity(env,token){
 if(typeof token!=="string"||token.length>20000)fail(401,"invalid_identity");
 let c;try{c=(await jwtVerify(token,FIREBASE_KEYS,{issuer:"https://securetoken.google.com/"+env.FIREBASE_PROJECT_ID,audience:env.FIREBASE_PROJECT_ID,algorithms:["RS256"],requiredClaims:["sub","iat","exp","auth_time"],maxTokenAge:"10m",clockTolerance:30})).payload;}catch(_){fail(401,"invalid_identity");}
 if(typeof c.sub!=="string"||c.sub.length<1||c.sub.length>128||c.email_verified!==true||!Number.isFinite(c.auth_time)||c.auth_time>now()+30||now()-c.auth_time>600)fail(403,"verify_email_or_sign_in_again");
 const a=await firebaseCall(env,"lookup",{idToken:token}),u=a.users?.[0];
 if(!u||u.localId!==c.sub||u.emailVerified!==true||u.disabled||Number(u.validSince||0)>c.auth_time)fail(403,"invalid_identity");
 return "firebase:"+c.sub;
}
async function emailSession(req,env){
 sameOrigin(req,env);await reserve(env,"email-exchange",await ipId(req,env),12,600);
 const b=await body(req,24000),id=await firebaseIdentity(env,b.idToken);
 if(await env.DB.prepare("SELECT 1 AS ok FROM blocked_users WHERE user_id=?").bind(id).first())fail(403,"account_blocked");
 // Session cookie is returned as JSON for fetch, not an auto-followed redirect.
 const raw=random(),old=await session(req,env);
 if(old)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(old.token_hash).run();
 await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO users(id,created) VALUES(?,?)").bind(id,now()),env.DB.prepare("INSERT INTO sessions(token_hash,user_id,expires) VALUES(?,?,?)").bind(await hash(raw),id,now()+AUTH_SECONDS)]);
 return json({ok:true},200,{"Set-Cookie":cookieValue(SESSION,raw,AUTH_SECONDS)});
}
async function dataKey(env,version,usage){
 if(![1,2,3].includes(version))fail(503,"key_unavailable");
 let raw;try{raw=unb64(env["DATA_KEY_V"+version]||"");}catch(_){fail(503,"key_unavailable");}
 if(raw.length!==32)fail(503,"key_unavailable");
 return crypto.subtle.importKey("raw",raw,{name:"AES-GCM"},false,[usage]);
}
function aad(uid,revision,version){return enc.encode(JSON.stringify(["verity-workspace",uid,revision,version]));}
async function seal(env,uid,revision,value){
 const version=bounded(env.DATA_KEY_VERSION,1,1,3),iv=crypto.getRandomValues(new Uint8Array(12));
 const bytes=enc.encode(JSON.stringify(value));if(bytes.length>MAX_WORKSPACE)fail(413,"workspace_too_big");
 const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad(uid,revision,version),tagLength:128},await dataKey(env,version,"encrypt"),bytes);
 return {version,iv:b64(iv),ciphertext:b64(new Uint8Array(cipher))};
}
async function openWorkspace(env,uid,row){
 const value=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(row.iv),additionalData:aad(uid,row.revision,row.key_version),tagLength:128},await dataKey(env,row.key_version,"decrypt"),unb64(row.ciphertext));
 return JSON.parse(dec.decode(value));
}
async function workspace(req,env,u){
 requireUser(u);
 if(req.method==="GET"){
   const row=await env.DB.prepare("SELECT revision,key_version,iv,ciphertext FROM user_workspace WHERE user_id=?").bind(u.id).first();
   return json(row?{revision:row.revision,workspace:await openWorkspace(env,u.id,row)}:{revision:0,workspace:null});
 }
 sameOrigin(req,env);
 if(req.method==="DELETE"){await env.DB.prepare("DELETE FROM user_workspace WHERE user_id=?").bind(u.id).run();return json({ok:true});}
 if(req.method!=="PUT")fail(405,"method_not_allowed");
 await reserve(env,"workspace",u.id,100);
 const b=await body(req,MAX_WORKSPACE+2048),revision=b.revision;
 if(!Number.isInteger(revision)||revision<0||revision>1e9||!b.workspace||typeof b.workspace!=="object"||Array.isArray(b.workspace))fail(400,"bad_workspace");
 // Never accept API keys, passwords or an arbitrary localStorage snapshot.
 const w={chats:b.workspace.chats,memory:b.workspace.memory};
 if(!Array.isArray(w.chats)||!Array.isArray(w.memory)||w.chats.length>200||w.memory.length>300)fail(400,"bad_workspace");
 const s=await seal(env,u.id,revision+1,w);
 const row=revision===0?await env.DB.prepare("INSERT INTO user_workspace(user_id,revision,key_version,iv,ciphertext,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO NOTHING RETURNING revision").bind(u.id,1,s.version,s.iv,s.ciphertext,now()).first():await env.DB.prepare("UPDATE user_workspace SET revision=?,key_version=?,iv=?,ciphertext=?,updated=? WHERE user_id=? AND revision=? RETURNING revision").bind(revision+1,s.version,s.iv,s.ciphertext,now(),u.id,revision).first();
 if(!row)fail(409,"revision_conflict");return json({ok:true,revision:row.revision});
}
function modelPayload(b,guest){
 if(!Array.isArray(b.messages)||b.messages.length<1||b.messages.length>32)fail(400,"bad_messages");
 let chars=0,images=0;
 const contents=b.messages.map(m=>{
   if(!m||!["user","assistant"].includes(m.role)||typeof m.content!=="string"||m.content.length>100000)fail(400,"bad_messages");
   chars+=m.content.length;const parts=[{text:m.content}];
   if(m.images!==undefined){if(!Array.isArray(m.images)||m.images.length>5||guest&&m.images.length)fail(400,"bad_images");for(const img of m.images){images++;const match=typeof img==="string"&&/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(img);if(!match||img.length>500000||images>5)fail(400,"bad_images");parts.push({inlineData:{mimeType:"image/"+match[1],data:match[2]}});}}
   return {role:m.role==="assistant"?"model":"user",parts};
 });
 if(chars>(guest?18000:120000)||contents[contents.length-1].role!=="user")fail(413,"too_big");
 const system=typeof b.system==="string"?b.system.slice(0,20000):"";
 const maxOutputTokens=bounded(b.maxTokens,guest?1800:4096,128,guest?2500:16000);
 const temperature=typeof b.temperature==="number"&&Number.isFinite(b.temperature)?Math.min(1,Math.max(0,b.temperature)):0.2;
 return {contents,systemInstruction:{parts:[{text:"Educational study assistant. Do not fabricate sources or claim verification without evidence. No individualized medical diagnosis or treatment. "+(guest?"":system)}]},generationConfig:{temperature,maxOutputTokens}};
}
// Explicit free-plan opt-in per provider. No paid fallback, no automatic key creation.
function providers(env,tier,vision,avoid){
 return orderedModels(env,tier,vision,avoid).map(p=>({...p,day:bounded(env[(p.id==="cloudflare"?"CF_AI":p.id.toUpperCase())+"_DAILY_CALLS"],p.id==="sambanova"?20:p.id==="groq"?1000:p.id==="gemini"?60:p.id==="cloudflare"?40:30,1,p.id==="sambanova"?20:p.id==="openrouter"?50:p.id==="groq"?1000:10000),rpm:bounded(env[(p.id==="cloudflare"?"CF_AI":p.id.toUpperCase())+"_RPM"],5,1,p.id==="sambanova"?20:p.id==="groq"?30:60)}));
}
async function callProvider(p,payload,env){
 if(p.id==="cloudflare"&&p.binding&&env&&env.AI){
  const aiMessages=[{role:"system",content:payload.systemInstruction.parts[0].text},...payload.contents.map(m=>({role:m.role==="model"?"assistant":"user",content:m.parts.map(x=>x.text||"").join("\n")}))];
  const r=await env.AI.run(p.model,{messages:aiMessages,temperature:payload.generationConfig.temperature,max_tokens:Math.min(4096,payload.generationConfig.maxOutputTokens)});
  const text=typeof r?.response==="string"?r.response:typeof r?.choices?.[0]?.message?.content==="string"?r.choices[0].message.content:"";
  return {ok:!!text.trim()&&text.length<=100000,status:text.trim()?200:422,text:text.trim()};
 }
 let endpoint,body,headers={"Content-Type":"application/json"};
 if(p.id==="gemini"){endpoint="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(p.model)+":generateContent";headers["x-goog-api-key"]=p.key;body=payload;}
 else{
  endpoint=p.id==="groq"?"https://api.groq.com/openai/v1/chat/completions":p.id==="cloudflare"?"https://api.cloudflare.com/client/v4/accounts/"+p.account+"/ai/v1/chat/completions":p.id==="cerebras"?"https://api.cerebras.ai/v1/chat/completions":p.id==="sambanova"?"https://api.sambanova.ai/v1/chat/completions":p.id==="nvidia"?"https://integrate.api.nvidia.com/v1/chat/completions":"https://openrouter.ai/api/v1/chat/completions";
  headers.Authorization="Bearer "+p.key;
  body={model:p.model,messages:[{role:"system",content:payload.systemInstruction.parts[0].text},...payload.contents.map(m=>({role:m.role==="model"?"assistant":"user",content:m.parts.map(x=>x.text||"").join("\n")}))],temperature:payload.generationConfig.temperature,max_completion_tokens:Math.min(8192,payload.generationConfig.maxOutputTokens)};
  if(p.id==="cloudflare"){body.max_tokens=body.max_completion_tokens;delete body.max_completion_tokens;body.options={rejectIfBusy:true};}
  if(p.id==="nvidia"||p.id==="sambanova"){body.max_tokens=body.max_completion_tokens;delete body.max_completion_tokens;}
  if(p.id==="openrouter"){body.max_tokens=body.max_completion_tokens;delete body.max_completion_tokens;body.provider={allow_fallbacks:false,max_price:{prompt:0,completion:0,request:0,image:0}};}
 }
 const res=await fetch(endpoint,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(35000),redirect:"error"});
 if(!res.ok){
  const ra=res.headers.get("Retry-After");
  let retryAfterSec=null;
  if(ra){const s=Number(ra);if(Number.isFinite(s)&&s>0)retryAfterSec=Math.min(300,Math.max(1,Math.ceil(s)));else{const d=Date.parse(ra);if(Number.isFinite(d))retryAfterSec=Math.min(300,Math.max(1,Math.ceil((d-Date.now())/1000)));}}
  return {ok:false,status:res.status,retryAfterSec};
 }
 const j=await res.json();let text="",complete=false;
 if(p.id==="gemini"){const c=j.candidates?.[0];complete=c?.finishReason==="STOP";text=(c?.content?.parts||[]).filter(x=>!x.thought&&typeof x.text==="string").map(x=>x.text).join("");}
 else{const c=j.choices?.[0];complete=c?.finish_reason==="stop";text=typeof c?.message?.content==="string"?c.message.content:"";}
 return {ok:complete&&!!text.trim()&&text.length<=100000,status:complete?200:422,text:text.trim()};
}
async function startStudy(req,env,u){
 sameOrigin(req,env);requireUser(u);
 if(!providers(env,"balanced",false).length)fail(503,"model_unavailable");
 const b=await body(req,1024),t=now(),token=random();
 // Prevent repeated start requests from consuming D1 resources at an unbounded rate.
 await reserve(env,"operation-start",u.id,12,60);
 const r=await begin(env.DB,u.id,t,env,b.category,b.files,token,await hash(token));
 if(!r.ok)fail(r.code==="bad_operation"?400:429,r.code,{retryAt:r.retryAt,category:r.category,usage:await allUsage(env.DB,u.id,t,env)});
 return json({...r,token,usage:await allUsage(env.DB,u.id,t,env)});
}
async function finishStudy(req,env,u){
 sameOrigin(req,env);requireUser(u);const b=await body(req,1024);
 if(typeof b.token!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(b.token))fail(400,"bad_operation");
 const lease=random();if(!await acquire(env.DB,u.id,now(),lease))fail(409,"request_in_progress");
 try{await finish(env.DB,u.id,await hash(b.token));return json({ok:true});}
 finally{await release(env.DB,u.id,lease).catch(()=>{});}
}
async function model(req,env,u){
 sameOrigin(req,env);requireUser(u);
 const b=await body(req);if(typeof b.operation!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(b.operation))fail(400,"operation_required");
 const payload=modelPayload(b,false),vision=payload.contents.some(m=>m.parts.some(p=>p.inlineData));
 const candidates=providers(env,b.tier,vision,b.avoidProvider);
 const list=availableByHealth(candidates,await healthRows(env.DB).catch(()=>[]),now());
 if(candidates.length&&!list.length)fail(429,"providers_busy",{retryAt:now()+30});
 if(!list.length)fail(503,"model_unavailable");

 const t=now(),token=random();
 if(!await acquire(env.DB,u.id,t,token))fail(429,"request_in_progress",{retryAt:t+5});
 let slot=null;
 try{
  const max=bounded(env.GLOBAL_CONCURRENT_MODELS,6,1,20);
  for(let i=0;i<max;i++){const name="global-slot:"+i;if(await acquire(env.DB,name,t,token)){slot=name;break;}}
  if(!slot)fail(429,"service_busy",{retryAt:t+10});
  const stage=await takeStage(env.DB,u.id,await hash(b.operation),t);
  if(!stage)fail(429,"operation_expired",{retryAt:t+1});
  let attempted=false,retryAt=Infinity,globalFull=false;
  let upstreamAttempts=0;
  for(const provider of list){
   if(upstreamAttempts>=3)break;
   try{await reserve(env,"provider-minute",budgetScope(provider),provider.rpm,60);await reserve(env,"provider-day",budgetScope(provider),provider.day);}
   catch(e){if(e.status===429){retryAt=Math.min(retryAt,e.details?.retryAt||t+60);continue;}throw e;}
   try{await reserve(env,"model-global","all",bounded(env.GLOBAL_DAILY_CALLS,150,1,5000));}
   catch(e){if(e.status===429){globalFull=true;retryAt=e.details?.retryAt||((Math.floor(t/86400)+1)*86400);break;}throw e;}
   attempted=true;upstreamAttempts++;
   let result;const started=Date.now();try{result=await callProvider(provider,payload,env);}catch(_){await recordHealth(env.DB,provider,0,Date.now()-started,now()).catch(()=>{});retryAt=Math.min(retryAt,t+60);continue;}
   await recordHealth(env.DB,provider,result.ok?200:result.status,Date.now()-started,now()).catch(()=>{});
   if(result.ok)return json({text:result.text,guest:false,deep:false,provider:provider.id,model:provider.model,sources:[]});
   // Do not bypass a refusal or content policy by switching providers.
   if(![429,500,502,503,504,401,403,404].includes(result.status))fail(422,"incomplete_answer");
   retryAt=Math.min(retryAt,t+(result.retryAfterSec||60));
  }
  fail(429,globalFull?"service_daily_limit":attempted?"providers_busy":"service_busy",{retryAt:Number.isFinite(retryAt)?Math.max(now()+1,retryAt):now()+60});
 }finally{if(slot)await release(env.DB,slot,token).catch(()=>{});await release(env.DB,u.id,token).catch(()=>{});}
}
const localSearchSites={medical:"(site:medlineplus.gov OR site:pubmed.ncbi.nlm.nih.gov OR site:who.int OR site:cdc.gov OR site:nih.gov OR site:nice.org.uk OR site:nhs.uk OR site:cochrane.org OR site:msdmanuals.com)",code:"(site:developer.mozilla.org OR site:docs.python.org OR site:docs.github.com OR site:nodejs.org OR site:typescriptlang.org OR site:react.dev OR site:learn.microsoft.com OR site:developer.android.com OR site:developer.apple.com OR site:developers.cloudflare.com OR site:docs.docker.com OR site:sqlite.org OR site:postgresql.org OR site:go.dev OR site:docs.djangoproject.com OR site:docs.flutter.dev OR site:developers.google.com)",general:"(site:britannica.com OR site:nasa.gov OR site:noaa.gov OR site:nist.gov OR site:worldbank.org OR site:un.org OR site:unesco.org OR site:oecd.org OR site:census.gov OR site:ourworldindata.org OR site:loc.gov OR site:archives.gov)"};
const medicalSites="(site:who.int OR site:nih.gov OR site:cdc.gov OR site:nice.org.uk OR site:nhs.uk OR site:escardio.org OR site:heart.org OR site:idsociety.org OR site:kdigo.org OR site:diabetesjournals.org OR site:msdmanuals.com)";
async function search(req,env,u,local=false){
 sameOrigin(req,env);requireUser(u);if(env.FREE_PLAN_CONFIRMED!=="true"||env.FREE_SEARCH_CONFIRMED!=="true"||!env.SERPER_API_KEY)fail(503,"search_unavailable");
 const b=await body(req,4096);if(local&&env.LOCAL_AI_ENABLED!=="true")fail(404,"not_found");if(!local&&(typeof b.operation!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(b.operation)||!await env.DB.prepare("SELECT 1 AS ok FROM study_operations WHERE user_id=? AND token_hash=? AND expires>?").bind(u.id,await hash(b.operation),now()).first()))fail(403,"operation_required");if(typeof b.q!=="string"||b.q.length<3||b.q.length>200||/@|https?:\/\/|\b\d{7,}\b/i.test(b.q))fail(400,"bad_query");
 await reserve(env,"search-user",u.id,30);await reserve(env,"search-global","all",200);
 const r=await fetch("https://google.serper.dev/search",{method:"POST",headers:{"Content-Type":"application/json","X-API-KEY":env.SERPER_API_KEY},body:JSON.stringify({q:b.q+(local?" "+localSearchSites[Object.hasOwn(localSearchSites,b.kind)?b.kind:b.medical?"medical":"general"]:b.medical?" "+medicalSites:""),num:8}),signal:AbortSignal.timeout(12000),redirect:"error"});
 if(!r.ok)fail(503,"search_unavailable");const j=await r.json();
 const results=(Array.isArray(j.organic)?j.organic:[]).slice(0,8).filter(x=>x&&typeof x.link==="string"&&x.link.startsWith("https://")).map(x=>({title:String(x.title||"").slice(0,200),link:x.link.slice(0,2000),snippet:String(x.snippet||"").slice(0,900),date:String(x.date||"").slice(0,100)}));
 return json({organic:results});
}
async function telegramRoute(req,env,u,p){
 requireUser(u);
 if(!telegramReady(env))fail(503,"telegram_unavailable");
 if(p==="/api/telegram/status"&&req.method==="GET")return json({linked:!!await env.DB.prepare("SELECT 1 AS ok FROM telegram_links WHERE user_id=?").bind(u.id).first()});
 if(p==="/api/reminders"&&req.method==="GET"){
  const r=await env.DB.prepare("SELECT id,due,status,key_version,iv,ciphertext FROM study_reminders WHERE user_id=? ORDER BY due LIMIT 50").bind(u.id).all(),items=[];
  for(const row of r.results||[]){const d=await openWorkspace(env,"reminder:"+row.id,{...row,revision:1});items.push({id:row.id,title:d.title,due:row.due,status:row.status});}
  return json({items});
 }
 sameOrigin(req,env);
 if(p==="/api/telegram/link"&&req.method==="POST"){
  await reserve(env,"telegram-link",u.id,3);
  if(await env.DB.prepare("SELECT 1 AS ok FROM telegram_links WHERE user_id=?").bind(u.id).first())fail(409,"already_linked");
  const token=random();
  await env.DB.batch([env.DB.prepare("DELETE FROM telegram_codes WHERE user_id=?").bind(u.id),env.DB.prepare("INSERT INTO telegram_codes(token_hash,user_id,expires) VALUES(?,?,?)").bind(await hash(token),u.id,now()+600)]);
  return json({url:"https://t.me/"+env.TELEGRAM_BOT_NAME+"?start="+token,expires:now()+600});
 }
 if(p==="/api/telegram/link"&&req.method==="DELETE"){
  await env.DB.batch([env.DB.prepare("DELETE FROM telegram_codes WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM telegram_links WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM study_reminders WHERE user_id=? AND status='pending'").bind(u.id)]);
  return json({ok:true});
 }
 if(p==="/api/reminders"&&req.method==="POST"){
  const b=await body(req,1024),t=now();
  if(!validReminder(b.title,b.due,t))fail(400,"bad_reminder");
  if(!await env.DB.prepare("SELECT 1 AS ok FROM telegram_links WHERE user_id=?").bind(u.id).first())fail(409,"telegram_not_linked");
  await reserve(env,"reminder-create",u.id,10);
  const id=random(),z=await seal(env,"reminder:"+id,1,{title:b.title.trim()});
  const r=await env.DB.prepare("INSERT INTO study_reminders(id,user_id,due,key_version,iv,ciphertext,status,created) SELECT ?,?,?,?,?,?,'pending',? WHERE (SELECT COUNT(*) FROM study_reminders WHERE user_id=? AND status='pending')<10 RETURNING id").bind(id,u.id,b.due,z.version,z.iv,z.ciphertext,t,u.id).first();
  if(!r)fail(429,"reminder_limit");return json({ok:true,id});
 }
 if(p==="/api/reminders"&&req.method==="DELETE"){
  const b=await body(req,512);if(typeof b.id!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(b.id))fail(400,"bad_reminder");
  await env.DB.prepare("DELETE FROM study_reminders WHERE id=? AND user_id=? AND status!='claimed'").bind(b.id,u.id).run();return json({ok:true});
 }
 fail(404,"not_found");
}
async function telegramWebhook(req,env){
 if(!telegramReady(env)||req.method!=="POST"||!secretEqual(req.headers.get("X-Telegram-Bot-Api-Secret-Token"),env.TELEGRAM_WEBHOOK_SECRET))fail(404,"not_found");
 const b=await body(req,32768),m=b.message;
 if(!m||m.chat?.type!=="private"||!Number.isSafeInteger(m.chat.id)||typeof m.text!=="string")return json({ok:true});
 const chatId=String(m.chat.id),chatHash=await hash("telegram:"+env.QUOTA_SECRET+":"+chatId);
 try{await reserve(env,"telegram-chat",chatHash,6,60);await reserve(env,"telegram-global","all",120);}catch(e){if(e.status===429)return json({ok:true});throw e;}
 const command=/^\/start ([A-Za-z0-9_-]{43})$/.exec(m.text.trim());
 if(command){
  const code=await env.DB.prepare("DELETE FROM telegram_codes WHERE token_hash=? AND expires>? RETURNING user_id").bind(await hash(command[1]),now()).first();
  if(code&&!await env.DB.prepare("SELECT 1 AS ok FROM blocked_users WHERE user_id=?").bind(code.user_id).first()){
   const z=await seal(env,"telegram:"+code.user_id,1,{chatId});
   const inserted=await env.DB.prepare("INSERT INTO telegram_links(user_id,chat_hash,key_version,iv,ciphertext,created) VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING RETURNING user_id").bind(code.user_id,chatHash,z.version,z.iv,z.ciphertext,now()).first();
   await sendTelegram(env,chatId,inserted?"Verity linked. Schedule reminders in your signed-in workspace.":"Link could not be created. Unlink the existing account first.").catch(()=>false);
  }else await sendTelegram(env,chatId,"Invalid or expired Verity link. Generate a new link in the website.").catch(()=>false);
 }else if(m.text.trim()==="/unlink"){
  const existing=await env.DB.prepare("SELECT user_id FROM telegram_links WHERE chat_hash=?").bind(chatHash).first();
  if(existing)await env.DB.batch([env.DB.prepare("DELETE FROM telegram_links WHERE user_id=?").bind(existing.user_id),env.DB.prepare("DELETE FROM study_reminders WHERE user_id=? AND status='pending'").bind(existing.user_id)]);
  await sendTelegram(env,chatId,"Verity reminders disconnected.").catch(()=>false);
 }else if(m.text.trim()==="/start"||m.text.trim()==="/help"){
  await sendTelegram(env,chatId,"Link from Verity's website to receive study reminders. /unlink disconnects. AI chat via Telegram is not enabled.").catch(()=>false);
 }
 return json({ok:true});
}
async function browserRoute(req,env,u){
 sameOrigin(req,env);requireUser(u);
 if(!browserReady(env))fail(503,"browser_not_configured");
 const b=await body(req,2048);
 if(!safeURL(b.url)||!["read","screenshot"].includes(b.kind))fail(400,"unsupported_url_or_action");
 const t=now(),lease=random();
 if(!await acquire(env.DB,"browser-global",t,lease))fail(429,"browser_busy",{retryAt:t+10});
 try{
  await reserve(env,"browser-user",u.id,3);
  await reserve(env,"browser-global","all",12);
  try{return json(await browsePublic(env,b.url,b.kind));}catch(_){fail(503,"browser_unavailable");}
 }finally{await release(env.DB,"browser-global",lease).catch(()=>{});}
}
async function memoryRoute(req,env,u){
 requireUser(u);
 if(req.method==="GET"){
  const row=await env.DB.prepare("SELECT revision,key_version,iv,ciphertext FROM personal_memory WHERE user_id=?").bind(u.id).first();
  return json(row?{revision:row.revision,memory:await openWorkspace(env,"memory:"+u.id,row)}:{revision:0,memory:[]});
 }
 sameOrigin(req,env);
 if(req.method==="DELETE"){await env.DB.prepare("DELETE FROM personal_memory WHERE user_id=?").bind(u.id).run();return json({ok:true});}
 if(req.method!=="PUT")fail(405,"method_not_allowed");
 await reserve(env,"memory-sync",u.id,50);
 const b=await body(req,140000);
 if(!Number.isInteger(b.revision)||b.revision<0||b.revision>1e9||!Array.isArray(b.memory)||b.memory.length>300)fail(400,"bad_memory");
 const clean=b.memory.map(f=>{
  if(!f||typeof f.id!=="string"||!/^[A-Za-z0-9_-]{1,80}$/.test(f.id)||typeof f.text!=="string"||f.text.length>400||!f.text.trim()||/(?:password|api.key|private.key|كلمة السر|كلمة المرور|رقم قومي)/i.test(f.text))fail(400,"bad_memory");
  return {id:f.id,text:f.text,ts:Number.isFinite(f.ts)?Math.max(0,Math.min(f.ts,Date.now())):Date.now(),kind:f.kind==="preference"?"preference":"fact",slot:["language","detail","style"].includes(f.slot)?f.slot:null};
 });
 const n=b.revision+1,z=await seal(env,"memory:"+u.id,n,clean);
 const row=b.revision===0?await env.DB.prepare("INSERT INTO personal_memory(user_id,revision,key_version,iv,ciphertext,updated) VALUES(?,?,?,?,?,?) ON CONFLICT(user_id) DO NOTHING RETURNING revision").bind(u.id,n,z.version,z.iv,z.ciphertext,now()).first():await env.DB.prepare("UPDATE personal_memory SET revision=?,key_version=?,iv=?,ciphertext=?,updated=? WHERE user_id=? AND revision=? RETURNING revision").bind(n,z.version,z.iv,z.ciphertext,now(),u.id,b.revision).first();
 if(!row)fail(409,"revision_conflict");return json({ok:true,revision:n});
}
async function supportRoute(req,env,u){
 sameOrigin(req,env);requireUser(u);const ticket=validateTicket(await body(req,20000));
 if(!ticket)fail(400,"invalid_ticket");
 if(!env.DATA_KEY_V1)fail(503,"support_unavailable");
 await reserve(env,"support-user",u.id,3);await reserve(env,"support-global","all",40);
 const id=random(),z=await seal(env,"support:"+id,1,ticket);
 await env.DB.prepare("INSERT INTO support_tickets(id,user_id,key_version,iv,ciphertext,created,mail_status) VALUES(?,?,?,?,?,?,'pending')").bind(id,u.id,z.version,z.iv,z.ciphertext,now()).run();
 const emailed=await notifyOwner(env,id,ticket);
 await env.DB.prepare("UPDATE support_tickets SET mail_status=? WHERE id=?").bind(emailed?"accepted":"not_sent",id).run();
 return json({ok:true,id,emailAccepted:emailed});
}
async function imageRoute(req,env,u){
 sameOrigin(req,env);requireUser(u);
 const available=imageModels(env);if(!available.length)fail(503,"images_unavailable");
 const b=await body(req,10000);if(!validPrompt(b.prompt))fail(400,"invalid_prompt");
 const t=now(),token=random(),p=launchPolicy(env,"images"),id=key(u.id,"images");
 if(!await acquire(env.DB,u.id,t,token))fail(429,"request_in_progress",{retryAt:t+5});
 let slot=null;
 try{
 const current=await usage(env.DB,id,t,p);if(current.retryAt)fail(429,"user_limit",{category:"images",retryAt:current.retryAt});
 for(let i=0;i<2;i++){const s="image-slot:"+i;if(await acquire(env.DB,s,t,token)){slot=s;break;}}
 if(!slot)fail(429,"images_busy",{retryAt:t+15});
 await reserve(env,"image-global","all",bounded(env.GLOBAL_IMAGE_DAILY,20,1,200));
 // Images and text share the same Cloudflare account limits.
 await reserve(env,"provider-minute","cloudflare",bounded(env.CF_AI_RPM,4,1,30),60);
 await reserve(env,"provider-day","cloudflare",bounded(env.CF_AI_DAILY_CALLS,40,1,10000));
 const q=await admit(env.DB,id,t,p);if(!q.ok)fail(429,"user_limit",{category:"images",retryAt:q.usage.retryAt});
 const selected=available[Math.floor(t/60)%available.length];
 let result;try{result=await generate(env,selected,b.prompt.trim());}catch(_){fail(503,"images_unavailable");}
 if(!result.ok){if(result.status===429)fail(429,"images_busy",{retryAt:t+60});fail(422,"image_not_generated");}
 return json({image:result.image,model:selected,usage:await allUsage(env.DB,u.id,now(),env)});
 }finally{if(slot)await release(env.DB,slot,token).catch(()=>{});await release(env.DB,u.id,token).catch(()=>{});}
}
async function adminRoute(req,env,u,p){
 if(!isOwner(u,env))fail(404,"not_found");
 if(p==="/api/admin/health"&&req.method==="GET")return json({models:await healthRows(env.DB)});
 if(p==="/api/admin/readiness"&&req.method==="GET"){
 const keys=["GEMINI_API_KEY","GROQ_API_KEY","CEREBRAS_API_KEY","NVIDIA_API_KEY","SAMBANOVA_API_KEY","OPENROUTER_API_KEY","CF_AI_API_TOKEN","CF_AI_ACCOUNT_ID","GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","FIREBASE_PROJECT_ID","FIREBASE_WEB_API_KEY","DATA_KEY_V1","QUOTA_SECRET","ADMIN_USER_ID","SUPPORT_EMAIL","SUPPORT_FROM"];
 return json({configured:Object.fromEntries(keys.map(k=>[k,typeof env[k]==="string"&&!!env[k].trim()&&!env[k].includes("REPLACE_WITH")])),freePlanAttested:env.FREE_PLAN_CONFIRMED==="true",emailAuthConfigured:firebaseReady(env),imageCandidates:imageModels(env),mailBindingConfigured:!!env.SUPPORT_MAIL?.send,providerInventory:publicInventory(env),origin:env.APP_ORIGIN});
 }
 if(p==="/api/admin/support"&&req.method==="GET"){
 const rows=await env.DB.prepare("SELECT id,key_version,iv,ciphertext,created,mail_status FROM support_tickets ORDER BY created DESC LIMIT 30").all(),tickets=[];
 for(const row of rows.results||[]){tickets.push({id:row.id,created:row.created,mailStatus:row.mail_status,...await openWorkspace(env,"support:"+row.id,{...row,revision:1})});}
 return json({tickets});
 }
 if(p==="/api/admin/overview"&&req.method==="GET"){
  const overrides=await settings(env.DB),data=await overview(env.DB,now());
  const e=effectiveEnv(env,overrides);
  return json({...data,overrides,paused:e.PAUSED==="true",configuredProviders:publicInventory(e),imageModels:imageModels(e),globalDaily:Number(e.GLOBAL_DAILY_CALLS||150),globalConcurrent:Number(e.GLOBAL_CONCURRENT_MODELS||6)});
 }
 sameOrigin(req,env);await reserve(env,"admin-write",u.id,30,60);
 const b=await body(req,2048);
 if(p==="/api/admin/settings"&&req.method==="POST"){
  if(typeof b.key!=="string"||typeof b.value!=="string"||!validateSetting(b.key,b.value))fail(400,"bad_setting");
  await updateSetting(env.DB,b.key,b.value,now());return json({ok:true});
 }
 if(p==="/api/admin/block"&&req.method==="POST"){
  if(typeof b.userId!=="string"||!/^(firebase|google):[A-Za-z0-9_-]{1,128}$/.test(b.userId)||b.userId===u.id||typeof b.block!=="boolean")fail(400,"bad_account");
  if(b.block)await env.DB.batch([env.DB.prepare("INSERT OR IGNORE INTO blocked_users(user_id,created) VALUES(?,?)").bind(b.userId,now()),env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(b.userId)]);
  else await env.DB.prepare("DELETE FROM blocked_users WHERE user_id=?").bind(b.userId).run();
  return json({ok:true});
 }
 fail(404,"not_found");
}
async function route(req,env){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 if(!env.APP_ORIGIN||url.origin!==env.APP_ORIGIN)fail(403,"wrong_origin");
 if(p==="/telegram/webhook")return telegramWebhook(req,env);
 if(p==="/auth/login"&&m==="GET")return login(req,env);
 if(p==="/auth/callback"&&m==="GET")return callback(req,env,url);
 if(!p.startsWith("/api/")){
   if(p.startsWith("/auth/"))fail(404,"not_found");
   if(!["GET","HEAD"].includes(m))fail(405,"method_not_allowed");
   const publicPage=["/login","/login.html","/offline","/offline.html","/sw.js","/manifest.webmanifest"].includes(p)||p.startsWith("/assets/");
   const identity=publicPage?null:await session(req,env);
   if(p==="/admin"||p==="/admin/"||p==="/admin.html"){
     if(!isOwner(identity,env))fail(404,"not_found");
     const scope=await hash("verity-local:"+identity.id);
     return protect(new HTMLRewriter().on("html",{element(el){el.setAttribute("data-account-scope",scope);}}).transform(new Response(adminPage,{headers:{"Content-Type":"text/html; charset=utf-8"}})),true);
   }
   if(!publicPage&&!identity)return redirect(env.APP_ORIGIN+"/login.html");
   const ocr=p==="/ocr"||p==="/ocr/"||p==="/ocr.html"||p.startsWith("/assets/ocr/vendor/");
   if(p==="/local"||p==="/local/"||p==="/local.html")return redirect(env.APP_ORIGIN+"/");
   const offline=p==="/offline"||p==="/offline.html";
   const local=p==="/local"||p==="/local/"||p==="/local.html"||p.startsWith("/assets/local/");
   if(local&&env.LOCAL_AI_ENABLED!=="true")fail(404,"not_found");
   const hybrid=env.LOCAL_AI_ENABLED==="true"&&!!identity&&(p==="/"||p==="/index.html"||p==="/index");
   const mapped=p==="/"?"/index.html":p==="/login"?"/login.html":p==="/offline"?"/offline.html":p==="/dashboard"?"/dashboard.html":p==="/ocr"?"/ocr.html":p==="/study-export"?"/study-export.html":null;
   const asset=await env.ASSETS.fetch(mapped?new Request(new URL(mapped,url),req):req);
   if(identity&&/text\/html/i.test(asset.headers.get("Content-Type")||"")){
     const scope=await hash("verity-local:"+identity.id);
     return protect(new HTMLRewriter().on("html",{element(el){el.setAttribute("data-account-scope",scope);}}).transform(asset),true,ocr,local,hybrid);
   }
   return protect(asset,false,ocr,local||(offline&&env.LOCAL_AI_ENABLED==="true"));
 }
 if(p==="/api/auth/config"&&m==="GET")return json({email:firebaseReady(env),apiKey:firebaseReady(env)?env.FIREBASE_WEB_API_KEY:null,google:!!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET)});
 if(p==="/api/auth/exchange"&&m==="POST")return emailSession(req,env);
 const u=await session(req,env);
 const accountScope=u?await hash("verity-local:"+u.id):null;
 if(u&&p!=="/api/capabilities"&&p!=="/api/logout"&&req.headers.get("X-Verity-Account")!==accountScope)fail(409,"account_changed");
 if(p==="/api/capabilities"&&m==="GET")return json({version:1,authenticated:!!u,accountScope,advanced:!!(u&&providers(env,"balanced",false).length),search:!!(u&&env.FREE_PLAN_CONFIRMED==="true"&&env.FREE_SEARCH_CONFIRMED==="true"&&env.SERPER_API_KEY),sync:!!(u&&env.DATA_KEY_V1),google:!!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET),telegram:!!(u&&telegramReady(env)),browse:!!(u&&browserReady(env)),guest:false,localAI:!!(u&&env.LOCAL_AI_ENABLED==="true"),images:!!(u&&imageModels(env).length),support:!!(u&&env.DATA_KEY_V1)});
 if(p.startsWith("/api/admin/"))return adminRoute(req,env,u,p);
 if(p==="/api/memory")return memoryRoute(req,env,u);
 if(p==="/api/support"&&m==="POST")return supportRoute(req,env,u);
 if(p==="/api/images"&&m==="POST"){env=effectiveEnv(env,await settings(env.DB));if(env.PAUSED==="true")fail(503,"service_paused");return imageRoute(req,env,u);}
 if(p.startsWith("/api/telegram/")||p==="/api/reminders")return telegramRoute(req,env,u,p);
 if(p==="/api/browse"&&m==="POST")return browserRoute(req,env,u);
 if(p==="/api/usage"||p==="/api/study/start"||p==="/api/model"){env=effectiveEnv(env,await settings(env.DB));if(env.PAUSED==="true"&&p!=="/api/usage")fail(503,"service_paused");}
 if(p==="/api/usage"&&m==="GET"){requireUser(u);return json(await allUsage(env.DB,u.id,now(),env));}
 if(p==="/api/study/start"&&m==="POST")return startStudy(req,env,u);
 if(p==="/api/study/finish"&&m==="POST")return finishStudy(req,env,u);
 if(p==="/api/logout"&&m==="POST"){sameOrigin(req,env);if(u)await env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(u.token_hash).run();return json({ok:true},200,{"Set-Cookie":cookieValue(SESSION,"",0)});}
 if(p==="/api/account"&&m==="DELETE"){sameOrigin(req,env);requireUser(u);await env.DB.batch([env.DB.prepare("DELETE FROM telegram_codes WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM telegram_links WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM study_reminders WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM support_tickets WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM personal_memory WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM feedback WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM user_workspace WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(u.id),env.DB.prepare("DELETE FROM users WHERE id=?").bind(u.id)]);return json({ok:true},200,{"Set-Cookie":cookieValue(SESSION,"",0)});}
 if(p==="/api/workspace")return workspace(req,env,u);
 if(p==="/api/model"&&m==="POST")return model(req,env,u);
 if(p==="/api/chat"&&m==="POST")fail(410,"use_study_operation");
 if(p==="/api/search/local"&&m==="POST")return search(req,env,u,true);
 if(p==="/api/search"&&m==="POST")return search(req,env,u);
 if(p==="/api/feedback"&&m==="POST"){sameOrigin(req,env);requireUser(u);const b=await body(req,1024);if(!["incorrect","unsupported_source","unclear","other"].includes(b.category))fail(400,"bad_feedback");await reserve(env,"feedback",u.id,20);await env.DB.prepare("INSERT INTO feedback(id,user_id,category,created) VALUES(?,?,?,?)").bind(random(),u.id,b.category,now()).run();return json({ok:true});}
 fail(404,"not_found");
}
export { modelPayload, seal, openWorkspace, reserve, sameOrigin, body };
export default {
 async fetch(req,env){try{return await route(req,env);}catch(e){const status=Number.isInteger(e.status)&&e.status>=400&&e.status<=599?e.status:500;return json({error:status===500?"internal_error":e.message,...(status!==500&&e.details?e.details:{})},status,e.details?.retryAt?{"Retry-After":String(Math.max(1,e.details.retryAt-now()))}:{});}},
 async scheduled(event,env,ctx){const cutoff=now();if(event.cron==="*/5 * * * *"){ctx.waitUntil(deliverReminders(env,cutoff,openWorkspace));return;}ctx.waitUntil(env.DB.batch([env.DB.prepare("DELETE FROM oauth_flows WHERE expires<=?").bind(cutoff),env.DB.prepare("DELETE FROM sessions WHERE expires<=?").bind(cutoff),env.DB.prepare("DELETE FROM quota WHERE expires<=?").bind(cutoff),env.DB.prepare("DELETE FROM provider_health WHERE updated<=?").bind(cutoff-30*86400),env.DB.prepare("DELETE FROM model_leases WHERE expires<=?").bind(cutoff),env.DB.prepare("DELETE FROM user_usage WHERE short_reset<=? AND week_reset<=?").bind(cutoff,cutoff),env.DB.prepare("DELETE FROM study_operations WHERE expires<=?").bind(cutoff),env.DB.prepare("DELETE FROM support_tickets WHERE created<=?").bind(cutoff-90*86400),env.DB.prepare("DELETE FROM telegram_codes WHERE expires<=?").bind(cutoff),env.DB.prepare("DELETE FROM study_reminders WHERE created<=? AND status!='pending'").bind(cutoff-90*86400)]));}
};

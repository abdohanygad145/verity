(async function(){
 "use strict";const $=id=>document.getElementById(id),status=$("adminStatus");
 const keys=["PAUSED","DISABLE_GEMINI","DISABLE_GROQ","DISABLE_CEREBRAS","DISABLE_NVIDIA","DISABLE_SAMBANOVA","DISABLE_OPENROUTER","DISABLE_CLOUDFLARE","GLOBAL_DAILY_CALLS","GLOBAL_CONCURRENT_MODELS",...["CHAT","DEEP","CLINICAL","EXAM","FILES","IMAGES"].flatMap(c=>["LAUNCH_"+c+"_5H","LAUNCH_"+c+"_WEEK"])];
 keys.forEach(k=>{const n=document.createElement("option");n.value=k;n.textContent=k;$("settingKey").append(n);});
 function add(root,title,value){const card=document.createElement("div");card.className="dash-card";const l=document.createElement("span");l.textContent=title;const v=document.createElement("strong");v.className="dash-value";v.textContent=String(value);card.append(l,v);root.append(card);}
 let snapshot=null;
 function showValue(){const k=$("settingKey").value;$("settingValue").value=snapshot?.overrides?.[k]??(k==="PAUSED"?String(snapshot?.paused||false):k==="GLOBAL_DAILY_CALLS"?String(snapshot?.globalDaily||""):k==="GLOBAL_CONCURRENT_MODELS"?String(snapshot?.globalConcurrent||""):"");}
 async function load(){
  status.textContent="Loading…";const r=await Server.cloud("/api/admin/overview","GET");if(!r.ok){status.textContent="Access denied or service unavailable.";return;}
  snapshot=r.data;const root=$("adminMetrics");root.replaceChildren();[["Registered accounts",snapshot.accounts],["Accounts with live sessions",snapshot.activeSessions],["Model attempts today",snapshot.modelAttemptsToday],["In-flight model calls",snapshot.inFlight],["Blocked accounts",snapshot.blocked],["Service paused",snapshot.paused?"Yes":"No"]].forEach(x=>add(root,...x));
  const p=$("providerMetrics");p.replaceChildren();(snapshot.configuredProviders||[]).forEach(x=>add(p,(x.provider||x.id)+" · "+x.model,(snapshot.providers||[]).filter(y=>y.scope===((x.provider||x.id)+"/"+x.model)||y.scope===(x.provider||x.id)).reduce((n,y)=>n+Number(y.attempts||0),0)));
  const f=$("feedbackMetrics");f.replaceChildren();(snapshot.feedback||[]).forEach(x=>add(f,x.category,x.n));if(!f.children.length)f.textContent="No feedback in this period.";
  status.textContent="Updated "+new Date(snapshot.asOf*1000).toLocaleString();showValue();
 }
 const caps=await Server.probe();if(!caps?.authenticated){status.textContent="Sign in as owner.";return;}
 $("healthRefresh").onclick=async()=>{const root=$("healthMetrics");root.textContent="Loading…";const r=await Server.cloud("/api/admin/health","GET");if(!r.ok){root.textContent="Unavailable";return;}root.replaceChildren();for(const m of r.data.models||[]){add(root,m.provider+" / "+m.model, m.successes+"/"+m.attempts+" successful · "+Math.round(m.total_ms/Math.max(1,m.attempts))+" ms mean · "+(m.blocked_until>Date.now()/1000?"Cooling down":"Available"));}if(!root.children.length)root.textContent="No live attempts yet.";};
 $("refreshAdmin").onclick=load;$("settingKey").onchange=showValue;
 $("adminSettings").onsubmit=async e=>{e.preventDefault();const key=$("settingKey").value,value=$("settingValue").value.trim();if(!confirm("Apply "+key+" = "+value+"?"))return;const r=await Server.cloud("/api/admin/settings","POST",{key,value});if(r.ok)await load();else status.textContent="Setting not changed: "+r.code;};
 $("blockForm").onsubmit=async e=>{e.preventDefault();const userId=$("blockId").value.trim(),block=$("blockFlag").checked;if(!confirm((block?"Block ":"Unblock ")+userId+"?"))return;const r=await Server.cloud("/api/admin/block","POST",{userId,block});if(r.ok)await load();else status.textContent="Access change rejected.";};
 $("auditKeys").onclick=async()=>{const root=$("keyAudit");root.textContent="Checking…";const r=await Server.cloud("/api/admin/readiness","GET");if(!r.ok){root.textContent="Audit unavailable.";return;}root.replaceChildren();for(const [name,present] of Object.entries(r.data.configured)){const line=document.createElement("p");line.textContent=name+": "+(present?"Configured (not tested)":"Missing");root.append(line);}const note=document.createElement("p");note.textContent="Free plan operator confirmation: "+r.data.freePlanAttested+". Presence does not prove the keys work or billing is disabled.";root.append(note);};
 $("refreshSupport").onclick=async()=>{
 const box=$("supportInbox");box.textContent="Loading…";const r=await Server.cloud("/api/admin/support","GET");if(!r.ok){box.textContent="Support inbox unavailable.";return;}box.replaceChildren();
 for(const t of r.data.tickets||[]){const card=document.createElement("article");card.className="dash-card";for(const [tag,value] of [["h3",t.subject],["p",t.name+" · "+t.email],["p",new Date(t.created*1000).toLocaleString()+" · Email: "+t.mailStatus],["p",t.message]]){const e=document.createElement(tag);e.textContent=value;e.style.whiteSpace="pre-wrap";card.append(e);}box.append(card);}
 if(!box.children.length)box.textContent="No tickets.";
 };
 await load();
})();
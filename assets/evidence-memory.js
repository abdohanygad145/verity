(function(g){
"use strict";
const MAX=120,TTL=7*86400000,KEY="verity.evidence.v1";
let session=[];
function store(){return g.VerityStorage?.hosted?g.VerityStorage.store:null;}
function enabled(){try{return store()?.getItem("verity.evidence.enabled")==="1";}catch(_){return false;}}
function load(t=Date.now()){let rows=session;try{if(enabled())rows=session.concat(JSON.parse(store().getItem(KEY)||"[]"));}catch(_){}const seen=new Set();return rows.filter(x=>x&&typeof x.url==="string"&&typeof x.snippet==="string"&&typeof x.title==="string"&&Number.isFinite(x.at)&&x.at<=t&&t-x.at<TTL&&g.VerityTrustedSources.allowed(x.url,x.kind)).sort((a,b)=>b.at-a.at).filter(x=>{const k=x.kind+"|"+x.url;if(seen.has(k))return false;seen.add(k);return true;}).slice(0,MAX);}
function remember(rows,kind,t=Date.now()){
 const fresh=(rows||[]).filter(r=>g.VerityTrustedSources.allowed(r.url,kind)&&typeof r.snippet==="string"&&r.snippet.length>=60).map(r=>({kind,url:r.url,title:String(r.title||"").slice(0,140),snippet:r.snippet.slice(0,320),at:t}));
 session=fresh.concat(load(t));
 session=load(t);
 if(enabled()){try{store().setItem(KEY,JSON.stringify(session));}catch(_){}}
 return session.length;
}
// Old evidence is a ranking hint ONLY. It is never supplied unless found again in fresh results.
function refreshOrder(fresh,kind,t=Date.now()){
 const old=load(t).filter(x=>x.kind===kind);
 return (fresh||[]).map((r,i)=>({r,i,matched:old.some(x=>x.url===r.url&&r.snippet.includes(x.snippet))})).sort((a,b)=>Number(b.matched)-Number(a.matched)||a.i-b.i).map(x=>x.r);
}
function setEnabled(value){const s=store();if(!s)return false;try{s.setItem("verity.evidence.enabled",value?"1":"0");if(!value){s.removeItem(KEY);session=[];}else s.setItem(KEY,JSON.stringify(load()));return true;}catch(_){return false;}}
function clear(){session=[];try{store()?.removeItem(KEY);}catch(_){}}
g.VerityEvidenceMemory={load,remember,refreshOrder,enabled,setEnabled,clear};
})(typeof window==="object"?window:globalThis);

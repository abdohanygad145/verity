/* Legacy public guest transport and opt-in same-origin authenticated Worker. */
(function(global){
 "use strict";
 var legacy="https://verity.verity-study.workers.dev";
 var caps=null,latestUsage=null,serviceRetryAt=null;
 var legacyAllowed=!!(global.location&&global.location.hostname==="abdohanygad145.github.io");
 // Only activate the new API when the current origin is actually serving it.
 function advanced(){return !!(caps&&caps.authenticated&&caps.advanced);}
 function canSearch(){return !!(caps&&caps.authenticated&&caps.search);}
 function configured(){return caps?!!(caps.guest||advanced()):legacyAllowed;}
 function request(base,path,method,body,signal,timeout){
   var ctl=new AbortController(),cancel=function(){ctl.abort();};
   if(signal&&signal.aborted)return Promise.resolve({ok:false,code:"aborted"});
   if(signal)signal.addEventListener("abort",cancel,{once:true});
   var timer=setTimeout(cancel,timeout||60000);
   var opts={method:method,signal:ctl.signal,credentials:base?"omit":"same-origin",cache:"no-store",redirect:"error"};
   if(body!==undefined){opts.headers={"Content-Type":"application/json"};opts.body=JSON.stringify(body);}
   return fetch(base+path,opts).then(function(res){
     return res.json().catch(function(){return null;}).then(function(data){
       if(res.ok&&data&&typeof data==="object"&&!Array.isArray(data))return {ok:true,data:data};
       var code=res.status===429&&data&&typeof data.error==="string"?data.error:res.status===429?"daily_limit":res.status===401?"sign_in_required":res.status===403?"forbidden":res.status===413?"too_big":res.status===409?"revision_conflict":res.status>=500?"unavailable":"http";
       return {ok:false,code:code,status:res.status,message:(data&&data.error)||"",usage:data&&data.usage,retryAt:data&&data.retryAt};
     });
   }).catch(function(e){return {ok:false,code:signal&&signal.aborted?"aborted":e&&e.name==="AbortError"?"timeout":"network"};}).finally(function(){clearTimeout(timer);if(signal)signal.removeEventListener("abort",cancel);});
 }
 function probe(){
   // GitHub Pages continues to use the existing legacy Worker; no login claim there.
   if(!global.location||global.location.protocol!=="https:"||/\.github\.io$/i.test(global.location.hostname))return Promise.resolve(null);
   return request("","/api/capabilities","GET",undefined,null,6000).then(function(r){
     if(r.ok&&r.data.version===1&&typeof r.data.authenticated==="boolean"){caps=r.data;return caps;}
     return null;
   });
 }
 function chat(o){
   if(!configured())return Promise.resolve({ok:false,code:"sign_in_required"});
   o=o||{};var body={messages:(o.messages||[]).map(function(m){return {role:m.role,content:String(m.content||"")};}),mode:o.mode||"auto",lang:o.lang||"ar",search:o.search,temperature:o.temperature,maxTokens:o.maxTokens};
   return request(caps?"":legacy,"/api/chat","POST",body,o.signal).then(function(r){
     if(!r.ok)return r;var d=r.data;
     if(typeof d.text!=="string"||!d.text.trim())return {ok:false,code:"empty"};
     return {ok:true,text:d.text,sources:Array.isArray(d.sources)?d.sources:[],guest:!!d.guest,deep:!!d.deep,tier:d.tier||null};
   });
 }
 function notify(u,retryAt){if(u)latestUsage=u;serviceRetryAt=retryAt||null;if(typeof global.dispatchEvent==="function")global.dispatchEvent(new Event("verity-usage"));}
 function getUsage(){return caps&&caps.authenticated?request("","/api/usage","GET").then(function(r){if(r.ok)notify(r.data,serviceRetryAt);return r;}):Promise.resolve({ok:false});}
 function model(o){
   if(!advanced())return Promise.resolve({ok:false,code:"sign_in_required"});
   return request("","/api/model","POST",{messages:(o.messages||[]).map(function(m,i){return {role:m.role,content:String(m.content||""),images:i===(o.messages||[]).length-1?(o.images||m.images||[]):[]};}),system:o.system,tier:o.tier,avoidProvider:o.avoidProvider,temperature:o.temperature,maxTokens:o.maxTokens},o.signal).then(function(r){
     if(!r.ok){notify(r.usage,r.retryAt);return r;}notify(r.data.usage,null);if(typeof r.data.text!=="string"||!r.data.text.trim())return {ok:false,code:"empty"};
     return {ok:true,text:r.data.text,provider:r.data.provider,model:r.data.model};
   });
 }
 function search(q,medical){return canSearch()?request("","/api/search","POST",{q:q,medical:!!medical},null,18000):Promise.resolve({ok:false,code:"search_unavailable"});}
 function cloud(path,method,value){return caps&&caps.authenticated?request("",path,method,value):Promise.resolve({ok:false,code:"sign_in_required"});}
 // These integrations stay unavailable until separately authenticated and audited.
 function unavailable(){return Promise.resolve({ok:false,code:"unavailable",reason:"no-server"});}
 global.Server={getUsage:getUsage,usage:function(){return latestUsage;},serviceRetryAt:function(){return serviceRetryAt;},probe:probe,capabilities:function(){return caps;},advanced:advanced,canSearch:canSearch,configured:configured,chat:chat,model:model,search:search,cloud:cloud,telegramLive:function(){return false;},browseLive:function(){return false;},browse:unavailable,linkTelegram:unavailable,base:function(){return caps?"":legacy;}};
})(window);

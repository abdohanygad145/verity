/* Legacy public guest transport and opt-in same-origin authenticated Worker. */
(function(global){
 "use strict";
 var legacy="https://verity.verity-study.workers.dev";
 var caps=null,latestUsage=null,serviceRetryAt=null,activeOperation=null,lastLimit=null;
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
   opts.headers={};var scope=global.document&&global.document.documentElement.getAttribute("data-account-scope");if(!base&&scope)opts.headers["X-Verity-Account"]=scope;
   if(body!==undefined){opts.headers["Content-Type"]="application/json";opts.body=JSON.stringify(body);}
   return fetch(base+path,opts).then(function(res){
     return res.json().catch(function(){return null;}).then(function(data){
       if(res.ok&&data&&typeof data==="object"&&!Array.isArray(data))return {ok:true,data:data};
       var code=res.status===429&&data&&typeof data.error==="string"?data.error:res.status===429?"daily_limit":res.status===401?"sign_in_required":res.status===403?"forbidden":res.status===413?"too_big":res.status===409&&data&&data.error==="account_changed"?"account_changed":res.status===409?"revision_conflict":res.status>=500?"unavailable":"http";
       return {ok:false,code:code,status:res.status,message:(data&&data.error)||"",usage:data&&data.usage,retryAt:data&&data.retryAt,category:data&&data.category};
     });
   }).catch(function(e){return {ok:false,code:signal&&signal.aborted?"aborted":e&&e.name==="AbortError"?"timeout":"network"};}).finally(function(){clearTimeout(timer);if(signal)signal.removeEventListener("abort",cancel);});
 }
 function probe(){
   // GitHub Pages continues to use the existing legacy Worker; no login claim there.
   if(!global.location||global.location.protocol!=="https:"||/\.github\.io$/i.test(global.location.hostname))return Promise.resolve(null);
   return request("","/api/capabilities","GET",undefined,null,6000).then(function(r){
     if(r.ok&&r.data.version===1&&typeof r.data.authenticated==="boolean"){var expected=global.document&&global.document.documentElement.getAttribute("data-account-scope");if(expected&&(!r.data.authenticated||r.data.accountScope!==expected)){global.location.replace("/login.html");return null;}caps=r.data;global.dispatchEvent(new Event("verity-capabilities"));return caps;}
     return null;
   });
 }
 function chat(o){
   if(!configured())return Promise.resolve({ok:false,code:"sign_in_required"});
   o=o||{};var body={operation:activeOperation,messages:(o.messages||[]).map(function(m){return {role:m.role,content:String(m.content||"")};}),mode:o.mode||"auto",lang:o.lang||"ar",search:o.search,temperature:o.temperature,maxTokens:o.maxTokens};
   return request(caps?"":legacy,"/api/chat","POST",body,o.signal).then(function(r){
     if(!r.ok)return r;var d=r.data;
     if(typeof d.text!=="string"||!d.text.trim())return {ok:false,code:"empty"};
     return {ok:true,text:d.text,sources:Array.isArray(d.sources)?d.sources:[],guest:!!d.guest,deep:!!d.deep,tier:d.tier||null};
   });
 }
 function notify(u,retryAt){if(u)latestUsage=u;serviceRetryAt=retryAt||null;if(typeof global.dispatchEvent==="function")global.dispatchEvent(new Event("verity-usage"));}
 function getUsage(){return caps&&caps.authenticated?request("","/api/usage","GET").then(function(r){if(r.ok)notify(r.data,serviceRetryAt);return r;}):Promise.resolve({ok:false});}
 function beginStudy(category,files,signal){
   if(activeOperation)return Promise.resolve({ok:false,code:"request_in_progress"});
   return request("","/api/study/start","POST",{category:category,files:files},signal).then(function(r){if(!r.ok){if(r.code==="account_changed"||r.code==="sign_in_required")global.location.replace("/login.html");lastLimit={code:r.code,category:r.category||category,retryAt:r.retryAt};notify(r.usage,r.code==="user_limit"||r.code==="file_limit"?null:r.retryAt);return r;}if(typeof r.data.token!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(r.data.token))return {ok:false,code:"bad_operation"};activeOperation=r.data.token;lastLimit=null;notify(r.data.usage,null);return r;});
 }
 function endStudy(){var token=activeOperation;activeOperation=null;return token?request("","/api/study/finish","POST",{token:token},null,10000):Promise.resolve({ok:true});}
 function model(o){
   if(!advanced())return Promise.resolve({ok:false,code:"sign_in_required"});
   return request("","/api/model","POST",{operation:activeOperation,messages:(o.messages||[]).map(function(m,i){return {role:m.role,content:String(m.content||""),images:i===(o.messages||[]).length-1?(o.images||m.images||[]):[]};}),system:o.system,tier:o.tier,avoidProvider:o.avoidProvider,temperature:o.temperature,maxTokens:o.maxTokens},o.signal,125000).then(function(r){
     if(!r.ok){if(r.code==="account_changed"||r.code==="sign_in_required")global.location.replace("/login.html");notify(r.usage,r.retryAt);return r;}notify(r.data.usage,null);if(typeof r.data.text!=="string"||!r.data.text.trim())return {ok:false,code:"empty"};
     return {ok:true,text:r.data.text,provider:r.data.provider,model:r.data.model};
   });
 }
 function search(q,medical){return canSearch()?request("","/api/search","POST",{q:q,medical:!!medical,operation:activeOperation},null,18000):Promise.resolve({ok:false,code:"search_unavailable"});}
 function localSearch(q,medical,signal,kind){return canSearch()&&caps.localAI?request("","/api/search/local","POST",{q:q,medical:!!medical,kind:kind||"general"},signal,18000):Promise.resolve({ok:false,code:"search_unavailable"});}
 function cloud(path,method,value){return caps&&caps.authenticated?request("",path,method,value).then(function(r){if(r.code==="account_changed"||r.code==="sign_in_required")global.location.replace("/login.html");return r;}):Promise.resolve({ok:false,code:"sign_in_required"});}
 // These integrations stay unavailable until separately authenticated and audited.
 function unavailable(){return Promise.resolve({ok:false,code:"unavailable",reason:"no-server"});}
 global.Server={beginStudy:beginStudy,endStudy:endStudy,lastLimit:function(){return lastLimit;},getUsage:getUsage,usage:function(){return latestUsage;},serviceRetryAt:function(){return serviceRetryAt;},probe:probe,capabilities:function(){return caps;},advanced:advanced,canSearch:canSearch,configured:configured,chat:chat,model:model,search:search,localSearch:localSearch,cloud:cloud,telegramLive:function(){return false;},browseLive:function(){return false;},browse:unavailable,linkTelegram:unavailable,base:function(){return caps?"":legacy;}};
})(window);

// Read-only public browsing. No credentials, cookies, scripts, arbitrary domains or form actions.
const HOSTS=["www.who.int","www.cdc.gov","www.nih.gov","pubmed.ncbi.nlm.nih.gov","www.ncbi.nlm.nih.gov","www.nice.org.uk","www.nhs.uk","www.msdmanuals.com","en.wikipedia.org","ar.wikipedia.org"];
export function safeURL(raw){
 if(typeof raw!=="string"||raw.length>1000)return null;
 try{const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password||u.port||!HOSTS.includes(u.hostname)||u.search||u.hash||/[%\\]/.test(u.pathname))return null;return u.href;}catch(_){return null;}
}
export function browserReady(env){return env.FREE_PLAN_CONFIRMED==="true"&&env.FREE_BROWSER_CONFIRMED==="true"&&/^[a-f0-9]{32}$/i.test(env.CF_BROWSER_ACCOUNT_ID||"")&&typeof env.CF_BROWSER_TOKEN==="string"&&env.CF_BROWSER_TOKEN.length>20;}
export async function browsePublic(env,url,kind){
 const target=safeURL(url);if(!target||!["read","screenshot"].includes(kind))throw Error("unsupported_url_or_action");
 const u=new URL(target),mode=kind==="read"?"markdown":"screenshot";
 const pattern="^https://"+u.hostname.replace(/\./g,"\\.")+"/";
 const res=await fetch("https://api.cloudflare.com/client/v4/accounts/"+env.CF_BROWSER_ACCOUNT_ID+"/browser-rendering/"+mode+"?cacheTTL=0",{
  method:"POST",headers:{"Authorization":"Bearer "+env.CF_BROWSER_TOKEN,"Content-Type":"application/json"},
  body:JSON.stringify({url:target,setJavaScriptEnabled:false,allowRequestPattern:[pattern],allowResourceTypes:kind==="read"?["document"]:["document","stylesheet","image","font"],gotoOptions:{timeout:12000,waitUntil:"domcontentloaded"},actionTimeout:8000,viewport:{width:1000,height:720,deviceScaleFactor:1}}),
  redirect:"error",signal:AbortSignal.timeout(25000)
 });
 if(!res.ok)throw Error("browser_unavailable");
 if(kind==="read"){
  const data=await res.json();if(!data.success||typeof data.result!=="string")throw Error("browser_unavailable");
  return {kind,url:target,text:data.result.slice(0,24000),truncated:data.result.length>24000};
 }
 if(!/^image\/png\b/i.test(res.headers.get("content-type")||""))throw Error("browser_unavailable");
 const bytes=new Uint8Array(await res.arrayBuffer());if(bytes.length>1200000||bytes.length<8)throw Error("screenshot_size");
 let binary="";for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return {kind,url:target,image:"data:image/png;base64,"+btoa(binary)};
}

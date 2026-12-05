// Safe anonymous checks, no real inference or user data, Node 22+.
const raw=process.argv[2];
if(!raw)throw Error("Usage: node release-smoke.mjs https://your-staging-host");
const u=new URL(raw);
if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash)throw Error("Provide the HTTPS origin only");
const checks=[["login page","/login.html",200],["private admin","/admin",404],["private usage","/api/usage",401],["private support inbox","/api/admin/support",404],["private key audit","/api/admin/readiness",404]];
let bad=0;
for(const [name,path,expected] of checks){try{const r=await fetch(u.origin+path,{redirect:"manual",signal:AbortSignal.timeout(10000)});const ok=r.status===expected;console.log(name,ok?"PASS":"FAIL",r.status);if(!ok)bad++;await r.body?.cancel();}catch(_){bad++;console.log(name,"FAIL network");}}
const root=await fetch(u.origin+"/",{redirect:"manual",signal:AbortSignal.timeout(10000)});let ok=[302,303,307,308].includes(root.status)&&root.headers.get("location")===u.origin+"/login.html";console.log("Login gate",ok?"PASS":"FAIL");if(!ok)bad++;
const config=await fetch(u.origin+"/api/auth/config",{signal:AbortSignal.timeout(10000)});const auth=await config.json();ok=config.ok&&auth.email===true&&auth.google===true;console.log("Both sign-in options configured",ok?"PASS":"FAIL");if(!ok)bad++;
if(bad)process.exitCode=1;else console.log("Anonymous checks passed. Real sign-in, provider, billing, support and browser tests are still required.");

// Run: node tests/clinical-smoke.cjs
const fs = require("node:fs");
const path = require("node:path");
async function clinicalChecks(code) {
  const assert = (ok, label) => { if (!ok) throw Error(label); return label; };
  const evidence = [{title:"Fixture",url:"https://pubmed.ncbi.nlm.nih.gov/12345/",site:"PubMed",snippet:"Synthetic test evidence, not medical advice.",evidenceType:"abstract"}];
  async function run(outputs, options = {}) {
    const calls=[], progress=[], data=new Map();
    const w={localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)},
      Router:{run:async o=>{calls.push(o);if(calls.length===options.rejectAt)throw Error("stage failure");o.onDelta(outputs[calls.length-1]||"");return {provider:calls.length===3?"reviewer":"draft",attempts:[]};}},
      WebSearch:{isMedical:()=>true,runClinical:async()=>({results:options.empty?[]:evidence,googleConfigured:false,pubmedResults:1})}};
    new Function("window",code)(w);
    const r=await w.Agent.sendToAgent({messages:[{role:"user",content:"A 60-year-old patient presents with symptoms. What is the diagnosis?"}],lang:"en",keys:options.guest?{}:{gemini:"mock"},mode:"auto",onStep:s=>progress.push(s.kind)});
    return {r,calls,progress};
  }
  const plan='["clinical diagnosis differential findings","clinical diagnostic criteria guideline"]', draft="Draft fixture [1]", answer="Final fixture [1]", final=JSON.stringify({status:"supported",answer,claims:[{claim:"Final fixture",source:1,quote:evidence[0].snippet}]});
  let a=await run([plan,draft,final]); const checks=[];
  checks.push(assert(a.calls.length===3&&a.r.text.includes(answer)&&!a.r.text.includes(draft),"three separate calls; final only"));
  checks.push(assert(a.calls.every(c=>c.tier==="deep")&&a.calls[2].avoidProvider==="draft","deep route and reviewer diversity"));
  checks.push(assert(a.r.text.includes(evidence[0].url),"retrieved citation URL"));
  checks.push(assert(a.progress.join(",")==="plan,search,draft,review","activity stages"));
  a=await run([plan,draft,final],{empty:true}); checks.push(assert(a.calls.length===1&&a.r.text.includes("could not verify"),"empty evidence"));
  a=await run([plan,draft,JSON.stringify({status:"supported",answer:"Unsupported [9]",claims:[{claim:"Unsupported",source:9,quote:evidence[0].snippet}]})]); checks.push(assert(a.r.text.includes("could not verify")&&!a.r.text.includes("Unsupported"),"invalid citation"));
  a=await run([plan,draft,final],{rejectAt:3}); checks.push(assert(a.r.text.includes("could not verify")&&!a.r.text.includes(draft),"review failure"));
  a=await run([plan,draft,final],{guest:true}); checks.push(assert(a.calls.length===0&&a.r.text.includes("requires a personal"),"guest limitation"));
  a=await run(["malformed"]); checks.push(assert(a.calls.length===1&&a.r.text.includes("could not verify"),"malformed search plan"));
  a=await run([plan,draft,JSON.stringify({status:"supported",answer,claims:[{claim:"Final fixture",source:1,quote:"An invented excerpt which is not in the source."}]})]); checks.push(assert(a.r.text.includes("could not verify"),"fabricated evidence quote rejected"));
  return checks;
}
clinicalChecks(fs.readFileSync(path.join(__dirname,"../assets/agent.js"),"utf8")).then(checks=>{for(const check of checks) console.log("PASS",check);}).catch(error=>{console.error(error);process.exitCode=1;});

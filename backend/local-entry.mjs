import {CreateWebWorkerMLCEngine,prebuiltAppConfig} from "@mlc-ai/web-llm";
const $=id=>document.getElementById(id),load=$("localLoad"),send=$("localSend"),stop=$("localStop"),unload=$("localUnload"),select=$("localModel"),status=$("localStatus"),input=$("localInput"),messages=$("localMessages"),progress=$("localProgress");
const allowed=new Set(["Qwen3-1.7B-q4f16_1-MLC","Qwen3-4B-q4f16_1-MLC","Qwen3-8B-q4f16_1-MLC"]);
let engine=null,worker=null,busy=false,stopped=false,history=[],epoch=0;
function buttons(){load.disabled=busy||!!engine;select.disabled=busy||!!engine;send.disabled=busy||!engine;stop.disabled=!busy||!engine;unload.disabled=busy||!engine;$("localClear").disabled=busy;}
function release(){epoch++;if(worker)worker.terminate();worker=null;engine=null;busy=false;buttons();}
function message(role,text){const el=document.createElement("div");el.className="local-message "+role;el.dir="auto";el.textContent=text;messages.append(el);return el;}
load.onclick=async()=>{
 if(busy||engine)return;
 const id=select.value;
 if(!allowed.has(id)||!navigator.gpu){status.textContent="جهازك أو المتصفح لا يدعم WebGPU. جرّب Chrome أو Edge على كمبيوتر متوافق.";return;}
 const candidate=prebuiltAppConfig.model_list.find(x=>x.model_id===id);
 if(!candidate){status.textContent="الموديل غير متوفر في إصدار المحرك الحالي.";return;}
 if(!confirm("سيتم تحميل أوزان الموديل (قد تكون عدة جيجابايت). هل تريد المتابعة على الشبكة الحالية؟"))return;
 busy=true;buttons();const current=++epoch;
 try{
  const adapter=await navigator.gpu.requestAdapter();if(!adapter)throw Error("No GPU adapter");
  if(candidate.required_features?.some(f=>!adapter.features.has(f)))throw Error("Unsupported GPU feature");
  if(current!==epoch)return;
  status.textContent="جارٍ تحميل وتجهيز الموديل…";
  worker=new Worker(new URL("./worker.js",import.meta.url),{type:"module"});
  // Only the chosen upstream model can be loaded. Keep context modest for memory.
  engine=await CreateWebWorkerMLCEngine(worker,id,{appConfig:{...prebuiltAppConfig,model_list:[candidate]},initProgressCallback:r=>{if(current!==epoch)return;progress.value=Math.round(Math.max(0,Math.min(1,r.progress||0))*100);status.textContent=String(r.text||"Loading…").slice(0,200);}},{context_window_size:2048});
  if(current!==epoch)return;
  progress.value=100;status.textContent="الموديل جاهز محليًا. لا توجد حصة API لهذا الوضع.";
 }catch(_){release();status.textContent="لم يتم تشغيل الموديل. قد تكون الذاكرة غير كافية أو التحميل غير متاح. جرّب الموديل الأخف أو جهازًا آخر.";}
 finally{busy=false;buttons();}
};
$("localForm").onsubmit=async e=>{
 e.preventDefault();if(!engine||busy)return;
 const q=input.value.trim();if(!q||q.length>1800)return;
 busy=true;stopped=false;buttons();input.value="";
 message("user",q);const reply=message("assistant","جارٍ إعداد الإجابة…");
 // Never send conversation data outside the local worker. Keep recent complete pairs only.
 const system={role:"system",content:"You are Verity Local, a limited general educational text assistant. Respond in the user's language; use Egyptian Arabic if appropriate, explain clearly with concise paragraphs and preserve scientific English terminology. Do not invent sources, pretend to browse or claim clinical verification. For diagnosis, treatment or clinical decisions explain your limitations and direct the user to trusted medical sources or a qualified professional."};
 const context=[];let size=q.length;
 for(let i=history.length-2;i>=0;i-=2){const pair=history.slice(i,i+2),n=pair.reduce((x,m)=>x+m.content.length,0);if(size+n>3000)break;context.unshift(...pair);size+=n;}
 let out="",reason=null;const current=epoch;
 try{
  const stream=await engine.chat.completions.create({messages:[system,...context,{role:"user",content:q}],stream:true,temperature:.4,max_tokens:512,extra_body:{enable_thinking:false}});
  for await(const c of stream){if(current!==epoch||stopped)break;out+=c.choices?.[0]?.delta?.content||"";reason=c.choices?.[0]?.finish_reason||reason;reply.textContent=out.replace(/<think>[\s\S]*?(?:<\/think>|$)/g,"").trim()||"جارٍ إعداد الإجابة…";}
  const final=out.replace(/<think>[\s\S]*?(?:<\/think>|$)/g,"").trim();
  reply.textContent=final||"لم تكتمل الإجابة.";
  if(!stopped&&reason==="stop"&&final){history.push({role:"user",content:q},{role:"assistant",content:final});history=history.slice(-12);status.textContent="تم الرد محليًا.";}
  else status.textContent="الإجابة غير مكتملة أو تم إيقافها. يمكنك طلب شرح أقصر.";
 }catch(_){reply.textContent="تعذر إكمال الإجابة المحلية. حاول بسؤال أقصر أو أعد تحميل الموديل.";status.textContent="Local inference failed.";}
 finally{busy=false;buttons();}
};
stop.onclick=()=>{stopped=true;if(engine)engine.interruptGenerate();};
unload.onclick=()=>{release();history=[];messages.replaceChildren();progress.value=0;status.textContent="تم تحرير ذاكرة الموديل. ملفات الأوزان قد تبقى في ذاكرة تخزين المتصفح.";$("localSetup").hidden=false;};
$("localClear").onclick=()=>{if(busy)return;history=[];messages.replaceChildren();status.textContent=engine?"محادثة محلية جديدة.":"لم يبدأ التحميل.";};
addEventListener("pagehide",release);buttons();

// Explicitly approved free account/model configuration. Never infer billing from a key.
export function models(env){
 const allowed=new Set(String(env.FREE_PROVIDERS||"").split(",").map(x=>x.trim()));
 if(env.FREE_PLAN_CONFIRMED!=="true")return [];
 const out=[];
 function list(raw,valid){return [...new Set(String(raw||"").split(",").map(s=>s.trim()).filter(valid))].slice(0,6);}
 function add(id,key,raw,valid,extra={}){if(!allowed.has(id)||!key||env["DISABLE_"+id.toUpperCase()]==="true")return;for(const model of list(raw,valid))out.push({id,key,model,...extra});}
 add("gemini",env.GEMINI_API_KEY,[env.GEMINI_MODEL,env.GEMINI_MODEL_DEEP,env.GEMINI_MODELS].filter(Boolean).join(","),s=>/^gemini-[a-z0-9.-]+$/.test(s));
 add("groq",env.GROQ_API_KEY,env.GROQ_MODELS||"openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b",s=>["openai/gpt-oss-120b","openai/gpt-oss-20b","qwen/qwen3.8-27b"].includes(s));
 add("sambanova",env.SAMBANOVA_API_KEY,env.SAMBANOVA_MODELS||"DeepSeek-V3.1,Meta-Llama-3.3-70B-Instruct,gpt-oss-120b",s=>["DeepSeek-V3.1","Meta-Llama-3.3-70B-Instruct","gpt-oss-120b"].includes(s));
 add("cerebras",env.CEREBRAS_API_KEY,env.CEREBRAS_MODELS,s=>["gpt-oss-120b","zai-glm-4.7"].includes(s));
 // Hosted NVIDIA trial endpoints are for development. Public routing stays off until separately authorized.
 if(env.NVIDIA_PUBLIC_USE_CONFIRMED==="true")add("nvidia",env.NVIDIA_API_KEY,env.NVIDIA_MODELS,s=>["nvidia/nemotron-3-super-120b-a12b","nvidia/nemotron-3-nano-30b-a3b","nvidia/nemotron-3-ultra-550b-a55b","google/gemma-4-31b-it","deepseek-ai/deepseek-v4-flash","openai/gpt-oss-120b"].includes(s));
 add("openrouter",env.OPENROUTER_API_KEY,[env.OPENROUTER_MODEL,env.OPENROUTER_MODELS].filter(Boolean).join(","),s=>/^[\w.-]+\/[\w.-]+:free$/.test(s));
 if(env.AI)add("cloudflare","binding",[env.CF_AI_MODEL,env.CF_AI_MODEL_DEEP,env.CF_AI_MODELS].filter(Boolean).join(","),s=>["@cf/google/gemma-4-26b-a4b-it","@cf/zai-org/glm-4.7-flash","@cf/nvidia/nemotron-3-120b-a12b","@cf/openai/gpt-oss-120b","@cf/meta/llama-3.3-70b-instruct-fp8-fast"].includes(s),{binding:true});
 else if(/^[a-f0-9]{32}$/i.test(env.CF_AI_ACCOUNT_ID||""))add("cloudflare",env.CF_AI_API_TOKEN,[env.CF_AI_MODEL,env.CF_AI_MODEL_DEEP,env.CF_AI_MODELS].filter(Boolean).join(","),s=>["@cf/google/gemma-4-26b-a4b-it","@cf/zai-org/glm-4.7-flash","@cf/nvidia/nemotron-3-120b-a12b","@cf/openai/gpt-oss-120b","@cf/meta/llama-3.3-70b-instruct-fp8-fast"].includes(s),{account:env.CF_AI_ACCOUNT_ID});
 return out;
}
export function orderedModels(env,tier,vision,avoid){
 const all=models(env).filter(x=>!vision||x.id==="gemini");
 const pref=tier==="deep"?["groq","gemini","sambanova","cloudflare","cerebras","nvidia","openrouter"]:["gemini","groq","sambanova","cloudflare","cerebras","nvidia","openrouter"];
 function score(x){let n=pref.indexOf(x.id)*10;if(x.id===avoid)n+=100;if(tier==="deep"&&x.model===env.GEMINI_MODEL_DEEP)n-=2;if(tier==="deep"&&x.model===env.CF_AI_MODEL_DEEP)n-=2;if(x.id==="groq"&&x.model==="openai/gpt-oss-20b")n+=tier==="deep"?3:-2;if(x.id==="groq"&&x.model==="qwen/qwen3.8-27b")n+=tier==="deep"?1:0;return n;}
 all.sort((a,b)=>score(a)-score(b));
 // Interleave independent accounts before same-provider alternatives.
 const first=[],rest=[],seen=new Set();for(const x of all){if(seen.has(x.id))rest.push(x);else{first.push(x);seen.add(x.id);}}
 return first.concat(rest);
}
export function publicInventory(env){return models(env).map(x=>({provider:x.id,model:x.model}));}

// Groq publishes separate model rate limits at organization level. Other providers remain conservatively pooled.
export function budgetScope(p){return ["groq","sambanova"].includes(p.id)?p.id+"/"+p.model:p.id;}

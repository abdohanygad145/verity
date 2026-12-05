// Workers AI shares the account's free neuron budget across text and images.
export const IMAGE_MODELS=["@cf/black-forest-labs/flux-1-schnell","@cf/bytedance/stable-diffusion-xl-lightning","@cf/stabilityai/stable-diffusion-xl-base-1.0"];
export function imageModels(env){if(env.FREE_PLAN_CONFIRMED!=="true"||env.FREE_IMAGES_CONFIRMED!=="true"||env.DISABLE_CLOUDFLARE==="true"||!env.CF_AI_API_TOKEN||!/^[a-f0-9]{32}$/i.test(env.CF_AI_ACCOUNT_ID||""))return [];return [...new Set(String(env.CF_IMAGE_MODELS||"").split(",").map(x=>x.trim()).filter(x=>IMAGE_MODELS.includes(x)))];}
export function validPrompt(p){return typeof p==="string"&&p.trim().length>=3&&p.length<=1500&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(p);}
function format(bytes){if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return "image/jpeg";if(bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71)return "image/png";return null;}
export async function generate(env,model,prompt){
 const flux=model===IMAGE_MODELS[0],params=flux?{prompt,steps:4}:{prompt,width:512,height:512,num_steps:model===IMAGE_MODELS[1]?4:12};
 const r=await fetch("https://api.cloudflare.com/client/v4/accounts/"+env.CF_AI_ACCOUNT_ID+"/ai/run/"+model,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+env.CF_AI_API_TOKEN},body:JSON.stringify(params),signal:AbortSignal.timeout(35000),redirect:"error"});
 if(!r.ok)return {ok:false,status:r.status};
 let bytes;
 if(/application\/json/i.test(r.headers.get("content-type")||"")){const j=await r.json(),s=j.result?.image;if(typeof s!=="string"||s.length>2000000||!/^[A-Za-z0-9+/=]+$/.test(s))return {ok:false,status:422};bytes=Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
 else bytes=new Uint8Array(await r.arrayBuffer());
 const mime=format(bytes);if(!mime||bytes.length>1400000)return {ok:false,status:422};
 let raw="";for(let i=0;i<bytes.length;i+=16384)raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
 return {ok:true,image:"data:"+mime+";base64,"+btoa(raw)};
}
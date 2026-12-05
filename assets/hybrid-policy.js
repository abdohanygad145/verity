(function(root){
"use strict";
function eligible(req,category){
 if(!req||category!=="chat"||req.mode==="deep"||req.quizAsk||req.tool||(req.skill&&req.skill.id!=="study")||(req.attachments||[]).length||(req.images||[]).length||String(req.persona||"").trim())return false;
 const messages=req.messages||[],last=messages.filter(m=>m.role==="user").at(-1),E=root.VerityLocalEvidence;
 if(!last||!E||!E.safeQuery(last.content)||E.cloudOnly(last.content))return false;
 if(messages.slice(-6).some(m=>(m.attachments||[]).length||(m.images||[]).length||E.cloudOnly(m.content||"")))return false;
 return true;
}
function shouldTryLocal(req,category,ready){return !!ready&&eligible(req,category);}
function mayFallBack(error){return !(error?.aborted||["aborted","blocked","refused","forbidden","account_changed","sign_in_required"].includes(error?.code));}
root.VerityHybridPolicy={eligible,shouldTryLocal,mayFallBack};
})(typeof window==="object"?window:globalThis);

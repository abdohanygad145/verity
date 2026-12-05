(function(root){
"use strict";
function cloudOnly(q){return /(?:\b(?:clinical case|case vignette|patient|years? old|year-old|diagnos(?:is|e|tic)|differential|treat(?:ment)?|dos(?:e|age)|prescri\w+|management|red flags?|contraindication|guidelines?|emergency|pregnan\w+|drug interaction|complex|in-depth|systematic review|mcq|exams?)\b|حالة\s*(?:سريرية|طبية|مريض)|(?:رجل|امرأة|طفل|شاب)\s*(?:عمره|عمرها|يبلغ)|مريض|تشخيص|علاج|جرعة|أعراض|اعراض|وصفة|طوارئ|حامل|إرشادات|ارشادات|امتحان|اختبار|تحليل\s*متعمق)/i.test(String(q||""));}
function safeQuery(q){return typeof q==="string"&&q.trim().length>=3&&q.length<=240&&!/@|https?:\/\/|\b\d{7,}\b/i.test(q);}
function sources(rows,medical){const out=[],seen=new Set();for(const r of rows||[]){if(!r||typeof r.url!=="string"||typeof r.snippet!=="string")continue;let url;try{url=new URL(r.url);if(url.protocol!=="https:"||url.username||url.password)continue;}catch(_){continue;}
if(medical&&(!(root.WebSearch?.trustedClinical?.(url.href))||!["abstract","search excerpt"].includes(r.evidenceType)))continue;
const snippet=r.snippet.trim().slice(0,450);if(snippet.length<60||seen.has(url.href))continue;seen.add(url.href);out.push({id:out.length+1,title:String(r.title||url.hostname).slice(0,180),url:url.href,snippet,type:r.evidenceType||"search excerpt"});if(out.length>=2)break;}
return out;}
function validate(raw,refs){try{const obj=JSON.parse(String(raw).trim());if(!obj||!Array.isArray(obj.claims)||obj.claims.length<1||obj.claims.length>4)return null;
const claims=[];for(const c of obj.claims){const r=refs.find(x=>x.id===c.source);if(!r||typeof c.text!=="string"||!c.text.trim()||c.text.length>500||typeof c.quote!=="string"||c.quote.length<20||c.quote.length>450||!r.snippet.includes(c.quote)||/https?:\/\/|\[\d+\]/i.test(c.text))return null;claims.push({text:c.text.trim(),source:r.id,quote:c.quote});}return claims;}catch(_){return null;}}
root.VerityLocalEvidence={cloudOnly,safeQuery,sources,validate};
})(typeof window==="object"?window:globalThis);

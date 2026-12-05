(function(g){
"use strict";
// Explicit host lists, no arbitrary URL fetching. Search snippets are not full-text review.
const groups={
 medical:["pubmed.ncbi.nlm.nih.gov","ncbi.nlm.nih.gov","medlineplus.gov","who.int","cdc.gov","fda.gov","nice.org.uk","nhs.uk","cochrane.org","msdmanuals.com","kdigo.org","escardio.org","heart.org"],
 code:["developer.mozilla.org","docs.python.org","docs.github.com","nodejs.org","typescriptlang.org","react.dev","docs.djangoproject.com","docs.microsoft.com","learn.microsoft.com","developer.android.com","developer.apple.com","developers.google.com","docs.flutter.dev","docs.docker.com","developer.chrome.com","sqlite.org","postgresql.org","developers.cloudflare.com","fastapi.tiangolo.com","numpy.org","pandas.pydata.org","doc.rust-lang.org","go.dev","docs.oracle.com"],
 general:["britannica.com","nasa.gov","noaa.gov","nist.gov","worldbank.org","un.org","unesco.org","oecd.org","census.gov","ourworldindata.org","loc.gov","archives.gov","nationalarchives.gov.uk","en.wikipedia.org","ar.wikipedia.org"]
};
const codePattern=/\b(?:python|javascript|typescript|html|css|react|node\.?js|sql|sqlite|postgresql|api|github|git|docker|linux|rust|flutter|django|fastapi|java|webgpu|programming|function|code|syntax|algorithm|npm|array|async|fetch|promise|webhook|regex|debug)\b|برمج|كود|جافاسكريبت|بايثون|خوارزمي|دالة|مصفوفة/i;
const biomedical=/\b(?:anatomy|physiology|histology|biochemistry|pathology|pharmacology|microbiology|parasitology|embryology|immunology|glycolysis|gluconeogenesis|glycogen|mitochondri\w+|nephron|hepat\w+|cardiac|neurons?|neurotransmitters?|hormones?|hemoglobin|erythrocytes?|leukocytes?|inflammation|insulin|glucagon|epithelium|enzymes?|antibodies|antigens?|oste\w+|blood|human cells?|cell cycle|apoptosis|krebs cycle)\b|تشريح|فسيولوج|هستولوج|باثولوج|فارما|ميكروبيولوج|طفيليات|مناعة|هرمون|كبد|كلية|عضلة|خلايا الدم|التهاب|ايض|أيض|جلوكوز/i;
function topic(q,medical){return medical||biomedical.test(q)?"medical":codePattern.test(q)?"code":"general";}
function host(url){try{const u=new URL(url);return u.protocol==="https:"&&!u.username&&!u.password?u.hostname.toLowerCase():"";}catch(_){return "";}}
function allowed(url,kind){const h=host(url);return !!h&&(groups[kind]||[]).some(s=>h===s||h.endsWith("."+s));}
function priority(url,kind){const h=host(url);if(!allowed(url,kind))return -1;if(h.endsWith("wikipedia.org"))return 1;if(kind==="medical"&&h.includes("pubmed."))return 3;return 4;}
function searchSites(kind){return (groups[kind]||[]).filter(s=>!s.endsWith("wikipedia.org")).slice(0,20).map(s=>"site:"+s).join(" OR ");}
function select(query,rows,kind,Q){
 const seen=new Set();return (rows||[]).filter(r=>r&&typeof r.snippet==="string"&&r.snippet.trim().length>=60&&allowed(r.url,kind)&&(!Q||Q.relevance(query,r)>0))
 .sort((a,b)=>priority(b.url,kind)-priority(a.url,kind)+(Q?Q.relevance(query,b)-Q.relevance(query,a):0))
 .filter(r=>{if(seen.has(r.url))return false;seen.add(r.url);return true;}).slice(0,6);
}
function extract(raw,refs){
 try{const v=JSON.parse(String(raw).trim());if(!Array.isArray(v.quotes)||v.quotes.length<1||v.quotes.length>3)return null;const out=[];
 for(const c of v.quotes){const s=refs.find(r=>r.id===c.source);if(!s||typeof c.quote!=="string"||c.quote.length<30||c.quote.length>320||!s.snippet.includes(c.quote))return null;if(!out.some(x=>x.source===c.source&&x.quote===c.quote))out.push({source:c.source,quote:c.quote});}
 return out.length?out:null;}catch(_){return null;}
}
g.VerityTrustedSources={groups,topic,allowed,priority,searchSites,select,extract};
})(typeof window==="object"?window:globalThis);

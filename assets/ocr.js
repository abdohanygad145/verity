(function(){
"use strict";
const $=id=>document.getElementById(id),file=$("ocrFile"),out=$("ocrOutput"),status=$("ocrStatus"),go=$("ocrGo"),stop=$("ocrStop"),progress=$("ocrProgress");let busy=false,cancelled=false,worker=null,doc=null;
function load(path,globalName){if(window[globalName])return Promise.resolve();return new Promise((resolve,reject)=>{const s=document.createElement("script");s.src=path;s.onload=()=>window[globalName]?resolve():reject(Error("missing engine"));s.onerror=reject;document.head.append(s);});}
async function recognise(canvas,page,offset,total){
 if(cancelled)throw Error("cancelled");
 status.textContent="Recognizing page "+page+" ("+(offset+1)+"/"+total+")";
 const result=await worker.recognize(canvas);
 if(cancelled)throw Error("cancelled");
 out.value+="[Page "+page+"]\n"+String(result.data?.text||"").trim()+"\n\n";
 progress.value=Math.round(100*(offset+1)/total);
}
stop.onclick=()=>{cancelled=true;status.textContent="Cancelling after the current task…";};
go.onclick=async()=>{
 if(busy)return;const f=file.files[0];if(!f||f.size>20*1024*1024){status.textContent="Choose a file under 20 MB.";return;}
 const lang=$("ocrLang").value;if(!["eng","ara","eng+ara"].includes(lang))return;
 if(out.value.trim()&&!confirm("Replace the existing OCR text?"))return;
 busy=true;cancelled=false;go.disabled=true;stop.disabled=false;progress.value=0;out.value="";
 try{
  status.textContent="Loading local OCR engine…";
  await load("assets/ocr/vendor/tesseract.min.js","Tesseract");
  if(cancelled)throw Error("cancelled");
  const base=new URL("assets/ocr/vendor/",location.href).href;
  worker=await Tesseract.createWorker(lang.split("+"),1,{workerPath:base+"worker.min.js",corePath:base+"core",langPath:base+"lang",workerBlobURL:false,cacheMethod:"none",logger:m=>{if(m.status==="recognizing text")status.textContent="Recognizing text… "+Math.round(100*m.progress)+"%";}});
  if(cancelled)throw Error("cancelled");
  if(/\.pdf$/i.test(f.name)||f.type==="application/pdf"){
   await load("assets/vendor/pdf.min.js","pdfjsLib");pdfjsLib.GlobalWorkerOptions.workerSrc="assets/vendor/pdf.worker.min.js";
   doc=await pdfjsLib.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false,enableXfa:false}).promise;
   const first=Math.floor(Number($("ocrStart").value)),count=Math.floor(Number($("ocrCount").value));
   if(!Number.isInteger(first)||first<1||first>Math.min(doc.numPages,300)||!Number.isInteger(count)||count<1||count>12)throw Error("page range");
   const last=Math.min(doc.numPages,300,first+count-1);
   for(let n=first;n<=last;n++){if(cancelled)throw Error("cancelled");const p=await doc.getPage(n),vp=p.getViewport({scale:1}),v=p.getViewport({scale:Math.min(2.5,1800/Math.max(vp.width,vp.height))}),canvas=document.createElement("canvas");canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);
    try{await p.render({canvasContext:canvas.getContext("2d"),viewport:v}).promise;await recognise(canvas,n,n-first,last-first+1);}finally{canvas.width=canvas.height=1;p.cleanup();}
   }
   status.textContent="Extracted pages "+first+"–"+last+" of "+doc.numPages+". Check accuracy; run another batch for remaining pages.";
  }else if(/^image\/(?:png|jpeg|webp)$/.test(f.type)){
   const bitmap=await createImageBitmap(f),canvas=document.createElement("canvas"),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));canvas.width=Math.ceil(bitmap.width*scale);canvas.height=Math.ceil(bitmap.height*scale);canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();await recognise(canvas,1,0,1);canvas.width=canvas.height=1;status.textContent="Image OCR finished. Review the text.";
  }else throw Error("unsupported");
 }catch(_){status.textContent=cancelled?"Cancelled; completed pages are kept.":"OCR failed or engine assets are not deployed. Completed pages are kept.";}
 finally{if(worker)await worker.terminate().catch(()=>{});if(doc)await doc.destroy().catch(()=>{});worker=doc=null;busy=false;go.disabled=false;stop.disabled=true;}
};
$("ocrCopy").onclick=async()=>{try{await navigator.clipboard.writeText(out.value);status.textContent="Copied."; }catch(_){out.select();status.textContent="Select and copy manually.";}};
$("ocrDownload").onclick=()=>{if(!out.value.trim())return;const u=URL.createObjectURL(new Blob([out.value],{type:"text/plain;charset=utf-8"})),a=document.createElement("a");a.href=u;a.download="lecture-ocr.txt";a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
})();
import { cp, mkdir, rm, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { build } from "esbuild";
const base=fileURLToPath(new URL("../",import.meta.url));
const target=resolve(base,"backend/public");
await rm(target,{recursive:true,force:true});await mkdir(target,{recursive:true});
for(const name of ["index.html","login.html","dashboard.html","study-export.html","ocr.html","local.html","media.html","offline.html","about.html","manifest.webmanifest","sw.js","assets"]){await cp(resolve(base,name),resolve(target,name),{recursive:true});}
const deps=resolve(base,"backend/node_modules"),ocr=resolve(target,"assets/ocr/vendor");
await mkdir(resolve(ocr,"core"),{recursive:true});await mkdir(resolve(ocr,"lang"),{recursive:true});
for(const file of ["tesseract.min.js","worker.min.js"])await cp(resolve(deps,"tesseract.js/dist",file),resolve(ocr,file));
for(const file of await readdir(resolve(deps,"tesseract.js-core")))if(/^tesseract-core.*\.wasm(?:\.js)?$/.test(file))await cp(resolve(deps,"tesseract.js-core",file),resolve(ocr,"core",file));
for(const lang of ["eng","ara"])await cp(resolve(deps,"@tesseract.js-data",lang,"4.0.0_best_int",lang+".traineddata.gz"),resolve(ocr,"lang",lang+".traineddata.gz"));
for(const [pkg,name] of [["tesseract.js","tesseract"],["tesseract.js-core","tesseract-core"]]){
 for(const file of await readdir(resolve(deps,pkg)))if(/^license(?:\.txt|\.md)?$/i.test(file))await cp(resolve(deps,pkg,file),resolve(ocr,name+"-LICENSE.txt"));
}
console.log("Staged public assets and local OCR engine. Backend files and local secrets are excluded.");
await mkdir(resolve(target,"assets/local"),{recursive:true});
for(const [input,output] of [["local-entry.mjs","entry.js"],["local-worker.mjs","worker.js"],["hybrid-engine.mjs","hybrid.js"],["offline-engine.mjs","offline-engine.js"]])await build({entryPoints:[resolve(base,"backend",input)],outfile:resolve(target,"assets/local",output),bundle:true,platform:"browser",format:"esm",target:"es2022",minify:true,legalComments:"linked"});
console.log("Staged WebLLM engine. Model weights are downloaded only on explicit user consent.");

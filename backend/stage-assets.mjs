import { cp, mkdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const base=fileURLToPath(new URL("../",import.meta.url));
const target=resolve(base,"backend/public");
await rm(target,{recursive:true,force:true});await mkdir(target,{recursive:true});
for(const name of ["index.html","login.html","dashboard.html","offline.html","manifest.webmanifest","sw.js","assets"]){await cp(resolve(base,name),resolve(target,name),{recursive:true});}
console.log("Staged public assets only. Backend files and local secrets are excluded.");
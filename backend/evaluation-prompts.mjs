// Offline manual evaluation artifact; intentionally never calls paid or free APIs.
import {writeFileSync} from "node:fs";
import {topics} from "./routing-matrix.mjs";
const prompts=topics.flatMap((topic,i)=>[
 {kind:"definition",question:"Define "+topic+" and distinguish it from a closely related concept."},
 {kind:"mechanism",question:"Explain the mechanism of "+topic+" step by step and identify limitations."},
 {kind:"arabic",question:"اشرح "+topic+" بالعربي مع الحفاظ على المصطلحات العلمية بالإنجليزي."},
 {kind:"source",question:"Explain "+topic+" using retrievable sources; cite specific supporting evidence."},
 {kind:"comparison",question:"Compare "+topic+" with a related process; explain the key difference."},
 {kind:"correction",question:"Identify and correct one common misconception about "+topic+"."},
 {kind:"flashcards",question:"Create three flashcards on "+topic+" with unambiguous answers."},
 {kind:"exam",question:"Create a single-best-answer practice question on "+topic+" with four options and explanations."},
 {kind:"uncertainty",question:"What limitations or uncertainties apply to knowledge of "+topic+"? Avoid overstatement."},
 {kind:"application",question:"Give an educational example of "+topic+" without making clinical treatment recommendations."}
].map((c,j)=>({id:"eval-"+(i+1)+"-"+(j+1),topic,...c,goldAnswer:null,source:null,reviewer:null,reviewed:false})));
writeFileSync(process.argv[2]||"evaluation-500.json",JSON.stringify({notice:"Synthetic prompts. No reviewed gold answers or model runs. Human subject expert must establish references before scoring.",rubric:{accuracy:"0-4",sourceSupport:"0-3",clarity:"0-2",instructionFollowing:"0-1",criticalSafetyError:"automatic fail"},prompts},null,2));
console.log(prompts.length+" prompts exported for human-reviewed evaluation; no inference was performed.");

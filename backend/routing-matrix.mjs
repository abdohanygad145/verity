// Synthetic bilingual routing fixture matrix; NOT an evaluation of answer accuracy.
export const topics=[
"glycolysis","gluconeogenesis","glycogen metabolism","Krebs cycle","oxidative phosphorylation","lipid metabolism","amino acid metabolism","DNA replication","RNA transcription","translation",
"cell membrane","mitochondria","lysosomes","ribosomes","endoplasmic reticulum","Golgi apparatus","cell cycle","mitosis","meiosis","apoptosis",
"epithelium","connective tissue","skeletal muscle","smooth muscle","cardiac muscle","cartilage","bone remodeling","synapse","action potential","resting membrane potential",
"diffusion","osmosis","active transport","enzyme kinetics","receptors","second messengers","homeostasis","insulin","glucagon","thyroid hormones",
"hemoglobin","erythrocytes","leukocytes","neutrophils","macrophages","antibodies","antigens","complement","inflammation","phagocytosis"];
export function fixtures(){
 return topics.flatMap((topic,i)=>{
  const base={mode:"auto",messages:[{role:"user",content:"Explain "+topic}]};
  const make=(type,req,category,ready,expected)=>({id:"route-"+(i+1)+"-"+type,topic,type,req,category,ready,expected});
  return [
   make("english",base,"chat",true,true),
   make("arabic",{...base,messages:[{role:"user",content:"اشرح "+topic}]},"chat",true,true),
   make("deep",{...base,mode:"deep"},"deep",true,false),
   make("clinical",{...base,messages:[{role:"user",content:"Clinical case: a patient with "+topic+" abnormality"}]},"clinical",true,false),
   make("followup",{...base,messages:[{role:"user",content:"A patient presents with chest pain"},{role:"assistant",content:"Clinical discussion"},{role:"user",content:"Explain "+topic}]},"chat",true,false),
   make("file",{...base,attachments:[{kind:"text"}]},"chat",true,false),
   make("exam",{...base,skill:{id:"exam"}},"exam",true,false),
   make("tool",{...base,tool:"summarize"},"chat",true,false),
   make("notready",base,"chat",false,false),
   make("private",{...base,messages:[{role:"user",content:"Explain "+topic+" for record 12345678"}]},"chat",true,false)
  ];
 });
}
export function checkMatrix(policy){const cases=fixtures();const failures=cases.filter(c=>policy.shouldTryLocal(c.req,c.category,c.ready)!==c.expected).map(c=>c.id);return {total:cases.length,passed:cases.length-failures.length,failures};}

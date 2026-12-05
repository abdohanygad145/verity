/* Local study analytics. Derived only from recorded exam choices. */
(function(global){
 "use strict";
 var D={};
 D.summarize=function(chats,visuals){
   var totals={exams:0,questions:0,answered:0,correct:0},groups=new Map(),wrong=[];
   (Array.isArray(chats)?chats:[]).forEach(function(chat){
     (Array.isArray(chat.messages)?chat.messages:[]).forEach(function(msg){
       if(msg.role!=="assistant"||!msg.content||msg.interrupted||msg.error)return;
       var index=0;
       visuals.segments(msg.content).forEach(function(part){
         if(!part.widget)return;var n=index++;var e=part.widget;if(e.type!=="exam")return;
         totals.exams++;var group=groups.get(e.title)||{title:e.title,questions:0,answered:0,correct:0};
         var selected=(msg.examAnswers||{})[n]||{};
         e.questions.forEach(function(q,i){
           totals.questions++;group.questions++;var a=selected[i];
           if(!Number.isInteger(a)||a<0||a>3)return;
           totals.answered++;group.answered++;
           if(a===q.correct){totals.correct++;group.correct++;}
           else wrong.push({title:e.title,stem:q.stem,selected:q.options[a].label,correct:q.options[q.correct].label,why:q.options[q.correct].why,source:q.sourceLabel||""});
         });groups.set(e.title,group);
       });
     });
   });
   var rows=Array.from(groups.values()).map(function(g){return Object.assign(g,{accuracy:g.answered?Math.round(100*g.correct/g.answered):null});});
   rows.sort(function(a,b){return (a.accuracy===null?101:a.accuracy)-(b.accuracy===null?101:b.accuracy)||b.answered-a.answered;});
   return {totals:totals,accuracy:totals.answered?Math.round(100*totals.correct/totals.answered):null,groups:rows,wrong:wrong};
 };
 D.mount=function(doc,root){
   var chats=[];try{chats=JSON.parse((global.VerityStorage?global.VerityStorage.store:global.localStorage).getItem((global.verityStorageKey||function(x){return x;})("zill.chats.v1"))||"[]");}catch(_){}
   var data=D.summarize(chats,global.VerityVisuals);
   function node(tag,cls,text){var n=doc.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
   var metrics=node("div","dash-metrics");[["Exams",data.totals.exams],["Answered",data.totals.answered+" / "+data.totals.questions],["Accuracy",data.accuracy===null?"—":data.accuracy+"%"]].forEach(function(p){var card=node("div","dash-card");card.appendChild(node("span","dash-label",p[0]));card.appendChild(node("strong","dash-value",String(p[1])));metrics.appendChild(card);});root.appendChild(metrics);
   if(global.VerityStudy)global.VerityStudy.mount(doc,root,chats,data.groups,global.VerityVisuals);
   if(!data.totals.exams){root.appendChild(node("p","","No recorded exams yet. Complete an interactive exam to see your progress."));return;}
   root.appendChild(node("h2","","Topic performance"));
   var topics=node("div","dash-topics");
   data.groups.forEach(function(g){var row=node("article","dash-card");row.appendChild(node("h3","",g.title));row.appendChild(node("p","dash-label",g.answered?g.correct+" correct out of "+g.answered+" answered · "+g.accuracy+"%":"Not attempted"));if(g.answered){var p=node("progress","dash-progress");p.max=100;p.value=g.accuracy;p.setAttribute("aria-label",g.title+" accuracy");row.appendChild(p);}topics.appendChild(row);});root.appendChild(topics);
   var weakest=data.groups.find(function(g){return g.answered>=3&&g.accuracy<75;});
   if(weakest){var note=node("div","dash-card");note.appendChild(node("h3","","Suggested next step"));note.appendChild(node("p","","Review "+weakest.title+" and practice the missed concepts. This suggestion uses only your recorded attempts, not a clinical competence assessment."));var link=node("a","btn btn--ghost","Start a targeted exam");link.href="index.html?practice="+encodeURIComponent(weakest.title);note.appendChild(link);root.appendChild(note);}
   if(data.wrong.length){root.appendChild(node("h2","","Review your mistakes"));data.wrong.slice(-30).reverse().forEach(function(q){var item=node("details","dash-card");item.appendChild(node("summary","",q.stem));item.appendChild(node("p","","Your choice: "+q.selected));item.appendChild(node("p","","Answer key: "+q.correct));item.appendChild(node("p","",q.why));if(q.source)item.appendChild(node("small","",q.source));root.appendChild(item);});}
 };
 global.VerityDashboard=D;
 if(typeof document!=="undefined"){var root=document.getElementById("learningDashboard");if(root&&global.VerityVisuals)D.mount(document,root);}
})(typeof window!=="undefined"?window:globalThis);

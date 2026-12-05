(async function(){
 "use strict";
 try{if(window.VerityStorage)await window.VerityStorage.start();
 var name=document.getElementById("learningDashboard")?"dashboard.js":"app.js";
 var script=document.createElement("script");script.src="assets/"+name;document.body.appendChild(script);
 }catch(_){var p=document.createElement("p");p.textContent="Could not unlock the workspace. Reload or contact support.";p.setAttribute("role","alert");document.body.prepend(p);}
})();
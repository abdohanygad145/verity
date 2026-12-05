/* Hosted workspaces: no plaintext browser persistence. Legacy Pages is unchanged.
   Opt-in password-derived AES-GCM vault; ciphertext only in IndexedDB. */
(function(w){
 "use strict";
 var scope=document.documentElement.getAttribute("data-account-scope");
 if(!scope){w.VerityStorage={hosted:false,store:w.localStorage,start:()=>Promise.resolve(),flush:()=>Promise.resolve(true)};return;}
 var values=new Map(),key=null,salt=null,db=null,revision=0,generation=0,saved=0,timer=null,running=null,failed=false;
 var enc=new TextEncoder(),dec=new TextDecoder(),MAX=8*1024*1024;
 var aad=enc.encode("verity.workspace.v1:"+scope);
 function banner(text){var b=document.getElementById("storageNotice");if(!b){b=document.createElement("div");b.id="storageNotice";b.className="usage-notice storage-notice";b.setAttribute("role","status");document.body.prepend(b);}b.textContent=text;}
 function open(){return new Promise(function(resolve,reject){var r=indexedDB.open("verity-encrypted-workspaces-v1",1);r.onupgradeneeded=()=>r.result.createObjectStore("vaults");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("storage blocked"));});}
 function read(){return new Promise(function(resolve,reject){var t=db.transaction("vaults","readonly"),r=t.objectStore("vaults").get(scope);r.onsuccess=()=>resolve(r.result||null);r.onerror=()=>reject(r.error);});}
 function write(record,expected){return new Promise(function(resolve,reject){var tx=db.transaction("vaults","readwrite"),st=tx.objectStore("vaults"),r=st.get(scope);r.onsuccess=function(){var current=r.result;if((current?current.revision:0)!==expected){tx.abort();return;}st.put(record,scope);};tx.oncomplete=()=>resolve();tx.onabort=()=>reject(Error("Vault changed in another tab or storage failed"));tx.onerror=()=>reject(tx.error);});}
 async function derive(pass,s){if(typeof pass!=="string"||pass.length<12||pass.length>1024)throw Error("Use at least 12 characters");var k=await crypto.subtle.importKey("raw",enc.encode(pass),"PBKDF2",false,["deriveKey"]);return crypto.subtle.deriveKey({name:"PBKDF2",hash:"SHA-256",salt:s,iterations:600000},k,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);}
 function schedule(){if(!key||failed)return;clearTimeout(timer);timer=setTimeout(()=>{flush();},350);}
 var store={
  getItem:function(k){return values.has(String(k))?values.get(String(k)):null;},
  setItem:function(k,v){values.set(String(k),String(v));generation++;schedule();},
  removeItem:function(k){if(values.delete(String(k))){generation++;schedule();}}
 };
 async function flush(){
  clearTimeout(timer);timer=null;
  if(!key)return true;if(failed)return false;
  if(running){await running;return saved===generation&&!failed?true:flush();}
  if(saved===generation)return true;
  var version=generation,expected=revision;
  running=(async function(){
   try{
    var plain=enc.encode(JSON.stringify(Array.from(values.entries())));if(plain.byteLength>MAX)throw Error("Encrypted workspace is full");
    var iv=crypto.getRandomValues(new Uint8Array(12));
    var cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:aad,tagLength:128},key,plain);
    await write({v:1,revision:expected+1,salt,iv,cipher},expected);
    revision=expected+1;saved=version;return true;
   }catch(_){failed=true;banner("Encrypted local save failed or another tab changed the vault. Keep this tab open and save important work to your cloud workspace. Nothing was saved as plaintext.");return false;}
  })();
  var result=await running;running=null;
  if(result&&saved!==generation)schedule();return result;
 }
 function temporary(){key=null;banner("Temporary private session: chats, notes and files stay in memory. They are lost on refresh or navigation unless you explicitly save a cloud copy.");}
 async function start(){
  try{db=await open();}catch(_){temporary();return;}
  var record;try{record=await read();}catch(_){temporary();return;}
  await new Promise(function(resolve){
   var box=document.createElement("dialog");box.className="login-card secure-storage-dialog";box.setAttribute("aria-labelledby","storageTitle");
   var title=document.createElement("h2");title.id="storageTitle";title.textContent=record?"Unlock your encrypted study workspace":"Protect your study workspace";
   var info=document.createElement("p");info.textContent=record?"Enter the separate local vault passphrase. It is never sent to the server.":"Choose a separate passphrase (12+ characters) to save chats, notes and extracted file text encrypted on this device. Lost passphrases cannot be recovered.";
   var pass=document.createElement("input");pass.type="password";pass.autocomplete=record?"current-password":"new-password";pass.minLength=12;pass.maxLength=1024;pass.setAttribute("aria-label","Local vault passphrase");
   var confirmPass=document.createElement("input");confirmPass.type="password";confirmPass.autocomplete="new-password";confirmPass.setAttribute("aria-label","Confirm local vault passphrase");confirmPass.placeholder="Confirm passphrase";confirmPass.hidden=!!record;
   var unlock=document.createElement("button");unlock.type="button";unlock.textContent=record?"Unlock encrypted workspace":"Create encrypted workspace";
   var skip=document.createElement("button");skip.type="button";skip.textContent="Use temporary session";
   var msg=document.createElement("p");msg.setAttribute("role","status");
   box.append(title,info,pass,confirmPass,unlock,skip,msg);document.body.append(box);
   function close(){pass.value="";confirmPass.value="";box.remove();resolve();}
   box.addEventListener("cancel",function(e){e.preventDefault();});
   skip.addEventListener("click",function(){temporary();close();});
   unlock.addEventListener("click",async function(){
    unlock.disabled=skip.disabled=true;msg.textContent="Unlocking…";
    try{
     if(!record&&pass.value!==confirmPass.value)throw Error("Passphrases do not match");
     if(record&&(record.v!==1||!Number.isInteger(record.revision)||record.revision<1||record.salt?.byteLength!==16||record.iv?.byteLength!==12||!record.cipher||record.cipher.byteLength>MAX+16))throw Error("Unsupported vault");
     var nextSalt=record?record.salt:crypto.getRandomValues(new Uint8Array(16)),nextKey=await derive(pass.value,nextSalt);
     if(record){var plaintext=await crypto.subtle.decrypt({name:"AES-GCM",iv:record.iv,additionalData:aad,tagLength:128},nextKey,record.cipher);var pairs=JSON.parse(dec.decode(plaintext));if(!Array.isArray(pairs)||pairs.some(p=>!Array.isArray(p)||p.length!==2||typeof p[0]!=="string"||typeof p[1]!=="string"))throw Error("Invalid vault");values=new Map(pairs);revision=record.revision;}
     salt=nextSalt;key=nextKey;
     if(!record){generation++;if(!await flush()){key=null;failed=false;throw Error("Could not create encrypted vault");}}
     banner("Encrypted local workspace unlocked. Lock it by closing this tab; avoid using shared or untrusted devices.");close();
    }catch(_){pass.value="";confirmPass.value="";msg.textContent="Could not unlock or create the vault. Check the passphrase and available storage.";}
    finally{unlock.disabled=skip.disabled=false;}
   });
   if(typeof box.showModal==="function")box.showModal();else box.setAttribute("open","");pass.focus();
  });
 }
 w.addEventListener("beforeunload",function(e){if(key&&generation!==saved){e.preventDefault();e.returnValue="";}});
 w.VerityStorage={hosted:true,store,start,flush,temporary:()=>!key};
})(window);

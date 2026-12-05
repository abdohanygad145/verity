/* Password-encrypted local vault. No key or password is persisted. */
(function(global){
 "use strict";
 var V={}, enc=new TextEncoder(), dec=new TextDecoder(), rounds=600000, context=enc.encode("Verity key vault v1");
 function b64(a){var s="";for(var i=0;i<a.length;i++)s+=String.fromCharCode(a[i]);return btoa(s);}
 function bytes(s,max){if(typeof s!=="string"||s.length>max||!/^[A-Za-z0-9+/]+={0,2}$/.test(s))throw Error("Invalid vault");return Uint8Array.from(atob(s),function(c){return c.charCodeAt(0);});}
 async function derive(password,salt,usage){
   if(typeof password!=="string"||password.length<12||password.length>1024)throw Error("Use a passphrase of at least 12 characters.");
   var material=await global.crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
   return global.crypto.subtle.deriveKey({name:"PBKDF2",salt:salt,iterations:rounds,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,[usage]);
 }
 V.encrypt=async function(data,password){
   var salt=global.crypto.getRandomValues(new Uint8Array(16)),iv=global.crypto.getRandomValues(new Uint8Array(12));
   var key=await derive(password,salt,"encrypt");
   var payload=enc.encode(JSON.stringify(data));if(payload.length>65536)throw Error("Vault too large");
   var ciphertext=await global.crypto.subtle.encrypt({name:"AES-GCM",iv:iv,additionalData:context,tagLength:128},key,payload);
   return JSON.stringify({v:1,kdf:"PBKDF2-SHA256",iterations:rounds,alg:"AES-256-GCM",salt:b64(salt),iv:b64(iv),data:b64(new Uint8Array(ciphertext))});
 };
 V.decrypt=async function(raw,password){
   if(typeof raw!=="string"||raw.length>100000)throw Error("Invalid vault");
   var x=JSON.parse(raw);if(x.v!==1||x.kdf!=="PBKDF2-SHA256"||x.iterations!==rounds||x.alg!=="AES-256-GCM")throw Error("Unsupported vault");
   var salt=bytes(x.salt,30),iv=bytes(x.iv,20),cipher=bytes(x.data,90000);
   if(salt.length!==16||iv.length!==12||cipher.length<16)throw Error("Invalid vault");
   var key=await derive(password,salt,"decrypt");
   return JSON.parse(dec.decode(await global.crypto.subtle.decrypt({name:"AES-GCM",iv:iv,additionalData:context,tagLength:128},key,cipher)));
 };
 global.VerityVault=V;
})(typeof window!=="undefined"?window:globalThis);

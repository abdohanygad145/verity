(function(root){
"use strict";
// Device memory is a coarse hint, unavailable on several mobile browsers.
// Never infer GPU capacity from installed RAM or user-agent alone.
function profile(device){
 const mobile=!!device.mobile,ram=Number(device.ram)||0;
 if(!device.gpu)return {supported:false,preferred:null,options:[]};
 const light="Qwen3-0.6B-q4f16_1-MLC",balanced="Qwen3-1.7B-q4f16_1-MLC",strong="Qwen3-4B-q4f16_1-MLC",large="Qwen3-8B-q4f16_1-MLC";
 if(mobile)return {supported:true,preferred:ram>=8?balanced:light,options:[light,balanced,...(ram>=8?[strong]:[])]};
 return {supported:true,preferred:ram>=8?strong:balanced,options:[light,balanced,strong,...(ram>=8?[large]:[])]};
}
root.VerityDevicePolicy={profile};
})(typeof window==="object"?window:globalThis);

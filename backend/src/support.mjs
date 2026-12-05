// Fixed recipient configured privately. Never send to a user-controlled destination.
export function validateTicket(b){
 if(!b||typeof b!=="object")return null;
 const out={};for(const [k,max] of [["name",80],["email",254],["subject",120],["message",4000]]){
  if(typeof b[k]!=="string")return null;const v=b[k].trim();if(!v||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)||(k!=="message"&&/[\r\n]/.test(v)))return null;out[k]=v;
 }
 if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(out.email))return null;
 return out;
}
export async function notifyOwner(env,id,ticket){
 if(env.FREE_PLAN_CONFIRMED!=="true"||env.FREE_SUPPORT_EMAIL_CONFIRMED!=="true"||!env.SUPPORT_EMAIL||!env.SUPPORT_FROM||!env.SUPPORT_MAIL?.send)return false;
 try{await env.SUPPORT_MAIL.send({to:env.SUPPORT_EMAIL,from:env.SUPPORT_FROM,subject:"Verity support: "+ticket.subject,text:"Ticket: "+id+"\nName: "+ticket.name+"\nReply email: "+ticket.email+"\n\n"+ticket.message});return true;}catch(_){return false;}
}
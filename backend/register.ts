// Credential enrollment and recovery only. No user passwords or service key in logs.
const BASE=Deno.env.get("SUPABASE_URL")!, SECRET=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ORIGIN="https://0xmob-net.github.io";
const common={"Content-Type":"application/json","apikey":SECRET,"Authorization":"Bearer "+SECRET};
const cors={"Access-Control-Allow-Origin":ORIGIN,"Access-Control-Allow-Headers":"apikey, authorization, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Cache-Control":"no-store"};
const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json"}});
const hash=async (s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("");
const recovery=()=>Array.from(crypto.getRandomValues(new Uint8Array(24))).map(x=>x.toString(16).padStart(2,"0")).join("");
const alias=(u:string)=>u+"@login.comptaguinee.invalid";
async function request(path:string,method="GET",body?:unknown,prefer?:string){const r=await fetch(BASE+path,{method,headers:{...common,...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body)});const a=await r.text();let data:unknown=null;try{data=a?JSON.parse(a):null}catch{};return {ok:r.ok,status:r.status,data}}
async function limit(bucket:string,n:number,seconds:number){const r=await request("/rest/v1/rpc/cg_take_limit","POST",{p_bucket:bucket,p_limit:n,p_seconds:seconds});return r.ok&&r.data===true}
Deno.serve(async(req)=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply(405,{error:"Méthode refusée."});
 if(req.headers.get("origin")&&req.headers.get("origin")!==ORIGIN)return reply(403,{error:"Origine refusée."});
 try{
  if(!BASE||!SECRET)return reply(503,{error:"Service temporairement indisponible."});
  if(Number(req.headers.get("content-length")||0)>4096)return reply(413,{error:"Requête trop grande."});
  const raw=await req.text();if(raw.length>4096)return reply(413,{error:"Requête trop grande."});
  const data=JSON.parse(raw),username=String(data.username||"").toLowerCase().trim(),password=String(data.password||""),intent=data.intent;
  if(!/^[a-z0-9_]{5,24}$/.test(username)||password.length<12||password.length>72||!/[0-9]/.test(password)||!/[a-zA-Z]/.test(password))return reply(400,{error:"Identifiant 5–24 caractères, mot de passe de 12 caractères minimum avec lettres et chiffres."});
  const ip=(req.headers.get("cf-connecting-ip")||req.headers.get("x-forwarded-for")?.split(",")[0]||"unknown").trim().slice(0,100);
  const ipHash=await hash(SECRET+":"+ip);
  if(!["signup","recover"].includes(intent))return reply(400,{error:"Action inconnue."});
  // Atomic per IP, per username and global quotas; no IP stored in clear.
  if(!(await limit(intent+":ip:"+ipHash,8,3600))||!(await limit(intent+":user:"+username,5,3600))||!(await limit(intent+":global",150,86400)))return reply(429,{error:"Limite temporaire atteinte. Réessayez plus tard."});
  if(intent==="signup"){
    const created=await request("/auth/v1/admin/users","POST",{email:alias(username),password,email_confirm:true,app_metadata:{cg_login:"username"}});
    if(!created.ok)return reply(400,{error:"Impossible de créer ce compte. Choisissez un autre identifiant."});
    const user=created.data as {id?:string;user?:{id?:string}},id=user?.id||user?.user?.id;
    if(!id)return reply(503,{error:"Inscription temporairement indisponible."});
    const code=recovery();
    const saved=await request("/rest/v1/cg_credentials","POST",{username,user_id:id,recovery_hash:await hash(code)},"return=minimal");
    if(!saved.ok){await request("/auth/v1/admin/users/"+encodeURIComponent(id),"DELETE");return reply(503,{error:"Inscription indisponible. Réessayez plus tard."})}
    return reply(201,{ok:true,recovery_code:code});
  }
  const supplied=String(data.recovery_code||"").trim().toLowerCase().replace(/\s|-/g,"");
  if(!/^[a-f0-9]{48}$/.test(supplied))return reply(400,{error:"Identifiant ou code de secours incorrect."});
  const oldHash=await hash(supplied),code=recovery(),newHash=await hash(code);
  const locked=await request("/rest/v1/cg_credentials?username=eq."+encodeURIComponent(username)+"&recovery_hash=eq."+oldHash,"PATCH",{recovery_hash:newHash},"return=representation");
  const rows=locked.data as {user_id:string}[];if(!locked.ok||!Array.isArray(rows)||rows.length!==1)return reply(400,{error:"Identifiant ou code de secours incorrect."});
  const id=rows[0].user_id;
  const changed=await request("/auth/v1/admin/users/"+encodeURIComponent(id),"PUT",{password});
  if(!changed.ok){await request("/rest/v1/cg_credentials?username=eq."+encodeURIComponent(username)+"&recovery_hash=eq."+newHash,"PATCH",{recovery_hash:oldHash},"return=minimal");return reply(503,{error:"Récupération temporairement indisponible."})}
  return reply(200,{ok:true,recovery_code:code});
 }catch{return reply(400,{error:"Requête invalide ou service indisponible."})}
});

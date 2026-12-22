"use strict";
/*
 * Offline-first private workspace synchronization.
 * Storage: existing RLS-protected cg_backups, one row/account.
 * Every remote write uses expected revision (compare-and-swap).
 * No implicit merger for concurrent accounting changes; both copies are retained.
 */
const SYNC_LIMIT=1900000;
const SYNC_META_SUFFIX=".sync.meta.v1";
let syncState={kind:"local",text:"Sur cet appareil"};
let syncConflict=null,syncTimer=null,syncInFlight=null,syncAgain=false,syncEpoch=0;
const syncClone=value=>JSON.parse(JSON.stringify(value));

function canonicalJSON(value) {
  if(value===null||typeof value!=="object")return JSON.stringify(value);
  if(Array.isArray(value))return "["+value.map(canonicalJSON).join(",")+"]";
  return "{"+Object.keys(value).sort().filter(key=>value[key]!==undefined)
    .map(key=>JSON.stringify(key)+":"+canonicalJSON(value[key])).join(",")+"}";
}
async function snapshotHash(value) {
  const bytes=new TextEncoder().encode(canonicalJSON(value));
  const digest=await crypto.subtle.digest("SHA-256",bytes);
  return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,"0")).join("");
}
function syncMeta(key=KEY){
  try{
    const m=JSON.parse(localStorage.getItem(key+SYNC_META_SUFFIX)||"null");
    return m&&Number.isSafeInteger(m.version)&&m.version>=1&&/^[0-9a-f]{64}$/.test(m.hash)?m:null;
  }catch{return null}
}
function setSyncMeta(key,version,hash,updated){
  localStorage.setItem(key+SYNC_META_SUFFIX,JSON.stringify({version,hash,updated}));
}
// Pure decision table; a device without a known base may adopt the cloud only
// when it is genuinely empty. Two divergent snapshots never overwrite each other.
function snapshotDecision(localHash,remoteHash,baseHash,localEmpty,remoteExists){
  if(!remoteExists)return baseHash&&!localEmpty?"conflict":localEmpty?"empty":"push";
  if(localHash===remoteHash)return "same";
  if(baseHash&&localHash===baseHash)return "pull";
  if(baseHash&&remoteHash===baseHash)return "push";
  if(!baseHash&&localEmpty)return "pull";
  return "conflict";
}
function syncSet(kind,text){
  syncState={kind,text};
  for(const el of document.querySelectorAll("[data-sync-status]")){
    el.className="sync-status "+kind;
    el.textContent=text;
  }
  for(const el of document.querySelectorAll("[data-sync-conflict]"))el.hidden=kind!=="conflict";
}
function syncStatusMarkup(){
  return '<span class="sync-status '+esc(syncState.kind)+'" data-sync-status role="status">'+esc(syncState.text)+'</span>';
}
function syncPanel(){
  if(!loginId())return "";
  return '<section class="panel sync-panel"><div class="sync-panel-head"><div><h2>Synchronisation privée</h2>'+syncStatusMarkup()+'</div><button type="button" class="btn small" data-action="syncNow">'+ic("swap")+' Synchroniser</button></div><p class="sub">Vos opérations sont conservées sur ce téléphone puis synchronisées dès le retour d’Internet. Elles ne sont jamais publiées sur le marché.</p><button type="button" data-sync-conflict '+(syncState.kind==="conflict"?"":"hidden")+' class="btn primary" data-action="syncConflict">Examiner les deux versions</button></section>';
}
function syncAccountChanged(){
  syncEpoch++;
  syncConflict=null;
  clearTimeout(syncTimer);
  syncSet(loginId()?(navigator.onLine?"pending":"offline"):"local",loginId()?(navigator.onLine?"Synchronisation en attente":"Hors connexion · données locales"):"Sur cet appareil");
  if(loginId())scheduleSync(300);
}
function scheduleSync(delay=1200){
  if(!loginId())return;
  clearTimeout(syncTimer);
  if(!navigator.onLine){
    syncSet("offline","Hors connexion · données locales");
    return;
  }
  if(syncInFlight){syncAgain=true;return}
  syncTimer=setTimeout(()=>runSync(),delay);
}
const syncLocalSave=save;
save=function(){
  const ok=syncLocalSave();
  if(ok&&loginId()&&KEY!==LEGACY_KEY){
    if(syncState.kind!=="conflict")syncSet(navigator.onLine?"pending":"offline",navigator.onLine?"Modifications à synchroniser":"Hors connexion · modifications conservées");
    scheduleSync();
  }
  return ok;
};
function sameWorkspace(ctx){
  return loginId()===ctx.owner&&KEY===ctx.key&&syncEpoch===ctx.epoch;
}
function assertWorkspace(ctx){if(!sameWorkspace(ctx))throw Error("Compte changé.")}
function syncBlank(value){return canonicalJSON(value)===canonicalJSON(blank())}
async function getSyncHead(ctx){
  const rows=await rest("cg_backups",{select:"version,updated_at",owner_id:"eq."+ctx.owner,limit:"1"},{token:ctx.token});
  assertWorkspace(ctx);
  return rows?.[0]||null;
}
async function getSyncVersion(ctx,head){
  const rows=await rest("cg_backups",{select:"version,updated_at,payload",owner_id:"eq."+ctx.owner,version:"eq."+head.version,limit:"1"},{token:ctx.token});
  assertWorkspace(ctx);
  if(!rows?.length){syncAgain=true;throw Error("Une autre modification vient d’arriver.")}
  return rows[0];
}
function markSynced(ctx,head,hash){
  assertWorkspace(ctx);
  setSyncMeta(ctx.key,Number(head.version),hash,head.updated_at||new Date().toISOString());
  syncConflict=null;
  syncSet("synced","Synchronisé · "+new Date().toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"}));
}
async function uploadSnapshot(ctx,snapshot,hash,head){
  assertWorkspace(ctx);
  validateImport(snapshot);
  if(snapshot.demo)throw Error("Les données fictives ne sont pas synchronisées.");
  if(new TextEncoder().encode(JSON.stringify(snapshot)).length>SYNC_LIMIT)throw Error("Espace trop volumineux. Exportez une sauvegarde JSON.");
  const version=head?Number(head.version)+1:1;
  if(!Number.isSafeInteger(version))throw Error("Révision invalide.");
  const body={owner_id:ctx.owner,payload:snapshot,version,updated_at:new Date().toISOString()};
  const rows=await rest("cg_backups",{...(head?{owner_id:"eq."+ctx.owner,version:"eq."+head.version}:{}),select:"version,updated_at"},{token:ctx.token,method:head?"PATCH":"POST",body,headers:{Prefer:"return=representation"}});
  assertWorkspace(ctx);
  if(!rows?.length){syncAgain=true;throw Error("Une modification simultanée a été détectée.")}
  markSynced(ctx,rows[0],hash);
}
async function installSnapshot(ctx,snapshot,hash,head,expectedLocalHash){
  assertWorkspace(ctx);
  if(await snapshotHash(db)!==expectedLocalHash){syncAgain=true;return false}
  assertWorkspace(ctx);
  if((page!=="market"&&page!=="marketAccount")&&$("#modal")?.innerHTML){
    syncSet("pending","Mise à jour disponible après cette opération");
    return false;
  }
  const value=validateImport(syncClone(snapshot));
  if(value.demo)throw Error("La copie distante contient une démonstration.");
  // Save before changing the live ledger. A quota error must not discard local data.
  if(localStorage.getItem(ctx.key)!==loadedLocalRaw){syncAgain=true;return false}
  const raw=JSON.stringify(value);localStorage.setItem(ctx.key,raw);loadedLocalRaw=raw;
  db=value;invCache=null;storageOK=true;
  if(head)markSynced(ctx,head,hash);
  else{
    localStorage.removeItem(ctx.key+SYNC_META_SUFFIX);
    syncConflict=null;syncSet("synced","À jour");
  }
  if(page!=="market"&&!$("#modal")?.innerHTML)render();
  return true;
}
async function runSync({manual=false}={}){
  if(!loginId()||KEY===LEGACY_KEY){syncSet("local","Sur cet appareil");return false}
  if(!navigator.onLine){syncSet("offline","Hors connexion · données locales");return false}
  if(syncInFlight){syncAgain=true;return syncInFlight}
  if(syncConflict&&$("#modal")?.innerHTML&&!manual)return false;
  clearTimeout(syncTimer);
  const ctx={owner:loginId(),key:KEY,epoch:syncEpoch};
  const task=(async()=>{
    try{
      if(localStorage.getItem(ctx.key)!==loadedLocalRaw){if($("#modal")?.innerHTML)throw Error("Autre onglet modifié. Fermez le formulaire pour recharger.");db=readWorkspace(ctx.key);invCache=null;if(page!=="market")render()}
      if(!storageOK)throw Error("Stockage local indisponible.");
      if(db.demo){syncSet("local","Mode démo · pas de synchronisation");return false}
      syncSet("syncing","Synchronisation…");
      ctx.token=await cgToken();assertWorkspace(ctx);
      const local=syncClone(db),localHash=await snapshotHash(local),meta=syncMeta(ctx.key);
      assertWorkspace(ctx);
      const head=await getSyncHead(ctx);
      let remote=null,remoteHash=null;
      if(head&&meta&&Number(head.version)===meta.version)remoteHash=meta.hash;
      else if(head){remote=await getSyncVersion(ctx,head);remoteHash=await snapshotHash(remote.payload)}
      assertWorkspace(ctx);
      const decision=snapshotDecision(localHash,remoteHash,meta?.hash,syncBlank(local),Boolean(head));
      if(decision==="empty"){syncConflict=null;syncSet("synced","À jour");return true}
      if(decision==="same"){markSynced(ctx,head,localHash);return true}
      if(decision==="push"){await uploadSnapshot(ctx,local,localHash,head);return true}
      if(decision==="pull"){
        remote=remote||await getSyncVersion(ctx,head);
        return await installSnapshot(ctx,remote.payload,remoteHash,head,localHash);
      }
      // Never resolve an ambiguous migration or a concurrent change silently.
      remote=remote||(head?await getSyncVersion(ctx,head):{payload:blank()});
      syncConflict={owner:ctx.owner,key:ctx.key,head,localHash,remoteHash:await snapshotHash(remote.payload),remote:syncClone(remote.payload)};
      syncSet("conflict","Deux versions · vérification nécessaire");
      return false;
    }catch(error){
      if(sameWorkspace(ctx)){
        if(error.status===409)syncAgain=true;
        syncSet(navigator.onLine?"error":"offline",navigator.onLine?(error.message||"Synchronisation à réessayer"):"Hors connexion · données locales");
        if(manual)toast(error.message||"Synchronisation à réessayer.",true);
      }
      return false;
    }
  })();
  syncInFlight=task;
  try{return await task}finally{
    syncInFlight=null;
    if(syncAgain){syncAgain=false;scheduleSync(500)}
  }
}
function syncConflictModal(){
  const c=syncConflict;
  if(!c||c.owner!==loginId()||c.key!==KEY){scheduleSync(0);return}
  const summary=value=>esc(value.shop||"Mon commerce")+" · "+num(value.products?.length||0)+" articles · "+num(value.records?.length||0)+" opérations";
  modal("Deux versions de votre gestion",'<div class="notice warn">Des changements existent sur deux appareils ou dans une ancienne sauvegarde. Aucun écrasement automatique.</div><div class="sync-choice"><b>Sur ce téléphone</b><p>'+summary(db)+'</p>'+btn("Exporter cette copie","syncExport:local","small","download")+'</div><div class="sync-choice"><b>En ligne</b><p>'+summary(c.remote)+'</p>'+btn("Exporter cette copie","syncExport:cloud","small","download")+'</div><p class="sub">La version écartée sera conservée sur cet appareil dans une copie de sécurité. Vérifiez vos données avant de choisir.</p><div class="inline-actions">'+btn("Garder ce téléphone","syncResolve:local","primary")+btn("Garder la version en ligne","syncResolve:cloud")+'</div>');
}
async function resolveSync(choice){
  if(!["local","cloud"].includes(choice)||syncInFlight)return;
  const c=syncConflict;
  if(!c||c.owner!==loginId()||c.key!==KEY||!navigator.onLine)return;
  if(!confirm("Conserver "+(choice==="local"?"la version de ce téléphone":"la version en ligne")+" ? Une copie de sécurité des deux versions sera conservée sur ce téléphone."))return;
  const ctx={owner:loginId(),key:KEY,epoch:syncEpoch};
  const task=(async()=>{
    try{
      const local=syncClone(db),localHash=await snapshotHash(local);
      if(localHash!==c.localHash)throw Error("Les données locales ont changé. Vérifiez à nouveau les deux versions.");
      ctx.token=await cgToken();assertWorkspace(ctx);
      const head=await getSyncHead(ctx);
      if(String(head?.version)!==String(c.head?.version))throw Error("La copie en ligne a changé. Vérifiez à nouveau.");
      if(localStorage.getItem(ctx.key)!==loadedLocalRaw)throw Error("Autre onglet modifié. Fermez ce formulaire et réessayez.");
      localStorage.setItem(ctx.key+".sync.archive."+Date.now(),JSON.stringify({local,cloud:c.remote}));
      closeModal();
      if(choice==="local")await uploadSnapshot(ctx,local,localHash,head);
      else await installSnapshot(ctx,c.remote,c.remoteHash,head,localHash);
      return true;
    }catch(e){if(sameWorkspace(ctx)){toast(e.message,true);syncSet("conflict","Deux versions · vérification nécessaire")}return false}
  })();
  syncInFlight=task;
  try{return await task}finally{syncInFlight=null;syncAgain=false;scheduleSync(500)}
}
function exportSyncCopy(choice){
  if(!syncConflict||syncConflict.owner!==loginId())return;
  const value=choice==="cloud"?syncConflict.remote:db;
  download("madina-"+choice+"-"+today()+".json",JSON.stringify(value,null,2),"application/json");
}
function syncArchivesModal(){
  const prefix=KEY+".sync.archive.";
  const keys=[];
  for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(prefix))keys.push(k)}
  keys.sort().reverse();
  if(!keys.length){toast("Aucune copie de conflit sur cet appareil.");return}
  modal("Copies de sécurité",keys.map(key=>'<div class="sync-choice"><b>'+esc(new Date(Number(key.slice(prefix.length))).toLocaleString("fr-FR"))+'</b><div class="inline-actions">'+btn("Téléphone","syncArchive:"+key.slice(prefix.length)+":local","small","download")+btn("En ligne","syncArchive:"+key.slice(prefix.length)+":cloud","small","download")+'</div></div>').join(""));
}
function syncArchiveExport(timestamp,choice){
  if(!/^\d{10,16}$/.test(timestamp)||!["local","cloud"].includes(choice))return;
  try{
    const data=JSON.parse(localStorage.getItem(KEY+".sync.archive."+timestamp));
    if(data?.[choice])download("madina-"+choice+"-"+timestamp+".json",JSON.stringify(data[choice],null,2),"application/json");
  }catch{toast("Copie indisponible.",true)}
}
function syncStart(){
  syncAccountChanged();
  window.addEventListener("online",()=>scheduleSync(0));
  window.addEventListener("offline",()=>{if(loginId())syncSet("offline","Hors connexion · données locales")});
  window.addEventListener("focus",()=>scheduleSync(0));
  document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible")scheduleSync(0)});
  window.addEventListener("storage",e=>{if(e.key===KEY||e.key===KEY+SYNC_META_SUFFIX)scheduleSync(500)});
  setInterval(()=>{if(document.visibilityState!=="hidden")scheduleSync(0)},60000);
}

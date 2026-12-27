"use strict";
// Madina V9: no payment secrets, administration is enforced by database policies.
const V9_CACHE="cg.market.public.v9", V9_MODE="cg.market.dataSaver.v9";
let dataSaver=false;try{dataSaver=localStorage.getItem(V9_MODE)==="1"}catch{}
let offlineMarket=false, verificationMap=new Set(), marketAdmin=false, v9AccountOwner="", myChecks=[];
const verificationKey=r=>String(r.owner_id||"")+":"+String(r.public_phone||"");
const verified=r=>verificationMap.has(verificationKey(r));
function verifiedBadge(r){return verified(r)?'<span class="verified-badge" title="Contact contrôlé manuellement par Madina Marché">'+ic("check")+' Contact vérifié</span>':""}
const publicCacheTTL=24*60*60*1000;
function readPublicCache(){
 try{
  const c=JSON.parse(localStorage.getItem(V9_CACHE)||"null"), now=Date.now();
  if(!c||!Number.isFinite(c.saved))return {rows:[],shops:[],saved:0};
  const valid=(r)=>Number.isFinite(r.cachedAt??c.saved)&&now-(r.cachedAt??c.saved)<publicCacheTTL;
  return {saved:c.saved,rows:(c.rows||[]).filter(r=>r.status==="published"&&!r.hidden&&valid(r)),shops:(c.shops||[]).filter(r=>r.visible===true&&valid(r))};
 }catch{return {rows:[],shops:[],saved:0}}
}
function invalidatePublicListing(id){try{const cache=readPublicCache();localStorage.setItem(V9_CACHE,JSON.stringify({...cache,rows:cache.rows.filter(r=>r.id!==id)}))}catch{}}
function writePublicCache(rows,shops){try{const old=readPublicCache();const now=Date.now(),merge=(fresh,prior)=>[...new Map([...prior.map(x=>({...x,cachedAt:x.cachedAt??old.saved})),...fresh.map(x=>({...x,cachedAt:now}))].map(x=>[x.id,x])).values()].sort((a,b)=>b.cachedAt-a.cachedAt).slice(0,100);localStorage.setItem(V9_CACHE,JSON.stringify({saved:now,rows:merge(rows.filter(r=>r.status==="published"&&!r.hidden),old.rows),shops:merge(shops.filter(r=>r.visible===true),old.shops)}))}catch{}}
function offlineFilter(row,shop=false){const query=norm(marketQ.trim());return (!marketCity||row.city===marketCity)&&(!query||norm((shop?row.name:row.title)+" "+(row.description||"")+" "+(row.district||"")+" "+(row.city||"")+" "+(row.category||"")+" "+(row.seller_name||"")).includes(query))&&(shop||((marketTab!=="livreurs"||row.delivery_option==="courier_service")&&(!marketCat||row.category===marketCat)&&(!marketKind||row.kind===marketKind)&&(!marketCondition||row.condition===marketCondition)&&(marketMin===""||Number(row.price)>=Number(marketMin))&&(marketMax===""||Number(row.price)<=Number(marketMax))&&(marketTab!=="favoris"||marketFav.includes(row.id))))}
function loadCachedMarket(){const cache=readPublicCache();offlineMarket=true;marketRows=(cache.rows||[]).filter(r=>offlineFilter(r));marketShops=(cache.shops||[]).filter(r=>offlineFilter(r,true));if(marketSort==="cheap")marketRows.sort((a,b)=>a.price-b.price);if(marketSort==="expensive")marketRows.sort((a,b)=>b.price-a.price);marketError="";marketMore=false;marketBusy=false;refreshMarketView()}
async function refreshVerification(rows){const ids=[...new Set(rows.map(r=>r.owner_id).filter(x=>UUID_RE.test(x)))];if(!ids.length||!navigator.onLine)return;try{const result=await rest("cg_seller_checks",{select:"owner_id,public_phone",status:"eq.approved",owner_id:"in.("+ids.join(",")+")",limit:"250"});for(const id of ids)for(const k of [...verificationMap])if(k.startsWith(id+":"))verificationMap.delete(k);for(const r of result||[])verificationMap.add(verificationKey(r))}catch{}}
const v9LoadMarket=loadMarket;
loadMarket=async function(more=false){if(marketSample)return v9LoadMarket(more);if(!navigator.onLine){marketEpoch++;loadCachedMarket();return}if(more&&marketBusy)return;offlineMarket=false;const epoch=marketEpoch+1;await v9LoadMarket(more);if(epoch!==marketEpoch||marketSample||marketBusy)return;if(marketError){loadCachedMarket();return}writePublicCache(marketRows,marketShops);await refreshVerification([...marketRows,...marketShops]);if(epoch===marketEpoch&&!marketSample)refreshMarketView()};
const v9Results=marketResults;
marketResults=function(rows){return (offlineMarket&&!marketSample?'<div class="notice warn">Hors connexion ou réseau faible : annonces enregistrées, non actualisées. Les prix et la disponibilité sont à confirmer. '+btn("Réessayer","marketReload","small")+'</div>':"")+v9Results(rows)};
const v9Tile=listingTile;
listingTile=function(r){let html=v9Tile(r);if(dataSaver)html=html.replace(/<img\b[^>]*class="market-cover-image"[^>]*>/,'<span class="market-placeholder">'+ic("box")+'</span>');const badge=verifiedBadge(r);return badge?html.replace('</article>',badge+'</article>'):html};
const v9ShopTile=shopTile;
shopTile=function(s){const html=v9ShopTile(s);return verified(s)?html.replace('</small>','</small>'+verifiedBadge(s)):html};
const v9MarketBody=marketBody;
marketBody=function(){
  const html=v9MarketBody(),dataButton='<button type="button" class="data-saving" data-action="v9Data" aria-pressed="'+dataSaver+'">'+ic("phone")+' Économie de données '+(dataSaver?'activée':'')+'</button>';
  return html.includes('<h2>Catégories</h2>')?html.replace('<h2>Catégories</h2>','<h2>Catégories</h2>'+dataButton):html.replace('<div class="market-results-head">','<div class="market-utility">'+dataButton+'</div><div class="market-results-head">');
};
const v9Detail=listingDetail;
listingDetail=async function(id,sample=false){await v9Detail(id,sample);const listing=lookupListing(id);const target=$(".listing-detail");if(!target||target.dataset.listingId!==id||!listing||sample)return;target.closest(".modal")?.classList.add("product-page");if(navigator.onLine&&!offlineMarket)await refreshVerification([listing]);if(!target.isConnected)return;if(verified(listing)){const block=target.querySelector(".seller-block small");if(block)block.innerHTML=verifiedBadge(listing)}if(offlineMarket||!navigator.onLine){target.insertAdjacentHTML("afterbegin",'<div class="notice warn">Annonce enregistrée hors connexion. Vérifiez la disponibilité au retour du réseau.</div>');return}if(listing.kind==="vente"&&listing.category!=="Immobilier"&&Number(listing.price)>0&&listing.owner_id!==loginId())target.querySelector(".contact-grid")?.insertAdjacentHTML("beforebegin",'<div class="v9-order-cta">'+btn("Commander","v9Order:"+id,"primary","cart")+'<small>Paiement à la remise. Frais de livraison à convenir avec le vendeur.</small></div>');if(listing.owner_id)target.insertAdjacentHTML("beforeend",'<div class="inline-actions">'+btn("Avis du vendeur","v9Reviews:"+listing.owner_id,"small","star")+'</div>')};
const v9LoadOwn=loadOwn;
loadOwn=async function(draw=true){await v9LoadOwn(false);const owner=loginId();if(!owner){myChecks=[];marketAdmin=false;v9AccountOwner="";if(draw&&page==="marketAccount")render();return}if(v9AccountOwner!==owner){myChecks=[];marketAdmin=false;v9AccountOwner=owner}if(navigator.onLine){try{const [checks,admin]=await Promise.all([rest("cg_seller_checks",{select:"id,owner_id,public_phone,status,created_at",owner_id:"eq."+owner,order:"created_at.desc",limit:"10"},{auth:true}),rest("cg_market_admins",{select:"user_id",user_id:"eq."+owner},{auth:true})]);if(loginId()===owner){myChecks=checks||[];marketAdmin=!!admin?.length;for(const c of myChecks.filter(x=>x.status==="approved"))verificationMap.add(verificationKey(c))}}catch{}}if(draw&&page==="marketAccount")render()};
function clearMarketPlusAccount(){
  myChecks=[];marketAdmin=false;v9AccountOwner="";orderRows=[];orderRequests.clear();orderQuerySeq++;orderFilter="all";adminReports=[];adminChecks=[];
  clearTimeout(v9DraftTimer);v9DraftActive=false;v9DraftStock=null;v9DraftEdit=null;
}
function v9DraftKey(){return "cg.market.draft.v9:"+(loginId()||"guest")}
function v9Draft(){try{return JSON.parse(localStorage.getItem(v9DraftKey())||"null")}catch{return null}}
function saveV9Draft(data){try{localStorage.setItem(v9DraftKey(),JSON.stringify(data));return true}catch{toast("Brouillon non enregistré : espace de stockage insuffisant.",true);return false}}
function clearV9Draft(){try{localStorage.removeItem(v9DraftKey())}catch{}}
let v9DraftActive=false, v9DraftEdit=null,v9DraftStock=null;
const v9PublishForm=publishForm;
const galleryForms=new WeakMap();
const MAX_PHOTOS=8;
const photoLimit=()=>galleryAvailable===true?MAX_PHOTOS:1;
const photoPayload=(paths,enabled)=>enabled?{image_path:paths[0]||null,image_paths:paths}:{image_path:paths[0]||null};
function listingPhotos(r){
 const paths=Array.isArray(r?.image_paths)&&r.image_paths.length?r.image_paths:[r?.image_path];
 return [...new Set(paths.filter(p=>photoUrl(p)))].slice(0,MAX_PHOTOS);
}
function draftPhotos(d){
 if(Array.isArray(d?.photos))return d.photos.filter(p=>UUID_RE.test(p?.id||"")&&typeof p.data==="string").slice(0,MAX_PHOTOS);
 return d?.photo?[{id:d.id&&UUID_RE.test(d.id)?d.id:uid(),data:d.photo}]:[];
}
function draftPayload(form){const fd=new FormData(form);const names=["title","description","category","kind","delivery_option","condition","price","price_unit","city","district","seller_name","public_phone"];const payload={};for(const n of names)payload[n]=String(fd.get(n)||"");payload.fromStock=fd.get("shop")==="on";return payload}
function currentGallery(state){return !!(state?.owner&&state.owner===loginId()&&state.form.isConnected&&state.form===$("#modalForm"))}
function gallerySave(state){
 if(!currentGallery(state)||state.edit||state.busy)return false;
 const d=v9Draft()||{};
 if(d.queued)return false;
 const {photo,...previous}=d;
 return saveV9Draft({...previous,payload:draftPayload(state.form),stockId:v9DraftStock,photos:state.entries,queued:false});
}
function renderGalleryEditor(state){
 if(!currentGallery(state))return;
 const root=state.form.querySelector(".gallery-editor"),grid=root.querySelector(".gallery-preview");
 const input=root.querySelector("#marketPhoto"),camera=root.querySelector("#marketCamera");input.disabled=state.busy||state.submitting||state.entries.length>=photoLimit();if(camera)camera.disabled=input.disabled;root.querySelectorAll(".gallery-upload").forEach(l=>l.classList.toggle("disabled",input.disabled));
 root.querySelector(".gallery-count").textContent=state.entries.length+" / "+photoLimit()+" photos";
 root.querySelector(".gallery-hint").textContent=state.busy?"Préparation des photos…":photoLimit()===1?"Une photo par annonce pour le moment.":"La première photo sera la couverture.";
 grid.innerHTML=state.entries.map((p,i)=>'<div class="gallery-preview-tile"><img alt="Photo '+(i+1)+'" src="'+esc(p.path?photoUrl(p.path):p.data)+'">'+(i===0?'<span class="gallery-cover-label">Couverture</span>':"")+'<div class="gallery-controls">'+(i>0?'<button type="button" data-gallery-cover="'+i+'" aria-label="Mettre la photo '+(i+1)+' en couverture" '+(state.busy||state.submitting?"disabled":"")+'>★</button>':"")+'<button type="button" data-gallery-remove="'+i+'" aria-label="Retirer la photo '+(i+1)+'" '+(state.busy||state.submitting?"disabled":"")+'>×</button></div></div>').join("");
 const submit=state.form.querySelector('button[type="submit"]');if(submit&&!state.submitting)submit.disabled=state.busy;
}
publishForm=function(prefill={},edit=null){
 if(!loginId()){marketPending=()=>publishForm(prefill,edit);authForm("signup");return}
 if(!edit&&(!sellerProfile().name||!sellerProfile().phone)){listingContactForm(()=>publishForm(prefill,edit));return}
 if(v9Sending){toast("Publication en cours. Patientez un instant.",true);return}
 if(!edit&&v9Draft()?.queued){toast("Une publication attend déjà son envoi. Reprenez-la depuis votre compte.",true);return}
 v9DraftActive=!edit;v9DraftEdit=edit;v9DraftStock=prefill.stockId||null;
 const hasPrefill=Object.keys(prefill).length>0;
 if(!edit&&hasPrefill&&v9Draft()){if(!confirm("Remplacer le brouillon actuel par une nouvelle annonce ?"))return;clearV9Draft()}
 const draft=!edit&&!hasPrefill?v9Draft():null,data=draft?.payload||prefill;
 v9PublishForm({...data,fromStock:data.fromStock??Boolean(draft?.stockId||ownShop?.visible)},edit);
 const form=$("#modalForm"),input=form?.querySelector("#marketPhoto");if(!input)return;
 if(draft?.stockId)v9DraftStock=draft.stockId;
 const state={owner:loginId(),form,edit,entries:edit?listingPhotos(edit).map(path=>({path})):draftPhotos(draft),busy:false,submitting:false};
 galleryForms.set(form,state);
 input.parentElement.outerHTML='<div class="field full gallery-editor"><div class="gallery-editor-head"><label for="marketPhoto">Photos de l’annonce</label><span class="gallery-count"></span></div><div class="gallery-preview"></div><div class="gallery-actions"><label class="gallery-upload" for="marketCamera">'+ic("camera")+' Prendre une photo</label><label class="gallery-upload" for="marketPhoto">'+ic("plus")+' Galerie</label></div><input class="gallery-file-input" id="marketCamera" name="camera" type="file" accept="image/*" capture="environment"><input class="gallery-file-input" id="marketPhoto" name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple><small class="gallery-hint"></small><small>Les photos seront compressées et publiques. Ne joignez aucun document privé.</small></div>';
 if(!edit)form.querySelector(".form-body")?.insertAdjacentHTML("afterbegin",'<div class="v9-draft-line"><span>Brouillon enregistré automatiquement.</span>'+btn("Nouveau brouillon","v9DraftClear","small")+'</div>');
 form.addEventListener("click",e=>{
  const button=e.target.closest("[data-gallery-cover],[data-gallery-remove]");
  if(!button||!currentGallery(state)||state.busy||state.submitting)return;
  const i=Number(button.dataset.galleryCover??button.dataset.galleryRemove);if(!state.entries[i])return;
  const [entry]=state.entries.splice(i,1);if(button.hasAttribute("data-gallery-cover"))state.entries.unshift(entry);
  renderGalleryEditor(state);gallerySave(state);
 });
 const addFiles=async e=>{
  if(!currentGallery(state)||state.busy||state.submitting)return;
  const files=Array.from(e.target.files||[]);e.target.value="";
  if(files.length>photoLimit()-state.entries.length){formError("Vous pouvez ajouter "+photoLimit()+" photo"+(photoLimit()>1?"s":"")+". Sélectionnez moins de fichiers.");return}
  state.busy=true;renderGalleryEditor(state);formError("");
  try{
   for(const file of files){try{const data=await dataFromFile(file);if(!currentGallery(state))return;if(data)state.entries.push({id:uid(),data})}catch(err){if(!currentGallery(state))return;formError(err.message)}}
  }finally{state.busy=false;if(currentGallery(state)){renderGalleryEditor(state);gallerySave(state)}}
 };
 form.querySelector("#marketPhoto").addEventListener("change",addFiles);
 form.querySelector("#marketCamera").addEventListener("change",addFiles);
 form.querySelector("#f_delivery_option")?.addEventListener("change",e=>{if(e.target.value==="courier_service"){form.querySelector("#f_category").value="Services";form.querySelector("#f_kind").value="service";form.querySelector("#f_condition").value="non_applicable";form.querySelector(".publish-options").open=true}});
 renderGalleryEditor(state);
 if(navigator.onLine&&galleryAvailable===null)ensureGallery().then(()=>{if(currentGallery(state))renderGalleryEditor(state)});
};
let v9DraftTimer;
document.addEventListener("input",e=>{
 const form=e.target.closest?.("#modalForm"),state=galleryForms.get(form);
 if(!state||state.edit||state.submitting||["marketPhoto","marketCamera"].includes(e.target.id))return;
 clearTimeout(v9DraftTimer);
 v9DraftTimer=setTimeout(()=>gallerySave(state),250);
});
async function dataFromFile(file){const blob=await compressPhoto(file);if(!blob)return null;return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})}
function blobFromData(data){if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data||""))return null;const bytes=Uint8Array.from(atob(data.split(",")[1]),c=>c.charCodeAt(0));return new Blob([bytes],{type:"image/jpeg"})}
let v9Sending=false;
async function uploadGallery(entries,owner){
 const result=[];
 for(const entry of entries){
  if(owner!==loginId())throw Error("Compte changé.");
  if(entry.path){if(!photoUrl(entry.path)||!entry.path.startsWith(owner+"/"))throw Error("Photo non autorisée.");result.push(entry.path);continue}
  const blob=blobFromData(entry.data);if(!blob||!UUID_RE.test(entry.id)||blob.size>250000)throw Error("Photo illisible. Retirez-la et ajoutez-la de nouveau.");
  const path=owner+"/"+entry.id+".jpg";
  try{await cgFetch("/storage/v1/object/cg-market-photos/"+path,{method:"POST",auth:true,raw:true,body:blob,headers:{"Content-Type":"image/jpeg","x-upsert":"false"}})}
  catch(e){if(e.status!==409&&e.status!==400)throw e;if(owner!==loginId())throw Error("Compte changé.");const check=await cgFetch("/storage/v1/object/info/cg-market-photos/"+path,{auth:true});if(!check)throw e}
  result.push(path);
 }
 return result;
}
async function submitV10Listing(payload,fd,edit){
 const state=galleryForms.get($("#modalForm")),owner=loginId();
 if(!currentGallery(state)||state.busy||state.submitting)throw Error("Patientez : préparation des photos.");
 const gallery=await ensureGallery();if(!currentGallery(state))throw Error("Compte ou formulaire changé.");if(state.entries.length>(gallery?8:1))throw Error("La galerie complète n’est pas encore active. Conservez votre brouillon ou choisissez une seule photo.");
 clearTimeout(v9DraftTimer);state.submitting=true;renderGalleryEditor(state);
 try{
  if(edit){
   const paths=await uploadGallery(state.entries,owner);
   if(!currentGallery(state))throw Error("Compte ou formulaire changé.");
   const result=await rest("cg_listings",{id:"eq."+edit.id,owner_id:"eq."+owner},{method:"PATCH",auth:true,body:{...payload,...photoPayload(paths,gallery)},headers:{Prefer:"return=representation"}});
   if(!result?.length)throw Error("Annonce non enregistrée.");
   if(!currentGallery(state))return;
   closeModal();toast("Annonce enregistrée.");navTo("marketAccount");await loadOwn();return;
  }
  const old=v9Draft()||{};
  if(old.queued){closeModal();navTo("marketAccount");toast("Reprenez la publication en attente depuis votre compte.",true);return;}
  const d={payload:{...payload,fromStock:!!payload.shop_id},stockId:v9DraftStock,photos:state.entries,id:old.id||uid(),queued:true};
  if(!saveV9Draft(d))throw Error("Espace de stockage insuffisant. Retirez quelques photos et réessayez.");
  if(!navigator.onLine){closeModal();toast("Publication en attente de connexion.");return}
  try{await sendV9Draft(owner,true,state.form)}catch(err){if(currentGallery(state)){closeModal();navTo("marketAccount");toast("Publication en attente. Réessayez depuis votre compte.",true)}else throw err}
 }finally{state.submitting=false;if(currentGallery(state))renderGalleryEditor(state)}
}
// Compatibility for a V9 queued draft. Do not retry another account's draft.
async function sendV9Draft(owner=loginId(),interactive=false,form=null){
 if(!owner||owner!==loginId()||!navigator.onLine||v9Sending)return;
 const d=v9Draft();if(!d?.queued||!UUID_RE.test(d.id))return;v9Sending=true;
 try{
  const {fromStock,...p}=d.payload;p.delivery_option=p.delivery_option||"unspecified";
  const exists=await rest("cg_listings",{select:"id",id:"eq."+d.id,owner_id:"eq."+owner},{auth:true});
  if(owner!==loginId())return;
  if(!exists?.length){
   const gallery=await ensureGallery(),photos=draftPhotos(d);if(photos.length>(gallery?8:1))throw Error("Galerie complète non disponible. Votre brouillon est conservé.");
   const paths=await uploadGallery(photos,owner);
   if(owner!==loginId())return;
   const result=await rest("cg_listings",{},{method:"POST",auth:true,body:{...p,id:d.id,...photoPayload(paths,gallery)},headers:{Prefer:"return=representation"}});
   if(!result?.length)throw Error("Annonce non enregistrée.");
  }
  if(owner===loginId()&&v9Draft()?.id===d.id){
   if(d.stockId&&product(d.stockId)){const previous=db.marketLinks;db.marketLinks={...(db.marketLinks||{}),[d.id]:d.stockId};if(!save())db.marketLinks=previous}
   clearV9Draft();if(interactive&&form===$("#modalForm")){closeModal();navTo("marketAccount")}
   toast("Annonce publiée.");await loadOwn()
  }
 }catch(e){if(interactive)throw e;toast("Publication en attente. Ouvrez votre brouillon pour réessayer.",true)}finally{v9Sending=false}
}
const v9Account=marketAccountPage;
marketAccountPage=function(){let html=v9Account();if(!loginId())return html+'<section class="panel">'+quickTile("Mes favoris","Retrouver les annonces enregistrées","heart","browse:favoris")+'</section>';const d=v9Draft();const approved=v9AccountOwner===loginId()&&myChecks.find(c=>c.status==="approved");html=html.replace("Identité non vérifiée",approved?"Contact vérifié par Madina Marché":"Contact non vérifié");return html+'<section class="panel v9-features"><div class="panel-head"><h2>Mon activité sur le marché</h2></div><div class="market-account-actions">'+quickTile("Mes commandes","Achats, ventes et remise en main propre","cart","v9Orders")+quickTile("Vérification du vendeur",myChecks[0]?({pending:"Demande en attente",approved:"Contact vérifié",rejected:"Demande refusée",revoked:"Vérification retirée"}[myChecks[0].status]):"Faire contrôler mon contact","check","v9Verify")+quickTile("Mes favoris","Retrouver les annonces enregistrées","heart","browse:favoris")+(d?quickTile(d.queued?"Publication en attente":"Brouillon",d.payload?.title||"Reprendre mon annonce","edit","v9Resume"):"")+(marketAdmin&&v9AccountOwner===loginId()?quickTile("Administration","Signalements et vendeurs à vérifier","settings","v9Admin"):"")+'</div></section>'};
function verifyForm(){requireAccount(()=>{const previous=myChecks[0];if(previous?.status==="pending"){toast("Votre demande est en cours de vérification.");return}modal("Vérifier mon contact",'<p>Notre équipe vous contacte au numéro indiqué. Le badge confirme le contrôle du contact, pas une garantie de paiement ou de qualité.</p><div class="fields">'+field("phone","Téléphone public",ownShop?.public_phone?.replace(/^224/,"")||"","tel","required maxlength=20",true)+'</div><label class="check-line"><input type="checkbox" required name="consent"> J’accepte que ce contact soit associé à mon badge public.</label>',"Demander la vérification",formAsync(async fd=>{if(!fd.get("consent"))throw Error("Confirmez votre accord.");await rest("cg_seller_checks",{},{method:"POST",auth:true,body:{public_phone:phoneNorm(fd.get("phone"))}});closeModal();toast("Demande envoyée.");await loadOwn()}))})}
const orderStatus={pending:"En attente",accepted:"Acceptée",ready:"Prête / en livraison",completed:"Reçue",cancelled:"Annulée",declined:"Refusée"};
let orderRows=[],orderFilter="all",orderQuerySeq=0;
const orderRequests=new Map();
const ORDER_FIELDS="id,listing_id,buyer_id,seller_id,title,unit_price,quantity,delivery_mode,delivery_address,buyer_phone,status,created_at";
const orderTotal=r=>Number(r.unit_price)*Number(r.quantity);
const orderOpenStatus=r=>["pending","accepted","ready"].includes(r.status);
function orderForm(id){requireAccount(async()=>{
 const owner=loginId(),origin=$("#modalForm");if(!UUID_RE.test(id)||!navigator.onLine)return toast("Connexion nécessaire pour commander.",true);
 try{
  const fresh=await rest("cg_listings",{select:LIST_FIELDS,id:"eq."+id,status:"eq.published",hidden:"eq.false",limit:"1"});
  if(owner!==loginId()||origin!==$("#modalForm"))return;
  const r=fresh[0];if(!r||r.kind!=="vente"||r.category==="Immobilier"||r.owner_id===owner||Number(r.price)<=0)return toast("Article indisponible.",true);
  const existing=orderRequests.get(id);const requestId=existing?.id||uid();
  modal("Commander",'<div class="v9-order-summary"><b>'+esc(r.title)+'</b><strong>'+money(r.price)+(r.price_unit?" / "+esc(r.price_unit):"")+'</strong></div><div class="fields">'+field("quantity","Quantité",existing?.quantity||1,"number","required min=1 max=100 step=1")+selectField("delivery_mode","Remise",(r.delivery_option==="pickup"?[["pickup","Retrait chez le vendeur"]]:[["pickup","Retrait chez le vendeur"],["delivery","Livraison à convenir"]]),r.delivery_option==="pickup"?"pickup":existing?.delivery_mode||"pickup")+field("buyer_phone","Votre téléphone (privé)",existing?.buyer_phone?.replace(/^224/,"")||"","tel","required maxlength=20",true)+field("delivery_address","Quartier / adresse (si livraison)",existing?.delivery_address||"","text","maxlength=250",true)+'</div><div class="order-total"><span>Total articles</span><strong id="orderTotal">'+money(Number(r.price)*(existing?.quantity||1))+'</strong></div><div class="notice">Paiement à la remise. Convenez des frais et du lieu de livraison avec le vendeur. Votre numéro et votre adresse restent privés entre les parties.</div>'+(existing?'<div class="notice warn">Une demande précédente n’a pas été confirmée. Réessayez sans créer de doublon.</div>':""),"Envoyer ma commande",formAsync(async fd=>{
   if(owner!==loginId())throw Error("Compte changé.");
   const qty=Number(fd.get("quantity"));if(!Number.isInteger(qty)||qty<1||qty>100)throw Error("Quantité invalide.");
   const mode=fd.get("delivery_mode"),address=titleCase(fd.get("delivery_address"));if(mode==="delivery"&&address.length<3)throw Error("Indiquez le quartier ou l’adresse de livraison.");
   const payload={id:requestId,listing_id:id,quantity:qty,delivery_mode:mode,delivery_address:mode==="delivery"?address:"",buyer_phone:phoneNorm(fd.get("buyer_phone"))};
   orderRequests.set(id,payload);let saved;
   try{const rows=await rest("cg_orders",{select:ORDER_FIELDS},{method:"POST",auth:true,body:payload,headers:{Prefer:"return=representation"}});saved=rows?.[0]}
   catch(error){if(owner!==loginId())throw error;try{const rows=await rest("cg_orders",{select:ORDER_FIELDS,id:"eq."+requestId,buyer_id:"eq."+owner},{auth:true});saved=rows?.[0]}catch{}if(!saved)throw error}
   if(!saved||saved.buyer_id!==owner||saved.listing_id!==id)throw Error("Commande non confirmée. Réessayez.");
   if(owner!==loginId())return;orderRequests.delete(id);
   closeModal();toast(orderTotal(saved)!==Number(r.price)*qty?"Commande transmise. Vérifiez le montant enregistré dans Mes commandes.":"Commande transmise au vendeur.");orderFilter="buy";if(typeof orderConfirmation==="function")orderConfirmation(saved,r);else showOrders()
  }));
  const form=$("#modalForm");form.addEventListener("input",()=>{const q=Number(form.querySelector("#f_quantity").value);form.querySelector("#orderTotal").textContent=Number.isInteger(q)&&q>=1&&q<=100?money(Number(r.price)*q):"—"});
 }catch(e){if(owner===loginId())toast(e.message,true)}
})}
function orderStep(status){
 const stages=[["pending","Demandée"],["accepted","Acceptée"],["ready","À remettre"],["completed","Reçue"]],index=stages.findIndex(x=>x[0]===status);
 if(index<0)return '<p class="order-ended">'+esc(orderStatus[status]||status)+'</p>';
 return '<ol class="order-steps" aria-label="Suivi de la commande">'+stages.map(([k,label],i)=>'<li class="'+(i<=index?"done":"")+'" '+(i===index?'aria-current="step"':"")+'><span>'+ (i<index?"✓":i+1)+'</span><small>'+label+'</small></li>').join("")+'</ol>';
}
function orderListHTML(){
 const owner=loginId(),rows=orderRows.filter(r=>orderFilter==="all"||(orderFilter==="buy"&&r.buyer_id===owner)||(orderFilter==="sell"&&r.seller_id===owner)||(orderFilter==="open"&&orderOpenStatus(r)));
 return '<div class="order-filters" aria-label="Filtrer les commandes">'+[["all","Toutes"],["buy","Achats"],["sell","Ventes"],["open","En cours"]].map(([key,label])=>'<button type="button" class="order-filter" data-action="v10OrdersFilter:'+key+'" aria-pressed="'+(key===orderFilter)+'">'+label+'</button>').join("")+'</div><div class="order-summary-line"><span>'+rows.length+' commande(s) chargée(s)</span>'+btn("Actualiser","v9Orders","small","swap")+'</div><div id="orderList">'+(rows.length?rows.map(v9OrderRow).join(""):'<div class="market-empty"><h2>Aucune commande</h2><p>Vos achats et ventes apparaîtront ici.</p></div>')+'</div>';
}
async function showOrders(){requireAccount(async()=>{
 const owner=loginId(),seq=++orderQuerySeq;modal("Mes commandes",'<div class="market-loading" role="status">Chargement…</div>');const form=$("#modalForm");
 try{const [rows]=await Promise.all([rest("cg_orders",{select:ORDER_FIELDS,order:"created_at.desc,id.desc",limit:"100"},{auth:true}),typeof readDeliveries==="function"?readDeliveries(owner).catch(()=>null):Promise.resolve(null)]);if(owner!==loginId()||seq!==orderQuerySeq||form!==$("#modalForm"))return;orderRows=rows||[];form.querySelector(".form-body").innerHTML=orderListHTML();form.closest(".modal")?.classList.add("order-page")}
 catch(e){if(owner===loginId()&&seq===orderQuerySeq&&form===$("#modalForm"))form.querySelector(".form-body").innerHTML='<div class="notice warn">'+esc(e.message)+' '+btn("Réessayer","v9Orders","small")+'</div>'}
})}
function v9OrderRow(r){
 const selling=r.seller_id===loginId();const controls=[];const add=(label,status)=>controls.push(btn(label,"v9OrderState:"+r.id+":"+status,"small"));
 if(r.status==="pending"){if(selling){add("Accepter","accepted");add("Refuser","declined")}else add("Annuler","cancelled")}
 if(selling&&r.status==="accepted"){add("Prête / en livraison","ready");add("Annuler","cancelled")}
 if(selling&&r.status==="ready")add("Annuler","cancelled");if(!selling&&r.status==="ready")add("Confirmer réception","completed");
 if(selling&&r.status==="completed"&&!db.records.some(x=>x.id===r.id))controls.push(btn("Enregistrer la vente","v9Ledger:"+r.id,"small","receipt"));
 if(!selling&&r.status==="completed")controls.push(btn("Laisser un avis","v9Review:"+r.id,"small","star"));
 const phone=/^224\d{9}$/.test(r.buyer_phone||"")?r.buyer_phone:"";
 const date=new Date(r.created_at).toLocaleDateString("fr-FR",{timeZone:"Africa/Conakry"});
 return '<article class="v9-order"><div class="v9-order-top"><small>'+(selling?"Vente":"Achat")+' · '+esc(date)+'</small><span class="v9-status">'+esc(orderStatus[r.status]||r.status)+'</span></div><b>'+esc(r.title)+'</b><strong>'+money(orderTotal(r))+'</strong><p>'+esc(r.quantity+' article(s) · '+(r.delivery_mode==="delivery"?"Livraison à convenir":"Retrait chez le vendeur"))+'</p>'+orderStep(r.status)+(selling?'<p>'+esc(phone)+' '+esc(r.delivery_address||"")+'</p>'+(phone?'<a class="btn small" href="tel:+'+phone+'">Appeler</a>':""):"")+'<div class="inline-actions">'+controls.join("")+'</div></article>'
}
async function orderTransition(id,status){
 const owner=loginId(),row=orderRows.find(r=>r.id===id);if(!owner||!row||!orderStatus[status])return;
 if(!confirm("Confirmer : "+orderStatus[status]+" ?"))return;
 try{const result=await rest("cg_orders",{id:"eq."+id,status:"eq."+row.status},{method:"PATCH",auth:true,body:{status},headers:{Prefer:"return=representation"}});if(owner!==loginId())return;if(!result?.length)throw Error("Commande déjà modifiée. Actualisez la liste.");toast("Commande mise à jour.");showOrders()}catch(e){if(owner===loginId())toast(e.message,true)}
}
function reviewForm(id){if(!orderRows.some(r=>r.id===id&&r.buyer_id===loginId()&&r.status==="completed"))return;modal("Évaluer le vendeur",'<div class="fields">'+selectField("rating","Votre note",[["5","5 — Très bien"],["4","4 — Bien"],["3","3 — Moyen"],["2","2 — Décevant"],["1","1 — Mauvais"]],"5",true)+field("comment","Avis public (sans données personnelles)","","text","maxlength=300",true)+'</div>',"Publier mon avis",formAsync(async fd=>{await rest("cg_reviews",{},{method:"POST",auth:true,body:{order_id:id,rating:Number(fd.get("rating")),comment:titleCase(fd.get("comment"))}});toast("Avis publié.");showOrders()}))}
async function showReviews(id){if(!UUID_RE.test(id))return;try{const r=await rest("cg_reviews",{select:"rating,comment,created_at",seller_id:"eq."+id,visible:"eq.true",order:"created_at.desc",limit:"100"});modal("Avis du vendeur",r?.length?r.map(x=>'<article class="v9-order"><b>'+esc(x.rating+'/5')+'</b><p>'+esc(x.comment||"Sans commentaire")+'</p></article>').join(""):'<p>Aucun avis issu d’une commande terminée.</p>')}catch(e){toast(e.message,true)}}
let adminReports=[],adminChecks=[];
async function showAdmin(){const owner=loginId();if(!marketAdmin||v9AccountOwner!==owner||!owner)return;try{const [reports,checks]=await Promise.all([rest("cg_reports",{select:"id,listing_id,reason,note,moderation_status,created_at",order:"created_at.desc",limit:"100"},{auth:true}),rest("cg_seller_checks",{select:"id,owner_id,public_phone,status,created_at",order:"created_at.desc",limit:"100"},{auth:true})]);if(owner!==loginId()||!marketAdmin||v9AccountOwner!==owner)return;adminReports=reports;adminChecks=checks;modal("Administration",'<h3>Signalements</h3>'+(reports.length?reports.map(r=>'<article class="v9-order"><b>'+esc(r.reason)+'</b><p>'+esc(r.note||"Sans détail")+'</p><small>'+esc(r.moderation_status)+'</small><div class="inline-actions">'+btn("Voir l’annonce","v9AdminListing:"+r.listing_id,"small")+(r.moderation_status==="pending"?btn("Masquer et traiter","v9Moderate:"+r.id+":resolved","small")+btn("Classer","v9Moderate:"+r.id+":dismissed","small"):"")+'</div></article>').join(""):'<p>Aucun signalement.</p>')+'<h3>Vérifications de contact</h3>'+(checks.length?checks.map(r=>'<article class="v9-order"><b>'+esc(r.public_phone)+'</b><small>'+esc(r.status)+'</small><div class="inline-actions"><a class="btn small" href="tel:+'+esc(r.public_phone)+'">Appeler</a>'+(r.status==="pending"?btn("Contact vérifié","v9Check:"+r.id+":approved","small")+btn("Refuser","v9Check:"+r.id+":rejected","small"):r.status==="approved"?btn("Retirer le badge","v9Check:"+r.id+":revoked","small"):"")+'</div></article>').join(""):'<p>Aucune demande.</p>'))}catch(e){toast(e.message,true)}}
async function adminListing(id){const owner=loginId();if(!owner||!marketAdmin||v9AccountOwner!==owner||!UUID_RE.test(id))return;try{const rows=await rest("cg_listings",{select:LIST_FIELDS,id:"eq."+id},{auth:true}),r=rows[0];if(owner!==loginId()||!marketAdmin||v9AccountOwner!==owner)return;if(!r)throw Error("Annonce introuvable.");modal("Annonce signalée",'<div class="v9-order"><b>'+esc(r.title)+'</b><p>'+esc(r.description)+'</p><p>'+money(r.price)+' · '+esc(r.city)+'</p><p>'+esc(r.seller_name)+' · '+esc(r.public_phone)+'</p>'+(photoUrl(r.image_path)?'<img class="detail-photo" src="'+esc(photoUrl(r.image_path))+'" alt="">':'')+'<div class="inline-actions">'+btn(r.hidden?"Rendre visible":"Masquer", "v9Hide:"+id+":"+(r.hidden?"false":"true"),"small")+btn("Retour","v9Admin","small")+'</div></div>')}catch(e){toast(e.message,true)}}
async function adminPatch(table,id,body){if(!marketAdmin||v9AccountOwner!==loginId()||!loginId())return false;const result=await rest(table,{id:"eq."+id},{method:"PATCH",auth:true,body,headers:{Prefer:"return=representation"}});if(!result?.length)throw Error("Action non autorisée ou élément introuvable.");return true}
async function adminAction(k,id,state){if(!marketAdmin||!UUID_RE.test(id))return;try{if(k==="v9Check"){if(!adminChecks.some(r=>r.id===id)||!['approved','rejected','revoked'].includes(state))return;if(state==="approved"&&!confirm("Avez-vous réellement contrôlé que ce vendeur possède ce numéro ?"))return;await adminPatch("cg_seller_checks",id,{status:state,reviewed_at:new Date().toISOString()})}else if(k==="v9Hide"){if(!confirm("Confirmer la modification de visibilité ?"))return;await adminPatch("cg_listings",id,{hidden:state==="true"})}else{const r=adminReports.find(x=>x.id===id);if(!r||!['resolved','dismissed'].includes(state))return;if(!confirm(state==="resolved"?"Masquer cette annonce et traiter le signalement ?":"Classer le signalement ?"))return;if(state==="resolved")await adminPatch("cg_listings",r.listing_id,{hidden:true});await adminPatch("cg_reports",id,{moderation_status:state})}toast("Modification enregistrée.");showAdmin()}catch(e){toast(e.message,true)}}
function marketPlusAction(value){const [k,v,w]=value.split(":");switch(k){case"v9Data":dataSaver=!dataSaver;try{localStorage.setItem(V9_MODE,dataSaver?"1":"0")}catch{}render();return true;case"v9Search":if(page!=="market"||marketTab!=="annonces")browseMarket("annonces");setTimeout(()=>$("#marketSearch")?.focus(),50);return true;case"v9DraftClear":if(v9Draft()?.queued||v9Sending){toast("Publication en attente : réessayez son envoi depuis votre compte.",true);return true}if(confirm("Effacer ce brouillon ?")){clearV9Draft();publishForm({title:""})}return true;case"v9Resume":{const d=v9Draft();if(d?.queued){if(confirm("Réessayer l’envoi de cette annonce ?"))sendV9Draft();}else publishForm();return true}case"v9Verify":verifyForm();return true;case"v9Order":orderForm(v);return true;case"v9Orders":showOrders();return true;case"v10OrdersFilter":if(["all","buy","sell","open"].includes(v)&&$("#orderList")){orderFilter=v;$("#modalForm .form-body").innerHTML=orderListHTML()}return true;case"v9OrderState":orderTransition(v,w);return true;case"v9Ledger":orderLedger(v);return true;case"v9Review":reviewForm(v);return true;case"v9Reviews":showReviews(v);return true;case"v9Admin":showAdmin();return true;case"v9AdminListing":adminListing(v);return true;case"v9Moderate":case"v9Check":case"v9Hide":adminAction(k,v,w);return true;default:return false}}
window.addEventListener("online",()=>sendV9Draft());

function orderLedger(id){
 const r=orderRows.find(x=>x.id===id&&x.seller_id===loginId()&&x.status==="completed");if(!r||db.records.some(x=>x.id===id))return;
 const totalPrice=Number(r.unit_price)*r.quantity,linked=db.marketLinks?.[r.listing_id];
 const options=productOptions();if(options.length<=1){toast("Ajoutez d’abord cet article à votre stock.",true);return}
 modal("Enregistrer la vente",'<div class="notice">Commande reçue : '+esc(r.title)+' · '+money(totalPrice)+'. Confirmez que vous avez réellement encaissé le prix du produit. Le stock sera diminué une seule fois.</div><div class="fields">'+selectField("pid","Article de votre stock",options,linked||"",true)+field("quantity","Quantité en unités de stock",r.quantity,"number","required min=0.001 step=0.001")+selectField("method","Paiement reçu", [["cash","Espèces"],["mobile","Mobile Money reçu hors application"]],"cash")+'</div><label class="check-line"><input name="received" type="checkbox" required> J’ai encaissé ce montant.</label>',"Enregistrer",fd=>{if(db.records.some(x=>x.id===id))throw Error("Vente déjà enregistrée.");if(!fd.get("received"))throw Error("Confirmez l’encaissement.");const pid=String(fd.get("pid")),p=product(pid),q=amount(fd,"quantity",0.001);if(!p||p.kind==="service"||q>qty(pid)+1e-8)throw Error("Stock insuffisant ou article invalide.");if(!Number.isFinite(totalPrice)||totalPrice<=0)throw Error("Montant invalide.");if(commit(()=>addRecord("sale",{id:r.id,lines:[{pid,qty:q,price:totalPrice/q,cost:cost(pid)}],total:totalPrice,paid:totalPrice,method:fd.get("method"),note:"Commande Madina "+r.id}),"Vente enregistrée, stock actualisé."))showOrders()})
}

// Product photos are shown at their original aspect ratio. Only thumbnails/cards crop.
function productGallery(r){
 const paths=r.sample===true?[demoPhoto(r)].filter(Boolean):listingPhotos(r),kind=r.kind==="location"?"À louer":r.kind==="service"?"Service":r.condition==="occasion"?"Occasion":"Neuf";
 if(!paths.length)return '<div class="detail-placeholder" role="img" aria-label="Pas de photo">'+ic(CATS.find(c=>c[0]===r.category)?.[1]||"box")+'</div><div class="product-meta">'+esc(kind)+'</div>';
 const urls=r.sample===true?paths:paths.map(photoUrl);
 return '<section class="product-gallery" aria-label="Photos de '+esc(r.title)+'" data-gallery-index="0"><div class="product-gallery-stage"><img class="product-gallery-image" src="'+esc(urls[0])+'" alt="'+esc(r.title)+' — photo 1" data-title="'+esc(r.title)+'"><span class="product-gallery-count" aria-live="polite">1 / '+urls.length+'</span>'+(urls.length>1?'<button type="button" class="gallery-arrow previous" data-gallery-step="-1" aria-label="Photo précédente">‹</button><button type="button" class="gallery-arrow next" data-gallery-step="1" aria-label="Photo suivante">›</button>':"")+'</div>'+(urls.length>1?'<div class="product-gallery-thumbs">'+urls.map((url,i)=>'<button type="button" data-gallery-index="'+i+'" data-photo-src="'+esc(url)+'" aria-label="Afficher la photo '+(i+1)+'" aria-pressed="'+(i===0)+'"><img loading="lazy" decoding="async" src="'+esc(url)+'" alt=""></button>').join("")+'</div>':"")+'</section><div class="product-meta">'+esc(kind)+'</div>';
}
document.addEventListener("click",e=>{
 const button=e.target.closest?.(".product-gallery button");if(!button)return;
 const root=button.closest(".product-gallery"),items=[...root.querySelectorAll("[data-photo-src]")];if(!items.length)return;
 const previous=Number(root.dataset.galleryIndex),i=button.hasAttribute("data-gallery-step")?(previous+Number(button.dataset.galleryStep)+items.length)%items.length:Number(button.dataset.galleryIndex);
 if(!items[i])return;
 root.dataset.galleryIndex=String(i);const old=root.querySelector(".product-gallery-image"),image=new Image();
 image.className="product-gallery-image";image.alt=(old?.dataset.title||root.getAttribute("aria-label"))+" — photo "+(i+1);image.dataset.title=old?.dataset.title||root.getAttribute("aria-label");
 const stage=root.querySelector(".product-gallery-stage");(old||stage.querySelector(".product-gallery-unavailable"))?.replaceWith(image);
 image.src=items[i].dataset.photoSrc;root.querySelector(".product-gallery-count").textContent=(i+1)+" / "+items.length;
 items.forEach((item,index)=>item.setAttribute("aria-pressed",String(index===i)));
});
document.addEventListener("error",e=>{
 const image=e.target;if(!image?.classList?.contains("product-gallery-image"))return;
 const fallback=document.createElement("div");fallback.className="product-gallery-unavailable";fallback.setAttribute("role","img");fallback.setAttribute("aria-label","Photo indisponible");fallback.textContent="Photo indisponible";image.replaceWith(fallback);
},true);


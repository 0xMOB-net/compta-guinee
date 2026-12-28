"use strict";
// Madina Marché — separate public data from the private local ledger.
const CG_SESSION="cg.market.session.v1",CG_PERSIST="cg.market.session.persist.v1",CG_ALIAS="@login.comptaguinee.invalid";
const CATS=[["Alimentation","food"],["Mode","shirt"],["Électronique","phone"],["Maison","sofa"],["Véhicules","truck"],["Immobilier","house"],["Agriculture","leaf"],["Services","settings"],["Autres","menu"]];
const CITIES=["Conakry","Dubréka","Coyah","Kindia","Boké","Fria","Boffa","Labé","Pita","Mamou","Dalaba","Kankan","Siguiri","Faranah","Kissidougou","Nzérékoré","Gueckédou","Macenta","Autre"];
Object.assign(icons,{food:'<path d="M3 11h18a9 9 0 0 1-18 0Zm5 10h8M8 3c-2 2 2 3 0 5m4-5c-2 2 2 3 0 5m4-5c-2 2 2 3 0 5"/>',market:'<path d="M3 9h18l-2-6H5L3 9Zm1 0v12h16V9M9 21v-7h6v7M3 9a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0"/>',heart:'<path d="M20 5c-3-3-7-1-8 2-1-3-5-5-8-2s-2 7 0 9l8 7 8-7c2-2 3-6 0-9Z"/>',house:'<path d="m3 11 9-8 9 8v10H3zM9 21v-7h6v7"/>',shirt:'<path d="m8 3-6 4 3 5 3-2v11h8V10l3 2 3-5-6-4c-1 4-7 4-8 0Z"/>',leaf:'<path d="M20 3C10 2 3 6 4 14s9 9 14 2c2-4 2-9 2-13ZM4 21l11-11"/>',pin:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2"/>',share:'<path d="M8 12l8-5M8 12l8 5"/><circle cx="5" cy="12" r="3"/><circle cx="19" cy="5" r="3"/><circle cx="19" cy="19" r="3"/>',lock:'<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'});
let cgSession=null,cgPersistent=false;
try{
  const durable=localStorage.getItem(CG_PERSIST),temporary=sessionStorage.getItem(CG_SESSION);
  cgSession=JSON.parse(temporary||durable||"null");
  cgPersistent=Boolean(durable&&cgSession?.user?.id===JSON.parse(durable)?.user?.id);
}catch{}
let marketRows=[],marketShops=[],ownRows=[],ownShop=null,marketBusy=false,marketError="",marketQ="",marketCity="",marketCat="",marketKind="",marketOffset=0,marketMore=false,marketTab="annonces",marketSample=false,marketEpoch=0,marketPending=null,marketRefreshPromise=null;
let marketMin="",marketMax="",marketCondition="",marketSort="recent";
let marketFav=[];
let shopCatalog=null,shopCatalogTimer=null;
const detailRows=new Map();
function rememberPublicDetail(row){if(row?.status==="published"&&!row.hidden){detailRows.set(row.id,row);while(detailRows.size>60)detailRows.delete(detailRows.keys().next().value)}}
function lookupListing(id){return (shopCatalogActive(shopCatalog)?shopCatalog.rows:[]).find(x=>x.id===id)||marketRows.find(x=>x.id===id)||ownRows.find(x=>x.id===id)||detailRows.get(id)}
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIST_FIELDS="id,owner_id,shop_id,title,description,category,kind,condition,price,price_unit,city,district,seller_name,public_phone,image_path,image_paths,delivery_option,status,hidden,created_at";
const SHOP_FIELDS="id,owner_id,name,category,city,district,description,public_phone,theme,visible,created_at";
const loginId=()=>cgSession?.user?.id||null;
const favoriteKey=owner=>"cg.market.favorites.v10:"+(owner||"guest");
function readFavorites(owner=loginId()){
  try{
    // Legacy favorites had no owner. Preserve them in the guest space only.
    const raw=localStorage.getItem(favoriteKey(owner)) ?? (!owner?localStorage.getItem("cg.market.favorites"):null);
    const ids=JSON.parse(raw||"[]");
    return Array.isArray(ids)?[...new Set(ids.filter(id=>typeof id==="string"&&UUID_RE.test(id)))].slice(-100):[];
  }catch{return []}
}
function saveFavorites(){try{localStorage.setItem(favoriteKey(loginId()),JSON.stringify(marketFav));return true}catch{return false}}
marketFav=readFavorites();
function clearAccountMarketState(){
  ownRows=[];ownShop=null;marketFav=readFavorites();
  if(marketTab==="favoris"){marketRows=[];marketOffset=0;marketMore=false;marketBusy=false;marketEpoch++}
  if(typeof clearMarketPlusAccount==="function")clearMarketPlusAccount();
}
const onlineReq=()=>{if(!navigator.onLine)throw Error("Connexion Internet nécessaire.")};
function sessionSet(s, remember=cgPersistent){
  const before=loginId();
  cgSession=s?.access_token?{access_token:s.access_token,refresh_token:s.refresh_token,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600),user:s.user}:null;
  cgPersistent=Boolean(cgSession&&remember);
  try{
    if(cgSession)sessionStorage.setItem(CG_SESSION,JSON.stringify(cgSession));else sessionStorage.removeItem(CG_SESSION);
    if(cgPersistent)localStorage.setItem(CG_PERSIST,JSON.stringify(cgSession));else localStorage.removeItem(CG_PERSIST);
  }catch{}
  switchWorkspace(loginId());
  if(before!==loginId())clearAccountMarketState();
  if(before!==loginId()&&typeof clearChat==="function")clearChat();
  if(before!==loginId()&&typeof clearTrainingAccount==="function")clearTrainingAccount();
  if(before!==loginId()&&typeof syncAccountChanged==="function")syncAccountChanged();
}
window.addEventListener("storage",e=>{
  if(e.key!==CG_PERSIST||!cgPersistent)return;
  try{
    const next=JSON.parse(e.newValue||"null");
    if(next?.user?.id===loginId()){
      cgSession=next;sessionStorage.setItem(CG_SESSION,JSON.stringify(next));return;
    }
    cgSession=null;cgPersistent=false;sessionStorage.removeItem(CG_SESSION);
    switchWorkspace(null);clearAccountMarketState();marketPending=null;
    if(typeof clearChat==="function")clearChat();
    if(typeof clearTrainingAccount==="function")clearTrainingAccount();
    if(typeof syncAccountChanged==="function")syncAccountChanged();
    if(!window.cgRecovery){closeModal();navTo("market");toast("Compte déconnecté dans un autre onglet.")}
  }catch{}
});
async function cgFetch(path,{method="GET",body,auth=false,raw=false,headers={},token}={}){
 onlineReq();const requestOwner=auth?loginId():null;if(auth&&!token)token=await cgToken();if(auth&&(!requestOwner||loginId()!==requestOwner))throw Error("Compte changé.");const h={"apikey":CG_KEY,...(token?{"Authorization":"Bearer "+token}:{}),...headers};if(body!==undefined&&!raw)h["Content-Type"]="application/json";const c=new AbortController(),timer=setTimeout(()=>c.abort(),18000);let r;
 try{r=await fetch(CG_URL+path,{method,headers:h,body:body===undefined?undefined:raw?body:JSON.stringify(body),cache:"no-store",signal:c.signal})}catch{throw Error("Connexion difficile. Réessayez lorsque le réseau est disponible.")}finally{clearTimeout(timer)}
 const txt=await r.text();if(auth&&loginId()!==requestOwner)throw Error("Compte changé.");let data=null;try{data=txt?JSON.parse(txt):null}catch{}
 if(!r.ok){const msg=data?.error_description||data?.msg||data?.message||data?.error;
 const message=r.status===429?"Trop de tentatives. Réessayez plus tard.":r.status===401?"Connexion expirée ou identifiant incorrect.":r.status===403?"Action non autorisée.":r.status===409?"Cette opération existe déjà. Actualisez avant de réessayer.":typeof msg==="string"&&msg.length<180?msg:"Impossible de terminer cette action.";
 throw Object.assign(new Error(message),{status:r.status});}
 return data
}
let cgRefresh=null;
async function cgToken(){
  if(!cgSession?.access_token)throw Error("Connectez-vous pour continuer.");
  if(cgPersistent){try{const next=JSON.parse(localStorage.getItem(CG_PERSIST)||"null");if(next?.user?.id===loginId()&&next.expires_at>cgSession.expires_at)cgSession=next}catch{}}
  if(cgSession.expires_at>Date.now()/1000+60)return cgSession.access_token;
  const old=cgSession,owner=loginId();
  if(cgRefresh?.owner===owner)return cgRefresh.promise;
  const promise=cgFetch("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:old.refresh_token}})
    .then(s=>{if(loginId()!==owner)throw Error("Compte changé.");if(cgSession===old)sessionSet(s);return cgSession.access_token})
    .catch(e=>{
      if(loginId()!==owner)throw Error("Compte changé.");
      if(cgSession!==old&&cgSession.expires_at>Date.now()/1000+60)return cgSession.access_token;
      if(e.status===400||e.status===401){sessionSet(null);if(!window.cgRecovery)navTo("marketAccount");throw Error("Session expirée. Reconnectez-vous.")}
      throw e;
    }).finally(()=>{if(cgRefresh?.promise===promise)cgRefresh=null});
  cgRefresh={owner,promise};return promise;
}
// Read-only compatibility probe: a missing optional gallery column must never break the market.
let galleryAvailable=null,galleryProbe=null;
function ensureGallery(){
 if(galleryAvailable!==null)return Promise.resolve(galleryAvailable);
 if(!navigator.onLine)return Promise.resolve(false);
 if(!galleryProbe){
  galleryProbe=cgFetch("/rest/v1/cg_listings?select=image_paths&limit=1").then(()=>{galleryAvailable=true;return true}).catch(e=>{
   if(e.status===400||e.status===404){galleryAvailable=false}
   return false
  }).finally(()=>{galleryProbe=null});
 }
 return galleryProbe;
}
async function rest(table,params={},options={}){
 const owner=options.auth?loginId():null;
 if(table==="cg_listings"&&String(params.select||"").split(",").includes("image_paths")&&!await ensureGallery())params={...params,select:params.select.split(",").filter(x=>x!=="image_paths").join(",")};
 if(options.auth&&owner!==loginId())throw Error("Compte changé.");
 return cgFetch("/rest/v1/"+table+"?"+new URLSearchParams(params),options)
}

function publicLink(id){return location.origin+location.pathname+"?annonce="+encodeURIComponent(id)}
function photoUrl(path){return typeof path==="string"&&/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/.test(path)?CG_URL+"/storage/v1/object/public/cg-market-photos/"+path:""}
function phoneNorm(s){const p=String(s||"").replace(/\D/g,"");const n=p.length===9?"224"+p:p.startsWith("00224")?p.slice(2):p;if(!/^224\d{9}$/.test(n))throw Error("Saisissez un numéro guinéen de 9 chiffres, avec ou sans +224.");return n}
function titleCase(s){return String(s||"").trim()}
function formAsync(handler){return fd=>{const el=$("#modalForm button[type=submit]");if(el?.disabled)return;if(el){el.disabled=true;el.textContent="Veuillez patienter…"}Promise.resolve().then(()=>handler(fd)).catch(e=>formError(e.message||"Une erreur est survenue.")).finally(()=>{if(el?.isConnected){el.disabled=false;el.textContent=el.dataset.label||"Réessayer"}})}}
function requireAccount(cb){if(loginId()){cb();return}marketPending=cb;authForm("login")}
// Self-declared contact profile; never used for permission checks or verification.
function sellerName(value){const n=String(value||"").trim().replace(/\s+/g," ");if(n.length<2||n.length>100||/[\u0000-\u001f\u007f]/.test(n))throw Error("Saisissez un nom public de 2 à 100 caractères.");return n}
function sellerProfile(user=cgSession?.user){
 const m=user?.user_metadata?.madina_profile;let name="",phone="";
 try{name=sellerName(m?.name)}catch{}
 try{phone=phoneNorm(m?.phone)}catch{}
 return {name,phone,city:CITIES.includes(m?.city)?m.city:"Conakry"};
}
async function saveSellerProfile(profile){
 const owner=loginId();if(!owner)throw Error("Connectez-vous pour continuer.");
 const data={name:sellerName(profile.name),phone:profile.phone?phoneNorm(profile.phone):"",city:CITIES.includes(profile.city)?profile.city:"Conakry"};
 const user=await cgFetch("/auth/v1/user",{method:"PUT",auth:true,body:{data:{madina_profile:data}}});
 if(loginId()!==owner||user?.id!==owner)throw Error("Compte changé. Réessayez.");
 sessionSet({...cgSession,user},cgPersistent);return sellerProfile(user);
}
function listingContactForm(next=null){
 requireAccount(()=>{
  const profile=sellerProfile(),legacy=ownRows.find(r=>r.seller_name&&r.public_phone);
  const knownName=profile.name,initial=knownName||ownShop?.name||legacy?.seller_name||"";
  const initialPhone=profile.phone||ownShop?.public_phone||legacy?.public_phone||"";
  modal(next?"Votre contact vendeur":"Mon profil public",
   '<p class="sub">'+(next?"Une seule fois : ces informations seront reprises à chaque annonce.":"Ces informations sont reprises automatiquement dans vos prochaines annonces.")+'</p><div class="fields">'+
   (next&&knownName?'<div class="field full"><label>Nom du vendeur</label><strong>'+esc(knownName)+'</strong><input type="hidden" name="display_name" value="'+esc(knownName)+'"></div>':field("display_name","Nom ou nom du commerce",initial,"text","required minlength=2 maxlength=100 autocomplete=name",true))+
   field("contact_phone","Téléphone / WhatsApp",initialPhone.replace(/^224/,""),"tel",'required maxlength=20 autocomplete=tel placeholder="Ex. 620 00 00 00"',true)+
   selectField("contact_city","Ville habituelle",CITIES.map(c=>[c,c]),profile.city,true)+
   '</div><p class="sub">Votre téléphone et votre nom seront publics uniquement lorsque vous publierez une annonce. Le numéro n’est pas vérifié automatiquement.</p>',
   next?"Continuer":"Enregistrer",formAsync(async fd=>{
   await saveSellerProfile({name:fd.get("display_name"),phone:fd.get("contact_phone"),city:fd.get("contact_city")});
   closeModal();toast("Profil enregistré.");if(next)next();else render();
  }));
 });
}
const closeBeforeRecovery=closeModal;closeModal=function(){if(window.cgRecovery){formError("Gardez votre code de secours avant de continuer.");return false}closeBeforeRecovery();return true};
function recoveryFinish(){window.cgRecovery=null;closeModal();if(loginId())afterLogin();else authForm("login")}
function recoveryModal(code){
 modal("Gardez votre code de secours",'<div class="notice warn">Si vous oubliez votre mot de passe, ce code vous permet de récupérer votre compte. Il ne vous sera plus montré. Gardez-le en lieu sûr.</div><div class="recovery-code">'+esc(code.match(/.{1,8}/g).join("-"))+'</div>'+btn("Copier et continuer","copyRecovery","primary","receipt")+'<div class="inline-actions">'+btn("J’ai déjà noté le code","recoveryDone","small")+'</div>');window.cgRecovery=code;const close=$("#modal .close");if(close)close.hidden=true
}
function authForm(mode="login"){
 const signup=mode==="signup",recover=mode==="recover";
 modal(signup?"Créer mon compte":recover?"Récupérer mon compte":"Se connecter",
 '<div class="fields">'+(signup?field("display_name","Votre nom ou nom du commerce","","text",'required minlength=2 maxlength=100 autocomplete=name placeholder="Ex. Nimba Distribution"',true):"")+
 field("username","Identifiant", "","text",'required pattern="[a-zA-Z0-9_]{5,24}" maxlength=24 autocomplete=username placeholder="Ex. nimba224"',true)+
 (recover?field("recovery","Code de secours","","text","required maxlength=60 autocomplete=off",true):"")+
 field("password",recover?"Nouveau mot de passe":"Mot de passe","","password",signup||recover?'required minlength=12 maxlength=72 autocomplete=new-password':'required maxlength=72 autocomplete=current-password',true)+
 (signup||recover?'<p class="sub full">12 caractères minimum, avec des lettres et des chiffres.</p>':"")+
 '</div><label class="check-line remember-device"><input type="checkbox" name="remember"> Rester connecté sur mon téléphone personnel.</label>'+
 '<div class="auth-links">'+(signup||recover?btn("J’ai déjà un compte","auth:login","small") :btn("Créer un compte","auth:signup","small")+btn("Mot de passe oublié","auth:recover","small"))+'</div>',
 signup?"Créer mon compte":recover?"Réinitialiser":"Se connecter",formAsync(async fd=>{
 const username=String(fd.get("username")||"").trim().toLowerCase(),password=String(fd.get("password")||"");
 if(!/^[a-z0-9_]{5,24}$/.test(username))throw Error("Identifiant : 5 à 24 lettres, chiffres ou _.");
 const name=signup?sellerName(fd.get("display_name")):"";
 let code=null;if(signup||recover){const r=await cgFetch("/functions/v1/cg-register",{method:"POST",body:{intent:signup?"signup":"recover",username,password,recovery_code:fd.get("recovery")||""}});if(!r?.recovery_code)throw Error("Inscription non confirmée.");code=r.recovery_code}
 // Do not lose the secret even if sign-in or the non-critical profile update fails.
 if(code){
   try{const signed=await cgFetch("/auth/v1/token?grant_type=password",{method:"POST",body:{email:username+CG_ALIAS,password}});sessionSet(signed,fd.get("remember")==="on");if(signup&&loginId())await saveSellerProfile({name,phone:"",city:"Conakry"})}catch{if(loginId())toast("Nom à compléter dans votre profil.",true)}
   recoveryModal(code);return;
 }
 const signed=await cgFetch("/auth/v1/token?grant_type=password",{method:"POST",body:{email:username+CG_ALIAS,password}});sessionSet(signed,fd.get("remember")==="on");if(!loginId())throw Error("Connexion non confirmée.");closeModal();toast("Vous êtes connecté.");await afterLogin()
 })) }
async function afterLogin(){const cb=marketPending;marketPending=null;if(typeof runSync==="function")await runSync();if(cb){await loadOwn(false);cb()}else{navTo("marketAccount");await loadOwn()} }
async function logout(){
  if(loginId()&&navigator.onLine&&typeof runSync==="function")await runSync();
  if(loginId()&&typeof syncState!=="undefined"&&syncState.kind!=="synced"&&!confirm("Certaines données peuvent rester uniquement sur cet appareil. Vous pourrez les synchroniser à la prochaine connexion. Se déconnecter ?"))return;
  try{if(cgSession&&navigator.onLine)await cgFetch("/auth/v1/logout",{method:"POST",auth:true})}catch{}
  sessionSet(null);ownShop=null;ownRows=[];marketPending=null;closeModal();browseMarket("annonces");toast("Déconnecté.");
}
// V14: one accessible cover, title, price and location per product. The CSS
// grid keeps reading and keyboard order identical to the catalogue order.
function listingTile(r){
  const sample=r.sample===true,photo=sample?demoPhoto(r):photoUrl(r.image_path);
  const action=(sample?"sampleDetail:":"marketDetail:")+esc(r.id);
  const favorite=marketFav.includes(r.id);
  const kind=r.kind==="location"?"Location":r.kind==="service"?"Service":r.condition==="occasion"?"Occasion":"";
  const location=[r.city,r.district].filter(Boolean).join(" · ");
  return '<article class="market-card">'+
    '<button type="button" class="market-picture" data-action="'+action+'" aria-label="'+esc(r.title)+'">'+
    (photo?'<img class="market-cover-image" loading="lazy" decoding="async" width="360" height="450" src="'+esc(photo)+'" alt="'+esc(r.title)+'">':'<span class="market-placeholder '+(sample?"sample":"")+'">'+ic(CATS.find(c=>c[0]===r.category)?.[1]||"box")+'</span>')+
    (sample?'<span class="demo-card-label">Démo</span>':"")+(kind?'<span class="listing-kind">'+kind+'</span>':"")+
    (!sample&&Array.isArray(r.image_paths)&&r.image_paths.length>1?'<span class="market-photo-count">'+ic("camera")+' '+r.image_paths.length+'</span>':"")+'</button>'+
    (!sample?'<button type="button" class="market-favorite '+(favorite?"selected":"")+'" data-action="marketFav:'+esc(r.id)+'" aria-label="'+(favorite?"Retirer des favoris":"Ajouter aux favoris")+'" aria-pressed="'+favorite+'">'+ic("heart")+'</button>':"")+
    '<button type="button" class="market-card-info" data-action="'+action+'"><b>'+esc(r.title)+'</b><strong>'+money(r.price).replace(/ FG$/," GNF")+(r.price_unit?' <small>/ '+esc(r.price_unit)+'</small>':"")+'</strong><span>'+ic("pin")+' '+esc(location)+'</span><small>'+(sample?"Offre fictive":esc(r.seller_name))+'</small></button></article>'
}
// Local-only, illustrative products; never stored in Supabase or actionable.
const DEMO_PRODUCTS=[
 [0,"Baskets beige",180000,"paire","Mode","Matoto","Baskets confortables, couleur beige."],
 [1,"Smartphone 128 Go",1450000,"","Électronique","Kaloum","Smartphone 128 Go, modèle illustratif."],
 [2,"Sac à main",125000,"","Mode","Ratoma","Sac à main pour le quotidien."],
 [3,"Casque Bluetooth",95000,"","Électronique","Matam","Casque audio sans fil."],
 [4,"Chemise en coton",85000,"","Mode","Madina","Chemise en coton, coupe classique."],
 [5,"Riz parfumé 25 kg",290000,"sac","Alimentation","Madina","Sac de riz parfumé de 25 kg."],
 [6,"Mixeur électrique",210000,"","Maison","Dixinn","Mixeur électrique pour la cuisine."],
 [7,"Pagne wax",110000,"","Mode","Madina","Pagne imprimé à motifs colorés."],
 [8,"Mayonnaise – carton de 12 pots",190000,"carton","Alimentation","Madina","Carton de douze pots de mayonnaise."],
 [9,"Huile végétale 5 litres",115000,"bidon","Alimentation","Matoto","Bidon d’huile végétale de 5 litres."],
 [10,"Concentré de tomate – carton",160000,"carton","Alimentation","Centre-ville","Carton de boîtes de concentré de tomate.","Kankan"],
 [11,"Oignons rouges – sac de 25 kg",175000,"sac","Alimentation","Centre-ville","Sac d’oignons rouges pour la cuisine.","Labé"],
 [12,"Ordinateur portable 15 pouces",2350000,"","Électronique","Kaloum","Ordinateur portable, modèle illustratif.","Conakry","vente","occasion"],
 [13,"Panneau solaire 200 W",650000,"","Électronique","Centre-ville","Panneau photovoltaïque pour une installation solaire.","Kindia"],
 [14,"Ventilateur sur pied",280000,"","Maison","Cosa","Ventilateur sur pied pour la maison."],
 [15,"Réfrigérateur deux portes",2500000,"","Maison","Ratoma","Réfrigérateur avec compartiment congélateur."],
 [16,"Canapé trois places",1950000,"","Maison","Kagbelen","Canapé en tissu beige, trois places.","Dubréka"],
 [17,"Réchaud à gaz deux feux",300000,"","Maison","Dixinn","Réchaud à deux brûleurs pour la cuisine."],
 [18,"Moto de ville 125 cm³",7200000,"","Véhicules","Centre-ville","Moto de ville, modèle illustratif.","Mamou","vente","occasion"],
 [19,"Citadine d’occasion",48000000,"","Véhicules","Lambanyi","Voiture citadine, modèle illustratif.","Conakry","vente","occasion"],
 [20,"Vélo de ville",550000,"","Véhicules","Centre-ville","Vélo adulte avec panier.","Kindia","vente","occasion"],
 [21,"Chèvre adulte",1500000,"tête","Agriculture","Centre-ville","Chèvre adulte issue d’un élevage illustratif.","Pita","vente","non_applicable"],
 [22,"Poules locales",85000,"tête","Agriculture","Centre-ville","Exemple de vente de poules élevées localement.","Boké","vente","non_applicable"],
 [23,"Lot d’outils agricoles",210000,"lot","Agriculture","Centre-ville","Lot de trois outils manuels pour le jardin ou le champ.","Faranah"],
 [24,"Appartement lumineux – 2 chambres",1800000,"mois","Immobilier","Kagbelen","Exemple de location d’un appartement avec deux chambres.","Dubréka","location","non_applicable"],
 [25,"Maison moderne de plain-pied",420000000,"","Immobilier","Centre-ville","Exemple de maison individuelle avec cour.","Coyah","vente","non_applicable"],
 [26,"Couture et retouches",75000,"pièce","Services","Madina","Exemple de service de couture et de retouches.","Conakry","service","non_applicable"],
 [27,"Sandales femme",90000,"paire","Mode","Centre-ville","Sandales plates pour femme.","Nzérékoré"]
];
// Interleave categories so the first screen reflects a broad marketplace, not one shop.
const DEMO_DISPLAY_ORDER=[8,1,0,18,9,24,12,21,16,2,5,19,6,10,14,27,13,22,17,3,7,23,20,25,11,26,15,4];
const SAMPLE=DEMO_PRODUCTS.map(([photo,title,price,price_unit,category,district,description,city="Conakry",kind="vente",condition="neuf"])=>({id:"s"+(photo+1),demoPhoto:photo,title,price,price_unit,category,city,district,condition,kind,seller_name:"Démonstration",sample:true,description:description+" Exemple fictif : photo illustrative générée, prix indicatif, offre non disponible en réalité."}));
function demoPhoto(r){return r.sample===true&&Number.isInteger(r.demoPhoto)&&r.demoPhoto>=0&&r.demoPhoto<DEMO_PRODUCTS.length?"./demo-product-"+r.demoPhoto+".webp":""}
function demoRows(){
 const rows=SAMPLE.filter(r=>(!marketCat||r.category===marketCat)&&(!marketCity||r.city===marketCity)&&(!marketKind||r.kind===marketKind)&&(!marketCondition||r.condition===marketCondition)&&(marketMin===""||r.price>=Number(marketMin))&&(marketMax===""||r.price<=Number(marketMax))&&(!marketQ||norm(r.title+" "+r.description+" "+r.category+" "+r.city+" "+r.district).includes(norm(marketQ))));
 if(marketSort==="cheap")rows.sort((a,b)=>a.price-b.price);else if(marketSort==="expensive")rows.sort((a,b)=>b.price-a.price);else rows.sort((a,b)=>DEMO_DISPLAY_ORDER.indexOf(a.demoPhoto)-DEMO_DISPLAY_ORDER.indexOf(b.demoPhoto));return rows;
}
function setDemoMode(enabled){
 marketSample=enabled;marketEpoch++;marketBusy=false;marketError="";marketMore=false;marketTab="annonces";resetMarketFilters();
 const url=new URL(location.href);if(enabled){["annonce","boutique","formation"].forEach(k=>url.searchParams.delete(k));url.searchParams.set("demo","1")}else url.searchParams.delete("demo");
 history.replaceState(null,"",url.href);
}
function marketBody(){
  const base=marketSample?SAMPLE:marketRows;
  const rows=marketTab==="favoris"?base.filter(r=>marketFav.includes(r.id)):base;
  const list=marketSample?demoRows():rows;
  const shops=marketTab==="boutiques",favorites=marketTab==="favoris",couriers=marketTab==="livreurs";
  const label=couriers?"Trouver un livreur":shops?"Trouver un commerce":favorites?"Mes favoris":"Rechercher sur le marché";
  const home=!shops&&!favorites&&!couriers;
  return (home?marketSample?'<div class="demo-notice" role="note"><div><b>Catalogue de démonstration</b><small>Visuels illustratifs générés · offres fictives · aucun achat</small></div>'+btn("Vrai marché","marketSampleOff","small")+'</div>':'<div class="demo-entry">'+btn("Voir la démo","marketSample","small")+btn("Livreurs","browse:livreurs","small","truck")+'</div>':"")+'<section class="market-discovery '+(home?"market-home-search":"")+'">'+(!home?'<h1>'+label+'</h1>':"")+'<div class="market-search-controls"><div class="market-search-field">'+ic("search")+
    '<input type="text" inputmode="search" id="marketSearch" value="'+esc(marketQ)+'" placeholder="'+(couriers?"Livreur, zone ou service…":shops?"Rechercher une boutique…":"Que recherchez-vous ?")+'" maxlength="100" autocomplete="off" aria-label="'+(shops?"Rechercher une boutique":"Rechercher une annonce")+'"><button type="button" class="market-clear" data-action="marketClear" aria-label="Effacer la recherche" '+(!marketQ?"hidden":"")+'>'+ic("x")+'</button></div>'+
    '<div class="market-refine"><div class="market-location">'+ic("pin")+'<select id="marketCity" aria-label="Ville"><option value="">Toute la Guinée</option>'+CITIES.map(c=>'<option '+(c===marketCity?"selected":"")+'>'+esc(c)+'</option>').join("")+'</select></div>'+
    (!shops&&!couriers?'<select id="marketKind" aria-label="Type d’annonce"><option value="">Tous types</option>'+[["vente","Vente"],["location","Location"],["service","Service"]].map(([v,t])=>'<option value="'+v+'" '+(marketKind===v?"selected":"")+'>'+t+'</option>').join("")+'</select>':"")+'</div></div></section>'+
    (couriers?'<div class="courier-intro"><div><b>Livraison indépendante</b><small>Comparez les zones et les tarifs, puis contactez un livreur.</small></div>'+btn("Proposer mes livraisons","courierPublish","small","plus")+'</div>':"")+
    (home?'<section class="madina-category-section"><div class="madina-section-heading"><h2>Catégories</h2></div><div class="market-categories" aria-label="Catégories"><button class="category-tile '+(!marketCat?"active":"")+'" data-action="marketCat:all" aria-pressed="'+(!marketCat)+'"><span>'+ic("home")+'</span><b>Tout</b></button>'+CATS.map(([c,i],idx)=>'<button class="category-tile cat-'+idx+' '+(marketCat===c?"active":"")+'" data-action="marketCat:'+esc(c)+'" aria-pressed="'+(marketCat===c)+'"><span>'+ic(i)+'</span><b>'+esc(c)+'</b></button>').join("")+'<button type="button" class="category-tile training-category" data-action="trainBrowse"><span>'+ic("graduate")+'</span><b>Formations</b></button></div></section>':"")+
    '<div class="market-results-head"><h2>'+(couriers?"Livreurs disponibles":shops?"Les boutiques":favorites?"Annonces enregistrées":marketCat||"Annonces récentes")+'</h2><div class="market-result-actions">'+(!shops&&!couriers?btn("Filtres"+(marketFilterCount()?" · "+marketFilterCount():""),"marketFilters","small","settings")+btn("Trier","marketSort","small","swap"):btn("Actualiser","marketReload","small"))+'</div></div><div id="marketApplied">'+marketActiveFilters()+'</div><div id="marketResults">'+marketResults(list)+'</div>';
}
function marketFilterCount(){return Number(marketMin!==""||marketMax!=="")+Number(Boolean(marketCondition))}
function marketFiltered(){return Boolean(marketQ.trim()||marketCity||(marketTab!=="boutiques"&&(marketCat||marketKind||marketFilterCount()||marketSort!=="recent")))}
function resetMarketFilters(){marketQ=marketCity=marketCat=marketKind=marketMin=marketMax=marketCondition="";marketSort="recent"}
function marketActiveFilters(){
 const parts=[];
 if(marketCity)parts.push(["city",marketCity]);
 if(marketTab!=="boutiques"){
  if(marketCat)parts.push(["category",marketCat]);
  if(marketKind)parts.push(["kind",({vente:"À vendre",location:"À louer",service:"Services"})[marketKind]]);
  if(marketMin!==""||marketMax!=="")parts.push(["price",marketMin!==""&&marketMax!==""?money(Number(marketMin))+" – "+money(Number(marketMax)):marketMin!==""?"Dès "+money(Number(marketMin)):"Jusqu’à "+money(Number(marketMax))]);
  if(marketCondition)parts.push(["condition",marketCondition==="neuf"?"Neuf":"Occasion"]);
  if(marketSort!=="recent")parts.push(["sort",marketSort==="cheap"?"Prix croissant":"Prix décroissant"]);
 }
 return parts.length?'<div class="market-applied" aria-label="Filtres actifs">'+parts.map(([key,v])=>'<button type="button" class="filter-chip" data-action="marketRemove:'+key+'" aria-label="Retirer '+esc(v)+'">'+esc(v)+ic("x")+'</button>').join("")+btn("Tout effacer","marketReset","small","x")+'</div>':"";
}
function marketRemoveFilter(key){
 switch(key){case"city":marketCity="";break;case"category":marketCat="";break;case"kind":marketKind="";break;case"price":marketMin=marketMax="";break;case"condition":marketCondition="";break;case"sort":marketSort="recent";break;default:return}
 render();loadMarket();
}
function marketFilterForm(){
 modal("Filtrer les annonces",'<div class="fields">'+field("min","Prix minimum (FG)",marketMin,"number","min=0 max=100000000000000 step=1 inputmode=numeric")+field("max","Prix maximum (FG)",marketMax,"number","min=0 max=100000000000000 step=1 inputmode=numeric")+selectField("condition","État", [["all","Tous"],["neuf","Neuf"],["occasion","Occasion"]],marketCondition||"all",true)+'</div>'+btn("Effacer les filtres","marketFilterClear","","x"),"Voir les résultats",fd=>{
  const minimum=String(fd.get("min")||""),maximum=String(fd.get("max")||"");
  for(const v of [minimum,maximum])if(v!==""&&(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))||Number(v)>1e14))throw Error("Prix non valide.");
  if(minimum!==""&&maximum!==""&&Number(minimum)>Number(maximum))throw Error("Le prix maximum doit être supérieur ou égal au minimum.");
  marketMin=minimum;marketMax=maximum;marketCondition=fd.get("condition")==="all"?"":String(fd.get("condition")||"");
  closeModal();render();loadMarket();
 });
}
function marketSortForm(){
  modal("Trier les annonces",'<div class="fields">'+selectField("sort","Trier par",[["recent","Plus récentes"],["cheap","Prix croissant"],["expensive","Prix décroissant"]],marketSort,true)+'</div>',"Appliquer",fd=>{
    const sort=String(fd.get("sort")||"recent");
    marketSort=["recent","cheap","expensive"].includes(sort)?sort:"recent";
    closeModal();render();loadMarket();
  });
}
function marketResetAdvanced(){marketMin=marketMax=marketCondition=""}
function marketOrder(){return ({cheap:"price.asc,created_at.desc,id.desc",expensive:"price.desc,created_at.desc,id.desc"})[marketSort]||"created_at.desc,id.desc"}
// Quote PostgREST logical-filter operands, preserving literal wildcard escaping.
function marketSearchFilter(query,shops=false){
  const pattern=marketTitleFilter(query).slice(6).replace(/\\/g,"\\\\").replace(/"/g,'\\"');
  return '('+(shops?['name','category','description','district','city']:['title','description','district','city','category','seller_name']).map(key=>key+'.ilike."'+pattern+'"').join(',')+')';
}
function shopTheme(s){return Object.prototype.hasOwnProperty.call(THEMES,s.theme)?"shop-theme-"+s.theme:"shop-theme-forest"}
function shopTile(s){return '<button class="shop-tile '+shopTheme(s)+'" data-action="shopView:'+esc(s.id)+'"><span class="shop-avatar">'+esc(s.name.slice(0,2).toUpperCase())+'</span><div><b>'+esc(s.name)+'</b><small>'+esc([s.category,s.city,s.district].filter(Boolean).join(" · "))+'</small></div>'+ic("market")+'</button>'}
function marketEmpty(icon,title,message,action,label,actionIcon){
  return '<div class="market-empty"><span class="market-empty-icon">'+ic(icon)+'</span><h2>'+esc(title)+'</h2><p>'+esc(message)+'</p>'+btn(label,action,"primary",actionIcon)+'</div>';
}
function marketResults(rows){
  if(marketError)return '<div class="notice warn">'+esc(marketError)+' '+btn("Réessayer","marketReload","small")+'</div>';
  if(marketBusy&&!rows.length)return '<div class="market-loading" role="status">'+ic("clock")+' Recherche…</div>';
  if(marketTab==="boutiques"){
    const shops=marketShops;
    if(shops.length)return '<div class="shops-grid">'+shops.map(shopTile).join("")+'</div>'+(!marketSample&&marketMore?'<div class="center-action">'+btn("Afficher plus","marketMore","","down")+'</div>':"");
    return marketFiltered()?marketEmpty("search","Aucune boutique trouvée","Essayez une autre recherche ou ville.","marketReset","Effacer les filtres","x"):empty("market","Aucune boutique publique","Créez votre vitrine pour être visible sur Madina Marché.","shopEdit","Créer ma vitrine");
  }
  if(rows.length)return '<div class="market-listings market-catalogue">'+rows.map(listingTile).join("")+'</div>'+(!marketSample&&marketMore?'<div class="center-action">'+btn("Afficher plus","marketMore","","down")+'</div>':"");
  if(marketTab==="livreurs"&&!marketFiltered())return marketEmpty("truck","Aucun livreur publié","Proposez votre service de livraison pour être trouvé par les commerçants.","courierPublish","Proposer mes livraisons","plus");
  if(marketFiltered())return marketEmpty("search","Aucun résultat","Essayez un autre mot ou élargissez votre recherche.","marketReset","Effacer les filtres","x");
  if(marketTab==="favoris")return marketEmpty("heart","Aucun favori","Touchez le cœur d’une annonce pour la retrouver.","browse:annonces","Explorer le marché","search");
  return '<div class="market-empty"><span class="market-empty-icon">'+ic("market")+'</span><h2>Le marché vous attend</h2><p>Publiez vos produits ou recherchez dans une catégorie.</p>'+btn("Publier une annonce","marketPublish","primary","plus")+'</div>';
}
function marketPage(){return marketBody()}
// Preserve already-rendered photos and focus when a background refresh yields
// identical content. The weak map is scoped to the current DOM, not persistent.
const marketMarkup=new WeakMap();
function replaceMarketMarkup(node,html){if(!node||marketMarkup.get(node)===html)return;marketMarkup.set(node,html);if(node.innerHTML!==html)node.innerHTML=html}
function refreshMarketView(){if(page!=="market"||!$("#marketResults"))return;replaceMarketMarkup($("#marketApplied"),marketActiveFilters());const base=marketSample?SAMPLE:marketRows;let rows=marketTab==="favoris"?base.filter(r=>marketFav.includes(r.id)):base;if(marketSample)rows=demoRows();replaceMarketMarkup($("#marketResults"),marketResults(rows))}

// PostgREST ILIKE: escape SQL pattern metacharacters instead of deleting them.
function marketTitleFilter(query){return "ilike.%"+query.trim().replace(/[\\%_*]/g,ch=>"\\"+ch)+"%"}
async function loadMarket(more=false){
  if(marketSample){refreshMarketView();return}
  if(more&&marketBusy)return;
  const seq=++marketEpoch;marketBusy=true;marketError="";
  if(!more){marketOffset=0;marketMore=false;marketRows=[];marketShops=[]}
  refreshMarketView();
  try{
    if(marketTab==="boutiques"){
      const params={select:SHOP_FIELDS,visible:"eq.true",order:"created_at.desc,id.desc",limit:"25",offset:String(marketOffset)};
      if(marketCity)params.city="eq."+marketCity;
      if(marketQ.trim())params.or=marketSearchFilter(marketQ,true);
      const results=await rest("cg_shops",params);if(seq!==marketEpoch)return;
      marketMore=results.length===25;marketShops=more?[...new Map([...marketShops,...results].map(r=>[r.id,r])).values()]:results;marketOffset+=results.length;
    }else{
      const params={select:LIST_FIELDS,status:"eq.published",hidden:"eq.false",order:marketOrder(),limit:"25",offset:String(marketOffset)};
      if(marketTab==="livreurs")params.delivery_option="eq.courier_service";
      if(marketCat)params.category="eq."+marketCat;
      if(marketCity)params.city="eq."+marketCity;
      if(marketKind)params.kind="eq."+marketKind;
      if(marketCondition)params.condition="eq."+marketCondition;
      if(marketMin!==""&&marketMax!=="")params.and="(price.gte."+Number(marketMin)+",price.lte."+Number(marketMax)+")";
      else if(marketMin!=="")params.price="gte."+Number(marketMin);
      else if(marketMax!=="")params.price="lte."+Number(marketMax);
      if(marketQ.trim())params.or=marketSearchFilter(marketQ);
      if(marketTab==="favoris"){const ids=marketFav.filter(v=>UUID_RE.test(v)).slice(0,100);if(!ids.length){marketRows=[];marketMore=false;return}params.id="in.("+ids.join(",")+")"}
      const results=await rest("cg_listings",params);if(seq!==marketEpoch)return;
      marketMore=results.length===25;marketRows=more?[...new Map([...marketRows,...results].map(r=>[r.id,r])).values()]:results;marketOffset+=results.length;
    }
  }catch(e){if(seq===marketEpoch)marketError=e.message}
  finally{if(seq===marketEpoch){marketBusy=false;refreshMarketView()}}
}
async function loadOwn(draw=true){if(!loginId()){ownRows=[];ownShop=null;if(draw&&page==="marketAccount")render();return}try{const id=loginId();const [a,b]=await Promise.all([rest("cg_listings",{select:LIST_FIELDS,owner_id:"eq."+id,order:"created_at.desc",limit:"250"},{auth:true}),rest("cg_shops",{select:SHOP_FIELDS,owner_id:"eq."+id,limit:"1"},{auth:true})]);if(loginId()!==id)return;ownRows=a;ownShop=b[0]||null;if(draw&&page==="marketAccount")render()}catch(e){toast(e.message,true);if(draw&&page==="marketAccount")render()}}
function marketAccountPage(){return heading("Mon compte","Votre boutique, vos annonces et vos messages.")+(!loginId()?'<section class="panel market-account-signin"><span class="market-empty-icon">'+ic("user")+'</span><h2>Vendre sur Madina Marché</h2><p>Achetez, vendez et discutez avec les vendeurs.</p>'+btn("Créer mon compte","auth:signup","primary","plus")+btn("Se connecter","auth:login","","lock")+'</section><div class="market-account-actions">'+quickTile("Gérer ma boutique","Compta · gestion hors connexion","lock","privateNav",true)+'</div>':'<div class="account-banner"><span class="shop-avatar">'+ic("user")+'</span><div><b>'+esc(sellerProfile().name||cgSession.user.email?.split("@")[0]||"Mon compte")+'</b><small>Identité non vérifiée</small></div>'+btn("Déconnexion","logout","small")+'</div><div class="market-account-actions">'+quickTile("Gérer ma boutique","Compta · stock, ventes, caisse et logements","lock","privateNav",true)+(typeof chatAction==="function"?quickTile("Messages","Échanges privés avec vos clients et vendeurs","message","chatInbox"):"")+quickTile("Publier","Vente, occasion, location ou formation","plus","marketPublish")+quickTile("Mon profil public","Nom, téléphone, ville","user","sellerProfileEdit")+quickTile(ownShop?"Modifier ma vitrine":"Créer une vitrine","Votre commerce public","market","shopEdit")+quickTile("Mes formations","Mes inscriptions et sessions publiées","graduate","trainMine")+(legacyAvailable()?quickTile("Récupérer mes anciennes données","Copier les données locales de cet appareil","download","importLegacy"):"")+'</div>'+(ownShop?'<section class="panel"><div class="panel-head"><h2>Ma vitrine</h2>'+btn("Voir la vitrine","shopView:"+ownShop.id,"small")+'</div>'+shopTile(ownShop)+'<p class="sub">'+(ownShop.visible?"Visible publiquement":"Non publiée")+'</p></section>':"")+'<section class="panel"><div class="panel-head"><h2>Mes annonces</h2>'+btn("Actualiser","ownReload","small")+'</div>'+(ownRows.length?ownRows.map(r=>'<div class="own-listing"><div class="own-thumb">'+(photoUrl(r.image_path)?'<img loading="lazy" src="'+esc(photoUrl(r.image_path))+'" alt="">':ic(CATS.find(c=>c[0]===r.category)?.[1]||"box"))+'</div><div><b>'+esc(r.title)+'</b><small>'+money(r.price)+' · '+esc(r.hidden?"Masquée":({published:"Publiée",sold:"Vendue / louée",archived:"Retirée",draft:"Brouillon"}[r.status]||r.status))+'</small></div><div class="own-actions">'+btn("Modifier","marketEdit:"+r.id,"small","edit")+(r.status==="published"?btn("Vendu","marketSold:"+r.id,"small","check")+btn("Retirer","marketArchive:"+r.id,"small","x"):!r.hidden?btn("Republier","marketRepublish:"+r.id,"small","up"):"")+'</div></div>').join(""):empty("box","Aucune annonce","Publiez un article depuis votre stock ou une annonce libre.","marketPublish","Publier"))+'</section>'+syncPanel())}
async function compressPhoto(file){if(!file||!file.size)return null;if(!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)||file.size>15000000)throw Error("Choisissez une image JPG, PNG ou WebP de moins de 15 Mo.");const url=URL.createObjectURL(file);try{const image=new Image();image.src=url;await image.decode();const scale=Math.min(1,900/Math.max(image.width,image.height));const canvas=document.createElement("canvas");canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);for(const q of [.78,.65,.52,.39,.27,.2]){const blob=await new Promise(r=>canvas.toBlob(r,"image/jpeg",q));if(blob&&blob.size<=180000)return blob}throw Error("Image trop volumineuse.")}catch(e){throw Error("Image illisible ou trop volumineuse. Essayez un JPG.")}finally{URL.revokeObjectURL(url)}}
async function uploadPhoto(file){const blob=await compressPhoto(file);if(!blob)return null;const p=loginId()+"/"+uid()+".jpg";await cgFetch("/storage/v1/object/cg-market-photos/"+p,{method:"POST",auth:true,raw:true,body:blob,headers:{"Content-Type":"image/jpeg","x-upsert":"false"}});return p}
async function deletePhoto(path){if(!photoUrl(path))return;try{await cgFetch("/storage/v1/object/cg-market-photos",{method:"DELETE",auth:true,body:{prefixes:[path]}})}catch{}}
function publishForm(prefill={},edit=null){requireAccount(()=>{
 const r=edit||prefill,profile=sellerProfile();
 if(edit?.hidden){toast("Annonce masquée par la modération.",true);return}
 const contact=edit?{name:sellerName(edit.seller_name),phone:phoneNorm(edit.public_phone),city:edit.city}:profile;
 if(!contact.name||!contact.phone){listingContactForm(()=>publishForm(prefill,edit));return}
 const wantsShop=!!(edit?edit.shop_id:(prefill.fromStock??ownShop?.visible))&&ownShop;
 const city=CITIES.includes(r.city)?r.city:contact.city;
 modal(edit?"Modifier l’annonce":"Publier une annonce",
 '<div class="fields simple-publish">'+
 '<div class="field full"><label for="marketPhoto">Photo (facultatif)</label><input id="marketPhoto" name="photo" type="file" accept="image/*">'+(photoUrl(r.image_path)?'<img class="edit-photo" src="'+esc(photoUrl(r.image_path))+'" alt="Photo actuelle">':"")+'</div>'+
 field("title",r.delivery_option==="courier_service"?"Nom du service de livraison":"Nom du produit",r.title||"","text",'required maxlength=120 placeholder="Ex. Riz parfumé 25 kg"',true)+
 field("price","Prix (FG)",r.price??"","number","required min=0 max=1000000000000 step=1 inputmode=numeric")+
 selectField("category","Catégorie",CATS.map(c=>[c[0],c[0]]),r.category||"Autres")+
 selectField("delivery_option","Remise / livraison",[["unspecified","À préciser avec le client"],["pickup","Retrait uniquement"],["delivery","Livraison possible par le vendeur"],["courier","Livraison via un livreur à convenir"],["courier_service","Je propose un service de livraison"]],r.delivery_option||"unspecified",true)+
 '<div class="field full"><label for="f_description">Description (facultatif)</label><textarea id="f_description" name="description" rows="2" maxlength="1800" placeholder="Quantité, caractéristiques…">'+esc(r.description||"")+'</textarea></div>'+
 '<details class="field full publish-options" '+(edit||r.kind&&r.kind!=="vente"?"open":"")+'><summary>Autres détails (type, état, lieu, unité)</summary><div class="fields">'+
 selectField("kind","Type",[["vente","À vendre"],["location","À louer"],["service","Service"]],r.kind||"vente")+
 selectField("condition","État",[["neuf","Neuf"],["occasion","Occasion"],["non_applicable","Sans objet"]],r.condition||"neuf")+
 field("price_unit","Prix par (facultatif)",r.price_unit||"","text",'maxlength=40 placeholder="carton, kg, mois"')+
 selectField("city","Ville",CITIES.map(c=>[c,c]),city||"Conakry")+
 field("district","Quartier / secteur",r.district||"","text","maxlength=100",true)+
 '</div></details>'+
 '<div class="field full seller-contact-preview"><span>'+ic("user")+'</span><div><b>'+esc(contact.name)+'</b><small>WhatsApp : +'+esc(contact.phone)+' · '+esc(city||"Conakry")+'</small><small>'+ (edit?"Contact de cette annonce":"Repris depuis votre profil") +'</small></div></div>'+
 '<input type="hidden" name="seller_name" id="f_seller_name" value="'+esc(contact.name)+'"><input type="hidden" name="public_phone" id="f_public_phone" value="'+esc(contact.phone)+'">'+
 (ownShop?'<label class="check-line full"><input type="checkbox" name="shop" '+(wantsShop?"checked":"")+'> Afficher dans ma boutique : '+esc(ownShop.name)+'</label>':"")+
 '</div><label class="check-line"><input type="checkbox" name="publishConsent" required> Je confirme que le nom, le téléphone, les photos et l’annonce seront publics.</label>',
 edit?"Enregistrer":"Publier",formAsync(async fd=>{const payload={title:titleCase(fd.get("title")),description:titleCase(fd.get("description")),category:fd.get("category"),kind:fd.get("kind"),delivery_option:fd.get("delivery_option")||"unspecified",condition:fd.get("condition"),price:amount(fd,"price"),price_unit:titleCase(fd.get("price_unit")),city:fd.get("city"),district:titleCase(fd.get("district")),seller_name:contact.name,public_phone:contact.phone,shop_id:fd.get("shop")==="on"?ownShop?.id:null,status:edit?.status||"published",image_path:edit?.image_path||null};if(!fd.get("publishConsent"))throw Error("Confirmez la publication.");if(payload.delivery_option==="courier_service"){payload.category="Services";payload.kind="service";payload.condition="non_applicable"}if(["delivery","courier"].includes(payload.delivery_option)&&payload.kind!=="vente")throw Error("La livraison de produits concerne une annonce de vente.");if(payload.title.length<3||payload.seller_name.length<2)throw Error("Titre ou nom trop court.");if(!Number.isInteger(payload.price))throw Error("Le prix doit être en francs entiers.");if(typeof submitV10Listing==="function"){await submitV10Listing(payload,fd,edit);return}if(!edit&&typeof submitV9Listing==="function"){await submitV9Listing(payload,fd);return}let uploaded=null;try{uploaded=await uploadPhoto(fd.get("photo"));if(uploaded)payload.image_path=uploaded;const result=await rest("cg_listings",edit?{id:"eq."+edit.id}:{},{method:edit?"PATCH":"POST",body:payload,auth:true,headers:{Prefer:"return=representation"}});if(!result?.length)throw Error("Aucune annonce enregistrée.");if(uploaded&&edit?.image_path)await deletePhoto(edit.image_path);closeModal();toast("Annonce enregistrée.");navTo("marketAccount");await loadOwn()}catch(e){if(uploaded)await deletePhoto(uploaded);throw e}}))})}
function shopForm(){requireAccount(()=>{const s=ownShop||{},p=prefs();modal(ownShop?"Modifier ma vitrine":"Créer une vitrine publique",'<div class="fields">'+field("name","Nom de la boutique",s.name||(db.shop!=="Mon commerce"?db.shop:""),"text","required maxlength=100",true)+field("category","Activité",s.category||p.business,"text","required maxlength=80")+selectField("city","Ville",CITIES.map(c=>[c,c]),s.city||"Conakry")+field("district","Quartier",s.district||"","text","maxlength=100")+field("phone","Téléphone public",s.public_phone?.replace(/^224/,"")||"","tel","required maxlength=20",true)+'<div class="field full"><label for="f_description">Présentation</label><textarea id="f_description" name="description" maxlength="500" rows="3">'+esc(s.description||"")+'</textarea></div>'+selectField("theme","Couleur",Object.entries(THEMES).map(([v,t])=>[v,t.label]),s.theme||p.theme)+selectField("visible","Visibilité",[["yes","Publique"],["no","Masquée"]],s.visible===false?"no":"yes")+'</div><label class="check-line"><input name="consent" type="checkbox" required> J’accepte de rendre ces informations visibles si ma boutique est publique.</label>',"Enregistrer",formAsync(async fd=>{if(!fd.get("consent"))throw Error("Confirmez la visibilité.");const payload={name:titleCase(fd.get("name")),category:titleCase(fd.get("category")),city:fd.get("city"),district:titleCase(fd.get("district")),public_phone:phoneNorm(fd.get("phone")),description:titleCase(fd.get("description")),theme:fd.get("theme"),visible:fd.get("visible")==="yes"};const result=await rest("cg_shops",ownShop?{id:"eq."+ownShop.id}:{},{method:ownShop?"PATCH":"POST",body:payload,auth:true,headers:{Prefer:"return=representation"}});if(!result?.length)throw Error("La vitrine n’a pas été enregistrée.");closeModal();navTo("marketAccount");await loadOwn();toast("Vitrine enregistrée.")}))})}
async function listingDetail(id,sample=false){try{let r=sample?SAMPLE.find(x=>x.id===id):lookupListing(id);if(!r&&!sample){if(!UUID_RE.test(id))return;const rs=await rest("cg_listings",{select:LIST_FIELDS,id:"eq."+id,status:"eq.published",hidden:"eq.false",limit:"1"});r=rs[0];if(r)rememberPublicDetail(r)}if(!r){toast("Annonce indisponible.",true);return}if(sample){modal(r.title,(typeof productGallery==="function"?productGallery(r):'<img class="detail-photo" src="'+esc(demoPhoto(r))+'" alt="'+esc(r.title)+'">')+'<div class="listing-detail" data-listing-id="'+esc(r.id)+'"><div class="demo-notice"><b>Annonce de démonstration · offre fictive</b></div><strong>'+money(r.price).replace(/ FG$/," GNF")+(r.price_unit?" / "+esc(r.price_unit):"")+'</strong><p>'+esc(r.category+" · "+r.city+" · "+r.district)+'</p><p>'+esc(r.description)+'</p></div>');return}if(!sample)rememberPublicDetail(r);const image=sample?demoPhoto(r):photoUrl(r.image_path),phone=/^224\d{9}$/.test(r.public_phone||"")?r.public_phone:"";modal(r.title,(typeof productGallery==="function"?productGallery(r):(image?'<img class="detail-photo" src="'+esc(image)+'" alt="'+esc(r.title)+'">':'<div class="detail-placeholder">'+ic(CATS.find(c=>c[0]===r.category)?.[1]||"box")+'</div>'))+'<div class="listing-detail" data-listing-id="'+esc(r.id)+'"><strong>'+money(r.price)+(r.price_unit?" / "+esc(r.price_unit):"")+'</strong><p>'+esc(r.category+" · "+r.city+(r.district?" · "+r.district:""))+'</p><section class="listing-description"><h3>Description</h3><p class="listing-desc">'+esc(r.description||"Aucune description.")+'</p></section><div class="seller-block"><span class="shop-avatar">'+ic("user")+'</span><div><b>'+esc(r.seller_name)+'</b><small>Vendeur non vérifié</small></div>'+(r.shop_id?btn("Vitrine","shopView:"+r.shop_id,"small"):"")+'</div>'+ (sample?'<div class="notice warn">Annonce fictive, aucun contact.</div>':('<div class="contact-grid v7-contacts">'+(typeof chatAction==="function"?btn("Envoyer un message","chatFrom:"+r.id,"primary","message"):"")+(phone?'<a class="btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+phone+'?text='+encodeURIComponent("Bonjour, je suis intéressé(e) par votre annonce sur Madina Marché : "+r.title+"\n"+publicLink(r.id))+'">'+ic("phone")+' WhatsApp</a><a class="btn" href="tel:+'+phone+'">Appeler</a>':'<small class="contact-unavailable">Numéro indisponible. Utilisez la messagerie.</small>')+'</div>')+'<div class="inline-actions">'+btn("Partager","marketShare:"+r.id,"","share")+btn("Signaler","marketReport:"+r.id,"small","warn")+'</div><div class="notice warn">Vérifiez le produit et le vendeur. N’envoyez aucun acompte à un inconnu. Aucun paiement ne transite par l’application.</div>')+'</div>')}catch(e){toast(e.message,true)}}
function shopLink(id){
 if(!UUID_RE.test(id))return "";
 const url=new URL(location.href);url.pathname=url.pathname.replace(/\/index\.html$/i,"/");url.search="";url.hash="";
 url.searchParams.set("boutique",id);return url.href;
}
function shopWhatsAppHref(shop){
 const url=shopLink(shop?.id||"");if(!url||shop?.visible!==true)return "";
 return "https://wa.me/?text="+encodeURIComponent(shop.name+" sur Madina Marché 🇬🇳\n"+url);
}
function shopShareWhatsApp(shop,label="Partager sur WhatsApp"){
 const href=shopWhatsAppHref(shop);return href?'<a class="btn small shop-wa-share" target="_blank" rel="noopener noreferrer" href="'+esc(href)+'">'+ic("message")+' '+esc(label)+'</a>':"";
}
function shopCatalogActive(state){return !!state&&shopCatalog===state&&state.form?.isConnected&&state.form===$("#modalForm")}
function shopCatalogResults(state){
 if(!shopCatalogActive(state))return;
 const root=state.form.querySelector("#shopCatalogResults");if(!root)return;
 const error=state.error?'<div class="notice warn">'+esc(state.error)+' '+btn("Réessayer","shopRetry","small")+'</div>':"";
 root.innerHTML=error+(state.rows.length?'<div class="market-listings">'+state.rows.map(listingTile).join("")+'</div>':state.busy?'<div class="market-loading" role="status">Recherche…</div>':state.error?"":'<div class="market-empty"><h2>'+(state.query?"Aucun résultat":"Aucun article publié")+'</h2><p>'+(state.query?"Essayez un autre mot.":"Revenez bientôt.")+'</p></div>')+(state.more?'<div class="center-action">'+btn(state.busy?"Chargement…":"Voir plus d’articles","shopMore","small","down")+'</div>':"");
}
async function shopCatalogLoad(state=shopCatalog,more=false){
 if(!state||!shopCatalogActive(state)||more&&(state.busy||!state.more))return;
 const seq=++state.seq;state.busy=true;state.error="";
 if(!more){state.rows=[];state.offset=0;state.more=false}
 shopCatalogResults(state);
 try{
  const params={select:LIST_FIELDS,shop_id:"eq."+state.id,status:"eq.published",hidden:"eq.false",order:state.sort==="cheap"?"price.asc,created_at.desc,id.desc":state.sort==="expensive"?"price.desc,created_at.desc,id.desc":"created_at.desc,id.desc",limit:"24",offset:String(state.offset)};
  if(state.query.trim())params.or=marketSearchFilter(state.query);
  const rows=await rest("cg_listings",params);
  if(!shopCatalogActive(state)||seq!==state.seq)return;
  state.rows=[...new Map([...state.rows,...rows].map(r=>[r.id,r])).values()];state.offset+=rows.length;state.more=rows.length===24;
 }catch(e){if(shopCatalogActive(state)&&seq===state.seq)state.error=e.message}
 finally{if(shopCatalogActive(state)&&seq===state.seq){state.busy=false;shopCatalogResults(state)}}
}
async function shopView(id){
 if(!UUID_RE.test(id))return;
 clearTimeout(shopCatalogTimer);
 modal("Boutique",'<p class="market-loading" role="status">Chargement de la boutique…</p>');
 const form=$("#modalForm"),state={id,form,rows:[],offset:0,more:false,seq:0,busy:false,error:"",query:"",sort:"recent"};
 shopCatalog=state;
 try{
  const shops=await rest("cg_shops",{select:SHOP_FIELDS,id:"eq."+id,visible:"eq.true",limit:"1"});
  if(!shopCatalogActive(state))return;
  const s=shops[0];if(!s)throw Error("Cette boutique n’est plus disponible.");
  state.shop=s;
  const phone=/^224\d{9}$/.test(s.public_phone||"")?s.public_phone:"";
  modal(s.name,'<div class="shop-storefront '+shopTheme(s)+'"><div class="storefront-heading"><span class="shop-avatar">'+esc(s.name.slice(0,2).toUpperCase())+'</span><div><h2>'+esc(s.name)+'</h2><p>'+esc(s.category)+'</p><div class="storefront-location">'+ic("pin")+' '+esc([s.city,s.district].filter(Boolean).join(" · "))+'</div><div id="shopVerified"></div></div></div>'+(s.description?'<p class="storefront-description">'+esc(s.description)+'</p>':"")+'<div class="storefront-actions">'+(phone?'<a class="btn primary" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+phone+'?text='+encodeURIComponent("Bonjour, je découvre votre boutique sur Madina Marché : "+shopLink(id))+'">Écrire au vendeur</a><a class="btn" href="tel:+'+phone+'">Appeler</a>':"")+shopShareWhatsApp(s)+btn("Partager","shopShare:"+id,"small","share")+'</div></div><div class="storefront-tools"><h3>Articles proposés</h3><div class="storefront-filters"><label class="sr-only" for="shopCatalogSearch">Rechercher dans cette boutique</label><input id="shopCatalogSearch" type="search" maxlength="100" placeholder="Rechercher un article…"><label class="sr-only" for="shopCatalogSort">Trier les articles</label><select id="shopCatalogSort"><option value="recent">Plus récents</option><option value="cheap">Prix croissant</option><option value="expensive">Prix décroissant</option></select></div></div><div id="shopCatalogResults" aria-live="polite"></div>');
  state.form=$("#modalForm");state.form.closest(".modal")?.classList.add("shop-page");state.form.addEventListener("submit",e=>e.preventDefault());
  state.form.querySelector("#shopCatalogSearch").addEventListener("input",e=>{state.query=e.target.value;clearTimeout(shopCatalogTimer);state.seq++;state.busy=true;state.more=false;state.rows=[];shopCatalogResults(state);shopCatalogTimer=setTimeout(()=>shopCatalogLoad(state),350)});
  state.form.querySelector("#shopCatalogSort").addEventListener("change",e=>{state.sort=e.target.value;clearTimeout(shopCatalogTimer);shopCatalogLoad(state)});
  shopCatalogLoad(state);
  if(typeof refreshVerification==="function"){await refreshVerification([s]);if(shopCatalogActive(state))state.form.querySelector("#shopVerified").innerHTML=verifiedBadge(s)}
 }catch(e){if(shopCatalogActive(state)){closeModal();toast(e.message,true)}}
}
async function shareShop(id){
 if(!UUID_RE.test(id))return;
 const shop=ownShop?.id===id&&ownShop.visible===true?ownShop:shopCatalogActive(shopCatalog)&&shopCatalog.shop?.id===id?shopCatalog.shop:null;
 if(!shop||shop.visible!==true){toast("Cette boutique n’est pas disponible.",true);return}
 const url=shopLink(id);
 try{if(navigator.share){await navigator.share({title:shop.name+" · Madina Marché",text:shop.name+" sur Madina Marché",url});return}await navigator.clipboard.writeText(url);toast("Lien de la boutique copié.")}
 catch(e){if(e?.name==="AbortError")return;modal("Partager la boutique",'<div class="fields">'+field("url","Lien",url,"url","readonly",true)+'</div><div class="inline-actions">'+shopShareWhatsApp(shop)+'</div>')}
}
function refreshShopFavorite(id){
 document.querySelectorAll(".market-favorite[data-action]").forEach(b=>{if(b.dataset.action!=="marketFav:"+id)return;const yes=marketFav.includes(id);b.classList.toggle("selected",yes);b.setAttribute("aria-pressed",String(yes));b.setAttribute("aria-label",yes?"Retirer des favoris":"Ajouter aux favoris")});
}
function reportForm(id){requireAccount(()=>modal("Signaler cette annonce",'<div class="fields">'+selectField("reason","Motif",[["fraude","Suspicion d’arnaque"],["interdit","Produit interdit"],["trompeur","Annonce trompeuse"],["autre","Autre"]],"fraude",true)+field("note","Précision (facultatif)","","text","maxlength=300",true)+'</div>',"Envoyer le signalement",formAsync(async fd=>{await rest("cg_reports",{},{method:"POST",auth:true,body:{listing_id:id,reason:fd.get("reason"),note:titleCase(fd.get("note"))}});closeModal();toast("Signalement transmis.")})))}
async function updateListing(id,status){if(!loginId())return;try{const r=ownRows.find(x=>x.id===id);if(!r)return;if(status==="archived"&&!confirm("Retirer cette annonce du marché ?"))return;const body={status};const result=await rest("cg_listings",{id:"eq."+id},{method:"PATCH",auth:true,body,headers:{Prefer:"return=representation"}});if(!result?.length)throw Error("Modification refusée.");detailRows.delete(id);marketRows=marketRows.filter(x=>x.id!==id);if(typeof invalidatePublicListing==="function")invalidatePublicListing(id);await loadOwn();toast("Annonce mise à jour.")}catch(e){toast(e.message,true)}}
function cloudSave(){return runSync({manual:true})}
function cloudRestore(){return syncConflict?syncConflictModal():runSync({manual:true})}

async function shareListing(id){const url=publicLink(id);try{if(navigator.share){await navigator.share({title:"Madina Marché · Annonce",url});return}await navigator.clipboard.writeText(url);toast("Lien copié.")}catch{modal("Partager l’annonce",'<div class="fields">'+field("url","Lien",url,"url","readonly",true)+'</div>')}}
const beforeMarketAction=action;action=function(a){const [k,v]=a.split(":");switch(k){
case"marketPublish":{if(v&&product(v)){const p=product(v);publishForm({title:p.name,price:p.price,price_unit:unit(p),category:CATS.some(c=>c[0]===p.category)?p.category:"Autres",kind:"vente",condition:"neuf",fromStock:true,stockId:p.id});return}publishForm();return}
case"marketEdit":{const r=ownRows.find(x=>x.id===v);if(r)publishForm({},r);return}
case"marketSold":updateListing(v,"sold");return;case"marketArchive":updateListing(v,"archived");return;case"marketRepublish":updateListing(v,"published");return;
case"marketDetail":listingDetail(v);return;case"sampleDetail":listingDetail(v,true);return;case"marketShare":shareListing(v);return;case"marketReport":reportForm(v);return;case"shopView":shopView(v);return;case"shopEdit":shopForm();return;
case"shopMore":shopCatalogLoad(shopCatalog,true);return;case"shopRetry":shopCatalogLoad(shopCatalog);return;case"shopShare":shareShop(v);return;case"marketRemove":marketRemoveFilter(v);return;
case"marketFav":if(!UUID_RE.test(v))return;marketFav=marketFav.includes(v)?marketFav.filter(x=>x!==v):[...marketFav,v].slice(-100);if(!saveFavorites())toast("Favori non enregistré sur cet appareil.",true);if(marketTab==="favoris")loadMarket();refreshShopFavorite(v);if(marketTab!=="favoris"&&page==="market"){const results=$("#marketResults");if(results)marketMarkup.set(results,marketResults(marketRows))}return;
case"marketCat":marketCat=v==="all"?"":v;marketTab="annonces";render();loadMarket();return;case"marketTab":if(marketSample)setDemoMode(false);marketTab=v;render();loadMarket();return;
case"marketFilters":marketFilterForm();return;case"marketSort":marketSortForm();return;case"marketFilterClear":marketResetAdvanced();closeModal();render();loadMarket();return;case"marketReset":resetMarketFilters();render();loadMarket();return;case"marketClear":marketQ="";if($("#marketSearch")){$("#marketSearch").value="";$("#marketSearch").focus()}if($(".market-clear"))$(".market-clear").hidden=true;clearTimeout(marketTimer);loadMarket();return;case"marketReload":loadMarket();return;case"marketMore":loadMarket(true);return;case"marketSample":setDemoMode(true);render();return;case"marketSampleOff":setDemoMode(false);render();loadMarket();return;
case"sellerProfileEdit":listingContactForm();return;case"auth":authForm(v);return;case"logout":logout();return;case"ownReload":loadOwn();return;case"privateNav":closeModal();navTo("dashboard");return;case"rentalNav":closeModal();navTo("rentals");return;case"cloudSave":cloudSave();return;case"cloudRestore":cloudRestore();return;
case"copyRecovery":if(!window.cgRecovery)return;if(!navigator.clipboard){formError("Notez le code puis appuyez sur « J’ai déjà noté le code ».");return}navigator.clipboard.writeText(window.cgRecovery).then(()=>{toast("Code copié. Gardez-le en lieu sûr.");recoveryFinish()}).catch(()=>formError("Notez le code puis appuyez sur « J’ai déjà noté le code »."));return;
case"recoveryDone":if(window.cgRecovery)recoveryFinish();return;
default:beforeMarketAction(a)}};
let marketTimer;document.addEventListener("input",e=>{if(e.target.id==="marketSearch"){marketQ=e.target.value;if($(".market-clear"))$(".market-clear").hidden=!marketQ;clearTimeout(marketTimer);marketTimer=setTimeout(()=>marketSample?refreshMarketView():loadMarket(),350)}});document.addEventListener("change",e=>{if(e.target.id==="marketCity"){marketCity=e.target.value;loadMarket()}if(e.target.id==="marketKind"){marketKind=e.target.value;loadMarket()}});
const oldProductActions=productActions;productActions=function(p){return oldProductActions(p)+(!p.archived?btn("Publier","marketPublish:"+p.id,"small","market"):"")};

// CSP-compatible image failure handling; the square card stays the same size.
document.addEventListener("error",event=>{
 const img=event.target;
 if(!img?.classList?.contains("market-cover-image"))return;
 const placeholder=document.createElement("span");placeholder.className="market-image-placeholder";placeholder.setAttribute("role","img");placeholder.setAttribute("aria-label","Photo indisponible");placeholder.innerHTML=ic("box");img.replaceWith(placeholder);
},true);


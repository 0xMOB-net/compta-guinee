"use strict";
// Madina Académie: public courses; private learner registrations and organizer roster.
Object.assign(icons,{
  graduate:'<path d="m2 10 10-5 10 5-10 5-10-5Zm4 2v5c3 2 9 2 12 0v-5m4-2v6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2m1-15a3 3 0 0 1 0 6m5 9v-2a5 5 0 0 0-3-4"/>',
  sofa:'<path d="M5 12V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4M4 13a2 2 0 0 0-2 2v3h20v-3a2 2 0 0 0-4 0v1H6v-1a2 2 0 0 0-2-2Zm1 5v2m14-2v2"/>'
});
const TRAIN_DOMAINS=["Commerce","Numérique","Agriculture","Langues","Métiers","Études","Autres"];
const TRAIN_FORMATS=[["presentiel","Présentiel"],["online","En ligne"],["hybrid","Hybride"]];
const TRAIN_FIELDS="id,title,description,domain,format,city,venue,starts_on,starts_at,duration,fee,capacity,organizer,image_path,status,hidden,created_at";
const ENROLL_FIELDS="id,training_id,applicant_name,phone,note,status,course_title,course_date,organizer,created_at";
const ENROLL_LABELS={pending:"En attente",accepted:"Place confirmée",declined:"Non retenue",cancelled:"Annulée"};
let trainingRows=[],trainQ="",trainDomain="",trainCity="",trainFormat="",trainFree=false,trainBusy=false,trainError="",trainMore=false,trainOffset=0,trainEpoch=0,trainTimer=null;
let ownedTrainings=[],myEnrollments=[],trainAccountOwner=null,trainAccountBusy=false,trainAccountError="",trainAccountEpoch=0;
const trainingToday=()=>new Date().toISOString().slice(0,10); // Guinea: UTC year/month/day.
const trainFee=v=>Number(v)===0?"Gratuit":money(v);
const trainFormatLabel=v=>TRAIN_FORMATS.find(x=>x[0]===v)?.[1]||"Formation";
const trainDate=t=>shortDate(t.starts_on)+(t.starts_at?" · "+String(t.starts_at).slice(0,5):"");
function trainingPattern(s){const pattern=marketTitleFilter(s).slice(6).replace(/\\/g,"\\\\").replace(/"/g,'\\"');return '(title.ilike."'+pattern+'",description.ilike."'+pattern+'",organizer.ilike."'+pattern+'")'}
function trainingTile(t){
  const img=photoUrl(t.image_path);
  return '<button type="button" class="training-card" data-action="trainDetail:'+esc(t.id)+'"><div class="training-cover '+(img?"has-photo":"")+'">'+(img?'<img loading="lazy" decoding="async" src="'+esc(img)+'" alt="">':ic("graduate"))+'<span class="training-cover-tag">'+esc(t.domain)+'</span></div><div class="training-card-body"><span class="training-date">'+ic("calendar")+' '+esc(trainDate(t))+'</span><h2>'+esc(t.title)+'</h2><p>'+esc(t.organizer)+'</p><div class="training-meta">'+ic(t.format==="online"?"phone":"pin")+' '+esc(t.format==="online"?"En ligne":t.city+' · '+trainFormatLabel(t.format))+'</div><div class="training-card-bottom"><strong>'+trainFee(t.fee)+'</strong><span>Voir la formation '+ic("search")+'</span></div></div></button>';
}
function trainReset(){trainQ=trainDomain=trainCity=trainFormat="";trainFree=false;}
function trainingPage(){
  const filter=(id,label,options,value)=>'<select id="'+id+'" aria-label="'+label+'"><option value="">'+label+'</option>'+options.map(([v,t])=>'<option value="'+esc(v)+'" '+(value===v?"selected":"")+'>'+esc(t)+'</option>').join("")+'</select>';
  return '<section class="training-hero"><button class="training-back" data-action="marketNav">'+ic("market")+' Marché</button><div class="training-heading"><div><h1>Formations</h1><p>Apprendre un métier. Développer son activité.</p></div><span class="training-hero-icon">'+ic("graduate")+'</span></div><div class="market-search-field">'+ic("search")+'<input id="trainingSearch" type="text" inputmode="search" maxlength="100" autocomplete="off" placeholder="Cours, métier, organisme…" aria-label="Rechercher une formation" value="'+esc(trainQ)+'"><button type="button" data-action="trainClear" class="market-clear" aria-label="Effacer la recherche" '+(!trainQ?"hidden":"")+'>'+ic("x")+'</button></div><div class="training-filters">'+filter("trainDomain","Domaine",TRAIN_DOMAINS.map(x=>[x,x]),trainDomain)+filter("trainCity","Toute la Guinée",CITIES.map(x=>[x,x]),trainCity)+filter("trainFormat","Tous formats",TRAIN_FORMATS,trainFormat)+'<button type="button" class="train-free '+(trainFree?"active":"")+'" aria-pressed="'+trainFree+'" data-action="trainFree">Gratuit</button></div></section><div class="market-results-head"><h2>Sessions à venir</h2>'+btn("Publier","trainPublish","primary small","plus")+'</div><div id="trainingResults">'+trainingResults()+'</div>';
}
function trainingResults(){
  if(trainError)return '<div class="notice warn">'+esc(trainError)+' '+btn("Réessayer","trainReload","small")+'</div>';
  if(trainBusy&&!trainingRows.length)return '<div class="market-loading" role="status">'+ic("clock")+' Recherche…</div>';
  if(trainingRows.length)return '<div class="training-grid">'+trainingRows.map(trainingTile).join("")+'</div>'+(trainMore?'<div class="center-action">'+btn("Afficher plus","trainMore","","down")+'</div>':"");
  if(trainQ||trainDomain||trainCity||trainFormat||trainFree)return marketEmpty("search","Aucune formation trouvée","Essayez un autre domaine ou une autre ville.","trainReset","Effacer les filtres","x");
  return marketEmpty("graduate","Les prochaines formations seront ici","Vous animez une formation ? Ouvrez les inscriptions.","trainPublish","Publier une formation","plus");
}
function refreshTrainView(){if(page==="trainings"&&$("#trainingResults"))$("#trainingResults").innerHTML=trainingResults()}
async function loadTrainings(more=false){
  if(more&&trainBusy)return;
  const seq=++trainEpoch;trainBusy=true;trainError="";
  if(!more){trainOffset=0;trainMore=false;trainingRows=[]}
  refreshTrainView();
  try{
    const params={select:TRAIN_FIELDS,status:"eq.open",hidden:"eq.false",starts_on:"gte."+trainingToday(),order:"starts_on.asc,id.asc",limit:"24",offset:String(trainOffset)};
    if(trainDomain)params.domain="eq."+trainDomain;
    if(trainCity)params.city="eq."+trainCity;
    if(trainFormat)params.format="eq."+trainFormat;
    if(trainFree)params.fee="eq.0";
    if(trainQ.trim())params.or=trainingPattern(trainQ);
    const rows=await rest("cg_trainings",params);
    if(seq!==trainEpoch)return;trainingRows=more?[...trainingRows,...rows]:rows;trainOffset+=rows.length;trainMore=rows.length===24;
  }catch(e){if(seq===trainEpoch)trainError=e.message}
  finally{if(seq===trainEpoch){trainBusy=false;refreshTrainView()}}
}
function trainingPublishChooser(){
  modal("Que souhaitez-vous publier ?",'<div class="publish-choices">'+quickTile("Un produit ou un service","Vente, occasion, logement, prestation","market","publishListing",true)+quickTile("Une formation","Cours, atelier, stage ou séminaire","graduate","trainPublish")+'</div>');
}
function trainingForm(existing=null){
  requireAccount(()=>{
    const t=existing||{},p=prefs();
    modal(existing?"Modifier la formation":"Publier une formation",
      '<div class="fields">'+field("title","Titre de la formation",t.title||"","text",'required minlength=5 maxlength=120 placeholder="Ex. Gestion de stock pour commerçants"',true)+
      selectField("domain","Domaine",TRAIN_DOMAINS.map(v=>[v,v]),t.domain||"Commerce")+selectField("format","Format",TRAIN_FORMATS,t.format||"presentiel")+
      field("starts_on","Date de début",t.starts_on||trainingToday(),"date",'required min="'+trainingToday()+'"')+
      field("starts_at","Heure (facultative)",t.starts_at?String(t.starts_at).slice(0,5):"","time")+
      field("duration","Durée",t.duration||"","text",'required minlength=2 maxlength=80 placeholder="Ex. 2 jours"',true)+
      selectField("city","Ville",CITIES.map(v=>[v,v]),t.city||"Conakry")+
      field("venue","Lieu public (facultatif)",t.venue||"","text","maxlength=160 placeholder=\"Salle, quartier\"")+
      field("fee","Prix par participant (FG)",t.fee??0,"number","required min=0 max=1000000000000 step=1 inputmode=numeric")+
      field("capacity","Places maximum",t.capacity??20,"number","required min=1 max=500 step=1 inputmode=numeric")+
      field("organizer","Nom de l’organisme / formateur",t.organizer||(ownShop?.name||((db.shop!=="Mon commerce")?db.shop:"")),"text","required minlength=2 maxlength=100",true)+
      '<div class="field full"><label for="f_description">Programme et prérequis</label><textarea id="f_description" name="description" rows="4" minlength="10" maxlength="2500" required>'+esc(t.description||"")+'</textarea></div><div class="field full"><label for="trainingPhoto">Photo publique (facultative)</label><input id="trainingPhoto" name="photo" type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif">'+(photoUrl(t.image_path)?'<img class="edit-photo" src="'+esc(photoUrl(t.image_path))+'" alt="Photo actuelle">':"")+'</div></div>'+
      '<label class="check-line"><input type="checkbox" name="trainingConsent" required> Je confirme que ces informations sont exactes et peuvent être publiées.</label><p class="sub">Les inscriptions sont des demandes à confirmer. Aucun paiement ne passe par Madina Marché.</p>',
      existing?"Enregistrer":"Publier la formation",formAsync(async fd=>{
        const owner=loginId(),text=name=>String(fd.get(name)||"").trim();
        if(!owner)throw Error("Connectez-vous.");
        const date=text("starts_on"),fee=Number(fd.get("fee")),capacity=Number(fd.get("capacity"));
        if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date<trainingToday())throw Error("Choisissez une date à venir.");
        if(!Number.isSafeInteger(fee)||fee<0||fee>1e12||!Number.isSafeInteger(capacity)||capacity<1||capacity>500)throw Error("Prix ou capacité invalide.");
        if(text("title").length<5||text("description").length<10||text("organizer").length<2)throw Error("Complétez le titre, le programme et le formateur.");
        if(!fd.get("trainingConsent"))throw Error("Confirmez la publication.");
        let newPath=null;
        try{
          const file=fd.get("photo");if(file?.size)newPath=await uploadPhoto(file);
          if(loginId()!==owner)throw Error("Compte changé.");
          const body={title:text("title"),description:text("description"),domain:text("domain"),format:text("format"),city:text("city"),venue:text("venue"),starts_on:date,starts_at:text("starts_at")||null,duration:text("duration"),fee,capacity,organizer:text("organizer"),image_path:newPath||t.image_path||null};
          const rows=await rest("cg_trainings",existing?{id:"eq."+t.id,owner_id:"eq."+owner,select:"id"}:{select:"id"},{auth:true,method:existing?"PATCH":"POST",body,headers:{Prefer:"return=representation"}});
          if(!rows?.length)throw Error("Publication non confirmée.");
        }catch(e){if(newPath&&loginId()===owner)await deletePhoto(newPath);throw e}
        if(newPath&&t.image_path&&loginId()===owner)await deletePhoto(t.image_path);
        closeModal();toast(existing?"Formation modifiée.":"Formation publiée.");navTo("trainingAccount");
      }));
  });
}
async function fetchTraining(id,{owned=false}={}){
  if(!UUID_RE.test(id))throw Error("Formation introuvable.");
  const params={select:TRAIN_FIELDS,id:"eq."+id,limit:"1"};
  if(owned){if(!loginId())throw Error("Connectez-vous.");params.owner_id="eq."+loginId()}else{params.hidden="eq.false";params.status="in.(open,closed)"}
  const rows=await rest("cg_trainings",params,{auth:owned});
  if(!rows?.length)throw Error("Formation indisponible.");
  return rows[0];
}
function trainingEnrollmentBadge(status){return '<span class="enrollment-tag '+esc(status)+'">'+esc(ENROLL_LABELS[status]||status)+'</span>'}
async function trainingDetail(id){
  try{
    const t=await fetchTraining(id),owner=loginId();
    let enrollment=null,isOwner=false;
    if(owner){
      const [a,b]=await Promise.all([rest("cg_training_enrollments",{select:"id,status",training_id:"eq."+id,applicant_id:"eq."+owner,limit:"1"},{auth:true}),rest("cg_trainings",{select:"id",id:"eq."+id,owner_id:"eq."+owner,limit:"1"},{auth:true})]);
      if(loginId()!==owner)return;enrollment=a[0]||null;isOwner=Boolean(b.length);
    }
    const open=t.status==="open"&&t.starts_on>=trainingToday(),img=photoUrl(t.image_path);
    modal(t.title,(img?'<img class="detail-photo" src="'+esc(img)+'" alt="">':'<div class="training-detail-cover">'+ic("graduate")+'</div>')+
      '<div class="training-detail"><strong>'+trainFee(t.fee)+'</strong><div class="training-facts"><span>'+ic("calendar")+' '+esc(trainDate(t))+'</span><span>'+ic("clock")+' '+esc(t.duration)+'</span><span>'+ic("pin")+' '+esc(trainFormatLabel(t.format)+(t.format==="online"?"":" · "+t.city+(t.venue?" · "+t.venue:"")))+'</span><span>'+ic("people")+' '+num(t.capacity)+' places maximum</span></div><h3>Programme</h3><div class="listing-desc">'+esc(t.description)+'</div><div class="seller-block"><span class="shop-avatar">'+ic("graduate")+'</span><div><b>'+esc(t.organizer)+'</b><small>Formateur non vérifié</small></div></div>'+
      (isOwner?btn("Gérer mes formations","trainMine","primary","graduate"):enrollment?trainingEnrollmentBadge(enrollment.status)+btn("Mes inscriptions","trainMine","small","user"):open?btn("Demander une inscription","trainEnroll:"+id,"primary","plus"):'<div class="notice">Inscriptions fermées.</div>')+
      '<div class="inline-actions">'+btn("Partager","trainShare:"+id,"small","share")+btn("Signaler","trainReport:"+id,"small","warn")+'</div><p class="sub">Vérifiez l’organisateur. La demande ne garantit pas une place et ne déclenche aucun paiement.</p></div>');
  }catch(e){toast(e.message,true)}
}
function trainingEnroll(id){
  requireAccount(async()=>{
    try{
      const t=await fetchTraining(id);
      if(t.status!=="open"||t.starts_on<trainingToday())throw Error("Les inscriptions sont fermées.");
      modal("Demander une inscription",'<div class="training-enroll-summary"><b>'+esc(t.title)+'</b><span>'+esc(trainDate(t))+' · '+trainFee(t.fee)+'</span></div><div class="fields">'+field("applicant_name","Nom et prénom","","text","required minlength=2 maxlength=100 autocomplete=name",true)+field("phone","Téléphone guinéen","","tel",'required maxlength=20 autocomplete=tel placeholder="+224…"',true)+'<div class="field full"><label for="f_note">Message (facultatif)</label><textarea id="f_note" name="note" rows="2" maxlength="500"></textarea></div></div><label class="check-line"><input type="checkbox" name="enrollConsent" required> J’accepte de transmettre mon nom, mon téléphone et mon message uniquement à cet organisateur pour mon inscription.</label><p class="sub">L’organisateur devra confirmer votre place. Aucun paiement en ligne.</p>',"Envoyer ma demande",formAsync(async fd=>{
        if(!fd.get("enrollConsent"))throw Error("Votre accord est nécessaire.");
        const name=String(fd.get("applicant_name")||"").trim();
        if(name.length<2)throw Error("Indiquez votre nom.");
        const body={training_id:id,applicant_name:name,phone:phoneNorm(fd.get("phone")),note:String(fd.get("note")||"").trim()};
        const rows=await rest("cg_training_enrollments",{select:"id,status"},{auth:true,method:"POST",body,headers:{Prefer:"return=representation"}});
        if(!rows?.length)throw Error("Demande non confirmée.");
        closeModal();toast("Demande envoyée.");navTo("trainingAccount");
      }));
    }catch(e){toast(e.message,true)}
  });
}
function clearTrainingAccount(){
  trainAccountEpoch++;ownedTrainings=[];myEnrollments=[];trainAccountOwner=null;trainAccountError="";trainAccountBusy=false;
}
async function loadTrainingAccount(){
  const owner=loginId(),seq=++trainAccountEpoch;
  if(!owner){clearTrainingAccount();if(page==="trainingAccount")render();return}
  if(trainAccountOwner!==owner){ownedTrainings=[];myEnrollments=[];trainAccountOwner=owner}
  trainAccountBusy=true;trainAccountError="";if(page==="trainingAccount")render();
  try{
    const [a,b]=await Promise.all([rest("cg_trainings",{select:TRAIN_FIELDS,owner_id:"eq."+owner,order:"created_at.desc",limit:"100"},{auth:true}),rest("cg_training_enrollments",{select:ENROLL_FIELDS,applicant_id:"eq."+owner,order:"created_at.desc",limit:"200"},{auth:true})]);
    if(seq!==trainAccountEpoch||loginId()!==owner)return;ownedTrainings=a;myEnrollments=b;
  }catch(e){if(seq===trainAccountEpoch)trainAccountError=e.message}
  finally{if(seq===trainAccountEpoch&&loginId()===owner){trainAccountBusy=false;if(page==="trainingAccount"&&!$("#modal")?.innerHTML)render()}}
}
function trainingAccountPage(){
  if(!loginId())return heading("Mes formations","Connectez-vous pour suivre vos inscriptions.")+btn("Se connecter","auth:login","primary","lock");
  if(trainAccountOwner!==loginId())return heading("Mes formations","")+'<div class="market-loading" role="status">Chargement…</div>';
  return heading("Mes formations","")+'<div class="training-account-head"><button class="btn" data-action="trainBrowse">'+ic("search")+' Explorer</button>'+btn("Publier une formation","trainPublish","primary","plus")+'</div>'+
    (trainAccountError?'<div class="notice warn">'+esc(trainAccountError)+' '+btn("Réessayer","trainMine","small")+'</div>':trainAccountBusy?'<div class="market-loading" role="status">Actualisation…</div>':"")+
    '<section class="panel"><div class="panel-head"><h2>Mes inscriptions</h2></div>'+(myEnrollments.length?myEnrollments.map(r=>'<div class="training-account-row"><div><b>'+esc(r.course_title)+'</b><small>'+esc(shortDate(r.course_date)+" · "+r.organizer)+'</small>'+trainingEnrollmentBadge(r.status)+'</div><div class="inline-actions">'+btn("Voir","trainDetail:"+r.training_id,"small")+(["pending","accepted"].includes(r.status)?btn("Annuler","trainCancel:"+r.id,"small danger"):"")+'</div></div>').join(""):empty("graduate","Aucune inscription","Retrouvez vos demandes et places confirmées ici.","trainBrowse","Explorer"))+'</section>'+
    '<section class="panel"><div class="panel-head"><h2>Formations publiées</h2></div>'+(ownedTrainings.length?ownedTrainings.map(t=>'<div class="training-account-row"><div><b>'+esc(t.title)+'</b><small>'+esc(trainDate(t))+' · '+num(t.capacity)+' places</small><span class="enrollment-tag '+(t.hidden?"declined":t.status==="open"?"accepted":"pending")+'">'+(t.hidden?"Masquée":t.status==="open"?"Ouverte":t.status==="closed"?"Fermée":"Retirée")+'</span></div><div class="inline-actions">'+btn("Inscriptions","trainRoster:"+t.id,"small primary","people")+(!t.hidden?btn("Modifier","trainEdit:"+t.id,"small","edit")+(t.status==="open"?btn("Fermer","trainStatus:"+t.id+":closed","small"):btn("Rouvrir","trainStatus:"+t.id+":open","small")):"")+'</div></div>').join(""):empty("graduate","Aucune formation publiée","Créez une session et recevez les demandes.","trainPublish","Publier"))+'</section>';
}
async function trainingRoster(id,offset=0){
  try{
    const owner=loginId(),t=await fetchTraining(id,{owned:true});
    const [rows,accepted]=await Promise.all([rest("cg_training_enrollments",{select:ENROLL_FIELDS,training_id:"eq."+id,order:"created_at.asc,id.asc",limit:"50",offset:String(offset)},{auth:true}),rest("cg_training_enrollments",{select:"id",training_id:"eq."+id,status:"eq.accepted",limit:"500"},{auth:true})]);
    if(loginId()!==owner)return;
    const confirmed=accepted.length;
    modal("Inscriptions",'<div class="training-enroll-summary"><b>'+esc(t.title)+'</b><span>'+num(confirmed)+' / '+num(t.capacity)+' places confirmées</span></div><p class="sub">Les coordonnées sont privées. Utilisez-les uniquement pour cette formation.</p>'+
      (rows.length?rows.map(r=>'<div class="enrollment-row"><div><b>'+esc(r.applicant_name)+'</b><small><a href="tel:+'+esc(r.phone)+'">+'+esc(r.phone)+'</a></small>'+trainingEnrollmentBadge(r.status)+(r.note?'<p>'+esc(r.note)+'</p>':"")+'</div>'+(r.status==="pending"?'<div class="inline-actions">'+btn("Confirmer","trainDecide:"+r.id+":accepted:"+id,"small primary","check")+btn("Refuser","trainDecide:"+r.id+":declined:"+id,"small danger")+'</div>':"")+'</div>').join(""):empty("people","Aucune demande","Les inscriptions reçues apparaîtront ici."))+
      '<div class="inline-actions">'+(offset?btn("Précédent","trainRosterPage:"+id+":"+Math.max(0,offset-50),"small"):"")+(rows.length===50?btn("Suivant","trainRosterPage:"+id+":"+(offset+50),"small"):"")+'</div>');
  }catch(e){toast(e.message,true)}
}
async function trainingChangeEnrollment(id,status,trainingId=null){
  if(!UUID_RE.test(id)||!["accepted","declined","cancelled"].includes(status))return;
  if(status!=="accepted"&&!confirm(status==="cancelled"?"Annuler votre demande ou votre place ?":"Refuser cette demande ?"))return;
  try{
    const rows=await rest("cg_training_enrollments",{id:"eq."+id,select:"id,status"},{auth:true,method:"PATCH",body:{status},headers:{Prefer:"return=representation"}});
    if(!rows?.length)throw Error("Action non confirmée.");
    toast(status==="accepted"?"Place confirmée.":status==="cancelled"?"Inscription annulée.":"Demande refusée.");
    if(trainingId)trainingRoster(trainingId);else loadTrainingAccount();
  }catch(e){toast(e.message,true)}
}
async function trainingStatus(id,status){
  if(!UUID_RE.test(id)||!["open","closed"].includes(status))return;
  if(status==="closed"&&!confirm("Fermer les nouvelles inscriptions ? Les demandes déjà reçues restent disponibles."))return;
  try{
    const rows=await rest("cg_trainings",{id:"eq."+id,owner_id:"eq."+loginId(),select:"id,status"},{auth:true,method:"PATCH",body:{status},headers:{Prefer:"return=representation"}});
    if(!rows?.length)throw Error("Action non confirmée.");toast(status==="open"?"Inscriptions rouvertes.":"Inscriptions fermées.");loadTrainingAccount();
  }catch(e){toast(e.message,true)}
}
function trainingReport(id){
  requireAccount(()=>modal("Signaler la formation",'<div class="field"><label for="f_reason">Motif du signalement</label><textarea id="f_reason" name="reason" minlength="5" maxlength="500" required></textarea></div>',"Envoyer",formAsync(async fd=>{
    await rest("cg_training_reports",{},{auth:true,method:"POST",body:{training_id:id,reason:String(fd.get("reason")||"").trim()},headers:{Prefer:"return=minimal"}});
    closeModal();toast("Signalement enregistré.");
  })));
}
function trainingShare(id){
  if(!UUID_RE.test(id))return;
  const url=location.origin+location.pathname+"?formation="+encodeURIComponent(id);
  if(navigator.share){navigator.share({title:"Formation · Madina Marché",url}).catch(()=>{})}
  else if(navigator.clipboard)navigator.clipboard.writeText(url).then(()=>toast("Lien copié.")).catch(()=>toast("Copie indisponible.",true));
  else modal("Partager la formation",'<div class="field"><label>Lien</label><input readonly value="'+esc(url)+'"></div>');
}
function trainingAction(value){
  const [name,id,status,extra]=value.split(":");
  switch(name){
    case "trainBrowse":trainReset();navTo("trainings");return true;
    case "trainReload":loadTrainings();return true;
    case "trainMore":loadTrainings(true);return true;
    case "trainClear":trainQ="";if($("#trainingSearch")){$("#trainingSearch").value="";$("#trainingSearch").focus()}if($(".market-clear"))$(".market-clear").hidden=true;clearTimeout(trainTimer);loadTrainings();return true;
    case "trainReset":trainReset();render();loadTrainings();return true;
    case "trainFree":trainFree=!trainFree;render();loadTrainings();return true;
    case "trainPublish":trainingForm();return true;
    case "publishListing":closeModal();publishForm();return true;
    case "trainDetail":trainingDetail(id);return true;
    case "trainEnroll":trainingEnroll(id);return true;
    case "trainMine":requireAccount(()=>navTo("trainingAccount"));return true;
    case "trainEdit":fetchTraining(id,{owned:true}).then(trainingForm).catch(e=>toast(e.message,true));return true;
    case "trainRoster":trainingRoster(id);return true;
    case "trainRosterPage":if(/^\d+$/.test(status))trainingRoster(id,Number(status));return true;
    case "trainDecide":trainingChangeEnrollment(id,status,extra);return true;
    case "trainCancel":trainingChangeEnrollment(id,"cancelled");return true;
    case "trainStatus":trainingStatus(id,status);return true;
    case "trainShare":trainingShare(id);return true;
    case "trainReport":trainingReport(id);return true;
    default:return false;
  }
}
document.addEventListener("input",e=>{
  if(e.target.id!=="trainingSearch")return;
  trainQ=e.target.value;if($(".market-clear"))$(".market-clear").hidden=!trainQ;
  clearTimeout(trainTimer);trainTimer=setTimeout(()=>loadTrainings(),350);
});
document.addEventListener("change",e=>{
  const id=e.target.id;
  if(id==="trainDomain")trainDomain=e.target.value;
  else if(id==="trainCity")trainCity=e.target.value;
  else if(id==="trainFormat")trainFormat=e.target.value;
  else return;
  loadTrainings();
});

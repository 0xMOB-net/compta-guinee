"use strict";
// V17 — delivery coordination, public courier directory and store sharing.
// Only the order parties can see order contacts. A courier sees a minimal
// delivery request; address, phone, package/fees are agreed explicitly by chat.
const DELIVERY_FIELDS="id,order_id,courier_listing_id,requester_id,buyer_id,seller_id,courier_id,courier_name,order_title,city,status,created_at,updated_at,provider_code";
const deliveryLabels={pickup:"Retrait uniquement",delivery:"Livraison possible",courier:"Livreur à convenir",courier_service:"Service de livraison"};
const deliveryStatus={requested:"Demandée",accepted:"Acceptée",in_transit:"En cours de livraison",delivered:"Remise déclarée",declined:"Refusée",cancelled:"Annulée"};
let deliveryRows=[],deliveryFetchSeq=0;
const deliveryPending=new Map();
const deliveryActive=r=>["requested","accepted","in_transit","delivered"].includes(r.status);
function deliveryLabel(row){return Object.prototype.hasOwnProperty.call(deliveryLabels,row?.delivery_option)?deliveryLabels[row.delivery_option]:""}
function waLink(phone,message,label,cls="btn small"){return /^224\d{9}$/.test(phone||"")?'<a class="'+esc(cls)+'" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+phone+'?text='+encodeURIComponent(message)+'">'+ic("message")+' '+esc(label)+'</a>':""}
function deliveryBadge(row){const label=deliveryLabel(row);return label?'<span class="delivery-badge '+(row.delivery_option==="pickup"?"pickup":"")+'">'+ic("truck")+' '+esc(label)+'</span>':""}
const beforeDeliveryTile=listingTile;
listingTile=function(row){const html=beforeDeliveryTile(row);return deliveryLabel(row)?html.replace('</article>',deliveryBadge(row)+'</article>'):html};
const beforeDeliveryDetail=listingDetail;
listingDetail=async function(id,sample=false){
 await beforeDeliveryDetail(id,sample);
 const target=$(".listing-detail"),row=lookupListing(id);if(sample||!row||target?.dataset.listingId!==id)return;
 const opt=row.delivery_option,label=deliveryLabel(row)||"Livraison à confirmer";
 const note=opt==="courier_service"?"Prestataire indépendant. Confirmez le tarif, la zone, la disponibilité et les modalités avant toute remise.":opt==="pickup"?"Retrait chez le vendeur. Si besoin, convenez d’un retrait par un livreur.":opt==="delivery"?"Le vendeur indique pouvoir livrer. Confirmez le tarif et la zone.":opt==="courier"?"Choisissez un livreur avec le vendeur. Aucun frais de transport n’est inclus automatiquement.":"Demandez au vendeur si la livraison est possible.";
 target.insertAdjacentHTML("afterbegin",'<section class="delivery-detail"><div>'+ic("truck")+' <b>'+esc(label)+'</b></div><small>'+esc(note)+'</small>'+(opt!=="courier_service"?btn("Trouver un livreur","browse:livreurs","small","truck"):"")+'</section>');
};
function courierPublish(){publishForm({category:"Services",kind:"service",condition:"non_applicable",delivery_option:"courier_service",price_unit:"course"})}
function orderConfirmation(order,listing){
 const text="Bonjour, je viens d’envoyer une demande de commande sur Madina Marché pour "+listing.title+". Pouvez-vous confirmer la disponibilité et la remise ? "+publicLink(listing.id);
 modal("Commande transmise",'<div class="order-confirmation"><div class="order-confirm-icon">'+ic("check")+'</div><h3>Votre demande est enregistrée</h3><b>'+esc(order.title)+'</b><strong>'+money(orderTotal(order))+'</strong><p>Le vendeur doit confirmer la commande. Vous pouvez aussi le prévenir sur WhatsApp.</p><div class="inline-actions">'+waLink(listing.public_phone,text,"Prévenir sur WhatsApp","btn primary")+btn("Mes commandes","v9Orders","small","receipt")+'</div><small>Aucun message WhatsApp n’est envoyé automatiquement. Paiement et livraison à convenir.</small></div>');
}
async function copyShopLink(id){
 if(!ownShop?.visible||ownShop.id!==id)return;
 try{await navigator.clipboard.writeText(shopLink(id));toast("Lien de votre boutique copié.")}
 catch{modal("Lien de ma boutique",'<div class="fields">'+field("url","Copiez ce lien",shopLink(id),"url","readonly",true)+'</div>')}
}
const beforeDeliveryAccount=marketAccountPage;
marketAccountPage=function(){
 let html=beforeDeliveryAccount();if(!loginId())return html;
 const deliveryCard='<section class="panel"><div class="panel-head"><h2>Livraisons</h2></div><div class="quick-grid">'+quickTile("Mes livraisons","Demandes, acceptation et suivi","truck","deliveryMine")+quickTile("Trouver un livreur","Contacter un service indépendant","search","browse:livreurs")+quickTile("Je suis livreur","Publier un service de livraison","plus","courierPublish")+'</div></section>';
 const url=ownShop?.visible&&UUID_RE.test(ownShop.id)?shopLink(ownShop.id):"";
 const sharing=url?'<section class="panel shop-share-panel"><div class="panel-head"><h2>Lien de ma boutique</h2></div><p>Partagez votre vitrine sur WhatsApp, Facebook ou ailleurs.</p><input class="shop-share-url" readonly aria-label="Lien public de ma boutique" value="'+esc(url)+'"><div class="inline-actions">'+btn("Copier le lien","copyShop:"+ownShop.id,"small","copy")+btn("Partager","shopShare:"+ownShop.id,"small","share")+shopShareWhatsApp(ownShop)+'</div></section>':"";
 const marker='<section class="panel"><div class="panel-head"><h2>Mes annonces';
 return html.includes(marker)?html.replace(marker,sharing+deliveryCard+marker):html+sharing+deliveryCard;
};
const beforeDeliveryAccountClear=clearMarketPlusAccount;
clearMarketPlusAccount=function(){beforeDeliveryAccountClear();deliveryRows=[];deliveryFetchSeq++;deliveryPending.clear()};
async function readDeliveries(owner=loginId()){
 if(!owner)return [];const seq=++deliveryFetchSeq;
 const rows=await rest("cg_delivery_requests",{select:DELIVERY_FIELDS,order:"created_at.desc,id.desc",limit:"100"},{auth:true});
 if(owner!==loginId()||seq!==deliveryFetchSeq)return null;
 deliveryRows=Array.isArray(rows)?rows:[];return deliveryRows;
}
function deliveryActions(r){
 const actor=loginId(),buttons=[];
 const add=(name,status)=>buttons.push(btn(name,"deliveryState:"+r.id+":"+status,"small"));
 if(actor===r.courier_id){
  if(r.status==="requested"){add("Accepter","accepted");add("Refuser","declined")}
  if(r.status==="accepted"){add("En route","in_transit");add("Annuler","cancelled")}
  if(r.status==="in_transit"){add("Colis remis","delivered");add("Annuler","cancelled")}
 }else{
  if(["requested","accepted"].includes(r.status))add("Annuler","cancelled");
  if(UUID_RE.test(r.courier_listing_id))buttons.push(btn("Contacter le livreur","marketDetail:"+r.courier_listing_id,"small","message"));
 }
 return buttons.join("");
}
function deliveryRow(r){
 const role=r.courier_id===loginId()?"Livreur":r.seller_id===loginId()?"Vendeur":"Acheteur";
 return '<article class="v9-order"><div class="v9-order-top"><small>'+role+' · '+esc(r.city)+'</small><span class="v9-status">'+esc(deliveryStatus[r.status]||r.status)+'</span></div><b>'+esc(r.order_title)+'</b><p>Livreur : '+esc(r.courier_name)+'</p><div class="inline-actions">'+deliveryActions(r)+btn("Historique","deliveryHistory:"+r.id,"small","clock")+'</div><small>Réf. '+esc(r.id.slice(0,8).toUpperCase())+' · Livreur indépendant</small>'+(role==="Livreur"?'<small>Convenez des frais et du lieu en privé avant le départ. La remise déclarée ne confirme pas le paiement.</small>':"")+'</article>';
}
async function showDeliveries(){requireAccount(async()=>{
 const owner=loginId();modal("Mes livraisons",'<div class="market-loading" role="status">Chargement…</div>');const form=$("#modalForm");
 try{const rows=await readDeliveries(owner);if(!rows||owner!==loginId()||form!==$("#modalForm"))return;
  form.querySelector(".form-body").innerHTML='<div class="inline-actions">'+btn("Actualiser","deliveryMine","small","swap")+btn("Mes commandes","v9Orders","small","receipt")+'</div><div class="notice">Suivi déclaré par les participants, sans GPS. Les frais, le colis et l’adresse se conviennent en privé.</div>'+(rows.length?rows.map(deliveryRow).join(""):'<div class="market-empty"><h2>Aucune demande de livraison</h2><p>Choisissez un livreur depuis une commande acceptée, ou publiez votre service.</p>'+btn("Trouver un livreur","browse:livreurs","primary","truck")+'</div>');
 }catch(e){if(owner===loginId()&&form===$("#modalForm"))form.querySelector(".form-body").innerHTML='<div class="notice warn">'+esc(e.message)+' '+btn("Réessayer","deliveryMine","small")+'</div>'}
})}
async function showDeliveryHistory(id){
 const owner=loginId(),row=deliveryRows.find(r=>r.id===id);if(!owner||!row||!UUID_RE.test(id))return;
 modal("Historique de livraison",'<div class="market-loading" role="status">Chargement…</div>');const form=$("#modalForm");
 try{
  const events=await rest("cg_delivery_events",{select:"id,status,event_kind,actor_role,created_at",delivery_id:"eq."+id,order:"id.asc",limit:"100"},{auth:true});
  if(owner!==loginId()||form!==$("#modalForm"))return;
  const roles={buyer:"Acheteur",seller:"Vendeur",courier:"Livreur"};
  const items=events.map(e=>'<li><b>'+esc(deliveryStatus[e.status]||e.status)+'</b><small>'+esc(e.event_kind==="snapshot"?"État repris lors de la mise à jour":roles[e.actor_role]||"Système")+' · '+esc(new Date(e.created_at).toLocaleString("fr-FR",{timeZone:"Africa/Conakry"}))+'</small></li>').join("");
  form.querySelector(".form-body").innerHTML='<div class="inline-actions">'+btn("Retour aux livraisons","deliveryMine","small","back")+'</div><p>Réf. '+esc(row.id.slice(0,8).toUpperCase())+'</p>'+(items?'<ol class="delivery-history">'+items+'</ol>':'<p>Aucun événement enregistré.</p>')+'<small>Historique serveur des actions déclarées, pas une preuve de position ou de paiement.</small>';
 }catch(e){if(owner===loginId()&&form===$("#modalForm"))form.querySelector(".form-body").innerHTML='<p class="notice warn">'+esc(e.message)+'</p>'+btn("Retour","deliveryMine","small")}
}
async function deliveryTransition(id,status){
 const owner=loginId(),r=deliveryRows.find(x=>x.id===id);if(!owner||!r||!deliveryStatus[status])return;
 if(!confirm("Confirmer : "+deliveryStatus[status]+" ?"))return;
 try{const result=await rest("cg_delivery_requests",{id:"eq."+id,status:"eq."+r.status},{auth:true,method:"PATCH",body:{status},headers:{Prefer:"return=representation"}});
 if(owner!==loginId())return;if(!result?.length)throw Error("La demande a changé. Actualisez.");toast("Livraison mise à jour.");showDeliveries()}catch(e){if(owner===loginId())toast(e.message,true)}
}
const beforeDeliveryOrderRow=v9OrderRow;
v9OrderRow=function(row){
 let html=beforeDeliveryOrderRow(row);const seller=row.seller_id===loginId();
 let extra=seller?waLink(row.buyer_phone,"Bonjour, concernant votre commande "+row.title+" sur Madina Marché. Convenons de la remise.","Écrire à l’acheteur"):"";
 if(!seller)extra+=btn("Voir l’annonce","marketDetail:"+row.listing_id,"small","message");
 if(["accepted","ready"].includes(row.status)){
  const request=deliveryRows.find(x=>x.order_id===row.id&&deliveryActive(x));
  if(request){
   if(seller){html=html.replace(btn("Annuler","v9OrderState:"+row.id+":cancelled","small"),"");extra+='<small>Gérez d’abord la livraison avant une annulation.</small>'}
   if(!seller&&request.status!=="delivered"){html=html.replace(btn("Confirmer réception","v9OrderState:"+row.id+":completed","small"),"");extra+='<small>La réception sera confirmable après la remise déclarée.</small>'}
  }
  extra+=request?btn("Livraison : "+deliveryStatus[request.status],"deliveryMine","small","truck"):btn("Choisir un livreur","deliveryPick:"+row.id,"small","truck");
 }
 return extra?html.replace("</article>",'<div class="inline-actions delivery-order-actions">'+extra+'</div></article>'):html;
};
async function chooseCourier(orderId){
 const owner=loginId(),order=orderRows.find(r=>r.id===orderId&&[r.buyer_id,r.seller_id].includes(owner)&&["accepted","ready"].includes(r.status));
 if(!order||!owner)return;
 modal("Choisir un livreur",'<div class="fields">'+selectField("courier_city","Ville",[["","Toute la Guinée"],...CITIES.map(x=>[x,x])],"",true)+'</div><div id="courierChoiceList" aria-live="polite"></div><small>La demande partage le nom de l’article, pas le numéro ni l’adresse privée. Convenez du prix et du trajet avant le départ.</small>');
 const form=$("#modalForm"),list=form.querySelector("#courierChoiceList");let epoch=0;
 const load=async()=>{const seq=++epoch,city=form.querySelector("#f_courier_city").value;list.innerHTML='<div class="market-loading">Recherche…</div>';
  try{const params={select:"id,title,owner_id,seller_name,public_phone,city,district,description,price,price_unit",status:"eq.published",hidden:"eq.false",delivery_option:"eq.courier_service",owner_id:"not.in.("+order.buyer_id+","+order.seller_id+")",order:"created_at.desc,id.desc",limit:"25"};if(city)params.city="eq."+city;
   const rows=await rest("cg_listings",params);if(seq!==epoch||form!==$("#modalForm")||owner!==loginId())return;
   list.innerHTML=rows.length?rows.map(r=>'<article class="courier-choice"><b>'+esc(r.title)+'</b><small>'+esc([r.seller_name,r.city,r.district].filter(Boolean).join(" · "))+'</small><p>'+esc(r.description||"Contactez le livreur pour connaître ses disponibilités.")+'</p><strong>'+ (Number(r.price)>0?money(r.price)+(r.price_unit?" / "+esc(r.price_unit):""):"Tarif à convenir")+'</strong><div class="inline-actions">'+waLink(r.public_phone,"Bonjour, je cherche un livreur pour une commande Madina Marché. Votre service est-il disponible ?","Discuter sur WhatsApp")+btn("Demander cette livraison","deliveryRequest:"+orderId+":"+r.id,"primary","truck")+'</div></article>').join(""):'<p>Aucun livreur dans cette zone. Essayez une autre ville.</p>';
  }catch(e){if(seq===epoch&&form===$("#modalForm"))list.innerHTML='<p class="notice warn">'+esc(e.message)+'</p>'}
 };
 form.querySelector("#f_courier_city").addEventListener("change",load);load();
}
async function requestCourier(orderId,listingId){
 const owner=loginId(),order=orderRows.find(r=>r.id===orderId&&[r.buyer_id,r.seller_id].includes(owner)&&["accepted","ready"].includes(r.status));
 if(!owner||!order||!UUID_RE.test(listingId))return;
 if(!confirm("Envoyer une demande à ce livreur ? Aucun paiement n’est effectué."))return;
 const key=owner+":"+orderId+":"+listingId,id=deliveryPending.get(key)||uid();deliveryPending.set(key,id);
 try{const rows=await rest("cg_delivery_requests",{select:DELIVERY_FIELDS},{auth:true,method:"POST",body:{id,order_id:orderId,courier_listing_id:listingId},headers:{Prefer:"return=representation"}});
 if(owner!==loginId())return;if(!rows?.length)throw Error("Demande non confirmée.");deliveryPending.delete(key);toast("Demande envoyée au livreur.");
 modal("Demande de livraison envoyée",'<p>Le livreur peut accepter la demande dans « Mes livraisons ». Contactez-le pour convenir du tarif et de la remise.</p><div class="inline-actions">'+btn("Contacter le livreur","marketDetail:"+listingId,"primary","message")+btn("Suivre la demande","deliveryMine","small","truck")+'</div>');
 }catch(e){if(owner!==loginId())return;if(e.status===409){deliveryPending.delete(key);toast("Une livraison est déjà associée à cette commande.");showDeliveries()}else toast(e.message,true)}
}
const beforeDeliveryAction=marketPlusAction;
marketPlusAction=function(value){const [k,v,w]=value.split(":");switch(k){
 case "courierPublish":courierPublish();return true;
 case "copyShop":copyShopLink(v);return true;
 case "deliveryMine":showDeliveries();return true;
 case "deliveryHistory":showDeliveryHistory(v);return true;
 case "deliveryPick":chooseCourier(v);return true;
 case "deliveryRequest":requestCourier(v,w);return true;
 case "deliveryState":deliveryTransition(v,w);return true;
 default:return beforeDeliveryAction(value)
}};

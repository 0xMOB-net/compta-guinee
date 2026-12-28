"use strict";
// Two separate routes, one app shell. Public routes never embed the private ledger.
const PRIVATE_NAV = [
  ["dashboard", "Accueil", "home"], ["products", "Stock", "box"],
  ["sales", "Ventes", "cart"], ["moves", "Mouvements", "swap"],
  ["cash", "Caisse", "wallet"], ["reports", "Bilans", "chart"],
  ["rentals", "Logements", "house"], ["settings", "Plus", "menu"]
];
const isPublicPage = route => ["market","marketAccount","trainings","trainingAccount","messages"].includes(route);
nav.push(["market", "Madina Marché", "market"], ["rentals", "Logements", "house"], ["marketAccount", "Mon compte", "user"], ["trainings","Formations","graduate"], ["trainingAccount","Mes formations","graduate"], ["messages","Messages","message"]);

// A single accessible navigation control per destination. The unread count is
// based only on the current authenticated account and never persisted locally.
function navButton({label, icon, route, act, active=false, featured=false}, mobile) {
  const attr = route ? 'data-nav="'+route+'"' : 'data-action="'+act+'"';
  const classes = [active ? "active" : "", featured && mobile ? "mobile-sale-nav" : ""].filter(Boolean).join(" ");
  const messages=act==="chatInbox";
  const unread=messages?chatNavUnread():{count:0,more:false};
  const badge=messages?'<span class="nav-unread" data-nav-unread aria-hidden="true" '+(!unread.count?'hidden':'')+'>'+navUnreadText(unread)+'</span>':"";
  const glyph=mobile?'<span class="'+(featured ? "sale-nav-icon" : "nav-icon")+'">'+ic(icon)+badge+'</span>':ic(icon)+badge;
  const accessible=messages?' aria-label="'+esc(navUnreadLabel(unread))+'"':'';
  return '<button type="button" class="'+classes+'" '+attr+(active?' aria-current="page"':'')+accessible+'>'+glyph+'<span>'+esc(label)+'</span></button>';
}
function navUnreadText({count,more}){return count?count+(more?"+":""):""}
function navUnreadLabel({count,more}){return count?"Messages, "+(more?"au moins ":"")+count+" conversation"+(count>1?"s":"")+" non lue"+(count>1?"s":""):"Messages"}
function refreshNavUnread(){
  const unread=chatNavUnread();
  document.querySelectorAll('[data-nav-unread]').forEach(node=>{
    node.hidden=!unread.count;node.textContent=navUnreadText(unread);
    node.closest('button')?.setAttribute('aria-label',navUnreadLabel(unread));
  });
}
function navigationItems(route, tab, mobile) {
  if (isPublicPage(route)) {
    const inMarket = route === "market";
    if(mobile)return [
      {label:"Accueil",icon:"home",act:"browse:annonces",active:(inMarket&&tab!=="favoris")||route==="trainings"},
      {label:"Favoris",icon:"heart",act:"browse:favoris",active:inMarket&&tab==="favoris"},
      {label:"Publier",icon:"plus",act:"marketPublish",featured:true},
      {label:"Messages",icon:"message",act:"chatInbox",active:route==="messages"},
      {label:"Profil",icon:"user",route:"marketAccount",active:route==="marketAccount"||route==="trainingAccount"}
    ];
    return [
      {label:"Accueil",icon:"market",act:"browse:annonces",active:inMarket&&tab==="annonces"},
      {label:"Boutiques",icon:"box",act:"browse:boutiques",active:inMarket&&tab==="boutiques"},
      {label:"Messages",icon:"message",act:"chatInbox",active:route==="messages"},
      {label:"Publier",icon:"plus",act:"marketPublish",featured:true},
      {label:"Favoris",icon:"heart",act:"browse:favoris",active:inMarket&&tab==="favoris"},
      {label:"Mon compte",icon:"user",route:"marketAccount",active:route==="marketAccount"||route==="trainingAccount"}
    ];
  }
  const slots = (mobile ? PRIVATE_NAV.filter(([id])=>["dashboard","products","sales","reports","settings"].includes(id)) : PRIVATE_NAV)
    .map(([id,label,icon])=> id==="sales"&&mobile
      ? {label:"Vente",icon:"cart",act:"sale",featured:true,active:route==="sales"}
      : {label,icon,route:id,active:route===id});
  if (!mobile) slots.push({label:"Madina Marché",icon:"market",act:"marketNav"},{label:"Mon compte",icon:"user",route:"marketAccount"});
  return slots;
}
navigation = function(mobile=false) {
  return navigationItems(page, marketTab, mobile).map(item=>navButton(item,mobile)).join("");
};

const baseDashboard = dashboard;
dashboard = function() {
  return baseDashboard()+
    '<section class="panel"><div class="panel-head"><h2>Mon activité</h2></div><div class="quick-grid">'+
    quickTile("Mes logements","Gestion des loyers","house","rentalNav")+
    quickTile("Caisse","Dépenses, encaissements et crédits","wallet","cashNav")+
    quickTile("Paramètres","Personnaliser et sauvegarder","settings","settingsNav")+
    '</div></section><button type="button" class="market-return-card" data-action="marketNav">'+
    '<span class="market-return-icon">'+ic("market")+'</span><span><b>Madina Marché</b><small>Rechercher des produits et des fournisseurs</small></span>'+ic("search")+'</button>';
};
const baseSettings = settingsPage;
settingsPage = function() {
  return baseSettings().replace(/Version pilote [\d.]+/,"Version "+(document.querySelector('meta[name="application-version"]')?.content||"17.0.0"))+syncPanel()+(loginId()?'<section class="panel">'+setting("download","Copies de conflit","Conservez ou exportez les versions écartées.",btn("Voir les copies","syncArchives","small"))+'</section>':"")+
    '<section class="panel"><div class="panel-head"><h2>Espaces</h2></div>'+
    setting("market","Madina Marché","Recherchez des produits sur le marché public.",btn("Ouvrir","marketNav","small","market"))+
    setting("house","Mes logements","Loyers et gestion privée.",'<button class="btn small" data-nav="rentals">Ouvrir</button>')+
    setting("user","Mon compte","Vitrine, annonces et synchronisation privée.",'<button class="btn small" data-nav="marketAccount">Ouvrir</button>')+'</section>';
};
const baseNavTo = navTo;
navTo = function(route) {
  if(closeModal()===false)return;
  clearTimeout(marketTimer);
  baseNavTo(route);
  if(route==="market")loadMarket();
  if(route==="marketAccount")loadOwn();
  if(route==="trainings")loadTrainings();
  if(route==="messages"&&typeof chatRouteLoad==="function")chatRouteLoad();
  if(route==="trainingAccount")loadTrainingAccount();
};
function browseMarket(tab="annonces") {
  if(!["annonces","boutiques","favoris","livreurs"].includes(tab))return;
  if(closeModal()===false)return;
  if(marketSample)setDemoMode(false);
  marketTab=tab;
  resetMarketFilters();
  // Avoid briefly showing another tab's results while the selected catalogue loads.
  marketEpoch++;marketRows=[];marketShops=[];marketOffset=0;marketMore=false;marketError="";marketBusy=!marketSample;
  navTo("market");
}
const routeBaseRender = render;
render = function() {
  routeBaseRender();
  const publicMode=isPublicPage(page);
  if(publicMode){
    const t=THEMES.forest;
    document.documentElement.style.setProperty("--green",t.accent);
    document.documentElement.style.setProperty("--dark",t.dark);
    document.documentElement.style.setProperty("--lime",t.lime);
    document.querySelector('meta[name="theme-color"]').setAttribute("content",t.dark);
  }
  document.body.classList.toggle("public-mode",publicMode);
  if(publicMode){
    const header=$(".topbar");
    if(header){
      header.innerHTML='<div class="madina-top-inner"><button type="button" class="madina-brand" data-action="browse:annonces" aria-label="Madina Marché, accueil"><img src="./madina-logo.svg" alt=""><span>Madina<strong>Marché</strong></span></button><nav class="madina-desktop-nav" aria-label="Navigation principale">'+navigationItems(page,marketTab,false).filter(i=>i.act!=="marketPublish").map(i=>navButton(i,false)).join("")+'</nav><div class="madina-header-actions"><button type="button" class="madina-install" data-action="install" aria-label="Installer Madina Marché" title="Installer l’application">'+ic("download")+'</button><button type="button" class="madina-header-shops'+(page==="market"&&marketTab==="boutiques"?" active":"")+'" data-action="browse:boutiques"'+(page==="market"&&marketTab==="boutiques"?' aria-current="page"':"")+'>'+ic("market")+'<span>Boutiques</span></button><button type="button" class="madina-header-sell" data-action="marketPublish">'+ic("plus")+'<span>Publier</span></button></div></div>';
    }
    const mobileNav=$(".mobile-nav");
    if(mobileNav)mobileNav.setAttribute("aria-label","Navigation du marché");
  }
  if(!publicMode)$(".mobile-nav")?.setAttribute("aria-label","Navigation de ma boutique");
  if(publicMode&&page!=="messages")chatMaybeRefreshNav();
  const title=$(".mobile-brand");
  if(title)title.innerHTML='<img class="madina-private-logo" src="./madina-logo.svg" alt="">Ma boutique';
  const sideBrand=$(".brand small");
  if(sideBrand)sideBrand.textContent=publicMode?"Acheter et vendre":"Compta Guinée";
  const brandName=$(".brand b");
  if(brandName)brandName.textContent=publicMode?"Madina Marché":"Ma boutique";
  const brandMark=$(".brand .logomark");
  if(brandMark)brandMark.innerHTML='<img src="./madina-logo.svg" alt="">';
  const main=$(".main");
  if(main&&!publicMode&&loginId())main.insertAdjacentHTML("afterbegin",'<div class="private-sync">'+syncStatusMarkup()+'<button class="btn small" data-sync-conflict '+(syncState.kind==="conflict"?"":"hidden")+' data-action="syncConflict">Examiner</button></div>');
  const sideLabel=$(".side-label");
  if(sideLabel)sideLabel.textContent=publicMode?"Marché public":"Ma boutique";
  const crumb=$(".crumb");
  if(crumb&&publicMode)crumb.textContent=page==="market"?"Explorer le marché":page==="messages"?"Messages":page==="trainings"?"Formations":page==="trainingAccount"?"Mes formations":"Mon compte";
  const avatar=$(".top-actions .avatar");
  if(avatar&&publicMode){avatar.hidden=true;}
  if(avatar&&!publicMode){avatar.dataset.nav="marketAccount";avatar.innerHTML=ic("user");avatar.title="Mon compte";avatar.setAttribute("aria-label","Mon compte")}
  const install=$(".top-actions .install");
  if(install&&!publicMode){
    install.classList.add("top-market");
    install.dataset.action="marketNav";
    install.title="Retour à Madina Marché";
    install.setAttribute("aria-label","Retour à Madina Marché");
    install.innerHTML=ic("market")+'<span>Marché</span>';
  }
};
const routeBaseAction = action;
action = function(value) {
  const [name, tab, detail] = value.split(":");
  if(typeof marketPlusAction==="function"&&marketPlusAction(value))return;
  if(typeof chatAction==="function"&&chatAction(value))return;
  if(typeof receiptV7Action==="function"&&receiptV7Action(value))return;
  if(typeof trainingAction==="function"&&trainingAction(value))return;
  if(name==="marketPublish"&&!tab){publishForm();return;}
  switch(name){
    case "syncNow":runSync({manual:true});return;
    case "syncConflict":syncConflictModal();return;
    case "syncResolve":resolveSync(tab);return;
    case "syncExport":exportSyncCopy(tab);return;
    case "syncArchives":syncArchivesModal();return;
    case "syncArchive":syncArchiveExport(tab,detail);return;
    case "browse":browseMarket(tab);return;
    case "marketNav":browseMarket();return;
    case "cashNav":navTo("cash");return;
    case "settingsNav":navTo("settings");return;
    case "importLegacy":importLegacy();return;
    default:routeBaseAction(value);
  }
};
// Every fresh launch opens the public marketplace, including installed PWA.
switchWorkspace(loginId());
page="market";
const deep = new URLSearchParams(location.search).get("annonce");
if(new URLSearchParams(location.search).get("demo")==="1"&&!deep&&!new URLSearchParams(location.search).get("boutique")&&!new URLSearchParams(location.search).get("formation"))marketSample=true;
render();
loadMarket();
if(loginId()){loadOwn(false);if(typeof sendV9Draft==="function")sendV9Draft();}
const trainingDeep=new URLSearchParams(location.search).get("formation");
const shopDeep=new URLSearchParams(location.search).get("boutique");
if(trainingDeep&&UUID_RE.test(trainingDeep)){navTo("trainings");trainingDetail(trainingDeep)}
else if(deep&&UUID_RE.test(deep))listingDetail(deep);
else if(shopDeep&&UUID_RE.test(shopDeep))shopView(shopDeep);
syncStart();
// The floating bar should never cover text entry when the soft keyboard appears.
function syncMobileKeyboard(){
  const vv=window.visualViewport,focused=document.activeElement;
  const typing=focused?.matches?.('textarea,input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="file"]),[contenteditable="true"]');
  document.body.classList.toggle("mobile-keyboard",Boolean(vv&&window.innerWidth<=760&&typing&&window.innerHeight-vv.height>130));
}
if(window.visualViewport){window.visualViewport.addEventListener("resize",syncMobileKeyboard);document.addEventListener("focusin",syncMobileKeyboard);document.addEventListener("focusout",()=>setTimeout(syncMobileKeyboard,100));}
window.addEventListener("online",()=>{chatMaybeRefreshNav(true);if(page==="market")loadMarket();if(page==="marketAccount"&&loginId())loadOwn();if(page==="trainings")loadTrainings();if(page==="trainingAccount"&&loginId())loadTrainingAccount();if(page==="messages"&&loginId()&&typeof chatRouteLoad==="function")chatRouteLoad()});


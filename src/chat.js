"use strict";
// Conversation context is an announcement. No private message is ever cached on disk.
Object.assign(icons,{message:'<path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5H4l1.5-4A8.5 8.5 0 1 1 21 11.5Z"/><path d="M8 11h8m-8 3h5"/>',send:'<path d="m22 2-7 20-4-9-9-4 20-7ZM22 2 11 13"/>',back:'<path d="m15 18-6-6 6-6"/>',block:'<circle cx="12" cy="12" r="9"/><path d="m6 6 12 12"/>'});
const CHAT_FIELDS="id,listing_id,buyer_id,seller_id,listing_title,seller_name,buyer_name,last_at,last_sender,last_preview,created_at";
const MSG_FIELDS="id,sender_id,body,created_at";
let chatOwner=null,chatRows=[],chatReads={},chatSelected=null,chatDraft=null,chatMessages=[],chatBlocks=[],chatBusy=false,chatSending=false,chatError="",chatThreadError="",chatHasMore=false,chatSeq=0,chatThreadSeq=0,chatOffset=0,chatMore=false,chatPending=null;
// Volatile drafts and retry IDs: never written to browser storage.
const chatDraftTexts=new Map(),chatRetryIds=new Map();
let chatLastRefresh=0,chatSearch="",chatUnreadOnly=false,chatOpenSeq=0,chatSendSeq=0,chatViewEpoch=0;
function chatDraftKey(){return chatSelected?.id|| (chatDraft?.listing_id?"listing:"+chatDraft.listing_id:"")}
function chatDraftText(){return chatDraftTexts.get(chatDraftKey())||""}
function chatRememberText(text,key=chatDraftKey()){if(!key||!loginId())return;if(text)chatDraftTexts.set(key,String(text).slice(0,1000));else chatDraftTexts.delete(key);while(chatDraftTexts.size>50)chatDraftTexts.delete(chatDraftTexts.keys().next().value)}
function chatRetryKey(conversation,body){return conversation+":"+body}
function chatRetryId(conversation,body){const key=chatRetryKey(conversation,body);if(!chatRetryIds.has(key))chatRetryIds.set(key,uid());while(chatRetryIds.size>50)chatRetryIds.delete(chatRetryIds.keys().next().value);return chatRetryIds.get(key)}
function chatFilteredRows(){const q=norm(chatSearch.trim());return chatRows.filter(c=>(!chatUnreadOnly||chatUnread(c))&&(!q||norm([chatOther(c),c.listing_title,c.last_preview].join(" ")).includes(q)))}
function chatInboxControls(){return '<div class="chat-inbox-tools"><label class="sr-only" for="chatSearch">Rechercher dans les conversations chargées</label><div class="chat-search-field">'+ic("search")+'<input id="chatSearch" type="search" autocomplete="off" maxlength="100" placeholder="Rechercher un nom ou un article" value="'+esc(chatSearch)+'"></div><div class="chat-filter-tabs"><button type="button" class="chat-filter-tab" data-action="chatFilter:all" aria-pressed="'+!chatUnreadOnly+'">Toutes</button><button type="button" class="chat-filter-tab" data-action="chatFilter:unread" aria-pressed="'+chatUnreadOnly+'">Non lues <span id="chatUnreadCount"></span></button></div></div>'}
function chatNetworkStatus(){return navigator.onLine?"":'<div class="notice warn chat-offline">Hors connexion. Vos messages ne sont pas envoyés tant que le réseau est indisponible.</div>'}
const chatTime=v=>new Date(v).toLocaleString("fr-FR",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"Africa/Conakry"});
const chatOther=c=>c.buyer_id===loginId()?c.seller_name:c.buyer_name;
const chatUnread=c=>Boolean(c.last_sender&&c.last_sender!==loginId()&&(!chatReads[c.id]||new Date(chatReads[c.id])<new Date(c.last_at)));
function clearChat(){chatLastRefresh=0;chatOwner=null;chatRows=[];chatReads={};chatSelected=null;chatDraft=null;chatMessages=[];chatBlocks=[];chatError=chatThreadError="";chatBusy=chatSending=chatHasMore=chatMore=false;chatOffset=0;chatPending=null;chatSeq++;chatThreadSeq++;chatOpenSeq++;chatSendSeq++;chatViewEpoch++;chatSearch="";chatUnreadOnly=false;chatDraftTexts.clear();chatRetryIds.clear();if(typeof refreshNavUnread==="function")refreshNavUnread();}
function chatNavUnread(){const owner=loginId();return owner&&chatOwner===owner?{count:chatRows.filter(chatUnread).length,more:chatMore}:{count:0,more:false}}
// Low-frequency checks while the public market is visible; no guest requests,
// no background polling of private messages and no client-side persistence.
function chatMaybeRefreshNav(force=false){if(!loginId()||page==="messages"||!isPublicPage(page)||!navigator.onLine||document.visibilityState==="hidden"||chatBusy)return;if(!force&&chatOwner===loginId()&&Date.now()-chatLastRefresh<60000)return;chatLoadInbox()}
function chatInboxHTML(){
 const error=chatError?'<div class="notice warn">'+esc(chatError)+' '+btn("Réessayer","chatReload","small")+'</div>':"";
 const rows=chatFilteredRows();
 if(chatBusy&&!chatRows.length)return error+'<p class="market-loading">Chargement…</p>';
 if(!chatRows.length&&!chatError)return marketEmpty("message","Aucun message","Contactez un vendeur depuis une annonce.","marketNav","Voir les produits","search");
 const more=chatMore?'<div class="center-action">'+btn(chatBusy?"Chargement…":"Voir plus de conversations","chatMore","small")+'</div>':"";
 if(!rows.length)return error+(chatError&&!chatRows.length?"":'<div class="chat-no-results"><b>Aucune conversation trouvée</b><p>'+(chatMore?"Chargez davantage de conversations ou modifiez votre recherche.":"Modifiez votre recherche ou le filtre.")+'</p></div>')+more;
 return error+'<div class="chat-list">'+rows.map(c=>'<button type="button" class="chat-row '+(chatUnread(c)?"unread":"")+'" data-action="chatOpen:'+esc(c.id)+'"><span class="chat-avatar">'+esc(String(chatOther(c)||"?").slice(0,2).toUpperCase())+'</span><span class="chat-row-content"><b>'+esc(chatOther(c))+'</b><small>'+esc(c.listing_title)+'</small><span>'+esc(c.last_preview||"Conversation démarrée")+'</span></span><span class="chat-row-right"><small>'+esc(chatTime(c.last_at))+'</small>'+(chatUnread(c)?'<span class="chat-dot" aria-label="Non lu"></span>':"")+'</span></button>').join("")+'</div>'+more;
}
function chatBlocked(){return chatBlocks.length>0}
function chatThreadHTML(){
 const c=chatSelected||chatDraft;if(!c)return "";
 const mine=chatBlocks.some(b=>b.blocker_id===loginId());
 return (chatThreadError?'<div class="notice warn">'+esc(chatThreadError)+' '+btn("Réessayer","chatThreadReload","small")+'</div>':"")+
  (chatSelected&&chatHasMore?'<div class="center-action">'+btn("Messages précédents","chatOlder","small")+'</div>':"")+
  (chatMessages.length?chatMessages.map(m=>'<div class="chat-bubble '+(m.sender_id===loginId()?"mine":"theirs")+'"><p>'+esc(m.body)+'</p><time>'+esc(chatTime(m.created_at))+'</time></div>').join(""):'<div class="chat-empty-thread">'+ic("message")+'<p>Commencez la discussion à propos de cette annonce.</p></div>')+
  (chatBlocked()?'<div class="notice warn">'+(mine?"Vous avez bloqué cet échange.":"Cet échange est bloqué.")+'</div>':"");
}
function chatControls(){
 const c=chatSelected||chatDraft;
 if(!c)return "";
 return '<div class="chat-top"><button type="button" class="icon-button" data-action="chatBack" aria-label="Retour aux messages">'+ic("back")+'</button><div><h2>'+esc(chatSelected?chatOther(c):c.seller_name)+'</h2><button class="chat-listing-link" type="button" data-action="marketDetail:'+esc(c.listing_id)+'">'+esc(c.listing_title)+'</button></div>'+(chatSelected?'<button type="button" class="icon-button" data-action="chatOptions" aria-label="Options de la conversation">'+ic("menu")+'</button>':"")+'</div>';
}
function chatPage(){
 if(!loginId())return heading("Messages","")+'<section class="panel market-account-signin"><span class="market-empty-icon">'+ic("message")+'</span><h2>Discutez avec les vendeurs</h2><p>Un compte gratuit permet de retrouver vos échanges sur vos appareils.</p>'+btn("Se connecter","chatSignIn:login","primary","lock")+btn("Créer mon compte","chatSignIn:signup","","plus")+'</section>';
 if(chatSelected||chatDraft){
  const c=chatSelected||chatDraft, buyer=!chatSelected||c.buyer_id===loginId();
  return '<section class="chat-thread">'+chatControls()+'<div class="chat-safety">'+ic("lock")+' Ne partagez pas vos codes secrets. Vérifiez le produit avant de payer.</div>'+chatNetworkStatus()+'<div id="chatHistory" class="chat-history" role="log" aria-live="polite">'+chatThreadHTML()+'</div>'+(!chatBlocked()?'<div class="chat-quick" aria-label="Réponses rapides">'+(buyer?'<button type="button" data-action="chatQuick:available">Disponible ?</button><button type="button" data-action="chatQuick:place">Lieu de retrait ?</button>':'<button type="button" data-action="chatQuick:yes">Oui, disponible</button><button type="button" data-action="chatQuick:hello">Bonjour</button>')+'</div>':"")+'<form id="chatComposer" class="chat-composer"><label class="sr-only" for="chatBody">Votre message</label><textarea id="chatBody" name="body" rows="2" maxlength="1000" required placeholder="Écrire un message…" '+(chatBlocked()||chatSending?"disabled":"")+'>'+esc(chatDraftText())+'</textarea><button type="submit" class="chat-send" aria-label="Envoyer" '+(chatBlocked()||chatSending||!navigator.onLine?"disabled":"")+'>'+ic("send")+'</button></form><div id="chatSendError" role="alert" class="chat-send-error"></div></section>';
 }
 return '<div class="chat-inbox-head">'+heading("Messages","")+'<button type="button" class="btn small" data-action="chatReload" aria-label="Actualiser">'+ic("swap")+'</button></div>'+chatNetworkStatus()+chatInboxControls()+'<div id="chatInbox">'+chatInboxHTML()+'</div>';
}
function chatDrawInbox(){if(typeof refreshNavUnread==="function")refreshNavUnread();if(page==="messages"&&$("#chatInbox")){$("#chatInbox").innerHTML=chatInboxHTML();const count=$("#chatUnreadCount");if(count){const n=chatRows.filter(chatUnread).length;count.textContent=n?"("+n+(chatMore?"+":"")+")":""}document.querySelectorAll(".chat-filter-tab").forEach(button=>button.setAttribute("aria-pressed",String((button.dataset.action==="chatFilter:unread")===chatUnreadOnly)))}}
function chatDrawThread(bottom=false){
 if(page!=="messages"||!$("#chatHistory"))return;
 const el=$("#chatHistory"),nearBottom=el.scrollHeight-el.scrollTop-el.clientHeight<100,oldTop=el.scrollTop,oldHeight=el.scrollHeight;
 const html=chatThreadHTML();if(el.innerHTML!==html)el.innerHTML=html;
 if(bottom||nearBottom)el.scrollTop=el.scrollHeight;else el.scrollTop=oldTop+Math.max(0,el.scrollHeight-oldHeight);
 const txt=$("#chatBody"),send=$("#chatComposer button[type=submit]");if(txt)txt.disabled=chatBlocked()||chatSending;if(send)send.disabled=chatBlocked()||chatSending||!navigator.onLine;
}
async function chatLoadInbox(more=false){
 if(!loginId()||more&&(chatBusy||!chatMore))return;
 const owner=loginId(),seq=++chatSeq;chatLastRefresh=Date.now();
 if(chatOwner!==owner){chatRows=[];chatReads={};chatOwner=owner;chatOffset=0;chatMore=false}
 if(!navigator.onLine){chatBusy=false;chatError="Connexion nécessaire pour actualiser.";chatDrawInbox();return}
 const limit=more?40:Math.min(200,Math.max(40,chatOffset)),offset=more?chatOffset:0;
 chatBusy=true;chatError="";chatDrawInbox();
 try{
  const response=await rest("cg_conversations",{select:CHAT_FIELDS,order:"last_at.desc,id.desc",limit:String(limit),offset:String(offset)},{auth:true});
  if(seq!==chatSeq||owner!==loginId())return;
  const rows=response.filter(c=>c.buyer_id===owner||c.seller_id===owner);
  chatRows=more?[...new Map([...chatRows,...rows].map(c=>[c.id,c])).values()]:rows;
  chatOffset=offset+response.length;chatMore=response.length===limit;
  if(chatRows.length){
   const parts=chatRows.slice(0,200).map(c=>c.id);
   try{const read=await rest("cg_chat_reads",{select:"conversation_id,read_at",conversation_id:"in.("+parts.join(",")+")"},{auth:true});if(seq!==chatSeq||owner!==loginId())return;chatReads={...chatReads,...Object.fromEntries(read.map(r=>[r.conversation_id,r.read_at]))}}catch{}
  }else chatReads={};
 }catch(e){if(seq===chatSeq&&owner===loginId())chatError=e.message}
 finally{if(seq===chatSeq&&owner===loginId()){chatBusy=false;chatDrawInbox()}}
}
async function chatMarkRead(c,last){
 const owner=loginId();if(!owner||!last||last.sender_id===owner||document.visibilityState==="hidden")return;
 if(chatReads[c.id]&&new Date(chatReads[c.id])>=new Date(last.created_at))return;
 const params={conversation_id:"eq."+c.id,reader_id:"eq."+owner,select:"read_at"};
 try{
  const payload={read_at:last.created_at};let rows=await rest("cg_chat_reads",params,{auth:true,method:"PATCH",body:payload,headers:{Prefer:"return=representation"}});
  if(!rows.length&&owner===loginId()){
   try{rows=await rest("cg_chat_reads",{select:"read_at"},{auth:true,method:"POST",body:{...payload,conversation_id:c.id},headers:{Prefer:"return=representation"}})}
   catch(e){if(e.status!==409)throw e;rows=await rest("cg_chat_reads",params,{auth:true,method:"PATCH",body:payload,headers:{Prefer:"return=representation"}})}
  }
  if(owner===loginId()&&rows?.length){chatReads[c.id]=rows[0].read_at;if(typeof refreshNavUnread==="function")refreshNavUnread();}
 }catch{} // read marker is optional; do not hide messages if it fails.
}
async function chatLoadThread(older=false){
 if(page!=="messages"||!chatSelected||!loginId())return;
 const owner=loginId(),c=chatSelected,seq=++chatThreadSeq;
 const p={select:MSG_FIELDS,conversation_id:"eq."+c.id,order:"created_at.desc,id.desc",limit:"60"};
 if(older&&chatMessages.length){const oldest=chatMessages[0];p.or="(created_at.lt."+oldest.created_at+",and(created_at.eq."+oldest.created_at+",id.lt."+oldest.id+"))"}
 try{
  const [rows,blocks]=await Promise.all([rest("cg_messages",p,{auth:true}),rest("cg_chat_blocks",{select:"blocker_id",conversation_id:"eq."+c.id},{auth:true})]);
  if(seq!==chatThreadSeq||loginId()!==owner||chatSelected?.id!==c.id||page!=="messages")return;
  const previous=chatMessages.length;const merged=[...new Map([...chatMessages,...rows].map(m=>[m.id,m])).values()].sort((a,b)=>a.created_at.localeCompare(b.created_at)||a.id.localeCompare(b.id));
  chatMessages=merged.slice(-360);chatBlocks=blocks;chatThreadError="";
  if(older||!previous)chatHasMore=rows.length===60&&merged.length<360;
  chatDrawThread(!older&&!previous);
  if(!older)chatMarkRead(c,chatMessages.at(-1));
 }catch(e){if(seq===chatThreadSeq){chatThreadError=e.message;chatDrawThread()}}
}
function chatResetThread(){chatSelected=null;chatDraft=null;chatMessages=[];chatBlocks=[];chatHasMore=false;chatThreadError="";chatPending=null;chatThreadSeq++;chatOpenSeq++;chatViewEpoch++}
function chatInbox(){chatResetThread();navTo("messages")}
async function chatOpen(id){
 if(!UUID_RE.test(id))return;const owner=loginId();if(!owner)return requireAccount(()=>chatOpen(id));const startPage=page,seq=++chatOpenSeq;
 try{
  const rows=await rest("cg_conversations",{select:CHAT_FIELDS,id:"eq."+id,limit:"1"},{auth:true});
  if(loginId()!==owner||seq!==chatOpenSeq||page!==startPage)return;if(!rows.length)throw Error("Conversation indisponible.");
  chatResetThread();chatSelected=rows[0];if(chatSelected.buyer_id===owner){const key="listing:"+chatSelected.listing_id;const text=chatDraftTexts.get(key);if(text&&!chatDraftTexts.has(chatSelected.id))chatRememberText(text,chatSelected.id);chatDraftTexts.delete(key)}navTo("messages");
 }catch(e){if(owner===loginId()&&seq===chatOpenSeq&&page===startPage)toast(e.message,true)}
}
function chatFromListing(id){
 if(!UUID_RE.test(id))return;
 requireAccount(async()=>{
  const owner=loginId(),startPage=page,seq=++chatOpenSeq;
  try{
   const [existing,listing]=await Promise.all([rest("cg_conversations",{select:CHAT_FIELDS,listing_id:"eq."+id,buyer_id:"eq."+owner,limit:"1"},{auth:true}),rest("cg_listings",{select:"id,title,seller_name,owner_id",id:"eq."+id,status:"eq.published",hidden:"eq.false",limit:"1"})]);
   if(owner!==loginId()||seq!==chatOpenSeq||page!==startPage)return;
   if(existing.length)return chatOpen(existing[0].id);
   if(!listing.length)throw Error("Annonce indisponible.");
   const l=listing[0];if(l.owner_id===owner)throw Error("Il s’agit de votre propre annonce.");
   chatResetThread();chatDraft={listing_id:l.id,listing_title:l.title,seller_name:l.seller_name};navTo("messages");
  }catch(e){if(owner===loginId()&&seq===chatOpenSeq&&page===startPage)toast(e.message,true)}
 });
}
async function chatFindOrCreate(listingId,owner){
 const params={select:CHAT_FIELDS,listing_id:"eq."+listingId,buyer_id:"eq."+owner,limit:"1"};
 let rows=await rest("cg_conversations",params,{auth:true});
 if(owner!==loginId())throw Error("Compte changé.");if(rows.length)return rows[0];
 try{rows=await rest("cg_conversations",{select:CHAT_FIELDS},{auth:true,method:"POST",body:{listing_id:listingId},headers:{Prefer:"return=representation"}})}
 catch(e){if(e.status!==409)throw e;rows=await rest("cg_conversations",params,{auth:true})}
 if(!rows?.length)throw Error("Conversation non confirmée.");
 return rows[0];
}
async function chatSend(){
 const input=$("#chatBody"),owner=loginId();if(!input||!owner||chatSending||chatBlocked())return;
 const body=input.value.trim();if(!body||body.length>1000)return;
 if(!navigator.onLine){$("#chatSendError").textContent="Connexion nécessaire. Votre texte est conservé.";return}
 const draft=chatDraft,c0=chatSelected,epoch=chatViewEpoch,seq=++chatSendSeq;
 let c=c0,id,key=chatDraftKey();
 chatRememberText(input.value,key);chatSending=true;input.disabled=true;$("#chatComposer button[type=submit]").disabled=true;$("#chatSendError").textContent="";
 const sameView=()=>owner===loginId()&&page==="messages"&&epoch===chatViewEpoch&&seq===chatSendSeq;
 try{
  if(!c)c=await chatFindOrCreate(draft.listing_id,owner);
  if(!sameView())return;
  if(!chatSelected){chatSelected=c;chatDraft=null;chatDraftTexts.delete(key);key=c.id;chatRememberText(body,key);render();}
  id=chatRetryId(c.id,body);
  let saved;
  try{const rows=await rest("cg_messages",{select:MSG_FIELDS},{auth:true,method:"POST",body:{id,conversation_id:c.id,body},headers:{Prefer:"return=representation"}});saved=rows?.[0]}
  catch(e){if(e.status!==409||owner!==loginId())throw e;const rows=await rest("cg_messages",{select:MSG_FIELDS,id:"eq."+id,conversation_id:"eq."+c.id},{auth:true});saved=rows?.[0];if(saved?.body!==body||saved.sender_id!==owner)throw e;}
  if(!saved)throw Error("Envoi non confirmé. Réessayez.");
  if(owner!==loginId()||seq!==chatSendSeq)return;
  chatRetryIds.delete(chatRetryKey(c.id,body));chatDraftTexts.delete(key);
  if(!sameView())return;
  chatMessages=[...new Map([...chatMessages,saved].map(m=>[m.id,m])).values()];
  chatSending=false;render();chatDrawThread(true);chatLoadThread();
 }catch(e){if(sameView()&&$("#chatSendError"))$("#chatSendError").textContent=e.message+" — Réessayez. Votre texte est conservé."}
 finally{if(owner===loginId()&&seq===chatSendSeq){chatSending=false;if(page==="messages"){const txt=$("#chatBody"),send=$("#chatComposer button[type=submit]");if(txt)txt.disabled=chatBlocked();if(send)send.disabled=chatBlocked()||!navigator.onLine}}}
}
function chatQuickText(key){
 const txt=$("#chatBody");if(!txt||txt.disabled||chatSending||chatBlocked())return;
 const phrases={available:"Bonjour, cet article est-il toujours disponible ?",place:"Bonjour, où puis-je récupérer cet article ?",yes:"Bonjour, oui, cet article est disponible.",hello:"Bonjour, comment puis-je vous aider ?"};
 const value=phrases[key];if(!value)return;
 // Never replace an existing message or send automatically.
 if(txt.value.trim())return toast("Votre message contient déjà du texte.",true);
 txt.value=value;chatRememberText(value);txt.focus();
}
function chatOptions(){
 if(!chatSelected)return;const mine=chatBlocks.some(b=>b.blocker_id===loginId());
 modal("Options de la conversation",'<div class="publish-choices">'+quickTile(mine?"Débloquer cet échange":"Bloquer cet échange",mine?"Autoriser de nouveau les messages":"Arrêter les messages des deux côtés","block","chatBlock")+quickTile("Signaler","Signaler un comportement suspect","warn","chatReport")+'</div>');
}
async function chatBlock(){
 const c=chatSelected,owner=loginId();if(!c||!owner)return;
 const mine=chatBlocks.some(b=>b.blocker_id===owner);
 if(!mine&&!confirm("Bloquer cette conversation ? Aucun participant ne pourra envoyer de message."))return;
 try{
  if(mine)await rest("cg_chat_blocks",{conversation_id:"eq."+c.id,blocker_id:"eq."+owner},{auth:true,method:"DELETE",headers:{Prefer:"return=minimal"}});
  else await rest("cg_chat_blocks",{},{auth:true,method:"POST",body:{conversation_id:c.id},headers:{Prefer:"return=minimal"}});
  if(owner!==loginId())return;closeModal();chatLoadThread();
 }catch(e){toast(e.message,true)}
}
function chatReport(){const c=chatSelected;if(!c)return;modal("Signaler cette conversation",'<div class="field"><label for="chatReason">Motif du signalement</label><textarea id="chatReason" name="reason" minlength="5" maxlength="500" required></textarea></div>',"Envoyer",formAsync(async fd=>{await rest("cg_chat_reports",{},{auth:true,method:"POST",body:{conversation_id:c.id,reason:String(fd.get("reason")||"").trim()},headers:{Prefer:"return=minimal"}});closeModal();toast("Signalement enregistré.")}))}
function chatAction(value){const [name,id]=value.split(":");switch(name){
 case"chatSignIn":marketPending=()=>chatInbox();authForm(id==="signup"?"signup":"login");return true;case"chatInbox":chatInbox();return true;case"chatFrom":chatFromListing(id);return true;case"chatOpen":chatOpen(id);return true;
 case"chatBack":chatInbox();return true;case"chatFilter":chatUnreadOnly=id==="unread";chatDrawInbox();return true;case"chatQuick":chatQuickText(id);return true;case"chatReload":chatLoadInbox();return true;case"chatMore":chatLoadInbox(true);return true;
 case"chatThreadReload":chatLoadThread();return true;case"chatOlder":chatLoadThread(true);return true;
 case"chatOptions":chatOptions();return true;case"chatBlock":chatBlock();return true;case"chatReport":chatReport();return true;default:return false;
}}
function chatRouteLoad(){if(!loginId())return;if(chatOwner!==loginId()){chatRows=[];chatReads={};chatOwner=loginId()}if(chatSelected)chatLoadThread();else if(!chatDraft)chatLoadInbox()}
document.addEventListener("input",e=>{if(e.target.id==="chatBody")chatRememberText(e.target.value);if(e.target.id==="chatSearch"){chatSearch=e.target.value;chatDrawInbox()}});
document.addEventListener("submit",e=>{if(e.target.id!=="chatComposer")return;e.preventDefault();chatSend()});
setInterval(()=>{if(page==="messages"&&loginId()&&navigator.onLine&&document.visibilityState!=="hidden"&&!chatSending){if(chatSelected)chatLoadThread();else if(!chatDraft&&!chatBusy)chatLoadInbox()}},12000);
setInterval(()=>chatMaybeRefreshNav(),60000);
document.addEventListener("visibilitychange",()=>{if(document.visibilityState!=="visible"||!navigator.onLine)return;if(page==="messages")chatRouteLoad();else chatMaybeRefreshNav()});


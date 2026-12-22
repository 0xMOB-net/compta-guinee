"use strict";
// Dependency-free PDF with selectable WinAnsi text, on-device; no server or printer needed.
const receiptString=(v,max=200)=>String(v??"").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,max);
function receiptModel(id){
 const r=db.records.find(x=>x.id===id&&x.type==="sale");if(!r)return null;
 const p=prefs(),snap=r.receiptProfile&&typeof r.receiptProfile==="object"?r.receiptProfile:null,shop=receiptString(snap?.shop||db.shop,120),address=receiptString(snap?.address??p.address),phone=receiptString(snap?.phone??p.phone,40);
 const lines=r.lines.map(l=>{const prod=product(l.pid),entered=Number(l.enteredQty),q=Number.isFinite(entered)&&entered>0?entered:l.qty,unitName=receiptString(l.enteredUnit||l.unitLabel||unit(prod),40);
 return {label:receiptString(l.label||prod?.name||"Article",120),quantity:num(q)+" "+unitName,unitPrice:money(l.qty*l.price/q),amount:money(l.qty*l.price)}});
 const sum=total(r),due=outstanding(r),paid=sum-due;
 return {reference:r.id.slice(-8).toUpperCase(),date:shortDate(r.date),client:receiptString(r.customer||"Comptant",100),shop,address,phone,lines,total:money(sum),paid:money(paid),due:money(due),settled:due<=0,method:{cash:"Espèces",mobile:"Mobile Money",bank:"Virement",credit:"Crédit"}[r.method]||"Non précisé",footer:receiptString(snap?.footer??p.receiptFooter,200),legacy:!snap};
}
function receiptPlain(m){return [m.shop,[m.address,m.phone].filter(Boolean).join(" · "),"REÇU DE VENTE — "+m.reference,"Date : "+m.date,"Client : "+m.client,"Paiement déclaré : "+m.method,"",...m.lines.map(l=>l.label+" : "+l.quantity+" × "+l.unitPrice+" = "+l.amount),"","TOTAL : "+m.total,"Encaissé : "+m.paid,"Reste à payer : "+m.due,m.footer,"Document de vente — pas une confirmation de transfert Mobile Money."].join("\n")}
function receiptHex(text){
 const map={"€":128,"’":146,"‘":145,"“":147,"”":148,"–":150,"—":151,"…":133,"œ":156,"Œ":140,"™":153,"Š":138,"š":154,"Ÿ":159,"ž":158,"Ž":142};
 return [...String(text).replace(/[\u00a0\u202f]/g," ")].map(ch=>{const n=ch.codePointAt(0);return (n>=32&&n<=255?n:map[ch]??63).toString(16).padStart(2,"0")}).join("").toUpperCase();
}
function receiptWrap(s,max=66){
 const words=String(s).replace(/[\u00a0\u202f]/g," ").split(/\s+/),out=[];let line="";
 for(let w of words){while(w.length>max){if(line){out.push(line);line=""}out.push(w.slice(0,max));w=w.slice(max)}if(!w)continue;if(line&&line.length+w.length+1>max){out.push(line);line=w}else line+=(line?" ":"")+w}
 if(line)out.push(line);return out.length?out:[""];
}
function receiptPDF(m){
 const pages=[];let commands=[],y=0,pn=0;
 const t=(s,x,y,size=11,bold=false,color="0.14 0.21 0.19")=>commands.push("BT /"+(bold?"F2":"F1")+" "+size+" Tf "+color+" rg 1 0 0 1 "+x+" "+y+" Tm <"+receiptHex(s)+"> Tj ET");
 const rect=(x,y,w,h,color)=>commands.push(color+" rg "+x+" "+y+" "+w+" "+h+" re f");
 const rule=(y)=>{commands.push("0.84 0.89 0.85 RG 0.7 w 42 "+y+" m 553 "+y+" l S")};
 function newPage(){if(commands.length)pages.push(commands.join("\n"));commands=[];pn++;
 rect(0,766,595,76,"0.07 0.25 0.21");t("MADINA / COMPTA GUINÉE",42,812,12,true,"1 1 1");
 t("REÇU DE VENTE",42,786,20,true,"1 1 1");t("Réf. "+m.reference,397,786,11,false,"1 1 1");
 t("Page "+pn,495,30,9);y=736;}
 function line(s,size=11,bold=false){for(const row of receiptWrap(s,size>=16?27:45)){if(y<60)newPage();t(row,42,y,size,bold);y-=size+6}}
 newPage();line(m.shop,18,true);if(m.address||m.phone)line([m.address,m.phone].filter(Boolean).join(" · "));line("Date de vente : "+m.date+"    |    Client : "+m.client);line("Paiement déclaré : "+m.method);y-=8;
 for(const l of m.lines){const nameRows=receiptWrap(l.label,42);const detail=receiptWrap(l.quantity+" × "+l.unitPrice+"  =  "+l.amount,48);const h=(nameRows.length+detail.length)*15+15;if(y-h<66)newPage();rule(y+5);for(const n of nameRows){t(n,42,y,12,true);y-=15}for(const d of detail){t(d,42,y,11);y-=15}y-=8;}
 if(y<190)newPage();y-=6;rect(42,y-80,511,84,"0.91 0.95 0.92");
 t("TOTAL : "+m.total,55,y-16,16,true,"0.07 0.25 0.21");t("Encaissé : "+m.paid,55,y-37,12,true);
 t("Reste à payer : "+m.due,55,y-58,12,true);t(m.settled?"SOLDÉ":"À RÉGLER",420,y-37,11,true);
 y-=102;if(m.footer)line(m.footer,10);line("Reçu généré depuis les ventes enregistrées. Aucun transfert de paiement n'est vérifié.",9);if(m.legacy)line("Vente antérieure : nom et coordonnées du commerce issus du profil actuel.",9);
 pages.push(commands.join("\n"));
 // All PDF source is ASCII (all text is hex), so JS string lengths equal byte offsets.
 const objects=["<< /Type /Catalog /Pages 2 0 R >>","", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>","<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"];
 const kids=[];for(const stream of pages){const pageId=objects.length+1,streamId=pageId+1;kids.push(pageId+" 0 R");objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents "+streamId+" 0 R >>");objects.push("<< /Length "+stream.length+" >>\nstream\n"+stream+"\nendstream")}
 objects[1]="<< /Type /Pages /Count "+pages.length+" /Kids ["+kids.join(" ")+"] >>";
 let pdf="%PDF-1.4\n",offsets=[0];objects.forEach((obj,i)=>{offsets.push(pdf.length);pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n"});const xref=pdf.length;pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(o=>String(o).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
 return new TextEncoder().encode(pdf);
}
function receiptProV7(id){
 const m=receiptModel(id);if(!m)return;
 modal("Reçu client",'<div class="receipt-paper receipt-v7"><div class="receipt-brand"><h2>'+esc(m.shop)+'</h2><span class="enrollment-tag '+(m.settled?"accepted":"pending")+'">'+(m.settled?"Soldé":"Reste à payer")+'</span></div><small>'+esc([m.address,m.phone].filter(Boolean).join(" · "))+'</small><p>REÇU DE VENTE · '+esc(m.reference)+'</p><p>'+esc(m.date)+' · Client : '+esc(m.client)+'</p>'+m.lines.map(l=>'<div class="receipt-line"><div><b>'+esc(l.label)+'</b><small>'+esc(l.quantity+" × "+l.unitPrice)+'</small></div><b>'+esc(l.amount)+'</b></div>').join("")+'<div class="receipt-line receipt-total"><b>Total</b><strong>'+esc(m.total)+'</strong></div><div class="receipt-line"><span>Encaissé</span><b>'+esc(m.paid)+'</b></div><div class="receipt-line"><span>Reste à payer</span><b>'+esc(m.due)+'</b></div><p class="receipt-footer">'+esc(m.footer)+'</p></div><div class="receipt-actions">'+btn("Télécharger PDF","receiptPDF:"+id,"primary","download")+btn("Partager PDF","receiptPDFShare:"+id,"","share")+btn("WhatsApp (texte)","receiptWhatsApp:"+id,"","message")+btn("Copier le texte","receiptCopy:"+id,"","receipt")+'</div><p class="sub">Reçu de vente, pas une preuve de versement Mobile Money.'+(m.legacy?" Pour les anciennes ventes, le profil actuel est utilisé.":"")+'</p>');
}
function receiptV7Action(value){
 const [name,id]=value.split(":");if(!["receipt","receiptPro","receiptPDF","receiptPDFShare","receiptWhatsApp","receiptCopy"].includes(name))return false;
 const m=receiptModel(id);if(!m)return true;
 if(name==="receipt"||name==="receiptPro"){receiptProV7(id);return true;}
 const filename="recu-"+m.reference+".pdf";
 if(name==="receiptPDF"){download(filename,receiptPDF(m),"application/pdf");toast("Reçu PDF téléchargé.");}
 if(name==="receiptPDFShare"){const bytes=receiptPDF(m);if(typeof File!=="undefined"&&navigator.share&&navigator.canShare){const file=new File([bytes],filename,{type:"application/pdf"});if(navigator.canShare({files:[file]})){navigator.share({files:[file],title:"Reçu de vente"}).catch(()=>{});return true;}}download(filename,bytes,"application/pdf");toast("Reçu téléchargé. Vous pouvez joindre le PDF dans WhatsApp.");}
 if(name==="receiptCopy"){if(navigator.clipboard)navigator.clipboard.writeText(receiptPlain(m)).then(()=>toast("Reçu copié.")).catch(()=>toast("Copie indisponible.",true));else toast("Utilisez Télécharger PDF.",true);}
 if(name==="receiptWhatsApp"){const text=receiptPlain(m);if(text.length>1600){toast("Reçu long : partagez plutôt le PDF.",true);return true}window.open("https://wa.me/?text="+encodeURIComponent(text),"_blank","noopener,noreferrer");}
 return true;
}

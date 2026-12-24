const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm");
const eventTarget=()=>({innerHTML:"",addEventListener(){},setAttribute(){},style:{},classList:{add(){}}});
const nodes={"#app":eventTarget(),"#modal":eventTarget(),"#importFile":eventTarget(),"meta[name=\"theme-color\"]":eventTarget()};
const storage=new Map(), ctx=vm.createContext({console,Intl,Date,Math,crypto:require("node:crypto").webcrypto,setTimeout:()=>0,setInterval:()=>0,clearTimeout(){},TextEncoder,Uint8Array,confirm:()=>true,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},document:{querySelector:s=>nodes[s]||null,querySelectorAll:()=>[],addEventListener(){},documentElement:{style:{setProperty(){}}},body:{style:{}}},navigator:{onLine:true},window:{addEventListener(){},scrollTo(){}}});
const run=s=>vm.runInContext(s,ctx);
const src=name=>require("node:path").join(__dirname,"../src",name);
run(fs.readFileSync(src("app.js"),"utf8"));
run(fs.readFileSync(src("pro.js"),"utf8"));
run(fs.readFileSync(src("wholesale.js"),"utf8"));
run('page="dashboard";render()');
assert.ok(nodes["#app"].innerHTML.includes("Vente express"));
run(`db=blank();db.shop="Boutique test";db.products=[{id:"stock001",name:"Riz",unit:"sac",kind:"stock",price:60000,cost:40000,min:3,category:"Alimentation"},{id:"service1",name:"Livraison",unit:"prestation",kind:"service",price:10000,cost:2000,min:0,category:"Service"}];addRecord("opening",{lines:[{pid:"stock001",qty:10,cost:40000}],total:400000,paid:0});addRecord("entry",{lines:[{pid:"stock001",qty:10,cost:60000}],total:600000,paid:600000});`);
assert.equal(run('qty("stock001")'),20);
assert.equal(run('cost("stock001")'),50000);
run(`addRecord("sale",{lines:[{pid:"stock001",qty:2,cost:50000,price:60000},{pid:"service1",qty:1,cost:2000,price:10000}],total:130000,paid:100000,method:"credit",customer:"Client"});addRecord("distribution",{lines:[{pid:"stock001",qty:3,cost:50000}],total:150000,paid:0,customer:"Revendeur"});`);
assert.equal(run('qty("stock001")'),15);
assert.equal(run('qty("service1")'),0);
assert.equal(run('stats().revenue'),130000);
assert.equal(run('stats().margin'),28000);
assert.equal(run('debt()'),30000);
assert.equal(run('stats().cash'),-500000);
assert.equal(run('stats().low.length'),0);
run(`addRecord("payment",{ref:saleRecords()[0].id,total:30000,customer:"Client",method:"mobile"});`);
assert.equal(run('debt()'),0);
assert.equal(run('stats().cash'),-470000);
assert.equal(run('validateImport(JSON.parse(JSON.stringify(db))).products.length'),2);
run(`db.prefs={...PREF_DEFAULT,theme:"ocean",business:"Grossiste / distribution",setup:true};posCart=[{pid:"stock001",qty:2,price:60000},{pid:"service1",qty:1,price:10000}];`);
assert.equal(run('posTotal()'),130000);
assert.ok(run('productsPage()').includes("Livraison"));
assert.ok(run('salesPage()').includes("Ventes par article"));
assert.ok(run('dashboard()').includes("Grossiste / distribution"));
assert.ok(run('settingsPage()').includes("Version pilote"));
assert.ok(run('canSell(product("service1"))'));
assert.ok(run('!stats().low.some(p=>p.id==="service1")'));
assert.throws(()=>run('let invalid=JSON.parse(JSON.stringify(db));invalid.records.push({id:"invalid1",type:"sale",date:today(),lines:[{pid:"stock001",qty:999,price:1,cost:1}],total:999,paid:999});validateImport(invalid)'),/Stock négatif/);
console.log("PASS: chargement, stock et coût moyen, prestation, crédit et règlement, distribution, marge, caisse, catalogue, export/import, préférences et rendu des vues.");

assert.equal(run('reportRows(today(),today()).find(e=>e.p.id==="stock001").closing'),15);
assert.equal(run('reportRows(today(),today()).find(e=>e.p.id==="stock001").sold'),2);
assert.equal(run('stockHistory("stock001",today(),today()).at(-1).stock'),15);
assert.throws(()=>run('checkStockDate("stock001","2000-01-01",-1)'),/Stock insuffisant/);
assert.ok(run('reportsPage()').includes("Situation par article"));
run('product("stock001").packSize=12;product("stock001").packLabel="carton"');
assert.equal(run('packFactor(product("stock001"))'),12);
console.log("PASS: bilans, évolution du stock, conditionnements, dates historiques.");

run(fs.readFileSync(src("config.js"),"utf8"));
run(fs.readFileSync(src("market.js"),"utf8"));
run(fs.readFileSync(src("rentals.js"),"utf8"));
run(fs.readFileSync(src("trainings.js"),"utf8"));
run(fs.readFileSync(src("chat.js"),"utf8"));
run(fs.readFileSync(src("receipts.js"),"utf8"));
assert.equal(run('phoneNorm("620 00 00 00")'),"224620000000");
assert.throws(()=>run('phoneNorm("123")'),/numéro guinéen/);
assert.ok(run('marketBody()').includes("Annonces récentes"));
assert.ok(!run('marketBody().includes("madina-banner")'));
assert.ok(run('marketBody().includes("Alimentation")'));
assert.equal(run('marketBody().match(/id="marketSearch"/g).length'),1);
assert.ok(run('listingTile(SAMPLE[0])').includes("190"));
assert.ok(run('listingTile(SAMPLE[0])').includes(" GNF"));
assert.equal(run('JSON.stringify(mosaicPositions([100,60,80,40],2))'),JSON.stringify([{column:1,start:1,span:25},{column:2,start:1,span:15},{column:2,start:19,span:20},{column:1,start:29,span:10}]));
assert.ok(run('marketResults([SAMPLE[0],SAMPLE[1]])').includes("market-mosaic"));
assert.ok(!run('listingTile(SAMPLE[0])').includes('class="listing-kind"'));
assert.ok(run('listingTile(SAMPLE[1])').includes('Location'));
assert.ok(run('listingTile(SAMPLE[0])').includes('class="market-card-cta" aria-hidden="true"'));;

assert.ok(!run('marketBody()').includes('Toutes les boutiques'));
assert.ok(run('marketBody()').includes('data-action="marketSort"'));
assert.ok(run('listingTile({...SAMPLE[0],title:"<img onerror=alert(1)>"})').includes("&lt;img"));
assert.ok(run('rentalsPage()').includes("Mes logements"));
assert.equal(run('rentOwing({status:"occupied",start:"2025-01-01",rent:1000000,payments:[{month:"2025-02",amount:600000}]},"2025-02")'),400000);
assert.equal(run('rentDue({status:"free",rent:1000000,payments:[]},"2025-02")'),0);
assert.equal(run('marketTitleFilter("riz_25")'),"ilike.%riz\\_25%");
console.log("PASS : marché, affichage sécurisé, recherche littérale, contact guinéen, gestion des loyers.");

// Training category: single search, safe rendering, intentional privacy boundary.
assert.equal(run('trainingPage().match(/id="trainingSearch"/g).length'),1);
assert.ok(run('marketBody().includes("trainBrowse")'));
assert.equal(run('trainingPattern("riz")'), '(title.ilike."%riz%",description.ilike."%riz%",organizer.ilike."%riz%")');
run('let testCourse={id:"11111111-1111-4111-8111-111111111111",title:"<img onerror=alert(1)>",domain:"Commerce",organizer:"<script>",description:"Test formation",city:"Conakry",format:"presentiel",starts_on:"2027-01-01",fee:0,capacity:10,status:"open"}');
assert.ok(run('trainingTile(testCourse)').includes("&lt;img"));
assert.ok(run('trainingTile(testCourse)').includes("&lt;script&gt;"));
assert.ok(run('trainingAccountPage().includes("Connectez-vous")'));
console.log("PASS : catalogue des formations, recherche unique, filtrage et échappement des données.");

// Verify route separation and account data isolation in the actual script load order.
ctx.location={search:""}; ctx.URLSearchParams=URLSearchParams;
ctx.document.body.classList={toggle(){}};
ctx.navigator.onLine=false;
nodes["#toast"]=eventTarget();
run(fs.readFileSync(src("sync.js"),"utf8"));
assert.equal(run('snapshotDecision("a","b",null,true,true)'),"pull");
assert.equal(run('snapshotDecision("a","b",null,false,true)'),"conflict");
assert.equal(run('snapshotDecision("a","b","a",false,true)'),"pull");
assert.equal(run('snapshotDecision("a","b","b",false,true)'),"push");
assert.equal(run('snapshotDecision("a","b","c",false,true)'),"conflict");
assert.equal(run('snapshotDecision("a","a",null,false,true)'),"same");
assert.equal(run('snapshotDecision("a",null,null,false,false)'),"push");
assert.equal(run('snapshotDecision("a",null,null,true,false)'),"empty");
assert.equal(run('canonicalJSON({a:1,b:[2,3]})===canonicalJSON({b:[2,3],a:1})'),true);
assert.equal(run('marketBody().match(/id="marketSearch"/g).length'),1);
assert.ok(!run('marketBody()').includes('market-tabs'));
assert.ok(run('marketBody()').includes('marketFilters'));
assert.equal(run('marketSearchFilter("riz")'), '(title.ilike."%riz%",description.ilike."%riz%",district.ilike."%riz%",city.ilike."%riz%",category.ilike."%riz%",seller_name.ilike."%riz%")');
assert.equal(run('marketOrder()'),"created_at.desc,id.desc");
run('marketSort="cheap";marketMin="100";marketMax="500"');
assert.equal(run('marketOrder()'),"price.asc,created_at.desc,id.desc");
assert.equal(run('marketFilterCount()'),1);
assert.ok(run('marketActiveFilters()').includes("marketRemove:price"));
assert.ok(run('marketActiveFilters()').includes("marketRemove:sort"));
run('resetMarketFilters()');
assert.equal(run('marketFilterCount()'),0);
console.log("PASS : recherche unique, comparaison des versions et conflits de synchronisation.");
run(fs.readFileSync(src("marketplus.js"),"utf8"));
run(fs.readFileSync(src("navigation.js"),"utf8"));
assert.equal(run("page"),"market");
assert.ok(nodes["#app"].innerHTML.includes("Madina Marché"));
assert.ok(!run('navigation(true)').includes('data-nav="products"'));
assert.ok(!run('navigation(false)').includes('data-nav="dashboard"'));
assert.ok(run('navigation(true)').includes('chatInbox'));
assert.ok(run('navigation(true)').includes('v9Search'));
assert.ok(run('marketBody()').includes('Économie de données'));
run('marketCity="Conakry";marketQ="Madina";marketTab="annonces"');
assert.equal(run('offlineFilter({title:"Riz",district:"Madina",city:"Conakry",price:10})'),true);
assert.equal(run('offlineFilter({title:"Riz",district:"Matoto",city:"Conakry",price:10})'),false);
run('resetMarketFilters()');
assert.equal(run('verified({owner_id:"test",public_phone:"224600000000"})'),false);
run('verificationMap.add("test:224600000000")');
assert.equal(run('verified({owner_id:"test",public_phone:"224600000000"})'),true);
assert.equal(run('verified({owner_id:"test",public_phone:"224611111111"})'),false);
run('page="marketAccount";render()');
assert.ok(nodes["#app"].innerHTML.includes("Gérer ma boutique"));
assert.ok(nodes["#app"].innerHTML.includes('data-action="privateNav"'));
run('page="dashboard";render()');
assert.ok(run('navigation(true)').includes('data-nav="products"'));
assert.ok(!run('navigation(true)').includes('chatInbox'));
assert.ok(nodes["#app"].innerHTML.includes('data-action="marketNav"'));
const guest=run('JSON.stringify(db)');
run('save();switchWorkspace("11111111-1111-4111-8111-111111111111")');
assert.equal(run('db.products.length'),0);
assert.equal(run('legacyAvailable()'),true);
run('db.shop="Compte A";save();switchWorkspace("22222222-2222-4222-8222-222222222222")');
assert.equal(run('db.shop'),"Mon commerce");
run('db.shop="Compte B";save();switchWorkspace("11111111-1111-4111-8111-111111111111")');
assert.equal(run('db.shop'),"Compte A");
run('switchWorkspace(null)');
assert.equal(run('JSON.stringify(db)'),guest);
console.log("PASS : chargement séquentiel des scripts, navigation publique/privée, isolation des comptes locaux, conservation des données invité.");
if(process.env.QA_HTML_DIR){
  const dir=process.env.QA_HTML_DIR;
  fs.mkdirSync(dir,{recursive:true});
  for(const name of ["market","marketAccount","trainings","trainingAccount","messages","dashboard","products","sales","moves","cash","reports","rentals","settings"]){
    run('page='+JSON.stringify(name)+';render()');
    fs.writeFileSync(require("node:path").join(dir,name+".html"),nodes["#app"].innerHTML);
  }
  run('cgSession={user:{id:"11111111-1111-4111-8111-111111111111",email:"tech@login.comptaguinee.invalid"}};page="marketAccount";render()');
  fs.writeFileSync(require("node:path").join(dir,"signed-account.html"),nodes["#app"].innerHTML);
  run('trainingRows=[testCourse];page="trainings";render()');
  fs.writeFileSync(require("node:path").join(dir,"training-catalog.html"),nodes["#app"].innerHTML);
  run('trainAccountOwner=loginId();ownedTrainings=[testCourse];myEnrollments=[{id:testCourse.id,training_id:testCourse.id,course_title:"Atelier test",course_date:"2027-01-01",organizer:"Test",status:"accepted"}];page="trainingAccount";render()');
  fs.writeFileSync(require("node:path").join(dir,"signed-training.html"),nodes["#app"].innerHTML);
}

assert.ok(run('marketBody().indexOf("marketCat:Alimentation") < marketBody().indexOf("trainBrowse")'));
assert.equal(run('chatPage().includes("Discutez avec les vendeurs")'),!run('loginId()'));
run('cgSession={user:{id:"11111111-1111-4111-8111-111111111111",email:"tech@login.comptaguinee.invalid"}};chatOwner=loginId();chatSelected={id:"33333333-3333-4333-8333-333333333333",listing_id:"44444444-4444-4444-8444-444444444444",buyer_id:loginId(),seller_name:"Boutique test",listing_title:"Riz"};chatMessages=[{id:"msg-qa",sender_id:loginId(),body:"<img onerror=alert(1)>",created_at:"2026-12-22T12:00:00Z"}];');
assert.ok(run('chatPage().includes("&lt;img onerror=alert(1)&gt;")'));
assert.ok(!run('chatPage().includes("<img onerror=alert(1)>")'));
run('clearChat()');assert.equal(run('chatMessages.length'),0);
run('db=blank();db.shop="Nimba Distribution";db.products=[{id:"example01",name:"Riz",unit:"pièce",kind:"stock",price:10000,cost:5000,min:1}];addRecord("opening",{lines:[{pid:"example01",qty:20,cost:5000}],total:100000,paid:0});addRecord("sale",{lines:[{pid:"example01",label:"Riz qualité A",qty:12,price:10000,cost:5000,enteredQty:1,enteredUnit:"carton"}],total:120000,paid:70000,method:"credit",customer:"Client QA",receiptProfile:{shop:"Nimba Distribution",address:"Conakry",phone:"620000000",footer:"Merci !"}})');
const model=run('receiptModel(db.records.at(-1).id)');assert.equal(model.lines[0].quantity,"1 carton");assert.equal(model.lines[0].label,"Riz qualité A");assert.ok(model.due.includes("50"));
const pdf=Buffer.from(run('receiptPDF(receiptModel(db.records.at(-1).id))'));assert.ok(pdf.subarray(0,8).toString().startsWith("%PDF-1.4"));
if(process.env.QA_PDF)fs.writeFileSync(process.env.QA_PDF,pdf);
if(process.env.QA_HTML_DIR){run('chatSelected={id:"33333333-3333-4333-8333-333333333333",listing_id:"44444444-4444-4444-8444-444444444444",buyer_id:loginId(),seller_name:"Boutique test",listing_title:"Riz"};page="messages";render()');fs.writeFileSync(require("node:path").join(process.env.QA_HTML_DIR,"chat-thread.html"),nodes["#app"].innerHTML)}
console.log("PASS : marché prioritaire, messagerie échappée, vidage compte, reçu PDF et conditionnement.");


// V10 regression: legacy favorites remain guest-owned; account switches cannot expose previous favorites or admin data.
ctx.sessionStorage={getItem:k=>storage.get("session:"+k)||null,setItem:(k,v)=>storage.set("session:"+k,v),removeItem:k=>storage.delete("session:"+k)};
const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222",L="44444444-4444-4444-8444-444444444444";
const login=(id)=>run(`sessionSet(${id?JSON.stringify({access_token:"test-only",user:{id},expires_at:9999999999}):"null"},false)`);
login(null);run(`localStorage.setItem("cg.market.favorites",JSON.stringify(["invalid","${L}","${L}"])) ;marketFav=readFavorites()`);
assert.deepEqual(JSON.parse(run("JSON.stringify(marketFav)")),[L]);
login(A);assert.equal(run("marketFav.length"),0);
run(`marketFav=["${L}"];saveFavorites();marketAdmin=true;orderRows=[{id:"private"}];adminReports=[{note:"private"}]`);
login(B);assert.equal(run("marketFav.length"),0);assert.equal(run("marketAdmin"),false);assert.equal(run("orderRows.length"),0);assert.equal(run("adminReports.length"),0);
login(A);assert.equal(run("marketFav[0]"),L);login(null);assert.equal(run("marketFav[0]"),L);
run(`localStorage.setItem(V9_CACHE,JSON.stringify({saved:Date.now(),rows:[{id:"expired",status:"published",hidden:false,cachedAt:Date.now()-2*86400000},{id:"private",status:"archived",hidden:false},{id:"fresh",status:"published",hidden:false}],shops:[]}))`);
assert.deepEqual(JSON.parse(run("JSON.stringify(readPublicCache().rows.map(x=>x.id))")),["fresh"]);
assert.ok(run('authForm.toString()').includes('name="remember">'));
console.log("PASS : favoris séparés, données de session vidées, cache public expiré et connexion persistante facultative.");


// Unverified contact metadata is presentation-only, scoped to the current session.
assert.deepEqual(JSON.parse(run('JSON.stringify(sellerProfile({user_metadata:{madina_profile:{name:"Nimba test",phone:"620000000",city:"Labé"}}}))')),{name:"Nimba test",phone:"224620000000",city:"Labé"});
assert.deepEqual(JSON.parse(run('JSON.stringify(sellerProfile({user_metadata:{madina_profile:{name:"",phone:"123",city:"invalide"}}}))')),{name:"",phone:"",city:"Conakry"});
console.log("PASS : profil public et validation du contact non vérifié.");

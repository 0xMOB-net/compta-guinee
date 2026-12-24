"""One-off end-to-end testing against the live public pilot; synthetic isolated account.
No credentials or real customer data are printed. Manually remove the dedicated QA account after run.
"""
from qa_guard import staging_only
QA_SITE = staging_only()

import os, re, secrets, time, urllib.request, urllib.parse, json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
URL=QA_SITE
BUILD="10.0.0-rc1"
TEST="cgmobile_"+os.getenv("GITHUB_RUN_ID",secrets.token_hex(4))[-12:]
PW="Qa!"+secrets.token_urlsafe(27)
def log(s): print("PASS "+s,flush=True)
def action(p,name): p.locator('[data-action="'+name+'"]:visible').first.click()
def nav(p,name): p.locator('[data-nav="'+name+'"]:visible').first.click()
def field(p,name,value): p.locator("#f_"+name).fill(str(value))
def select(p,name,value): p.locator("#f_"+name).select_option(value)
def submit(p): p.locator("#modalForm button[type=submit]").click()
def done(p):
    expect(p.locator("#modal .modal")).to_have_count(0,timeout=30000)
def db(p):
    return p.evaluate("JSON.parse(JSON.stringify(db))")
def wait_db(p,predicate,label,timeout=45):
    # Poll through the browser dev API; never weaken the application's CSP.
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        if predicate(db(p)): return
        time.sleep(.2)
    raise AssertionError("Données non actualisées : "+label)
def width(p,label):
    v=p.evaluate("({viewport:innerWidth,document:document.documentElement.scrollWidth})")
    assert v["document"]<=v["viewport"]+2, (label,v)
def get_product(p):
    return db(p)["products"][0]["id"]
def launch_page(ctx):
    p=ctx.new_page()
    p.set_default_timeout(12000)
    p.on("dialog",lambda d:d.accept())
    p.goto(URL,wait_until="domcontentloaded",timeout=60000)
    expect(p.locator('meta[name=application-version]')).to_have_attribute("content",BUILD)
    return p
def enter_private(p):
    nav(p,"marketAccount")
    action(p,"privateNav")
    expect(p.locator("body")).not_to_have_class(re.compile("public-mode"))
def assert_market(p):
    expect(p.locator("body")).to_have_class(re.compile("public-mode"))
    expect(p.locator(".madina-brand")).to_have_attribute("aria-label","Madina Marché, accueil")
    expect(p.locator("#marketSearch")).to_have_count(1)
    expect(p.locator(".market-search-field > svg")).to_have_count(1)
    assert p.locator('.mobile-nav [data-nav="products"]').count()==0
def ledger(p,description):
    assert_market(p)
    enter_private(p)
    expect(p.locator(".mobile-nav [data-nav=products]")).to_be_visible()
    action(p,"marketNav")
    assert_market(p)
    action(p,"browse:boutiques")
    expect(p.locator('.mobile-nav [data-action="browse:annonces"]')).to_have_class("active")
    expect(p.locator('#marketSearch')).to_be_visible()
    action(p,"chatInbox");expect(p.locator('body')).to_contain_text("Discutez avec les vendeurs")
    action(p,"browse:annonces")
    enter_private(p)
    width(p,description+" dashboard")
    nav(p,"products")
    action(p,"product")
    field(p,"name","Mayonnaise QA carton 12")
    field(p,"category","Alimentation")
    select(p,"unit","pièce")
    field(p,"price",15000);field(p,"cost",10000);field(p,"opening",24);field(p,"packSize",12)
    submit(p);done(p)
    pid=get_product(p)
    assert db(p)["records"][0]["lines"][0]["qty"]==24
    width(p,description+" catalogue")
    action(p,"entry:"+pid); select(p,"packMode","pack");field(p,"qty",2);field(p,"cost",120000)
    submit(p);done(p)
    assert db(p)["records"][-1]["lines"][0]["qty"]==24
    action(p,"sale:"+pid)
    action(p,"packCarton:0")
    p.locator('[data-method="cash"]').click()
    submit(p);expect(p.locator(".success-box")).to_be_visible();action(p,"close");done(p)
    assert db(p)["records"][-1]["type"]=="sale"
    assert db(p)["records"][-1]["lines"][0]["qty"]==12
    action(p,"sale:"+pid)
    p.locator('[data-method="credit"]').click()
    field(p,"customer","Client QA")
    p.locator("#posPaid").fill("5000")
    submit(p);expect(p.locator(".success-box")).to_be_visible();action(p,"close");done(p)
    sale=db(p)["records"][-1]
    assert sale["type"]=="sale" and sale["paid"]==5000
    nav(p,"dashboard")
    action(p,"distribution");select(p,"pid",pid);field(p,"qty",2);field(p,"customer","Revendeur QA")
    submit(p);done(p)
    action(p,"expense");field(p,"amount",3000);field(p,"note","Test transport")
    submit(p);done(p)
    # Catalog balances: 24 + 24 - 12 - 1 - 2 = 33 pieces.
    assert p.evaluate("qty("+json.dumps(pid)+")")==33
    assert p.evaluate("debt()")==10000
    action(p,"cashNav")
    action(p,"credits")
    action(p,"payment:"+sale["id"])
    field(p,"amount",10000)
    submit(p);done(p)
    assert p.evaluate("debt()")==0
    nav(p,"dashboard")
    action(p,"rentalNav")
    action(p,"rentalAdd");field(p,"name","Logement QA")
    field(p,"rent",1000000);select(p,"status","occupied");field(p,"tenant","Locataire fictif QA")
    submit(p);done(p)
    rid=db(p)["rentals"][0]["id"]
    action(p,"rentPayment:"+rid);field(p,"amount",600000);submit(p);done(p)
    assert db(p)["rentals"][0]["payments"][0]["amount"]==600000
    width(p,description+" logement")
    action(p,"rentHistory:"+rid)
    expect(p.locator("#modal")).to_contain_text("Locataire fictif QA")
    action(p,"close")
    nav(p,"dashboard")
    nav(p,"reports")
    width(p,description+" bilans")
    expect(p.locator("body")).to_contain_text("Situation par article")
    nav(p,"dashboard")
    action(p,"settingsNav")
    with p.expect_download(timeout=20000) as dl: action(p,"backup")
    assert dl.value.suggested_filename.endswith(".json")
    # Verify PWA registration and private data after internet disconnect.
    assert p.evaluate("Promise.race([navigator.serviceWorker.ready.then(()=>true),new Promise(r=>setTimeout(()=>r(false),10000))])")
    # "ready" alone does not guarantee that the current document is controlled.
    p.wait_for_function("Boolean(navigator.serviceWorker.controller)",timeout=15000)
    assert p.evaluate("caches.match('./index.html').then(r=>Boolean(r))")
    p.context.set_offline(True)
    nav(p,"marketAccount");action(p,"privateNav");nav(p,"sales")
    action(p,"detail:"+sale["id"])
    action(p,"receipt:"+sale["id"])
    expect(p.locator(".receipt-v7")).to_contain_text("Client QA")
    with p.expect_download(timeout=20000) as receipt_dl:action(p,"receiptPDF:"+sale["id"])
    assert receipt_dl.value.suggested_filename.endswith(".pdf")
    assert Path(receipt_dl.value.path()).read_bytes().startswith(b"%PDF-1.4")
    action(p,"close")
    log(description+": reçu PDF généré hors connexion")
    # First test actual offline navigation and persisted data in the running app.
    nav(p,"marketAccount");action(p,"privateNav")
    assert db(p)["products"][0]["name"]=="Mayonnaise QA carton 12"
    log(description+": opérations et navigation hors ligne dans la PWA ouverte")
    try:
        p.reload(wait_until="domcontentloaded",timeout=25000)
    except Exception:
        # WebKit's reload command can fail independently of navigation.
        # Test a normal fresh navigation as well; do not suppress a second error.
        try:
            p.goto(URL,wait_until="domcontentloaded",timeout=25000)
        except Exception as exc:
            if "WebKit encountered an internal error" not in str(exc): raise
            print("LIMITE iPhone WebKit : redémarrage hors connexion non vérifié (erreur interne du navigateur simulé).",flush=True)
            p.context.set_offline(False)
            p.goto(URL,wait_until="domcontentloaded",timeout=25000)
    assert_market(p)
    enter_private(p)
    assert db(p)["products"][0]["name"]=="Mayonnaise QA carton 12"
    p.context.set_offline(False)
    log(description+": articles, cartons, stock, vente cash/crédit, distribution, dépenses, encaissement, loyers, rapports, export et hors ligne")
    return pid
def signup(p,username=TEST,password=PW):
    nav(p,"marketAccount")
    action(p,"auth:signup")
    field(p,"username",username);field(p,"password",password)
    submit(p)
    expect(p.locator("#recoverySaved")).to_be_visible(timeout=50000)
    p.locator("#recoverySaved").check()
    action(p,"recoveryDone")
    expect(p.locator(".account-banner")).to_be_visible(timeout=40000)
    log("Inscription via interface mobile et connexion")
def market(p,browser,pid):
    signup(p)
    assert not db(p)["products"], "Le nouveau compte ne doit pas voir les données invité"
    action(p,"importLegacy")
    assert get_product(p)==pid
    log("Isolation du compte et reprise explicite des données invité")
    action(p,"shopEdit")
    field(p,"name","TEST TECHNIQUE "+TEST);field(p,"category","Tests");field(p,"phone","000000000");select(p,"theme","ocean")
    p.locator('[name=consent]').check();submit(p);done(p)
    expect(p.locator(".shop-tile")).to_contain_text(TEST,timeout=25000)
    log("Vitrine personnalisée")
    action(p,"privateNav");nav(p,"products");action(p,"marketPublish:"+pid)
    expect(p.locator("#f_title")).to_have_value("Mayonnaise QA carton 12")
    title="TEST "+TEST+" — ne pas contacter"
    field(p,"title",title);field(p,"description","Article de test au poivre de Guinée "+TEST);field(p,"seller_name","TEST technique");field(p,"public_phone","000000000")
    p.locator('[name=publishConsent]').check()
    # Anonymous synthetic PNG: only test photo, never a real person's picture.
    import base64
    p.locator("#marketPhoto").set_input_files({"name":"qa.png","mimeType":"image/png","buffer":base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAGQAAABGCAIAAAC15KY+AAACx0lEQVR4nO3asUsycRzH8etRCF2ChjKD5loSKonjhOfqMGhpEGoNmpya2hsbgv4AkXNqk1ocRCRQsrEpuCCIyBYtuhaTRPg2HB09l17PB56ex3g+r+nu5+97eG8ODsEhEVHo9/z411/gO2EsAGMBGAvAWADGAjAWgLEAjAVgLABjARgLwFgAxgIwFoCxAIwFYCwAYwEYC8BYAMYCMBaAsQCMBWAsQI9YuVxufn5eVdWFhYXDw0N3PZvNDg8PNxoNd+X4+FjXdV3Xg8Ggc5DP58PhsP7m4OBAUZTz8/OVlZWlpaVkMlmv13tO/YVb/QPkV8ViUdM027ZFxLZtTdMqlYrz0dra2s7Ojmma8sHIyEjPY0csFqvX6yKSz+c3NjZ8dg44byzDMM7OztzTWq22uroqIq1WyzCMy8vLVCr18Sr+sSYmJq6urkSk0+lUq1WfnQPOGysajbbbbfe03W5PTU2JyNHR0f7+vojMzc29vLx4pvxj5XK5SCSytbV1cnLSb+pb+CTW8/Pz6OioiGxubsZiscXFxUgkUiqVPFPvbzsUCv184z6kj4+PpmnOzs7u7u72nPoWvLGSyWStVnNPT09PE4lEt9tVVdVZKRaL29vbnimfJ6vZbLoXbDab4+Pj/XYOPm+scrmsadrT05OI2LadSCQKhUKlUkmn086GVqs1PT3tmfKJdX9/Pzk5eXt7KyKWZcXj8X47B1/Q83I0DOPu7s4wjEAgYFmWoijX19c3NzfLy8vOhnA4PDY2ZlnWzMxMz9drp9PRdd05VlV1b28vk8msr6+HQqFAIGCa5le917/ekPj+TfLh4eHi4sK9+f/cJ7HoPf7cATAWgLEAjAVgLABjARgLwFgAxgIwFoCxAIwFYCwAYwEYC8BYAMYCMBaAsQCMBWAsAGMBGAvAWADGAjAWgLEAjAVgLABjARgLwFgAxgK8AmtHr9yPdOBJAAAAAElFTkSuQmCC")})
    submit(p);done(p)
    own=p.locator(".own-listing").filter(has_text=title)
    expect(own).to_be_visible(timeout=30000)
    lid=own.locator('[data-action^="marketEdit:"]').get_attribute("data-action").split(":")[1]
    log("Publication depuis le stock avec photo")
    visitor=browser.new_context(viewport={"width":360,"height":740},is_mobile=True,has_touch=True)
    view=launch_page(visitor)
    view.locator("#marketSearch").fill(TEST)
    card=view.locator(".market-card").filter(has_text=title)
    expect(card).to_be_visible(timeout=40000);width(view,"360px résultat")
    expect(card.locator(".market-card-info strong")).to_contain_text("FG")
    photo=card.locator(".market-picture").bounding_box()
    assert abs(photo["width"]-photo["height"])<=2, photo
    action(view,"marketSort");select(view,"sort","cheap");submit(view);done(view)
    expect(card).to_be_visible(timeout=30000)
    expect(view.locator(".market-applied")).to_contain_text("Prix croissant")
    view.locator("#marketSearch").fill("poivre de Guinée "+TEST);view.wait_for_timeout(650);expect(card).to_be_visible(timeout=40000)
    action(view,"marketFilters");field(view,"min",0);field(view,"max",500000000);select(view,"sort","cheap");submit(view);done(view)
    expect(card).to_be_visible(timeout=40000)
    action(view,"marketFilters");field(view,"min",900000000000);field(view,"max",999999999999);submit(view);done(view)
    expect(view.locator("#marketResults")).to_contain_text("Aucun résultat",timeout=30000)
    action(view,"marketReset");view.locator("#marketSearch").fill(TEST);expect(card).to_be_visible(timeout=40000)
    log("Recherche titre et description, prix, tri, récupération d’une recherche sans résultat")
    card.locator(".market-card-info").click()
    expect(view.locator(".listing-detail")).to_contain_text("TEST technique")
    expect(view.locator('a[href^="https://wa.me/"]')).to_be_visible()
    action(view,"close");card.locator(".market-favorite").click()
    nav(view,"marketAccount");action(view,"browse:favoris");expect(card).to_be_visible(timeout=30000)
    view.goto(URL+"?annonce="+lid,wait_until="domcontentloaded")
    expect(view.locator(".listing-detail")).to_be_visible(timeout=30000)
    log("Visiteur anonyme sur 360px : recherche, fiche, contact, favori et lien direct")
    # Actual private conversations from two independently signed-in mobile contexts.
    action(view,"close");buyer_name=TEST+"b";buyer_pw="Qa!"+secrets.token_urlsafe(27)
    print("Compte technique acheteur :",buyer_name,flush=True)
    signup(view,buyer_name,buyer_pw)
    view.goto(URL+"?annonce="+lid,wait_until="domcontentloaded")
    expect(view.locator(".listing-detail")).to_be_visible(timeout=30000)
    action(view,"chatFrom:"+lid);expect(view.locator("#chatBody")).to_be_visible(timeout=30000)
    view.locator("#chatBody").fill("Bonjour, carton disponible ? Test technique.")
    view.locator("#chatComposer button[type=submit]").click()
    expect(view.locator(".chat-bubble.mine")).to_contain_text("carton disponible",timeout=30000)
    width(view,"360px conversation")
    action(p,"chatInbox")
    row=p.locator(".chat-row").filter(has_text=title)
    expect(row).to_be_visible(timeout=30000);row.click()
    expect(p.locator(".chat-bubble.theirs")).to_contain_text("carton disponible",timeout=25000)
    p.locator("#chatBody").fill("Oui, disponible. Test technique.")
    p.locator("#chatComposer button[type=submit]").click()
    expect(view.locator(".chat-bubble.theirs")).to_contain_text("Oui, disponible",timeout=35000)
    action(p,"chatOptions");action(p,"chatBlock")
    expect(view.locator("#chatBody")).to_be_disabled(timeout=35000)
    action(p,"chatOptions");action(p,"chatBlock")
    expect(view.locator("#chatBody")).to_be_enabled(timeout=35000)
    log("Messagerie Android : envoi, réponse, synchronisation, blocage et déblocage")
    nav(p,"marketAccount");expect(own).to_be_visible(timeout=30000)
    visitor.close()
    # Update, mark sold, republish and withdraw.
    action(p,"marketEdit:"+lid);field(p,"price",18000);p.locator('[name=publishConsent]').check();submit(p);done(p)
    expect(own).to_contain_text("18",timeout=20000)
    action(p,"marketSold:"+lid);expect(own).to_contain_text("Vendue",timeout=30000)
    action(p,"marketRepublish:"+lid);expect(own).to_contain_text("Publiée",timeout=30000)
    action(p,"marketArchive:"+lid);expect(own).to_contain_text("Retirée",timeout=30000)
    action(p,"shopEdit");select(p,"visible","no");p.locator('[name=consent]').check();submit(p);done(p)
    expect(p.locator("[data-sync-status]")).to_contain_text("Synchronisé",timeout=40000)
    assert p.evaluate("syncMeta()?.version")>=1
    # Public visitor must never read even the ID of this account's private backup.
    assert p.evaluate("""async () => {
      const r=await fetch(CG_URL+"/rest/v1/cg_backups?select=owner_id&owner_id=eq."+loginId(),{headers:{apikey:CG_KEY},cache:"no-store"});
      if(r.status===401||r.status===403)return true;
      return r.ok&&(await r.json()).length===0;
    }""")
    log("La sauvegarde comptable n'est pas accessible sans authentification")
    # Second independent device: should hydrate private ledger on login, no manual restoration.
    second=browser.new_context(viewport={"width":360,"height":740},is_mobile=True,has_touch=True)
    q=launch_page(second)
    nav(q,"marketAccount");action(q,"auth:login");field(q,"username",TEST);field(q,"password",PW);submit(q);done(q)
    expect(q.locator(".account-banner")).to_be_visible(timeout=40000)
    wait_db(q,lambda data: len(data["products"])>0,"restauration sur second appareil")
    assert get_product(q)==pid
    # Offline edit on first phone, automatic upload upon reconnect, pull on second.
    action(p,"privateNav");nav(p,"settings");p.context.set_offline(True)
    action(p,"profile");field(p,"shop","QA synchronisation hors ligne");submit(p);done(p)
    assert db(p)["shop"]=="QA synchronisation hors ligne"
    expect(p.locator("[data-sync-status]").first).to_contain_text("Hors connexion")
    p.context.set_offline(False)
    expect(p.locator("[data-sync-status]").first).to_contain_text("Synchronisé",timeout=40000)
    q.evaluate("window.dispatchEvent(new Event('focus'))")
    wait_db(q,lambda data: data["shop"]=="QA synchronisation hors ligne","reprise automatique après coupure")
    log("Synchronisation automatique entre deux appareils, reprise après coupure et restauration privée")
    # Two offline edits based on the same revision must not silently overwrite.
    action(q,"privateNav");nav(q,"settings");q.context.set_offline(True);p.context.set_offline(True)
    action(p,"profile");field(p,"shop","QA version A");submit(p);done(p)
    action(q,"profile");field(q,"shop","QA version B");submit(q);done(q)
    p.context.set_offline(False)
    expect(p.locator("[data-sync-status]").first).to_contain_text("Synchronisé",timeout=40000)
    q.context.set_offline(False)
    expect(q.locator("[data-sync-status]").first).to_contain_text("Deux versions",timeout=40000)
    assert db(q)["shop"]=="QA version B"
    action(q,"syncConflict")
    expect(q.locator(".sync-choice").first).to_contain_text("QA version B")
    expect(q.locator(".sync-choice").last).to_contain_text("QA version A")
    action(q,"syncResolve:cloud");done(q)
    wait_db(q,lambda data: data["shop"]=="QA version A","résolution explicite")
    assert q.evaluate("Object.keys(localStorage).some(k=>k.startsWith(KEY+'.sync.archive.'))")
    log("Conflit concurrent détecté, deux copies conservées, résolution explicite")
    second.close()
    nav(p,"marketAccount")
    action(p,"logout");assert_market(p);nav(p,"marketAccount");action(p,"auth:login")
    field(p,"username",TEST);field(p,"password",PW);submit(p);done(p);expect(p.locator(".account-banner")).to_be_visible(timeout=30000)
    assert get_product(p)==pid
    action(p,"logout");assert_market(p)
    log("Modification, vendu, republié, retrait, sauvegarde/restauration, déconnexion/reconnexion")
def cleanup():
    # Always hide the test shop and archive its listings, including on assertion failures.
    config=(Path(__file__).resolve().parents[1]/"src/config.js").read_text()
    base,key=re.findall(r'"([^"]+)"',config)[1:3]
    headers={"apikey":key,"Content-Type":"application/json"}
    def request(method,path,body=None):
        req=urllib.request.Request(base+path,headers=headers,method=method,data=json.dumps(body).encode() if body is not None else None)
        with urllib.request.urlopen(req,timeout=20) as res:
            data=res.read()
            return json.loads(data) if data else None
    try:
        session=request("POST","/auth/v1/token?grant_type=password",{"email":TEST+"@login.comptaguinee.invalid","password":PW})
    except Exception:
        print("Nettoyage : aucun compte accessible (vérifier le compte technique si inscription partielle).",flush=True)
        return
    headers["Authorization"]="Bearer "+session["access_token"]
    owner=session["user"]["id"]
    try:
        assert session["user"]["email"]==TEST+"@login.comptaguinee.invalid"
        rows=request("GET","/rest/v1/cg_listings?"+urllib.parse.urlencode({"select":"id,image_path","owner_id":"eq."+owner}))
        for row in rows:
            request("PATCH","/rest/v1/cg_listings?id=eq."+row["id"],{"status":"archived","image_path":None})
            if row["image_path"]:
                request("DELETE","/storage/v1/object/cg-market-photos",{"prefixes":[row["image_path"]]})
        request("PATCH","/rest/v1/cg_shops?owner_id=eq."+owner,{"visible":False})
        log("Nettoyage des annonces, photos et vitrine techniques")
    finally:
        request("POST","/auth/v1/logout",{})
def wait_for_deploy():
    for _ in range(25):
        try:
            with urllib.request.urlopen(URL+"?qa="+str(time.time()),timeout=15) as r:
                if 'name="application-version" content="'+BUILD+'"' in r.read().decode():return
        except Exception: pass
        time.sleep(8)
    raise RuntimeError("Déploiement 9.1.0 non disponible")
if __name__=="__main__":
    print("Compte technique :",TEST,flush=True)
    wait_for_deploy()
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        ctx=browser.new_context(**pw.devices["Pixel 7"],accept_downloads=True)
        page=launch_page(ctx); errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        width(page,"Android accueil");pid=ledger(page,"Android Pixel 7 simulé")
        failure=None
        try:
            market(page,browser,pid)
            assert not errors, "Erreurs JavaScript : "+str(errors[:3])
        except Exception as exc:
            failure=exc
            print("ECHEC marché mobile : "+str(exc),flush=True)
        finally:
            cleanup()
            ctx.close();browser.close()
        browser=pw.webkit.launch()
        ctx=browser.new_context(**pw.devices["iPhone 13"],accept_downloads=True)
        page=launch_page(ctx);width(page,"iPhone accueil");ledger(page,"iPhone 13 WebKit simulé")
        ctx.close();browser.close()
        if failure: raise failure
    print("QA mobile terminée — voir les limites WebKit éventuelles ci-dessus",flush=True)


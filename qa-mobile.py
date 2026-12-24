"""One-off end-to-end testing against the live public pilot; synthetic isolated account.
No credentials or real customer data are printed. Manually remove the dedicated QA account after run.
"""
raise SystemExit("Ancien test désactivé : utilisez tests/qa-mobile.py sur une instance de test.")

import os, re, secrets, time, urllib.request, json
from playwright.sync_api import sync_playwright, expect
URL="https://0xmob-net.github.io/compta-guinee/"
BUILD="4.1"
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
    return p.evaluate("JSON.parse(localStorage.getItem('compta-guinee.data.v1'))")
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
def ledger(p,description):
    nav(p,"dashboard")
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
    p.context.set_offline(True)
    p.reload(wait_until="domcontentloaded",timeout=25000)
    assert db(p)["products"][0]["name"]=="Mayonnaise QA carton 12"
    p.context.set_offline(False)
    log(description+": articles, cartons, stock, vente cash/crédit, distribution, dépenses, encaissement, loyers, rapports, export et hors ligne")
    return pid
def signup(p):
    nav(p,"marketAccount")
    action(p,"auth:signup")
    field(p,"username",TEST);field(p,"password",PW)
    submit(p)
    expect(p.locator("#recoverySaved")).to_be_visible(timeout=50000)
    p.locator("#recoverySaved").check()
    action(p,"recoveryDone")
    expect(p.locator(".account-banner")).to_be_visible(timeout=40000)
    log("Inscription via interface mobile et connexion")
def market(p,browser,pid):
    signup(p)
    action(p,"shopEdit")
    field(p,"name","TEST TECHNIQUE "+TEST);field(p,"category","Tests");field(p,"phone","000000000");select(p,"theme","ocean")
    p.locator('[name=consent]').check();submit(p);done(p)
    expect(p.locator(".shop-tile")).to_contain_text(TEST,timeout=25000)
    log("Vitrine personnalisée")
    nav(p,"products");action(p,"marketPublish:"+pid)
    expect(p.locator("#f_title")).to_have_value("Mayonnaise QA carton 12")
    title="TEST "+TEST+" — ne pas contacter"
    field(p,"title",title);field(p,"seller_name","TEST technique");field(p,"public_phone","000000000")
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
    card.locator(".market-card-info").click()
    expect(view.locator(".listing-detail")).to_contain_text("TEST technique")
    expect(view.locator('a[href^="https://wa.me/"]')).to_be_visible()
    action(view,"close");card.locator(".market-favorite").click()
    action(view,"marketTab:favoris");expect(card).to_be_visible(timeout=30000)
    view.goto(URL+"?annonce="+lid,wait_until="domcontentloaded")
    expect(view.locator(".listing-detail")).to_be_visible(timeout=30000)
    log("Visiteur anonyme sur 360px : recherche, fiche, contact, favori et lien direct")
    visitor.close()
    # Update, mark sold, republish and withdraw.
    action(p,"marketEdit:"+lid);field(p,"price",18000);p.locator('[name=publishConsent]').check();submit(p);done(p)
    expect(own).to_contain_text("18",timeout=20000)
    action(p,"marketSold:"+lid);expect(own).to_contain_text("Vendue",timeout=30000)
    action(p,"marketRepublish:"+lid);expect(own).to_contain_text("Publiée",timeout=30000)
    action(p,"marketArchive:"+lid);expect(own).to_contain_text("Retirée",timeout=30000)
    action(p,"shopEdit");select(p,"visible","no");p.locator('[name=consent]').check();submit(p);done(p)
    action(p,"cloudSave");expect(p.locator("#toast")).to_contain_text("Sauvegarde privée",timeout=30000)
    action(p,"cloudRestore");expect(p.locator("#toast")).to_contain_text("restaurée",timeout=30000)
    action(p,"logout");nav(p,"marketAccount");action(p,"auth:login")
    field(p,"username",TEST);field(p,"password",PW);submit(p);done(p);expect(p.locator(".account-banner")).to_be_visible(timeout=30000)
    action(p,"logout")
    log("Modification, vendu, republié, retrait, sauvegarde/restauration, déconnexion/reconnexion")
def wait_for_deploy():
    for _ in range(25):
        try:
            with urllib.request.urlopen(URL+"?qa="+str(time.time()),timeout=15) as r:
                if 'name="application-version" content="'+BUILD+'"' in r.read().decode():return
        except Exception: pass
        time.sleep(8)
    raise RuntimeError("Déploiement 4.1 non disponible")
if __name__=="__main__":
    print("Compte technique :",TEST,flush=True)
    wait_for_deploy()
    with sync_playwright() as pw:
        browser=pw.chromium.launch()
        ctx=browser.new_context(**pw.devices["Pixel 7"],accept_downloads=True)
        page=launch_page(ctx); errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        width(page,"Android accueil");pid=ledger(page,"Android Pixel 7 simulé")
        market(page,browser,pid)
        assert not errors, "Erreurs JavaScript : "+str(errors[:3])
        ctx.close();browser.close()
        browser=pw.webkit.launch()
        ctx=browser.new_context(**pw.devices["iPhone 13"],accept_downloads=True)
        page=launch_page(ctx);width(page,"iPhone accueil");ledger(page,"iPhone 13 WebKit simulé")
        ctx.close();browser.close()
    print("QA mobile complète — succès",flush=True)

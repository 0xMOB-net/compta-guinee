"""Local browser regression: all remote requests are intercepted, never sent.
Synthetic listings are not inserted into a database; RLS is NOT tested here.
"""
import json, os, re, threading, uuid
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
class Quiet(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw): super().__init__(*a,directory=str(ROOT),**kw)
    def log_message(self,*a): pass
server=ThreadingHTTPServer(("127.0.0.1",0),Quiet)
threading.Thread(target=server.serve_forever,daemon=True).start()
SITE=f"http://127.0.0.1:{server.server_port}"
API="lklrhwjddilrpfxilwcx.supabase.co"
A="11111111-1111-4111-8111-111111111111"
B="22222222-2222-4222-8222-222222222222"
SELLER="33333333-3333-4333-8333-333333333333"
def listing(i):
    lid=str(uuid.UUID(int=i+10000))
    return dict(id=lid,owner_id=SELLER,shop_id=None,title="Riz de qualité — "+("très long titre " if i==1 else "")+str(i),description="Démonstration locale",category="Alimentation",kind="vente",condition="neuf",price=10000+i*500,price_unit="sac",city="Conakry",district="Madina",seller_name="Boutique de test",public_phone="224620000000",image_path=SELLER+"/"+lid+".jpg" if i in (0,1) else None,status="published",hidden=False,created_at="2026-12-01T10:00:00Z")
DATA=[listing(i) for i in range(10000)]
IMG=(ROOT/"demo-product-0.webp").read_bytes()
def route(r):
    u=urlparse(r.request.url)
    if r.request.url.startswith(SITE+"/"): return r.continue_()
    if u.hostname!=API: return r.abort()
    # Do not use continue_ for any remote route.
    headers={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"}
    def send(data,status=200): return r.fulfill(status=status,content_type="application/json",headers=headers,body=json.dumps(data))
    if r.request.method=="OPTIONS": return r.fulfill(status=204,headers=headers)
    if u.path.startswith("/storage/"):
        if DATA[1]["id"] in u.path: return r.fulfill(status=404,headers=headers,body="")
        return r.fulfill(status=200,headers=headers,content_type="image/webp",body=IMG)
    if r.request.method!="GET": return send({"message":"Écriture bloquée dans ce test"},403)
    q=parse_qs(u.query)
    if u.path.endswith("/cg_listings"):
        rows=DATA
        for key in ["id","owner_id","city","category","kind","condition"]:
            val=q.get(key,[""])[0]
            if val.startswith("eq."): rows=[x for x in rows if x[key]==val[3:]]
            if val.startswith("in.("): rows=[x for x in rows if x[key] in val[4:-1].split(",")]
        if "or" in q:
            term=re.search(r'ilike\."%([^%]+)%"',q["or"][0])
            if term: rows=[x for x in rows if term.group(1).lower() in " ".join(str(x[k]) for k in ("title","description","city","district","category","seller_name")).lower()]
        if q.get("order",[""])[0].startswith("price.desc"): rows=sorted(rows,key=lambda x:-x["price"])
        if q.get("order",[""])[0].startswith("price.asc"): rows=sorted(rows,key=lambda x:x["price"])
        off=int(q.get("offset",["0"])[0]); lim=int(q.get("limit",["25"])[0])
        return send(rows[off:off+lim])
    return send([])
def act(p,a): p.locator('[data-action="'+a+'"]:visible').first.click()
def ready(p): expect(p.locator(".market-card").first).to_be_visible(timeout=12000)
def width(p):
    v=p.evaluate("()=>({w:innerWidth, scroll:document.documentElement.scrollWidth, client:document.documentElement.clientWidth, overflow:[...document.querySelectorAll('body *')].filter(e=>e.getBoundingClientRect().right>innerWidth+2&&!e.closest('.market-categories')).slice(0,12).map(e=>[e.tagName,e.className?.baseVal??e.className,e.getBoundingClientRect().right])})")
    assert v["scroll"]<=v["w"]+2,v
def identity(p,id):
    p.evaluate("""id=>sessionSet(id?{access_token:'synthetic',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user:{id,email:'qa@example.invalid',user_metadata:{madina_profile:{name:'Vendeur test',phone:'224620000000',city:'Conakry'}}}}:null,false)""",id)
    p.evaluate("render()")
def check_footer(p,label):
    nav=p.locator(".mobile-nav")
    expect(nav).to_be_visible()
    expect(nav.locator("button")).to_have_count(5)
    assert nav.locator("button > span:last-child").all_text_contents()==["Accueil","Favoris","Publier","Messages","Profil"]
    expect(nav.locator('[aria-current="page"]')).to_have_count(1)
    expect(nav.locator('[aria-current="page"]')).to_contain_text("Accueil")
    v=nav.evaluate("el=>({r:el.getBoundingClientRect().toJSON(),position:getComputedStyle(el).position,buttons:[...el.querySelectorAll('button')].map(b=>b.getBoundingClientRect().toJSON()),h:innerHeight,w:innerWidth})")
    assert v["position"]=="fixed" and v["r"]["bottom"]<=v["h"] and v["r"]["bottom"]>v["h"]-30,v
    assert v["r"]["left"]>=0 and v["r"]["right"]<=v["w"],v
    for b in v["buttons"]: assert b["width"]>=44 and b["height"]>=44,b
    # Scroll to the last card, not to a presumed layout-viewport maximum:
    # emulated mobile Chromium uses separate layout/visual scroll coordinates.
    last=p.locator(".market-card").last
    last.scroll_into_view_if_needed()
    last.evaluate("el=>el.scrollIntoView({block:'end',behavior:'instant'})")
    end=p.evaluate("()=>({card:document.querySelector('.market-card:last-child').getBoundingClientRect().toJSON(),footer:document.querySelector('.mobile-nav').getBoundingClientRect().toJSON(),scrollY,innerHeight,padding:getComputedStyle(document.querySelector('.main')).paddingBottom})")
    assert end["card"]["bottom"]<=end["footer"]["top"]+2,end
    assert end["card"]["bottom"]>0,end
    p.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    # Favorites update only their own control: do not recreate product images.
    p.evaluate("window.qaCover=document.querySelector('.market-cover-image')")
    act(p,"marketFav:"+DATA[0]["id"])
    assert p.evaluate("window.qaCover===document.querySelector('.market-cover-image')")
    expect(p.locator(".market-favorite").first).to_have_attribute("aria-pressed","true")
    nav.locator('[data-action="browse:favoris"]').click()
    expect(p.locator(".market-card")).to_have_count(1)
    expect(nav.locator('[aria-current="page"]')).to_contain_text("Favoris")
    act(p,"marketFav:"+DATA[0]["id"])
    expect(p.locator(".market-card")).to_have_count(0)
    nav.locator('[data-action="browse:annonces"]').click();ready(p)
    expect(nav.locator('[aria-current="page"]')).to_contain_text("Accueil")
    # The market, storefronts and guest account remain distinct.
    p.locator(".madina-header-shops").click()
    expect(p.locator(".market-results-head h2")).to_contain_text("Les boutiques")
    expect(p.locator(".market-card")).to_have_count(0)
    expect(p.locator("#marketSearch")).to_have_count(1)
    nav.locator('[data-action="chatInbox"]').click()
    expect(p.locator(".market-account-signin")).to_be_visible()
    expect(nav.locator('[aria-current="page"]')).to_contain_text("Messages")
    expect(nav.locator('[data-nav-unread]')).to_be_hidden()
    nav.locator('[data-action="marketPublish"]').click()
    expect(p.locator('[role="dialog"]')).to_be_visible();act(p,"close")
    nav.locator('[data-nav="marketAccount"]').click()
    expect(nav.locator('[aria-current="page"]')).to_contain_text("Profil")
    act(p,"privateNav")
    expect(p.locator("body")).not_to_have_class(re.compile(r"public-mode"))
    assert nav.locator("button > span:last-child").all_text_contents()==["Accueil","Stock","Vente","Bilans","Plus"]
    for route,label_text in [("products","Stock"),("reports","Bilans"),("settings","Plus")]:
        nav.locator('[data-nav="'+route+'"]').click();expect(nav.locator('[aria-current="page"]')).to_contain_text(label_text);width(p)
    expect(p.locator(".app-version")).to_contain_text("17.0.0")
    p.locator(".top-market").click();ready(p)
    expect(p.locator("body")).to_have_class(re.compile(r"public-mode"))
    expect(nav.locator('[aria-current="page"]')).to_contain_text("Accueil")
    width(p)
    print("PASS navigation V17", label, "cinq cibles accessibles, pied flottant, aucune superposition, favoris directs, boutiques, messages, publication, profil, espace privé et retour", flush=True)

def check_browser(browser,label,viewport,full=False):
    ctx=browser.new_context(viewport=viewport,screen=viewport,device_scale_factor=1,service_workers="block",is_mobile=label=="iPhone simulé Chromium",has_touch=label!="Ordinateur")
    ctx.route("**/*",route)
    p=ctx.new_page(); p.set_default_timeout(10000)
    errors=[];p.on("pageerror",lambda e: errors.append(str(e)))
    p.goto(SITE+"/",wait_until="domcontentloaded");ready(p)
    expect(p.locator("#marketSearch")).to_have_count(1)
    assert p.locator(".market-card").count()==25
    width(p)
    if label!="Ordinateur":
        act(p,"marketSample")
        expect(p.locator(".demo-notice")).to_contain_text("Catalogue de démonstration")
        expect(p.locator(".market-card")).to_have_count(28)
        expect(p.locator(".market-favorite")).to_have_count(0)
        assert p.locator(".market-catalogue").evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length")==2
        for img in p.locator(".market-cover-image").all():
            img.scroll_into_view_if_needed(); expect(img).to_be_visible(); img.evaluate("img=>img.decode()")
            assert img.evaluate("img=>img.naturalWidth")>0
        width(p)
        act(p,"sampleDetail:s9")
        expect(p.locator(".listing-detail")).to_contain_text("offre fictive")
        expect(p.locator(".product-gallery-image")).to_be_visible()
        assert p.locator(".listing-detail [data-action^='marketShare:'], .listing-detail [data-action^='marketReport:'], .listing-detail [data-action^='v9Order:'], .listing-detail a").count()==0
        p.goto(SITE+"/?demo=1",wait_until="domcontentloaded")
        expect(p.locator(".market-card")).to_have_count(28)
        p.locator("#marketSearch").fill("riz")
        expect(p.locator(".market-card")).to_have_count(1)
        p.locator("#marketSearch").fill("")
        expect(p.locator(".market-card")).to_have_count(28)
        act(p,"marketCat:Immobilier")
        expect(p.locator(".market-card")).to_have_count(2)
        p.locator("#marketKind").select_option("location")
        expect(p.locator(".market-card")).to_have_count(1)
        expect(p.locator(".market-card")).to_contain_text("Appartement lumineux")
        act(p,"marketReset")
        p.locator("#marketCity").select_option(label="Kindia")
        expect(p.locator(".market-card")).to_have_count(2)
        act(p,"marketSampleOff");ready(p)
        expect(p.locator(".market-card")).to_have_count(25)
        assert "demo=" not in p.url
        print("PASS démonstration enrichie", label, "28 images, recherche, catégories, location, ville, retour au vrai marché", flush=True)
        check_footer(p,label)
    expect(p.locator("#marketResults .market-catalogue")).to_be_visible()
    columns=p.locator("#marketResults .market-catalogue").evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length")
    assert columns==(5 if label=="Ordinateur" else 2),(label,columns)
    photos=p.locator("#marketResults .market-picture").evaluate_all("(els)=>els.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}})")
    for i,a in enumerate(photos):
        assert abs(a["width"]/a["height"]-0.8)<0.03,a
        assert abs(a["width"]-photos[0]["width"])<1, (i,a)
        assert abs(a["height"]-photos[0]["height"])<1,(i,a)
        assert abs(a["top"]-photos[i-i%columns]["top"])<1,(i,a)
        if i and i%columns: assert a["left"]>=photos[i-1]["right"]+1,(i,a)
    bounds=p.locator("#marketResults .market-card").evaluate_all("(els)=>els.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom}})")
    for i,a in enumerate(bounds):
        if i: assert a["top"]>=bounds[i-1]["top"]-2,(i,a,bounds[i-1])
        for b in bounds[i+1:]:
            assert a["right"]<=b["left"]+1 or b["right"]<=a["left"]+1 or a["bottom"]<=b["top"]+1 or b["bottom"]<=a["top"]+1,(a,b)
    expect(p.locator(".madina-banner")).to_have_count(0)
    expect(p.locator(".category-tile.cat-0")).to_contain_text("Alimentation")
    assert " GNF" in p.locator(".market-card-info strong").first.inner_text()
    expect(p.locator(".market-card").nth(1).locator('[aria-label="Photo indisponible"]')).to_be_visible()
    assert p.locator(".market-favorite").first.bounding_box()["width"]>=44
    assert p.locator(".market-favorite").first.bounding_box()["height"]>=44
    assert p.locator(".market-card").first.evaluate("el=>getComputedStyle(el).borderTopWidth") == "0px"
    assert p.locator(".market-card").first.evaluate("el=>getComputedStyle(el).boxShadow") == "none"
    assert p.locator(".market-picture img").first.evaluate("el=>getComputedStyle(el).objectFit") == "contain"
    assert p.locator(".market-picture img").first.get_attribute("loading")=="lazy"
    expect(p.locator(".market-card-cta")).to_have_count(0)
    if label=="Ordinateur":
        p.set_viewport_size({"width":390,"height":844})
        p.wait_for_function("()=>getComputedStyle(document.querySelector('#marketResults .market-catalogue')).gridTemplateColumns.split(' ').length===2")
        width(p)
        p.set_viewport_size({"width":900,"height":800})
        p.wait_for_function("()=>getComputedStyle(document.querySelector('#marketResults .market-catalogue')).gridTemplateColumns.split(' ').length===3")
        width(p)
        p.set_viewport_size(viewport)
        p.wait_for_function("()=>getComputedStyle(document.querySelector('#marketResults .market-catalogue')).gridTemplateColumns.split(' ').length===5")
        p.locator(".market-picture").first.focus()
        assert p.locator(".market-picture").first.evaluate("el=>el===document.activeElement")
    if full:
        first=DATA[0]["id"]
        # Guest and A/B favorites remain separate; no real authentication request.
        act(p,"marketFav:"+first)
        assert p.evaluate("marketFav.includes("+json.dumps(first)+")")
        identity(p,A);assert not p.evaluate("marketFav.includes("+json.dumps(first)+")")
        act(p,"marketFav:"+DATA[1]["id"]);identity(p,B)
        assert p.evaluate("marketFav.length") == 0
        identity(p,A);assert p.evaluate("marketFav.includes("+json.dumps(DATA[1]["id"])+")")
        identity(p,None);assert p.evaluate("marketFav.includes("+json.dumps(first)+")")
        p.locator("#marketSearch").fill("Madina");p.wait_for_timeout(600);ready(p)
        act(p,"marketSort");p.locator("#f_sort").select_option("expensive");p.locator("#modalForm button[type=submit]").click()
        expect(p.locator(".market-card-info strong").first).to_contain_text("5\u202f009\u202f500",timeout=12000)
        width(p)
        top=DATA[-1]["id"];act(p,"marketDetail:"+top)
        expect(p.locator(".listing-detail")).to_be_visible()
        wa=p.locator('a[href^="https://wa.me/"]').first.get_attribute("href")
        assert "224620000000" in wa and "annonce%3D" in wa,wa
        expect(p.locator('a[href="tel:+224620000000"]')).to_be_visible()
        print("PASS favoris invité/A/B, recherche par quartier sur 10 000 objets simulés, tri, fiche et contacts",flush=True)
    assert not errors,errors
    print("PASS",label,viewport,"grille",columns,"colonnes, couvertures alignées 4:5, cartes sans chevauchement, photo manquante, FG, largeur, console",flush=True)
    ctx.close()
def check_seller_profile(browser):
    """Isolate signup and profile writes in a synthetic local API, no production requests."""
    ctx=browser.new_context(viewport={"width":390,"height":844},screen={"width":390,"height":844},device_scale_factor=1,service_workers="block",is_mobile=True,has_touch=True)
    user={"id":A,"email":"qa_profile@login.comptaguinee.invalid","user_metadata":{}}
    updates=[]
    def mock(r):
        u=urlparse(r.request.url)
        if r.request.url.startswith(SITE+"/"): return r.continue_()
        if u.hostname!=API: return r.abort()
        h={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"}
        def send(data,status=200): return r.fulfill(status=status,content_type="application/json",headers=h,body=json.dumps(data))
        if r.request.method=="OPTIONS": return r.fulfill(status=204,headers=h)
        if u.path=="/functions/v1/cg-register" and r.request.method=="POST":
            assert r.request.post_data_json["username"]=="qa_profile"
            return send({"recovery_code":"0123456789abcdef0123456789abcdef"},201)
        if u.path=="/auth/v1/token" and r.request.method=="POST":
            return send({"access_token":"synthetic","refresh_token":"synthetic","expires_in":3600,"user":user})
        if u.path=="/auth/v1/user" and r.request.method=="PUT":
            assert r.request.headers.get("authorization")=="Bearer synthetic"
            data=r.request.post_data_json["data"];updates.append(data["madina_profile"]);user["user_metadata"].update(data)
            return send(user)
        if r.request.method!="GET": return send({"message":"Écriture non simulée"},403)
        return send([])
    ctx.route("**/*",mock)
    p=ctx.new_page();p.set_default_timeout(12000);p.goto(SITE+"/",wait_until="domcontentloaded")
    act(p,"marketPublish")
    expect(p.locator("#f_display_name")).to_be_visible()
    p.locator("#f_display_name").fill("Nimba Test");p.locator("#f_username").fill("qa_profile");p.locator("#f_password").fill("TestPassword123!")
    p.locator("#modalForm button[type=submit]").click()
    expect(p.locator(".recovery-code")).to_be_visible()
    assert updates==[{"name":"Nimba Test","phone":"","city":"Conakry"}]
    act(p,"recoveryDone")
    expect(p.locator("#f_contact_phone")).to_be_visible()
    assert not p.locator("#f_display_name").is_visible()
    p.locator("#f_contact_phone").fill("620000000");p.locator("#f_contact_city").select_option("Labé")
    p.locator("#modalForm button[type=submit]").click()
    expect(p.locator("#f_title")).to_be_visible()
    expect(p.locator(".seller-contact-preview")).to_contain_text("Nimba Test")
    expect(p.locator("#f_public_phone")).to_have_value("224620000000")
    expect(p.locator("#f_city")).to_have_value("Labé")
    assert not p.locator("#f_seller_name").is_visible()
    assert updates[-1]=={"name":"Nimba Test","phone":"224620000000","city":"Labé"}
    assert p.locator(".publish-options").get_attribute("open") is None
    p.evaluate("closeModal();publishForm()")
    expect(p.locator("#f_title")).to_be_visible()
    expect(p.locator(".seller-contact-preview")).to_contain_text("Nimba Test")
    assert len(updates)==2
    print("PASS création de compte, récupération simplifiée, profil vendeur sauvegardé et repris automatiquement",flush=True)
    width(p);ctx.close()
def check_gallery(browser, legacy=False):
    ctx=browser.new_context(viewport={"width":390,"height":844},screen={"width":390,"height":844},device_scale_factor=1,service_workers="block",is_mobile=True,has_touch=True)
    records={};files={};failed=[False];posts=[0]
    def mock(r):
        u=urlparse(r.request.url)
        if r.request.url.startswith(SITE+"/"): return r.continue_()
        if u.hostname!=API: return r.abort()
        h={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"}
        def send(data,status=200): return r.fulfill(status=status,content_type="application/json",headers=h,body=json.dumps(data))
        if r.request.method=="OPTIONS": return r.fulfill(status=204,headers=h)
        method=r.request.method
        if "/storage/v1/object/" in u.path:
            if method=="POST":
                path=u.path.split("cg-market-photos/")[1]
                if not path.startswith(A+"/"): return send({"message":"Wrong owner"},403)
                if path in files: return send({"message":"Duplicate"},409)
                files[path]=r.request.post_data_buffer
                return send({"Key":path})
            if "/info/" in u.path:
                path=u.path.split("cg-market-photos/")[1]
                return send({"name":path},200) if path in files else send({},404)
            return r.fulfill(status=200,headers=h,content_type="image/webp",body=IMG)
        q=parse_qs(u.query)
        if u.path.endswith("/cg_listings"):
            if method=="POST":
                posts[0]+=1
                if not legacy and not failed[0]:
                    failed[0]=True
                    return send({"message":"Simulated temporary network error"},503)
                d=r.request.post_data_json;assert d["seller_name"]=="Vendeur test" and d["public_phone"]=="224620000000";d.update(owner_id=A,created_at="2026-12-01T10:00:00Z",hidden=False)
                if legacy: assert "image_paths" not in d and d["image_path"] in files
                else: assert len(d["image_paths"])==8 and d["image_path"]==d["image_paths"][0] and len(set(d["image_paths"]))==8
                records[d["id"]]=d
                return send([d],201)
            if method=="PATCH":
                key=q["id"][0][3:];records[key].update(r.request.post_data_json);return send([records[key]])
            if legacy and "image_paths" in q.get("select",[""])[0]: return send({"message":"column cg_listings.image_paths does not exist"},400)
            rows=list(records.values())
            if q.get("id"): rows=[v for v in rows if v["id"]==q["id"][0][3:]]
            if q.get("owner_id"): rows=[v for v in rows if v["owner_id"]==q["owner_id"][0][3:]]
            return send(rows)
        if method!="GET": return send({"message":"Écriture non simulée"},403)
        return send([])
    ctx.route("**/*",mock)
    p=ctx.new_page();p.set_default_timeout(12000);errors=[];p.on("pageerror",lambda e: errors.append(str(e)))
    p.goto(SITE+"/",wait_until="domcontentloaded")
    p.wait_for_function("()=>galleryAvailable === "+("false" if legacy else "true"))
    identity(p,A);p.evaluate("publishForm()")
    p.locator("#f_title").fill("Article galerie test");p.locator("#f_price").fill("15000")
    expect(p.locator("#f_seller_name")).to_have_value("Vendeur test");expect(p.locator("#f_public_phone")).to_have_value("224620000000")
    assert not p.locator("#f_seller_name").is_visible() and not p.locator("#f_public_phone").is_visible()
    p.locator(".publish-options summary").click();p.locator("#f_district").fill("Madina")
    inputs=[{"name":f"test{i}.webp","mimeType":"image/webp","buffer":IMG} for i in range(9)]
    if legacy:
        p.locator("#marketPhoto").set_input_files(inputs[:2])
        expect(p.locator("#formError")).to_contain_text("1 photo")
        p.locator("#marketPhoto").set_input_files(inputs[:1])
        expect(p.locator(".gallery-preview-tile")).to_have_count(1)
        p.locator("[name=publishConsent]").check();p.locator("#modalForm button[type=submit]").click()
        expect(p.locator(".own-listing")).to_have_count(1,timeout=30000)
        assert len(files)==1 and len(records)==1 and posts[0]==1
        assert not errors,errors
        print("PASS compatibilité base historique : lecture, une photo publiée sans colonne optionnelle",flush=True)
        ctx.close()
        return
    p.locator("#marketPhoto").set_input_files(inputs)
    expect(p.locator("#formError")).to_contain_text("8 photos")
    p.locator("#marketPhoto").set_input_files(inputs[:8])
    expect(p.locator(".gallery-preview-tile")).to_have_count(8,timeout=20000)
    expect(p.locator(".gallery-hint")).to_contain_text("première photo")
    width(p)
    before=p.locator(".gallery-preview-tile img").nth(1).get_attribute("src")
    p.locator("[data-gallery-cover='1']").click()
    assert p.locator(".gallery-preview-tile img").first.get_attribute("src")==before
    p.locator("[data-gallery-remove='7']").click();expect(p.locator(".gallery-preview-tile")).to_have_count(7)
    expect(p.locator("#marketCamera")).to_have_attribute("capture","environment")
    p.locator("#marketCamera").set_input_files(inputs[:1]);expect(p.locator(".gallery-preview-tile")).to_have_count(8)
    expect(p.locator(".gallery-hint")).to_contain_text("première photo")
    p.evaluate("closeModal();publishForm()")
    expect(p.locator(".gallery-preview-tile")).to_have_count(8)
    assert p.evaluate("v9Draft().photos.length")==8
    p.locator("[name=publishConsent]").check();p.locator("#modalForm button[type=submit]").click()
    expect(p.locator('[data-action="v9Resume"]')).to_be_visible(timeout=30000)
    assert len(files)==8 and not records and posts[0]==1
    # Retry uses the same eight storage IDs and creates a single listing.
    p.evaluate("sendV9Draft()")
    expect(p.locator(".own-listing")).to_have_count(1,timeout=30000)
    assert len(files)==8 and len(records)==1 and posts[0]==2
    key=next(iter(records));old=records[key]["image_paths"].copy()
    p.evaluate("listingDetail("+json.dumps(key)+")")
    expect(p.locator(".product-gallery-count")).to_have_text("1 / 8")
    p.locator(".gallery-arrow.next").click();expect(p.locator(".product-gallery-count")).to_have_text("2 / 8")
    p.locator('.product-gallery-thumbs [data-gallery-index="7"]').click();expect(p.locator(".product-gallery-count")).to_have_text("8 / 8")
    width(p)
    p.evaluate("closeModal();publishForm({},ownRows.find(r=>r.id==="+json.dumps(key)+"))")
    expect(p.locator(".gallery-preview-tile")).to_have_count(8)
    p.locator("[data-gallery-remove='0']").click();expect(p.locator(".gallery-preview-tile")).to_have_count(7)
    p.locator("[name=publishConsent]").check();p.locator("#modalForm button[type=submit]").click()
    expect(p.locator(".own-listing")).to_have_count(1,timeout=20000)
    expect(p.locator("#modalForm")).to_have_count(0)
    assert records[key]["image_path"]==old[1] and len(records[key]["image_paths"])==7
    assert not errors,errors
    print("PASS galerie : 9 refusées, 8 compressées, couverture, retrait, brouillon, relance idempotente, navigation des photos, édition",flush=True)
    ctx.close()
def check_store_chat(browser):
    ctx=browser.new_context(viewport={"width":390,"height":844},screen={"width":390,"height":844},device_scale_factor=1,service_workers="block",is_mobile=True,has_touch=True)
    shop=dict(id=str(uuid.UUID(int=70001)),owner_id=SELLER,name="Boutique Alpha",category="Alimentation",city="Conakry",district="Madina",public_phone="224620000000",description="Vitrine de test",theme="green",visible=True)
    items=[dict(listing(10100+i),shop_id=shop["id"],title=("Article unique" if i==28 else "Article "+str(i)),image_path=None) for i in range(29)]
    conv=[dict(id=str(uuid.UUID(int=71000+i)),listing_id=DATA[i]["id"],buyer_id=A,seller_id=SELLER,listing_title="Article "+str(i),seller_name="Boutique "+("Alpha" if i==0 else "Beta"),buyer_name="Client",last_at="2026-12-01T10:00:00Z",created_at="2026-12-01T09:00:00Z",last_sender=SELLER,last_preview="Bonjour") for i in range(2)]
    messages={c["id"]:[dict(id=str(uuid.UUID(int=72000+i)),sender_id=SELLER,body="Bonjour",created_at=c["last_at"])] for i,c in enumerate(conv)}
    reads={conv[1]["id"]:conv[1]["last_at"]}; posts=[]; order_posts=[]; orders={}; deliveries={}
    courier=dict(listing(20100),owner_id=B,title="Moto livraison express",category="Services",kind="service",delivery_option="courier_service",seller_name="Livreur test",public_phone="224620000001",image_path=None)
    def mock(r):
        u=urlparse(r.request.url)
        if r.request.url.startswith(SITE+"/"): return r.continue_()
        if u.hostname!=API: return r.abort()
        h={"access-control-allow-origin":"*","access-control-allow-headers":"*","access-control-allow-methods":"*"}
        def send(data,status=200): return r.fulfill(status=status,content_type="application/json",headers=h,body=json.dumps(data))
        method=r.request.method
        if method=="OPTIONS": return r.fulfill(status=204,headers=h)
        if u.path.startswith("/storage/"): return r.fulfill(status=200,headers=h,content_type="image/webp",body=IMG)
        q=parse_qs(u.query)
        def eq(k): return q.get(k,[""])[0].removeprefix("eq.")
        def paged(rows):
            off=int(q.get("offset",["0"])[0]);lim=int(q.get("limit",["100"])[0]);return send(rows[off:off+lim])
        if u.path.endswith("/cg_shops") and method=="GET": return send([shop] if not eq("id") or eq("id")==shop["id"] else [])
        if u.path.endswith("/cg_listings") and method=="GET":
            rows=items if eq("shop_id")==shop["id"] else DATA[:25]+items+[courier]
            if eq("delivery_option"): rows=[x for x in rows if x.get("delivery_option")==eq("delivery_option")]
            if eq("id"): rows=[x for x in rows if x["id"]==eq("id")]
            if eq("city"): rows=[x for x in rows if x["city"]==eq("city")]
            if "or" in q:
                term=re.search(r'ilike\."%([^%]+)%"',q["or"][0])
                if term: rows=[x for x in rows if term.group(1).lower() in (x["title"]+" "+x["district"]).lower()]
            if q.get("order",[""])[0].startswith("price.desc"): rows=sorted(rows,key=lambda x:-x["price"])
            return paged(rows)
        if u.path.endswith("/cg_conversations") and method=="GET":
            return send([c for c in conv if not eq("id") or c["id"]==eq("id")])
        if u.path.endswith("/cg_chat_reads"):
            if method=="GET": return send([dict(conversation_id=k,read_at=v) for k,v in reads.items()])
            if method in ("PATCH","POST"):
                d=r.request.post_data_json;reads[eq("conversation_id") or d["conversation_id"]]=d["read_at"];return send([dict(read_at=d["read_at"])])
        if u.path.endswith("/cg_orders"):
            if method=="POST":
                d=r.request.post_data_json;order_posts.append(d["id"])
                if d["id"] in orders: return send({"message":"Duplicate"},409)
                listing_row=next(x for x in DATA+items if x["id"]==d["listing_id"])
                row=dict(d,buyer_id=A,seller_id=SELLER,title=listing_row["title"],unit_price=listing_row["price"],status="pending",created_at="2026-12-01T10:00:00Z")
                orders[d["id"]]=row
                return send({"message":"Confirmation perdue"},503)
            if method=="GET": return send([o for o in orders.values() if not eq("id") or o["id"]==eq("id")])
            if method=="PATCH":
                o=orders[eq("id")]
                if eq("status")!=o["status"]: return send([])
                o.update(r.request.post_data_json);return send([o])
        if u.path.endswith("/cg_delivery_requests"):
            if method=="POST":
                d=r.request.post_data_json;order=orders[d["order_id"]]
                row=dict(d,requester_id=A,buyer_id=A,seller_id=SELLER,courier_id=B,courier_name=courier["seller_name"],order_title=order["title"],city="Conakry",status="requested",created_at="2026-12-01T10:00:00Z")
                deliveries[d["id"]]=row;return send([row],201)
            if method=="GET": return send(list(deliveries.values()))
            if method=="PATCH":
                deliveries[eq("id")].update(r.request.post_data_json);return send([deliveries[eq("id")]])
        if u.path.endswith("/cg_delivery_events") and method=="GET":
            d=deliveries.get(eq("delivery_id"))
            return send([dict(id=1,status="requested",event_kind="transition",actor_role="buyer",created_at="2026-12-01T10:00:00Z")] if d else [])
        if u.path.endswith("/cg_messages"):
            if method=="POST":
                d=r.request.post_data_json;posts.append(d["id"]);rows=messages[d["conversation_id"]]
                if any(m["id"]==d["id"] for m in rows): return send({"message":"Duplicate"},409)
                rows.append(dict(id=d["id"],sender_id=A,body=d["body"],created_at="2026-12-01T10:01:00Z"))
                return send({"message":"Confirmation perdue"},503)
            if method=="GET":
                rows=messages.get(eq("conversation_id"),[])
                return send([m for m in rows if not eq("id") or m["id"]==eq("id")])
        if method!="GET": return send({"message":"Écriture bloquée"},403)
        return send([])
    ctx.route("**/*",mock)
    p=ctx.new_page();p.set_default_timeout(12000);errors=[];p.on("pageerror",lambda e: errors.append(str(e)))
    p.goto(SITE+"/",wait_until="domcontentloaded");ready(p)
    p.locator("#marketCity").select_option("Conakry")
    expect(p.locator('[data-action="marketRemove:city"]')).to_be_visible()
    act(p,"marketRemove:city");expect(p.locator('[data-action="marketRemove:city"]')).to_have_count(0)
    ready(p);before=p.evaluate("marketRows.map(x=>x.id)")
    p.evaluate("shopView("+json.dumps(shop["id"])+")")
    expect(p.locator("#shopCatalogResults .market-card")).to_have_count(24)
    expect(p.locator('a[href="tel:+224620000000"]')).to_be_visible()
    # Guest sharing is distinct from WhatsApp contact, uses a clean canonical deep link.
    share=p.locator(".shop-wa-share")
    expect(share).to_have_count(1)
    href=share.get_attribute("href");parsed=urlparse(href);msg=parse_qs(parsed.query)["text"][0]
    assert parsed.netloc=="wa.me" and parsed.path=="/" and "Boutique Alpha" in msg
    assert msg.splitlines()[-1]==SITE+"/?boutique="+shop["id"] and share.get_attribute("rel")=="noopener noreferrer"
    assert p.evaluate("shopWhatsAppHref({...shopCatalog.shop,visible:false})")==""
    act(p,"shopMore");expect(p.locator("#shopCatalogResults .market-card")).to_have_count(29)
    p.locator("#shopCatalogSort").select_option("expensive")
    expect(p.locator("#shopCatalogResults .market-card-info strong").first).to_contain_text("5\u202f074\u202f000")
    p.locator("#shopCatalogSearch").fill("Article unique")
    expect(p.locator("#shopCatalogResults .market-card")).to_have_count(1)
    assert p.evaluate("marketRows.map(x=>x.id)")==before
    act(p,"marketFav:"+items[-1]["id"])
    expect(p.locator("#shopCatalogResults .market-favorite")).to_have_attribute("aria-pressed","true")
    act(p,"marketDetail:"+items[-1]["id"]);expect(p.locator(".listing-detail")).to_be_visible();width(p)
    assert p.evaluate("marketRows.map(x=>x.id)")==before
    p.goto(SITE+"/?boutique="+shop["id"],wait_until="domcontentloaded")
    expect(p.locator("#shopCatalogResults .market-card")).to_have_count(24)
    p.evaluate("closeModal()");identity(p,SELLER)
    p.evaluate("navTo('marketAccount');loadOwn()")
    expect(p.locator(".shop-share-panel .shop-wa-share")).to_be_visible()
    owner_href=p.locator(".shop-share-panel .shop-wa-share").get_attribute("href")
    assert owner_href==href
    expect(p.locator(".shop-share-url")).to_have_value(SITE+"/?boutique="+shop["id"])
    identity(p,A)
    expect(p.locator(".mobile-nav [data-nav-unread]")).to_have_text("1")
    expect(p.locator(".mobile-nav [data-nav-unread]")).to_be_visible()
    p.locator('.mobile-nav [data-action="chatInbox"]').click()
    expect(p.locator(".chat-row")).to_have_count(2)
    act(p,"chatFilter:unread");expect(p.locator(".chat-row")).to_have_count(1)
    act(p,"chatFilter:all");p.locator("#chatSearch").fill("Beta");expect(p.locator(".chat-row")).to_have_count(1)
    p.locator("#chatSearch").fill("");expect(p.locator(".chat-row")).to_have_count(2)
    act(p,"chatOpen:"+conv[0]["id"]);expect(p.locator("#chatBody")).to_be_visible()
    expect(p.locator(".mobile-nav [data-nav-unread]")).to_be_hidden()
    act(p,"chatQuick:available");assert "disponible" in p.locator("#chatBody").input_value() and not posts
    p.locator("#chatBody").fill("Mon message");act(p,"chatQuick:place");expect(p.locator("#chatBody")).to_have_value("Mon message")
    p.evaluate("render()");expect(p.locator("#chatBody")).to_have_value("Mon message")
    act(p,"chatBack");act(p,"chatOpen:"+conv[0]["id"]);expect(p.locator("#chatBody")).to_have_value("Mon message")
    p.locator("#chatComposer button[type=submit]").click();expect(p.locator("#chatSendError")).to_contain_text("Réessayez")
    expect(p.locator("#chatBody")).to_have_value("Mon message")
    act(p,"chatBack");act(p,"chatOpen:"+conv[0]["id"]);expect(p.locator("#chatBody")).to_have_value("Mon message")
    p.locator("#chatComposer button[type=submit]").click();expect(p.locator("#chatBody")).to_have_value("")
    expect(p.locator(".chat-bubble.mine")).to_have_count(1)
    assert len(posts)==2 and posts[0]==posts[1] and len(messages[conv[0]["id"]])==2
    p.locator("#chatBody").fill("Texte privé");identity(p,B)
    assert p.evaluate("chatDraftTexts.size===0 && chatRetryIds.size===0")
    expect(p.locator(".mobile-nav [data-nav-unread]")).to_be_hidden()
    identity(p,A);p.evaluate("browseMarket('annonces')");ready(p)
    p.evaluate("action('v9Data')");expect(p.locator(".market-card img")).to_have_count(0);p.evaluate("action('v9Data')")
    p.evaluate("listingDetail("+json.dumps(DATA[0]["id"])+")")
    expect(p.locator(".listing-detail")).to_be_visible()
    act(p,"v9Order:"+DATA[0]["id"])
    p.locator("#f_quantity").fill("3");expect(p.locator("#orderTotal")).to_contain_text("30")
    p.locator("#f_buyer_phone").fill("620000000")
    p.locator("#modalForm button[type=submit]").click()
    expect(p.locator(".order-confirmation")).to_be_visible()
    expect(p.locator(".order-confirmation a")).to_have_attribute("href", re.compile("^https://wa.me/"))
    act(p,"v9Orders")
    expect(p.locator(".v9-order")).to_have_count(1)
    assert len(orders)==1 and len(order_posts)==1
    expect(p.locator(".order-steps [aria-current=step]")).to_contain_text("Demandée")
    act(p,"v10OrdersFilter:sell");expect(p.locator(".v9-order")).to_have_count(0)
    act(p,"v10OrdersFilter:buy");expect(p.locator(".v9-order")).to_have_count(1)
    width(p)
    # The backend/other participant confirms the same synthetic order.
    next(iter(orders.values()))["status"]="accepted"
    p.evaluate("showOrders()")
    act(p,"deliveryPick:"+next(iter(orders)))
    expect(p.locator(".courier-choice")).to_have_count(1)
    expect(p.locator(".courier-choice")).to_contain_text("Moto livraison express")
    expect(p.locator(".courier-choice a")).to_have_attribute("href",re.compile("^https://wa.me/"))
    p.once("dialog",lambda d:d.accept())
    act(p,"deliveryRequest:"+next(iter(orders))+":"+courier["id"])
    expect(p.locator('[data-action="deliveryMine"]')).to_be_visible()
    act(p,"deliveryMine")
    expect(p.locator(".v9-order")).to_contain_text("Livreur test")
    expect(p.locator(".v9-order")).to_contain_text("Demandée")
    assert len(deliveries)==1 and "buyer_phone" not in next(iter(deliveries.values()))
    act(p,"deliveryHistory:"+next(iter(deliveries)))
    expect(p.locator(".delivery-history")).to_contain_text("Demandée")
    expect(p.locator(".delivery-history")).to_contain_text("Acheteur");width(p)
    next(iter(orders.values()))["status"]="ready"
    p.evaluate("showOrders()")
    expect(p.locator('[data-action^="v9OrderState:"][data-action$=":completed"]')).to_have_count(0)
    expect(p.locator(".delivery-order-actions")).to_contain_text("réception sera confirmable")

    p.evaluate("closeModal();browseMarket('livreurs')")
    expect(p.locator(".market-card")).to_have_count(1)
    expect(p.locator(".delivery-badge")).to_contain_text("Service de livraison")
    act(p,"marketDetail:"+courier["id"])
    expect(p.locator(".delivery-detail")).to_contain_text("Service de livraison");width(p)
    p.evaluate("closeModal()");identity(p,B);assert p.evaluate("orderRows.length===0 && orderRequests.size===0 && deliveryRows.length===0")
    assert not errors,errors
    print("PASS boutique : pagination, tri, recherche isolée, favori, partage ; chat : non lus, brouillon, relance sans doublon, changement de compte ; commandes : total, confirmation perdue, filtres, progression et isolation ; mode économie de données",flush=True)
    ctx.close()

try:
    with sync_playwright() as pw:
        exe=os.getenv("QA_CHROMIUM") or None
        browser=pw.chromium.launch(executable_path=exe,args=["--no-sandbox"])
        # Report all independent scenarios in one run rather than masking later failures.
        import traceback
        failures=[]
        def scenario(label,fn,*args,**kwargs):
            try: fn(*args,**kwargs)
            except Exception:
                failures.append(label)
                print("FAIL scenario:",label,flush=True)
                traceback.print_exc()
        for label,w,h,full in [("Petit Android",320,700,False),("Android",360,800,False),("iPhone simulé Chromium",390,844,True),("Ordinateur",1280,900,False)]:
            scenario(label,check_browser,browser,label,{"width":w,"height":h},full)
        scenario("Compte vendeur",check_seller_profile,browser)
        scenario("Galerie",check_gallery,browser)
        scenario("Galerie historique",check_gallery,browser,legacy=True)
        scenario("Boutique, messagerie et commandes",check_store_chat,browser)
        browser.close()
        assert not failures,"Scénarios échoués : "+", ".join(failures)
finally: server.shutdown()


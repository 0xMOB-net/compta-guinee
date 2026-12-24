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
IMG=(ROOT/"madina-market.webp").read_bytes()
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
    v=p.evaluate("({w:innerWidth, scroll:document.documentElement.scrollWidth})")
    assert v["scroll"]<=v["w"]+2,v
def identity(p,id):
    p.evaluate("""id=>sessionSet(id?{access_token:'synthetic',refresh_token:'synthetic',expires_at:Math.floor(Date.now()/1000)+3600,user:{id,email:'qa@example.invalid'}}:null,false)""",id)
    p.evaluate("render()")
def check_browser(browser,label,viewport,full=False):
    ctx=browser.new_context(viewport=viewport,service_workers="block",is_mobile=label!="Ordinateur",has_touch=label!="Ordinateur")
    ctx.route("**/*",route)
    p=ctx.new_page(); p.set_default_timeout(10000)
    errors=[];p.on("pageerror",lambda e: errors.append(str(e)))
    p.goto(SITE+"/",wait_until="domcontentloaded");ready(p)
    expect(p.locator("#marketSearch")).to_have_count(1)
    assert p.locator(".market-card").count()==25
    width(p)
    card=p.locator(".market-picture").first.bounding_box()
    assert abs(card["width"]-card["height"])<=2,card
    columns=p.locator(".market-listings").evaluate("el=>getComputedStyle(el).gridTemplateColumns.split(' ').length")
    if label!="Ordinateur": assert columns==2,(label,columns)
    else: assert columns>=3,columns
    assert " FG" in p.locator(".market-card-info strong").first.inner_text()
    expect(p.locator(".market-card").nth(1).locator('[aria-label="Photo indisponible"]')).to_be_visible()
    assert p.locator(".market-favorite").first.bounding_box()["width"]>=44
    assert p.locator(".market-favorite").first.bounding_box()["height"]>=44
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
    print("PASS",label,viewport,"grille",columns,"colonnes, photo carrée, photo manquante, FG, largeur, console",flush=True)
    ctx.close()
try:
    with sync_playwright() as pw:
        exe=os.getenv("QA_CHROMIUM") or None
        browser=pw.chromium.launch(executable_path=exe,args=["--no-sandbox"])
        for label,w,h,full in [("Petit Android",320,700,False),("Android",360,800,False),("iPhone simulé Chromium",390,844,True),("Ordinateur",1280,900,False)]:
            check_browser(browser,label,{"width":w,"height":h},full)
        browser.close()
finally: server.shutdown()

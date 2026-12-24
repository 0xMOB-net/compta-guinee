"""End-to-end training pilot against configured Supabase, using only synthetic users.
Use local static HTTP server or deployed site. Never print tokens/passwords.
Technical accounts can be removed by a project administrator after test.
"""
from qa_guard import staging_only
QA_SITE = staging_only()

import os, re, secrets, time, urllib.request, urllib.parse, urllib.error, json, datetime, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
BASE,KEY=re.findall(r'"([^"]+)"',(ROOT/'src/config.js').read_text())[1:3]
URL=QA_SITE
BUILD='10.0.0-rc1'; QA='cgqt_'+secrets.token_hex(4); PW='Qa!'+secrets.token_urlsafe(27)
accounts=[]; course=None; passed=[]
def log(s): passed.append(s);print('PASS '+s,flush=True)
def req(method,path,body=None,token=None,expect_code=None):
    h={'apikey':KEY,'Content-Type':'application/json','Prefer':'return=representation'}
    if token: h['Authorization']='Bearer '+token
    q=urllib.request.Request(BASE+path,headers=h,method=method,data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(q,timeout=40) as r: code=r.status; data=r.read()
    except urllib.error.HTTPError as e: code=e.code;data=e.read()
    result=json.loads(data) if data else None
    if expect_code is not None: assert code in expect_code,(method,path.split('?')[0],code,result)
    return code,result
def register(suffix):
    username=QA+'_'+suffix
    _,res=req('POST','/functions/v1/cg-register',{'intent':'signup','username':username,'password':PW},expect_code=[200,201])
    assert res.get('recovery_code')
    _,s=req('POST','/auth/v1/token?grant_type=password',{'email':username+'@login.comptaguinee.invalid','password':PW},expect_code=[200])
    accounts.append({'name':username,'id':s['user']['id'],'token':s['access_token']})
    print('QA account',username,s['user']['id'],flush=True)
    return accounts[-1]
def api(table,params,token=None,method='GET',body=None,expect_code=None):
    return req(method,'/rest/v1/'+table+'?'+urllib.parse.urlencode(params),body,token,expect_code)
def assert_denied(code,result): assert code>=400 or result==[],(code,result)
def action(p,name): p.locator('[data-action="'+name+'"]:visible').first.click()
def login(p,a):
    p.locator('[data-nav="marketAccount"]:visible').first.click()
    action(p,'auth:login')
    p.locator('#f_username').fill(a['name']); p.locator('#f_password').fill(PW)
    p.locator('#modalForm button[type=submit]').click()
    expect(p.locator('.account-banner')).to_be_visible(timeout=60000)
def field(p,name,value): p.locator('#f_'+name).fill(str(value))
def run():
    global course
    org=register('org'); a=register('learner'); b=register('other')
    log('trois comptes authentifiés distincts')
    with sync_playwright() as pw:
        exe=os.environ.get('QA_CHROMIUM')
        browser=pw.chromium.launch(executable_path=exe or None,args=['--no-sandbox'])
        context=browser.new_context(**pw.devices['Pixel 7'],ignore_https_errors=False)
        p=context.new_page(); errors=[];p.on('pageerror',lambda e: errors.append(str(e)))
        p.goto(URL,wait_until='domcontentloaded');expect(p.locator('meta[name=application-version]')).to_have_attribute('content',BUILD)
        expect(p.locator('#marketSearch')).to_have_count(1)
        action(p,'trainBrowse');expect(p.locator('#trainingSearch')).to_have_count(1)
        assert p.locator('#marketSearch').count()==0
        assert p.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        action(p,'marketNav');login(p,org);action(p,'trainMine');action(p,'trainPublish')
        title='TEST TECHNIQUE '+QA+' gestion de stock'
        field(p,'title',title);field(p,'duration','2 jours');field(p,'fee','0');field(p,'capacity','1');field(p,'organizer','Organisme technique')
        field(p,'starts_on',(datetime.date.today()+datetime.timedelta(days=30)).isoformat());field(p,'description','Programme technique de test uniquement, aucune formation réelle.')
        p.locator('[name=trainingConsent]').check();p.locator('#modalForm button[type=submit]').click()
        expect(p.locator('.training-account-row').filter(has_text=title)).to_be_visible(timeout=60000)
        _,catalog=api('cg_trainings',{'select':'id,title','title':'eq.'+title},expect_code=[200]);assert len(catalog)==1;course=catalog[0]['id']
        log('publication Android puis lecture anonyme depuis la base')
        other=browser.new_context(**pw.devices['Pixel 7']);q=other.new_page();q.goto(URL,wait_until='domcontentloaded')
        action(q,'trainBrowse');q.locator('#trainingSearch').fill(QA)
        expect(q.locator('.training-card').filter(has_text=title)).to_be_visible(timeout=40000)
        q.locator('.training-card').filter(has_text=title).click()
        expect(q.get_by_role('dialog')).to_contain_text('Programme technique',timeout=20000)
        assert q.evaluate('document.documentElement.scrollWidth <= innerWidth+1')
        action(q,'close');action(q,'marketNav');login(q,a);action(q,'trainBrowse');q.locator('#trainingSearch').fill(QA)
        expect(q.locator('.training-card').filter(has_text=title)).to_be_visible(timeout=20000);q.locator('.training-card').filter(has_text=title).click()
        action(q,'trainEnroll:'+course);field(q,'applicant_name','Participant technique A');field(q,'phone','000000000');q.locator('[name=enrollConsent]').check();q.locator('#modalForm button[type=submit]').click()
        expect(q.locator('.training-account-row').filter(has_text=title)).to_contain_text('En attente',timeout=40000)
        log('recherche publique et demande d’inscription depuis un second téléphone simulé')
        _,rows=api('cg_training_enrollments',{'select':'id,status','training_id':'eq.'+course},a['token'],expect_code=[200]);assert len(rows)==1;aid=rows[0]['id']
        code,res=api('cg_training_enrollments',{'select':'id,phone','training_id':'eq.'+course});assert_denied(code,res)
        code,res=api('cg_training_enrollments',{'select':'id,phone','id':'eq.'+aid},b['token']);assert_denied(code,res)
        code,res=api('cg_training_enrollments',{'id':'eq.'+aid,'select':'id'},a['token'],'PATCH',{'status':'accepted'});assert_denied(code,res)
        code,res=api('cg_trainings',{'id':'eq.'+course,'select':'id'},b['token'],'PATCH',{'fee':1});assert_denied(code,res)
        _,rows=api('cg_training_enrollments',{'select':'id,status'},b['token'],'POST',{'training_id':course,'applicant_name':'Participant technique B','phone':'224000000000','note':'Test'},expect_code=[201]);bid=rows[0]['id']
        code,res=api('cg_training_enrollments',{'select':'id'},b['token'],'POST',{'training_id':course,'applicant_name':'Participant technique B','phone':'224000000000'});assert_denied(code,res)
        log('coordonnées protégées, interdiction auto-confirmation/modification étrangère, doublon refusé')
        action(p,'trainRoster:'+course)
        expect(p.get_by_role('dialog')).to_contain_text('Participant technique A',timeout=30000)
        action(p,'trainDecide:'+aid+':accepted:'+course)
        expect(p.get_by_role('dialog')).to_contain_text('1 / 1 places confirmées',timeout=30000)
        code,res=api('cg_training_enrollments',{'id':'eq.'+bid,'select':'id'},org['token'],'PATCH',{'status':'accepted'});assert_denied(code,res)
        action(q,'trainMine') if q.locator('[data-action="trainMine"]:visible').count() else None
        q.reload(wait_until='domcontentloaded');q.locator('[data-nav="marketAccount"]:visible').first.click();action(q,'trainMine')
        expect(q.locator('.training-account-row').filter(has_text=title)).to_contain_text('Place confirmée',timeout=30000)
        q.on('dialog',lambda dialog:dialog.accept());action(q,'trainCancel:'+aid)
        expect(q.locator('.training-account-row').filter(has_text=title)).to_contain_text('Annulée',timeout=30000)
        action(p,'close');action(p,'trainRoster:'+course);action(p,'trainDecide:'+bid+':accepted:'+course)
        expect(p.get_by_role('dialog')).to_contain_text('1 / 1 places confirmées',timeout=30000)
        log('confirmation par organisateur, anti-surbooking, annulation et libération de place')
        action(p,'close');p.on('dialog',lambda dialog:dialog.accept());action(p,'trainStatus:'+course+':closed')
        expect(p.locator('.training-account-row').filter(has_text=title)).to_contain_text('Fermée',timeout=30000)
        assert not errors,errors
        log('fermeture et absence d’erreurs JavaScript sur le parcours mobile')
        browser.close()
try: run()
finally:
    # Archive only the exact synthetic course owned by this test; no public artefact.
    if accounts:
        org=accounts[0]
        code,rows=api('cg_trainings',{'select':'id,title','owner_id':'eq.'+org['id']},org['token'])
        if code==200:
            for t in rows:
                if QA in t['title']: api('cg_trainings',{'id':'eq.'+t['id']},org['token'],'PATCH',{'status':'archived'})
        print('Nettoyage : session technique retirée du catalogue. IDs imprimés pour suppression admin.',flush=True)

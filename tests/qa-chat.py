"""Integration test against the configured pilot with isolated synthetic accounts.
Archive test listing in finally; administrator removes printed synthetic IDs.
No customer data or secrets are printed. Run only on an authorized instance.
"""
from qa_guard import staging_only
QA_SITE = staging_only()

import json, re, secrets, urllib.request, urllib.parse, urllib.error, sys
from pathlib import Path
base,key=re.findall(r'"([^"]+)"',(Path(__file__).resolve().parents[1]/'src/config.js').read_text())[1:3]
qa='cgqc_'+secrets.token_hex(4);pw='Qa!'+secrets.token_urlsafe(27);accounts=[];listing=None
def req(method,path,body=None,token=None,codes=None):
    h={'apikey':key,'Content-Type':'application/json','Prefer':'return=representation'}
    if token:h['Authorization']='Bearer '+token
    q=urllib.request.Request(base+path,method=method,headers=h,data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(q,timeout=40) as r:code=r.status;data=r.read()
    except urllib.error.HTTPError as e:code=e.code;data=e.read()
    result=json.loads(data) if data else None
    if codes:assert code in codes,(method,path.split('?')[0],code,result)
    return code,result
def api(table,params,token=None,method='GET',body=None,codes=None):
    return req(method,'/rest/v1/'+table+'?'+urllib.parse.urlencode(params),body,token,codes)
def register(suffix):
    username=qa+'_'+suffix
    _,response=req('POST','/functions/v1/cg-register',{'intent':'signup','username':username,'password':pw},codes=[200,201]);assert response.get('recovery_code')
    _,s=req('POST','/auth/v1/token?grant_type=password',{'email':username+'@login.comptaguinee.invalid','password':pw},codes=[200])
    a={'id':s['user']['id'],'token':s['access_token'],'name':username};accounts.append(a);print('QA account',username,a['id'],flush=True);return a
def deny(r):assert r[0]>=400 or r[1]==[],r
def log(s):print('PASS '+s,flush=True)
def run():
    global listing
    seller=register('seller');buyer=register('buyer');s=seller['token'];b=buyer['token']
    _,rows=api('cg_listings',{'select':'id'},s,'POST',{'title':'TEST TECHNIQUE '+qa+' riz','category':'Alimentation','kind':'vente','condition':'neuf','price':120000,'price_unit':'carton','city':'Conakry','seller_name':'Vendeur technique','public_phone':'224000000000','description':'Annonce fictive de contrôle uniquement. Ne pas contacter.'},[201]);listing=rows[0]['id'];print('LISTING',listing,flush=True)
    _,rows=api('cg_conversations',{'select':'id,buyer_id,seller_id,listing_title,last_preview'},b,'POST',{'listing_id':listing},[201]);c=rows[0]['id'];assert rows[0]['seller_id']==seller['id'] and rows[0]['buyer_id']==buyer['id'];print('CONVERSATION',c,flush=True)
    deny(api('cg_conversations',{'select':'id'},s,'POST',{'listing_id':listing}))
    deny(api('cg_conversations',{'select':'id'},b,'POST',{'listing_id':listing}))
    deny(api('cg_conversations',{'select':'id'},None))
    log('conversation liée à annonce, identité serveur, doublon et accès anonyme refusés')
    import uuid
    mid=str(uuid.uuid4())
    _,rows=api('cg_messages',{'select':'id,sender_id,body,created_at'},b,'POST',{'id':mid,'conversation_id':c,'body':'Bonjour, ce carton est-il disponible ?'},[201]);assert rows[0]['sender_id']==buyer['id'];date=rows[0]['created_at']
    deny(api('cg_messages',{'select':'id,body'},None))
    deny(api('cg_messages',{'select':'id'},b,'POST',{'conversation_id':c,'sender_id':seller['id'],'body':'Faux sender'}))
    deny(api('cg_messages',{'id':'eq.'+mid},b,'PATCH',{'body':'Modification interdite'}))
    _,rows=api('cg_conversations',{'select':'last_preview,last_sender','id':'eq.'+c},s,codes=[200]);assert 'carton' in rows[0]['last_preview'] and rows[0]['last_sender']==buyer['id']
    _,rows=api('cg_messages',{'select':'body,sender_id','conversation_id':'eq.'+c},s,codes=[200]);assert len(rows)==1 and rows[0]['sender_id']==buyer['id']
    _,rows=api('cg_chat_reads',{'select':'read_at'},s,'POST',{'conversation_id':c,'read_at':date},[201]);assert rows
    _,rows=api('cg_chat_reads',{'select':'reader_id,read_at','conversation_id':'eq.'+c},b,codes=[200]);assert not rows
    _,rows=api('cg_messages',{'select':'id,sender_id'},s,'POST',{'conversation_id':c,'body':'Oui, disponible. Test uniquement.'},[201]);assert rows[0]['sender_id']==seller['id']
    _,rows=api('cg_messages',{'select':'body','conversation_id':'eq.'+c},b,codes=[200]);assert len(rows)==2
    deny(api('cg_messages',{'select':'id'},b,'POST',{'id':mid,'conversation_id':c,'body':'Bonjour, ce carton est-il disponible ?'}))
    log('envoi et réception sur deux comptes, historique, lu privé, auteur non falsifiable')
    api('cg_chat_blocks',{'select':'conversation_id'},s,'POST',{'conversation_id':c},[201])
    deny(api('cg_messages',{'select':'id'},b,'POST',{'conversation_id':c,'body':'Message bloqué'}))
    deny(api('cg_messages',{'select':'id'},s,'POST',{'conversation_id':c,'body':'Message bloqué'}))
    api('cg_chat_blocks',{'conversation_id':'eq.'+c,'blocker_id':'eq.'+seller['id']},b,'DELETE',codes=[200,204])
    deny(api('cg_messages',{'select':'id'},b,'POST',{'conversation_id':c,'body':'Toujours bloqué'}))
    api('cg_chat_blocks',{'conversation_id':'eq.'+c,'blocker_id':'eq.'+seller['id']},s,'DELETE',codes=[200,204])
    api('cg_messages',{'select':'id'},b,'POST',{'conversation_id':c,'body':'Reprise après déblocage.'},[201])
    # reports have no read permission, request minimal manually
    hdr={'apikey':key,'Authorization':'Bearer '+b,'Content-Type':'application/json','Prefer':'return=minimal'}
    request=urllib.request.Request(base+'/rest/v1/cg_chat_reports',method='POST',data=json.dumps({'conversation_id':c,'reason':'Signalement technique de test'}).encode(),headers=hdr)
    with urllib.request.urlopen(request,timeout=40) as r:assert r.status==201
    deny(api('cg_chat_reports',{'select':'id'},s))
    log('blocage bilatéral, déblocage propriétaire uniquement, signalement privé')
try:run()
finally:
    if listing and accounts:
        api('cg_listings',{'id':'eq.'+listing},accounts[0]['token'],'PATCH',{'status':'archived'},[200,204])
        print('Annonce technique archivée.',flush=True)

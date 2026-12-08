"""CAM-D6 browser acceptance: real preview build, synthetic Google and API responses."""
import contextlib, json, threading
from functools import partial
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
DIST=ROOT/'dist-cam-preview'
A={'campaignId':'master','name':'Campagna A','role':'trainer','status':'active','revision':'0:0:0','trainerId':'1'}
B={'campaignId':'b'*32,'name':'Campagna B','role':'master','status':'active','revision':'0:0:0','trainerId':None}
def session(campaigns,admin=False):
    return {'ok':True,'sessionKind':'campaign','account':{'id':'1','email':'fixture@test.invalid','displayName':'Fixture'},
            'platformRole':'admin' if admin else 'standard','campaigns':campaigns,'selectedCampaignId':campaigns[0]['campaignId'] if len(campaigns)==1 else None}
class Fixture(SimpleHTTPRequestHandler):
    def log_message(self,*args):pass
with contextlib.ExitStack() as stack,sync_playwright() as pw:
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(Fixture,directory=str(DIST)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    stack.callback(server.server_close);stack.callback(server.shutdown)
    origin=f'http://127.0.0.1:{server.server_port}'
    browser=pw.chromium.launch(args=['--disable-background-networking'])
    for width in (1280,390):
        ctx=browser.new_context(viewport={'width':width,'height':900})
        # Test fixture only. No real token, network or Google login.
        ctx.add_init_script("""window.google={accounts:{oauth2:{initTokenClient:c=>({requestAccessToken:()=>c.callback({access_token:'fixture-google',expires_in:3600})})}}};""")
        state={'session':session([A,B]),'requests':[],'platformCampaigns':[],'createCount':0}
        def handler(route):
            r=route.request;url=r.url
            if not url.startswith(origin+'/'):return route.abort()
            if '/api/' not in url:return route.continue_()
            state['requests'].append((url,r.headers))
            if url.endswith('/api/auth/google'):
                assert r.method=='POST' and r.post_data_json=={'accessToken':'fixture-google'}
                payload={**state['session'],'sessionToken':'fixture-signed'}
            elif url.endswith('/api/auth/me'):
                assert r.headers.get('authorization')=='Bearer fixture-signed'
                payload=state['session']
            elif url.endswith('/api/trainers/peers'):
                assert r.headers.get('authorization')=='Bearer fixture-signed'
                cid=r.headers.get('x-pokelar-campaign')
                assert cid in (A['campaignId'],B['campaignId']) and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'peers':[{'id':1,'name':'PG solo A' if cid=='master' else 'PG solo B','trainerType':'PG'}]}
            elif url.endswith('/api/admin/users'):
                assert r.method=='GET' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==B['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'users':[{'userId':'12','email':'player-b@fixture.invalid','displayName':'Giocatore B','role':'trainer','status':'active','revision':'0','trainerId':'1'}]}
            elif url.endswith('/api/platform/campaigns') or url.endswith('/api/platform/users'):
                assert state['session']['platformRole']=='admin'
                assert r.headers.get('authorization')=='Bearer fixture-signed'
                assert 'x-pokelar-campaign' not in r.headers and 'x-pokelar-context-revision' not in r.headers
                if r.method=='POST':
                    assert url.endswith('/campaigns')
                    body=r.post_data_json
                    assert body['name']=='Campagna nuova' and body['masterUserId'] is None and len(body['requestKey'])>=16
                    state['createCount']+=1
                    state['platformCampaigns']=[{'campaignId':'c'*32,'name':body['name'],'status':'active','lifecycleRevision':'0','activeMasters':0,'activeMemberships':0}]
                    payload={'ok':True,'campaignId':'c'*32,'replayed':False}
                else:
                    assert r.method=='GET'
                    payload={'ok':True,'campaigns':state['platformCampaigns']} if url.endswith('/campaigns') else {'ok':True,'users':[],'nextAfter':None}
            elif url.endswith('/api/platform/campaigns/'+'c'*32+'/masters'):
                assert state['session']['platformRole']=='admin' and r.method=='GET'
                assert 'x-pokelar-campaign' not in r.headers and r.headers.get('authorization')=='Bearer fixture-signed'
                payload={'ok':True,'members':[]}
            else:raise AssertionError('unexpected legacy request '+url)
            route.fulfill(status=200,content_type='application/json',body=json.dumps(payload),headers={'Cache-Control':'private, no-store'})
        ctx.route('**/*',handler)
        page=ctx.new_page();page.goto(origin)
        page.get_by_role('button',name='Accedi con Google').click()
        expect(page.get_by_text('Seleziona campagna',exact=True)).to_be_visible()
        page.get_by_role('button',name='Campagna A · Giocatore').click()
        expect(page.get_by_text('PG solo A',exact=True)).to_be_visible()
        page.get_by_role('button',name='Cambia campagna').click()
        expect(page.get_by_text('PG solo A',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Campagna B · Master').click()
        expect(page.get_by_text('PG solo B',exact=True)).to_be_visible()
        expect(page.get_by_text('PG solo A',exact=True)).to_have_count(0)
        expect(page.get_by_text('Giocatore B · Giocatore · active · PG solo B',exact=True)).to_be_visible()
        state['session']=session([A]);page.get_by_role('button',name='Aggiorna accessi').click()
        expect(page.get_by_text('PG solo B',exact=True)).to_have_count(0)
        expect(page.get_by_role('button',name='Campagna A · Giocatore')).to_be_visible()
        expect(page.get_by_text('Giocatore B · Giocatore · active · PG solo B',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Esci').click()
        state['session']=session([],True)
        page.get_by_role('button',name='Accedi con Google').click()
        expect(page.get_by_text('Admin piattaforma',exact=True)).to_be_visible()
        expect(page.get_by_text('Nessuna campagna accessibile.',exact=False)).to_be_visible()
        page.get_by_label('Nome della campagna').fill('Campagna nuova')
        page.get_by_role('button',name='Crea campagna vuota').click()
        assert state['createCount']==0
        page.get_by_role('button',name='Conferma creazione').click()
        expect(page.get_by_role('button',name='Campagna nuova · In attesa di Master')).to_be_visible()
        assert state['createCount']==1
        expect(page.get_by_text('Nessuna campagna accessibile.',exact=False)).to_be_visible()
        page.get_by_role('button',name='Esci').click()
        state['session']=session([A])
        page.get_by_role('button',name='Accedi con Google').click()
        expect(page.get_by_text('PG solo A',exact=True)).to_be_visible()
        expect(page.get_by_text('Seleziona campagna',exact=True)).to_have_count(0)
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        assert page.evaluate("async()=>!(await navigator.serviceWorker.getRegistrations()).length")
        assert page.evaluate("async()=>!(await caches.keys()).length")
        assert page.evaluate("!Object.values(localStorage).some(x=>x.includes('fixture-signed')) && !Object.values(sessionStorage).some(x=>x.includes('fixture-signed'))")
        ctx.close()
    browser.close()
print('CAM-D6 browser: desktop/mobile selector, role separation, revocation, zero/one/many campaigns, no private storage or SW PASS')

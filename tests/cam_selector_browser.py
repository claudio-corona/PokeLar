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
def trainer_bundle(tid,name,kind='PG',pokemon=None,notes=None):
    return {'trainerId':tid,'trnrCode':'TRNR-'+str(tid),'trainerType':kind,
            'trainerStatus':{'id':tid,'name':name,'trainerType':kind,'rank':'Starter','hpCurrent':4,'hpMax':4,
                             'willCurrent':4,'willMax':4,'publicNotes':notes},
            'members':[] if pokemon is None else [{'id':'fixture-pokemon','name':pokemon,'hpCurrent':3,'hpMax':4,'isReserve':False}],
            'borsaItems':[],'pokedexUpdates':[],'pokelarConfig':{},'archiveDocuments':[]}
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
        state={'session':session([A,B]),'requests':[],'platformCampaigns':[],'createCount':0,'rosterCreates':0,'rosterB':[{'id':1,'name':'PG solo B','trainer_type':'PG','trnr_code':'TRNR-1'}]}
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
                peers=[{'id':1,'name':'PG solo A','trainerType':'PG'}] if cid=='master' else [
                    {'id':t['id'],'name':t['name'],'trainerType':t['trainer_type']} for t in state['rosterB']]
                payload={'ok':True,'peers':peers}
            elif url.endswith('/api/locations/map-history'):
                assert r.method=='GET' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==A['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'equipped':False,'maps':[]}
            elif url.endswith('/api/trainers/me/modules'):
                assert r.method=='GET' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==A['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'modules':[]}
            elif url.endswith('/api/trainers/me/device'):
                assert r.method=='GET' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==A['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'ready':False,'batteryPercent':None,'accessLevel':None}
            elif url.endswith('/api/trainers/me'):
                assert r.method=='GET' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==A['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'trainer':trainer_bundle(1,'Scheda privata A',pokemon='Pokemon esclusivo A',notes='Note private A')}
            elif url.endswith('/api/progression/rules'):
                assert r.method=='GET' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==B['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'ranks':[{'name':'Starter','attributes':4,'social':4,'skills':4,'skillCap':1}],'trainerAgeBonuses':{}}
            elif url.endswith('/api/admin/trainers'):
                assert r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==B['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                if r.method=='POST':
                    body=r.post_data_json
                    assert body['name']=='PG creato in B' and body['trainerType']=='PG'
                    assert 'campaignId' not in body and 'imageUrl' not in body and 'screensaverUrl' not in body
                    state['rosterCreates']+=1
                    state['rosterB'].append({'id':22,'name':body['name'],'trainer_type':'PG','trnr_code':'TRNR-22'})
                    payload={'ok':True,'trainer':trainer_bundle(22,body['name'])}
                else:
                    assert r.method=='GET'
                    payload={'ok':True,'trainers':state['rosterB']}
            elif url.endswith('/api/admin/trainers/1'):
                assert r.method=='GET' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==B['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                payload={'ok':True,'trainer':trainer_bundle(1,'Scheda privata B',pokemon='Pokemon esclusivo B',notes='Note private B')}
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
        page.get_by_role('button',name='Apri scheda personale').click()
        expect(page.get_by_text('Pokemon esclusivo A · — · Squadra · PS 3/4',exact=True)).to_be_visible()
        expect(page.get_by_text('Note private A',exact=True)).to_be_visible()
        expect(page.get_by_role('button',name='+ Nuovo PG',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Cambia campagna').click()
        expect(page.get_by_text('Note private A',exact=True)).to_have_count(0)
        expect(page.get_by_text('Pokemon esclusivo A',exact=False)).to_have_count(0)
        expect(page.get_by_text('PG solo A',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Campagna B · Master').click()
        expect(page.get_by_text('PG solo B',exact=True)).to_be_visible()
        expect(page.get_by_text('PG solo A',exact=True)).to_have_count(0)
        expect(page.get_by_text('Giocatore B · Giocatore · active · PG solo B',exact=True)).to_be_visible()
        page.get_by_role('button',name='Apri gestione allenatori').click()
        expect(page.get_by_role('row').filter(has_text='TRNR-1')).to_be_visible()
        page.get_by_role('row').filter(has_text='TRNR-1').get_by_role('button',name='Apri',exact=True).click()
        expect(page.get_by_text('Pokemon esclusivo B · — · Squadra · PS 3/4',exact=True)).to_be_visible()
        expect(page.get_by_text('Note private A',exact=True)).to_have_count(0)
        page.get_by_role('button',name='+ Nuovo PG',exact=True).click()
        page.get_by_label('Nome',exact=True).fill('PG creato in B')
        page.get_by_role('button',name='Salva nuovo allenatore').click()
        expect(page.get_by_role('row').filter(has_text='TRNR-22')).to_be_visible()
        assert state['rosterCreates']==1
        expect(page.get_by_text('Pokemon esclusivo B',exact=False)).to_have_count(0)
        # New local PG must appear in membership assignment options.
        page.get_by_label('Account della campagna').select_option('12')
        expect(page.get_by_label('PG assegnato').locator('option[value="22"]')).to_have_text('PG creato in B · 0 account')
        state['session']=session([A]);page.get_by_role('button',name='Aggiorna accessi').click()
        expect(page.get_by_text('PG solo B',exact=True)).to_have_count(0)
        expect(page.get_by_role('button',name='Campagna A · Giocatore')).to_be_visible()
        expect(page.get_by_text('Giocatore B · Giocatore · active · PG solo B',exact=True)).to_have_count(0)
        expect(page.get_by_text('PG creato in B',exact=False)).to_have_count(0)
        expect(page.get_by_role('button',name='+ Nuovo PG',exact=True)).to_have_count(0)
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
print('CAM-D6 browser: desktop/mobile selector, role separation, revocation, zero/one/many campaigns, scoped roster/create/assignment refresh, no private storage or SW PASS')

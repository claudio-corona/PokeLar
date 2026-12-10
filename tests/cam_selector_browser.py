"""CAM-D6 browser acceptance: real preview build, synthetic Google and API responses."""
import contextlib, json, os, threading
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
    browser=pw.chromium.launch(executable_path=os.getenv('CAM_TEST_CHROMIUM'),args=['--disable-background-networking'])
    for width in (1280,390):
        ctx=browser.new_context(viewport={'width':width,'height':900})
        # Test fixture only. No real token, network or Google login.
        ctx.add_init_script("""window.google={accounts:{oauth2:{initTokenClient:c=>({requestAccessToken:()=>c.callback({access_token:'fixture-google',expires_in:3600})})}}};""")
        state={'session':session([A,B]),'requests':[],'platformCampaigns':[],'createCount':0,'rosterCreates':0,'battle':None,'bagQuantity':2,'bagToken':'snapshot-before','distributionReceipt':None,'distributionApplied':False,'asWindow':False,'asWindowRev':'0','asBudget':8,'asBudgetRev':'0','asEnabled':False,'rosterB':[{'id':1,'name':'PG solo B','trainer_type':'PG','trnr_code':'TRNR-1'}]}
        def handler(route):
            r=route.request;url=r.url
            if not url.startswith(origin+'/'):return route.abort()
            if '/api/' not in url:return route.continue_()
            state['requests'].append((url,r.headers))
            if url.endswith('/api/auth/google'):
                assert r.method=='POST' and r.post_data_json=={'accessToken':'fixture-google'}
                if code:=state.get('denied'):
                    return route.fulfill(status=403,json={'ok':False,'code':code,'error':'Accesso sospeso nella fixture'})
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
            elif url.endswith('/api/locations/me'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                payload={'ok':True,'version':'fixture','current':{'locationId':1,'mapId':None,'x':None,'y':None,'positionRevision':0},'location':{'id':1,'name':'Deposito fixture'},'movementMode':'free','map':None,'presences':[],'pois':[{'id':1,'name':'Magazzino fixture','x':None,'y':None,'actions':['interact'],'entity':{'id':81,'category':'distribution','stateLabel':'Disponibile','interactions':[]}}],'links':[],'squad':[],'requests':[],'loot':[],'suspended':False}
            elif url.endswith('/api/entities/operations'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                payload={'ok':True,'ready':True,'operations':[]}
            elif url.endswith('/api/distribution'):
                assert r.method=='POST' and r.headers.get('authorization')=='Bearer fixture-signed'
                assert r.headers.get('x-pokelar-campaign')==A['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                b=r.post_data_json
                if b['action']=='catalog':
                    assert b=={'action':'catalog','stationId':81}
                    payload={'ok':True,'stationId':81,'operations':{'withdraw':'request','deposit':'free','purchase':'free','sell':'disabled'},'items':[{'id':91,'itemId':101,'name':'Razione fixture','stock':3 if state['distributionApplied'] else 5,'buyPrice':10,'sellPrice':4,'deliveries':['bag']}]}
                elif b['action']=='owned':
                    assert b=={'action':'owned','stationId':81}
                    payload={'ok':True,'owned':[]}
                elif b['action']=='submit':
                    assert b['stationId']==81 and b['operation']=='withdraw' and b['rowId']==91 and b['quantity']==2 and b['expectedUnitPrice']==0 and b['delivery']=='bag'
                    if state['distributionReceipt'] is None:
                        state['distributionReceipt']=b
                        payload={'ok':True,'requestKey':b['requestKey'],'status':'pending'}
                    else:
                        assert b==state['distributionReceipt'], 'pending retry must preserve exact key/payload'
                        state['distributionApplied']=True
                        payload={'ok':True,'requestKey':b['requestKey'],'status':'applied'}
                else:raise AssertionError('unexpected distribution request')
            elif url.endswith('/api/activities/cf'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                payload={'ok':True,'ready':True,'day':{'day':0,'trainerId':1,'available':True,'window':{'revision':'1'},'budget':{'revision':'2','remainingUT':6}},'current':{'locationId':1,'positionRevision':0},'recipes':[{'id':'ART-001','name':'Corda di Fuga','category':'Artigianato','costUT':1,'station':{'specialization':'crafts','min_level':1,'extra_capabilities':[]},'ingredients':[{'slug':'fibre-vegetali','name':'Fibre vegetali','quantity':4}],'module':None,'mode':'digital','masterReview':False}],'stations':[{'kind':'entity','id':81,'name':'Banco fixture','specialization':'crafts','level':1,'capabilities':[],'revision':'1','entityRevision':'0'}],'portable':[],'resources':None,'modules':[],'items':[{'slug':'corda-di-fuga','name':'Corda di Fuga'}]}
            elif url.endswith('/api/activities/cf/preview'):
                assert r.method=='POST' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                assert r.post_data_json=={'kind':'crafting','command':{'day':0,'windowRevision':'1','budgetRevision':'2','positionRevision':0,'module':None,'recipeId':'ART-001','groups':{},'mode':'digital','station':{'kind':'entity','id':81,'revision':'1','entityRevision':'0'}}}
                payload={'ok':True,'kind':'crafting','token':'a'*64,'costUT':1,'mode':'digital','pool':5,'difficulty':2,'breakdown':{'attribute':'dexterity','attributeValue':3,'skill':'crafts','skillValue':2,'moduleBonus':0,'module':None},'inputs':{'fibre-vegetali':4}}
            elif url.endswith('/api/activities/cf/resolve'):
                assert r.method=='POST' and r.headers.get('x-pokelar-campaign')==A['campaignId'] and r.post_data_json['token']=='a'*64
                payload={'ok':True,'id':'91','kind':'crafting','requestKey':r.post_data_json['requestKey'],'status':'succeeded','costUT':1,'result':{'roll':{'mode':'digital','successes':5,'dice':[6,6,6,6,6]},'outputs':{'corda-di-fuga':1},'consumed':{'fibre-vegetali':4}}}
            elif url.endswith('/api/admin/activities/cf'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==B['campaignId']
                payload={'ok':True,'ready':True,'locations':[{'id':1,'name':'Luogo CF B'}],'entities':[{'id':81,'name':'Banco CF B','location_id':1}],'stations':[],'resources':[],'bindings':{},'references':{'counts':{'proposed_missing':1},'rows':[{'slug':'legno','status':'proposed_missing','itemId':None}]},'specializations':[{'key':'crafts','levels':[{'level':1,'name':'Utensili'}]}],'biomes':{'forest':{'collection':'forest_collect'}},'rareFamilies':[],'profiles':{'forest_collect':'collection'}}
            elif url.endswith('/api/admin/activities/cf/station'):
                assert r.method=='PUT' and r.headers.get('x-pokelar-campaign')==B['campaignId']
                assert r.post_data_json=={'entityId':81,'specialization':'crafts','level':1,'capabilities':[],'enabled':True,'expectedRevision':None}
                payload={'ok':True,'revision':'1'}
            elif url.endswith('/api/activities/history'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                payload={'ok':True,'ready':True,'nextBefore':None,'rows':[{'id':'71','kind':'crafting','day':0,'status':'succeeded','costUT':2,'participants':[{'trainerId':1,'name':'PG storico A','role':'principal','debitUT':2}],'executionDay':0,'interruption':None}]}
            elif url.endswith('/api/admin/activities/sessions'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==B['campaignId']
                payload={'ok':True,'ready':True,'nextBefore':None,'rows':[{'id':'72','kind':'repair','day':0,'status':'started','costUT':2,'participants':[{'trainerId':1,'name':'PG sessione B','role':'principal','debitUT':2}],'executionDay':0,'interruption':'device_zero','suspended':True,'needsReconciliation':False}]}
            elif url.endswith('/api/admin/activities/invites'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==B['campaignId']
                payload={'ok':True,'ready':True,'nextBefore':None,'rows':[{'id':'73','kind':'foraging','day':0,'status':'pending','costUT':2,'principalName':'PG sessione B','helperName':'Aiutante B','direction':'master','operationId':None}]}
            elif url.endswith('/api/activities/day'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==A['campaignId'] and r.headers.get('authorization')=='Bearer fixture-signed'
                payload={'ok':True,'ready':True,'day':0,'trainerId':1,'available':True,'window':{'enabled':True,'revision':'1'},'budget':{'enabled':True,'revision':'2','budgetUT':8,'spentUT':2,'remainingUT':6}}
            elif url.endswith('/api/admin/activities/day'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==B['campaignId'] and r.headers.get('authorization')=='Bearer fixture-signed'
                payload={'ok':True,'ready':True,'day':0,'writable':True,'window':{'enabled':state['asWindow'],'revision':state['asWindowRev']},'trainers':[{'trainerId':1,'name':'PG UT B','budget':{'enabled':state['asEnabled'],'revision':state['asBudgetRev'],'budgetUT':state['asBudget'],'spentUT':0,'remainingUT':state['asBudget']}}]}
            elif url.endswith('/api/admin/activities/window'):
                assert r.method=='PUT' and r.headers.get('x-pokelar-campaign')==B['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                assert r.post_data_json=={'day':0,'enabled':True,'expectedRevision':'0'}
                state['asWindow']=True;state['asWindowRev']='1';payload={'ok':True}
            elif url.endswith('/api/admin/activities/budgets'):
                assert r.method=='PUT' and r.headers.get('x-pokelar-campaign')==B['campaignId'] and r.headers.get('x-pokelar-context-revision')=='0:0:0'
                assert r.post_data_json=={'day':0,'trainerId':1,'totalBudgetUT':6,'enabled':True,'expectedRevision':'0'}
                state['asBudget']=6;state['asBudgetRev']='1';state['asEnabled']=True;payload={'ok':True}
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
                bundle=trainer_bundle(1,'Scheda privata A',pokemon='Pokemon esclusivo A',notes='Note private A')
                bundle['inventorySnapshotToken']=state['bagToken']
                bundle['borsaItems']=[{'id':'item-51','dbId':51,'itemId':101,'name':'Razione della Borsa','category':'Cibo','description':'Oggetto di prova','quantity':state['bagQuantity'],'section':'BORSA','slotIndex':1}]
                payload={'ok':True,'trainer':bundle}
            elif url.endswith('/api/master/bootstrap'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                payload={'ok':True,'encyclopedias':{'items':[]}}
            elif url.endswith('/api/trainers/me/inventory/adjust'):
                assert r.method=='POST' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                assert r.headers.get('x-pokelar-context-revision')=='0:0:0'
                assert r.post_data_json=={'action':'upsert','dbId':51,'quantity':3,'expectedTrainerId':1,'expectedInventoryToken':'snapshot-before'}
                state['bagQuantity']=3;state['bagToken']='snapshot-after';payload={'ok':True,'dbId':51}
            elif '/api/battle/me?' in url:
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==A['campaignId']
                payload={'ok':True,'battle':None}
            elif url.endswith('/api/battle'):
                assert r.headers.get('x-pokelar-campaign')==B['campaignId']
                if r.method=='POST':
                    assert r.post_data_json=={'name':'Incontro CAM fixture'}
                    state['battle']={'id':73,'name':'Incontro CAM fixture','status':'draft'}
                    payload={'ok':True,'id':73}
                else:
                    assert r.method=='GET'
                    payload={'ok':True,'battles':[state['battle']] if state['battle'] else []}
            elif url.endswith('/api/battle/73'):
                assert r.headers.get('x-pokelar-campaign')==B['campaignId']
                revision=state.get('battleRevision',0)
                if r.method=='POST':
                    body=r.post_data_json
                    assert body['expectedRevision']==revision and len(body['requestId'])>=12
                    if body['action']=='roll_damage':
                        assert set(body)=={'action','requestId','expectedRevision','pendingId','targetKey','roll'}
                        assert body['pendingId']=='fixture-move' and body['targetKey']=='pokemon:2'
                        assert body['roll']['successes']==1
                        state['pendingMove']['damageByTarget']={'pokemon:2':{'damage':1}}
                    else:
                        assert body['action']=='resolve' and body['decision']=='confirm' and body['pendingId']=='fixture-move'
                        assert set(body)=={'action','requestId','expectedRevision','pendingId','targetKey','decision'}
                        state.pop('pendingMove')
                    state['battleRevision']=revision+1
                    payload={'ok':True}
                else:
                    assert r.method=='GET'
                    pending=state.get('pendingMove')
                    payload={'ok':True,'battle':{**state['battle'],'revision':revision,'events':[],
                        'state':{'round':1,'participants':[],'pending':[pending] if pending else [],'effects':[],
                        'moduleRules':{},'unavailableDomains':['advancedCombat' if pending else 'combat']}}}
            elif url.endswith('/api/admin/pokemon'):
                assert r.method=='GET' and r.headers.get('x-pokelar-campaign')==B['campaignId']
                payload={'ok':True,'pokemon':[]}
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
        expect(page.get_by_role('heading',name='Terminale PokéLar')).to_be_visible()
        state['denied']='ACCOUNT_PENDING'
        page.get_by_role('button',name='Accedi con Google').click()
        expect(page.get_by_text('Account in attesa di approvazione Master')).to_be_visible()
        state['denied']='ACCOUNT_DISABLED'
        page.get_by_role('button',name='Ricontrolla autorizzazione').click()
        expect(page.get_by_text('Accesso non autorizzato',exact=True)).to_be_visible()
        state['denied']='ACCOUNT_REVOKED'
        page.get_by_role('button',name='Accedi con un altro account Google').click()
        expect(page.get_by_text('Accesso non autorizzato',exact=True)).to_be_visible()
        del state['denied']
        header=page.get_by_role('heading',name='Terminale PokéLar').bounding_box()
        page.get_by_role('button',name='Accedi con un altro account Google').click()
        expect(page.get_by_role('heading',name='Seleziona campagna')).to_be_visible()
        assert page.get_by_role('heading',name='Terminale PokéLar').bounding_box()['width']==header['width']
        assert page.get_by_role('button',name='Campagna A · Giocatore').bounding_box()['height']>=48
        if directory:=os.getenv('SILPH_SCREENSHOTS'):
            out=Path(directory);out.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(out/f'cam-selector-{width}.png'))
        page.get_by_role('button',name='Campagna A · Giocatore').click()
        expect(page.get_by_text('PG solo A',exact=True)).to_be_visible()
        if directory:
            page.screenshot(path=str(out/f'cam-giocatore-{width}.png'))
        page.get_by_role('button',name='Borsa',exact=True).click()
        expect(page.get_by_text('Razione della Borsa',exact=True)).to_be_visible()
        page.get_by_title('Aggiungi 1 unità',exact=True).click()
        expect(page.get_by_text('x3',exact=True)).to_be_visible()
        assert state['bagQuantity']==3
        page.get_by_role('button',name='Combattimenti',exact=True).click()
        expect(page.get_by_text('Nessun combattimento in corso.',exact=True)).to_be_visible()
        page.get_by_role('button',name='Apri scheda personale').click()
        if page.get_by_role('tab',name='Squadra',exact=True).count():page.get_by_role('tab',name='Squadra',exact=True).click()
        expect(page.get_by_text('Pokemon esclusivo A · — · Squadra · PS 3/4',exact=True)).to_be_visible()
        if page.get_by_role('tab',name='Note',exact=True).count():page.get_by_role('tab',name='Note',exact=True).click()
        expect(page.get_by_text('Note private A',exact=True)).to_be_visible()
        page.get_by_role('button',name='Attività Secondarie',exact=True).click()
        activity=page.get_by_role('region',name='Registro Attività Secondarie')
        expect(activity.get_by_text('6/8 UT disponibili',exact=True)).to_be_visible()
        expect(activity.get_by_role('button',name='Apri finestra attività')).to_have_count(0)
        expect(activity.get_by_text('Giorno narrativo 0',exact=True)).to_be_visible()
        activity.get_by_role('button',name='Storico attività',exact=True).click()
        expect(activity.get_by_text('Crafting / Cooking · #71',exact=True)).to_be_visible()
        expect(activity.get_by_text('PG storico A · Principale · 2 UT',exact=True)).to_be_visible()
        activity.get_by_role('button',name='Apri Crafting e Foraging').click()
        cf=activity.get_by_role('region',name='Crafting e Foraging giocatore')
        cf.get_by_label('Ricetta',exact=True).select_option('ART-001')
        cf.get_by_label('Postazione',exact=True).select_option('entity:81')
        cf.get_by_role('button',name='Calcola anteprima').click()
        expect(cf.get_by_text('5 dadi D6 · Difficoltà 2',exact=True)).to_be_visible()
        cf.get_by_role('button',name='Conferma attività').click()
        expect(cf.get_by_text('Ottenuto: 1 × Corda di Fuga',exact=True)).to_be_visible()
        page.get_by_role('button',name='Luoghi',exact=True).click()
        page.get_by_role('button',name='Apri distribuzione').click()
        panel=page.get_by_role('region',name='Distribuzione',exact=True)
        expect(panel.get_by_text('Razione fixture',exact=True)).to_be_visible()
        panel.get_by_role('combobox',name='Articolo',exact=True).select_option('91')
        panel.get_by_label('Quantità',exact=True).fill('2')
        panel.get_by_role('button',name='Invia richiesta').click()
        expect(panel.locator('aside.dist-notice').get_by_text('In attesa del Master',exact=True)).to_be_visible()
        panel.get_by_role('button',name='Controlla la stessa richiesta').click()
        expect(panel.get_by_text('Operazione completata',exact=True)).to_be_visible()
        assert state['distributionApplied']
        panel.get_by_role('button',name='Continua',exact=True).click()
        expect(panel.get_by_text('Razione fixture · 3',exact=True)).to_have_count(1)
        panel.get_by_role('button',name='Chiudi',exact=True).click()
        expect(panel).to_have_count(0)
        expect(page.get_by_role('button',name='+ Nuovo PG',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Cambia campagna').click()
        expect(page.get_by_text('Note private A',exact=True)).to_have_count(0)
        expect(page.get_by_text('Pokemon esclusivo A',exact=False)).to_have_count(0)
        expect(page.get_by_text('PG solo A',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Campagna B · Master').click()
        expect(page.get_by_text('PG solo B',exact=True)).to_be_visible()
        expect(page.get_by_text('PG solo A',exact=True)).to_have_count(0)
        expect(page.get_by_text('Giocatore B · Giocatore · active · PG solo B',exact=True)).to_be_visible()
        page.get_by_role('button',name='Combattimenti',exact=True).click()
        battle=page.get_by_role('region',name='Battle Organizer')
        battle.get_by_label('Nuovo incontro').fill('Incontro CAM fixture')
        battle.get_by_role('button',name='Crea',exact=True).click()
        expect(battle.get_by_text('Incontro CAM fixture',exact=True)).to_be_visible()
        expect(battle.get_by_role('button',name='Avvia combattimento')).to_be_disabled()
        state['battle']['status']='active'
        state['battleRevision']=1
        state['pendingMove']={'id':'fixture-move','key':'pokemon:1','trainerId':1,'kind':'move','label':'Azione CAM fixture',
            'targets':['pokemon:2'],'move':{'name':'Azione CAM fixture','category':'Fisico'},
            'roll':{'mode':'successes','pool':5,'difficulty':1,'successes':5,'automatic':0,'passed':True,'faces':[],'formula':''},
            'responsesByTarget':{'pokemon:2':{'kind':'noDefense','passed':False}}}
        battle.get_by_role('button',name='Azione CAM fixture',exact=True).click(timeout=15000)
        resolution=page.get_by_role('region',name='Risoluzione CAM')
        resolution.get_by_label('Successi effettivi').fill('1')
        resolution.get_by_role('button',name='Registra danno').click()
        expect(resolution.get_by_text('Danno registrato · 1 PS')).to_be_visible()
        resolution.get_by_role('button',name='Conferma esito').click()
        expect(resolution).to_have_count(0)
        page.get_by_role('button',name='Chiudi',exact=True).click()


        if directory:
            page.screenshot(path=str(out/f'cam-master-{width}.png'))
        page.get_by_role('button',name='Attività Secondarie',exact=True).click()
        activity=page.get_by_role('region',name='Registro Attività Secondarie')
        expect(activity.get_by_text('8/8 UT disponibili',exact=True)).to_be_visible()
        activity.get_by_role('button',name='Apri finestra attività').click()
        expect(activity.get_by_text('Finestra globale: aperta',exact=True)).to_be_visible()
        activity.get_by_label('Budget UT · PG UT B',exact=True).fill('6')
        activity.get_by_label('Abilita PG UT B',exact=True).check()
        activity.get_by_role('button',name='Salva budget · PG UT B').click()
        expect(activity.get_by_text('6/6 UT disponibili',exact=True)).to_be_visible()
        activity.get_by_role('button',name='Sessioni in corso',exact=True).click()
        expect(activity.get_by_text('Sospesa · Giorno 0',exact=True)).to_be_visible()
        expect(activity.get_by_text('Batteria esaurita',exact=True)).to_be_visible()
        expect(page.get_by_text('PG storico A',exact=False)).to_have_count(0)
        activity.get_by_role('button',name='Inviti',exact=True).click()
        expect(activity.get_by_text('PG sessione B → Aiutante B',exact=True)).to_be_visible()
        expect(activity.get_by_role('button',name='Accetta',exact=True)).to_have_count(0)
        activity.get_by_role('button',name='Configura Crafting e Foraging').click()
        cf=activity.get_by_role('region',name='Configurazione Crafting e Foraging')
        cf.get_by_text('Postazioni di lavorazione',exact=True).click()
        cf.get_by_label('Entità',exact=True).select_option('81')
        cf.get_by_label('Postazione abilitata',exact=True).check()
        cf.get_by_role('button',name='Salva postazione').click()
        expect(cf.get_by_role('button',name='Salva postazione')).to_be_enabled()
        assert state['asBudget']==6 and state['asEnabled']
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
        page.get_by_role('button',name='Apri gestione allenatori').click()
        expect(page.get_by_role('row').filter(has_text='TRNR-1')).to_be_visible()
        page.get_by_role('row').filter(has_text='TRNR-1').get_by_role('button',name='Apri',exact=True).click()
        if page.get_by_role('tab',name='Squadra',exact=True).count():page.get_by_role('tab',name='Squadra',exact=True).click()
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
        expect(page.get_by_text('PG UT B',exact=True)).to_have_count(0)
        expect(page.get_by_text('Aiutante B',exact=False)).to_have_count(0)
        expect(page.get_by_role('button',name='+ Nuovo PG',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Esci').click()
        state['session']=session([],True)
        page.get_by_role('button',name='Accedi con Google').click()
        page.get_by_role('button',name='Console Admin',exact=True).click()
        expect(page.get_by_text('Admin piattaforma',exact=True)).to_be_visible()
        expect(page.get_by_text('Nessuna campagna accessibile.',exact=False)).to_have_count(0)
        page.get_by_label('Nome della campagna').fill('Campagna nuova')
        page.get_by_role('button',name='Crea campagna vuota').click()
        assert state['createCount']==0
        page.get_by_role('button',name='Conferma creazione').click()
        expect(page.get_by_role('button',name='Campagna nuova · In attesa di Master')).to_be_visible()
        assert state['createCount']==1
        page.get_by_role('button',name='Torna alla campagna').click()
        expect(page.get_by_text('Admin piattaforma',exact=True)).to_have_count(0)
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

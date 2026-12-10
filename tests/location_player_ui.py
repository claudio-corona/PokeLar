"""R03 player controls and pending receipts with synthetic data."""
from pathlib import Path
import os,subprocess,tempfile
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
html='<meta charset="utf-8"><main id="root"></main><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/location_player_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get('R00_USE_PLAYWRIGHT_CHROMIUM')=='1' else '/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    for width in (1280,390):
        page=browser.new_page(viewport={'width':width,'height':900})
        scene={'ok':True,'version':'v0','current':{'locationId':1,'mapId':None,'x':None,'y':None,'positionRevision':5},'movementMode':'locked','location':{'id':1,'name':'Room fixture'},'map':None,'presences':[],'pois':[],'links':[{'id':7,'name':'Door fixture','accessState':'available','x':None,'y':None}],'squad':[{'pokemonId':11,'name':'Pokémon fixture','mode':'ball','positionRevision':3}],'requests':[],'loot':[{'id':9,'name':'Loot fixture','quantity':2,'poiId':None}]}
        writes=[]
        def handler(route):
            path=route.request.url.removeprefix('https://pokelar.test')
            if path=='/':route.fulfill(content_type='text/html',body=html)
            elif path=='/ui.js':route.fulfill(content_type='application/javascript',body=js.read_bytes())
            elif path=='/api/locations/me':route.fulfill(json=scene)
            elif path=='/api/locations/actions':
                b=route.request.post_data_json;writes.append(b);i=len(writes)
                scene['requests'].insert(0,{'id':i,'type':b['type'],'status':'pending'})
                scene['version']='v'+str(i)
                route.fulfill(json={'ok':True,'status':'pending','requestId':i})
            else:route.fulfill(status=404,body='')
        page.route('**/*',handler);page.goto('https://pokelar.test/')
        ui=page.get_by_role('region',name='Luoghi giocatore')
        expect(ui.get_by_role('heading',name='Luoghi · Room fixture')).to_be_visible()
        ui.get_by_role('button',name='Squadra',exact=True).click()
        expect(ui.get_by_role('button',name='Esci dalla Poké Ball!',exact=True)).to_be_disabled()
        ui.get_by_role('button',name='Accessi',exact=True).click()
        expect(ui.get_by_role('button',name='Attraversa',exact=True)).to_be_disabled()
        ui.get_by_role('button',name='Interazioni',exact=True).click()
        ui.get_by_role('button',name='Richiedi raccolta',exact=True).click()
        ui.get_by_role('button',name='Richieste',exact=True).click()
        expect(ui.get_by_text('Raccolta oggetto · In attesa del Master',exact=True)).to_be_visible()
        assert writes[0]['type']=='collect_loot' and writes[0]['lootId']==9 and writes[0]['expectedPositionRevision']==5
        scene['movementMode']='request';scene['version']='v-request'
        ui.get_by_role('button',name='Aggiorna',exact=True).click()
        expect(ui.get_by_text('Movimento su richiesta',exact=True)).to_be_visible()
        ui.get_by_role('button',name='Squadra',exact=True).click()
        ui.get_by_role('button',name='Esci dalla Poké Ball!',exact=True).click()
        assert writes[1]['command']=='release' and writes[1]['pokemonId']==11 and writes[1]['expectedPositionRevision']==3
        expect(ui.get_by_text('Pokémon fixture · In Poké Ball',exact=True)).to_be_visible()
        ui.get_by_role('button',name='Richieste',exact=True).click()
        expect(ui.get_by_text('Ordine Pokémon · In attesa del Master',exact=True)).to_be_visible()
        ui.get_by_role('button',name='Accessi',exact=True).click()
        ui.get_by_role('button',name='Attraversa',exact=True).click()
        ui.get_by_role('button',name='Richieste',exact=True).click()
        expect(ui.get_by_text('Accesso · In attesa del Master',exact=True)).to_be_visible()
        assert writes[2]['type']=='transfer' and writes[2]['linkId']==7
        assert len({w['requestKey'] for w in writes})==3
        page.close()
    browser.close()
    print('PASS R03 player UI locked commands, pending loot, no optimistic release, access and receipt keys')

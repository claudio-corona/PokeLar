"""R03 L4 synthetic Master live fixture. No real campaign."""
from pathlib import Path
import os,subprocess,tempfile
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
html='<meta charset="utf-8"><main id="root"></main><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/location_live_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get('R00_USE_PLAYWRIGHT_CHROMIUM')=='1' else '/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    for width in (1280,390):
        page=browser.new_page(viewport={'width':width,'height':900})
        scene={'revision':0,'mode':'locked','locations':[{'id':11,'name':'Room A'},{'id':12,'name':'Room B'}],'maps':[],'areas':[],'pois':[],'links':[],'positions':[],'visibility':[],'trainers':[{'id':21,'name':'PG A','trainer_type':'PG'},{'id':22,'name':'PG B','trainer_type':'PG'}],'pokemon':[]}
        writes=[]
        def handler(route):
            path=route.request.url.removeprefix('https://pokelar.test')
            if path=='/':route.fulfill(content_type='text/html',body=html)
            elif path=='/ui.js':route.fulfill(content_type='application/javascript',body=js.read_bytes())
            elif path=='/api/admin/location-live':
                if route.request.method=='GET':route.fulfill(json=scene);return
                b=route.request.post_data_json;writes.append(b);assert b['expectedRevision']==scene['revision']
                if b['type']=='place':
                    scene['positions']=[{'id':100+i,'trainer_id':i,'location_id':b['position']['locationId'],'map_id':None,'movement_mode_override':None} for i in b['ids']]
                elif b['type']=='movement':scene['mode']=b['mode']
                else:raise AssertionError(b)
                scene['revision']+=1
                route.fulfill(json={'ok':True,'revision':scene['revision']})
            elif path=='/api/admin/location-preview/21':
                route.fulfill(json={'ok':True,'current':{'locationId':11,'mapId':None,'x':None,'y':None,'positionRevision':0},'movementMode':scene['mode'],'location':{'id':11,'name':'Authorized label'},'map':None,'presences':[],'pois':[],'links':[],'squad':[],'requests':[]})
            else:route.fulfill(status=404,body='')
        page.route('**/*',handler);page.goto('https://pokelar.test/')
        ui=page.get_by_role('region',name='Sessione in corso Luoghi')
        ui.get_by_label('Luogo fisico osservato').select_option('11')
        ui.get_by_role('button',name='Seleziona party',exact=True).click()
        assert not writes
        ui.get_by_role('button',name='Conferma collocazione (2)',exact=True).click()
        expect(ui.get_by_label('Movimento PG A')).to_be_enabled()
        assert writes[0]['ids']==[21,22] and writes[0]['position']['locationId']==11
        ui.get_by_label('Luogo fisico osservato').select_option('12')
        assert len(writes)==1
        ui.get_by_role('button',name='Libero',exact=True).click()
        expect(ui.get_by_role('heading',name='Movimento party · Libero',exact=True)).to_be_visible()
        assert writes[1]['viewerId'] is None and writes[1]['mode']=='free'
        ui.get_by_role('button',name='Anteprima PG A',exact=True).click()
        expect(ui.get_by_role('region',name='Anteprima PG',exact=True).get_by_text('Authorized label · Libero',exact=True)).to_be_visible()
        expect(ui.get_by_role('button',name='Conferma collocazione (2)',exact=True)).not_to_be_visible()
        ui.get_by_role('button',name='Torna alla vista Master').click()
        expect(ui.get_by_label('Luogo fisico osservato')).to_have_value('12')
        ui.get_by_role('button',name='Richieste · 0',exact=True).click()
        expect(ui.get_by_text('Nessuna richiesta in sospeso.')).to_be_visible()
        assert len(writes)==2
        page.close()
    browser.close()
    print('PASS R03 L4 explicit placement, observation read-only, group policy and independent PG preview')

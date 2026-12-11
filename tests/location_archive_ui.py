"""R03 archive UI: synthetic requests, no live database or campaign."""
from pathlib import Path
import os,subprocess,tempfile,base64,json
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
html='<meta charset="utf-8"><main id="root"></main><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/location_archive_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get('R00_USE_PLAYWRIGHT_CHROMIUM')=='1' else '/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    for width in (1280,390):
        page=browser.new_page(viewport={'width':width,'height':900})
        snapshot={'ok':True,'revision':0,'location':[],'map':[],'area':[],'poi':[],'link':[]}
        writes=[]
        def fixture(route):
            path=route.request.url.removeprefix('https://pokelar.test')
            if path=='/':route.fulfill(content_type='text/html',body=html)
            elif path=='/ui.js':route.fulfill(content_type='application/javascript',body=js.read_bytes())
            elif path=='/api/admin/location-editor':
                if route.request.method=='GET':route.fulfill(json=snapshot);return
                b=route.request.post_data_json;writes.append(b)
                assert b['expectedRevision']==snapshot['revision']
                if b['operation']=='delete':
                    assert b['kind']=='area' and b['id']==301 and 'fields' not in b
                    snapshot['area']=[a for a in snapshot['area'] if a['id']!=b['id']]
                    snapshot['revision']+=1
                    route.fulfill(json={'ok':True,'id':b['id'],'revision':snapshot['revision']})
                    return
                assert b['operation']=='create'
                key=100+len(writes)
                fields=b['fields']
                if b['kind']=='location':
                    snapshot['location'].append({'id':key,'name':fields['name'],'parent_id':fields['parentId'],'is_published':fields['isPublished'],'is_secret':fields['isSecret']})
                elif b['kind']=='poi':
                    snapshot['poi'].append({'id':key,'name':fields['name'],'location_id':fields['locationId'],'map_id':None,'default_visible':fields['defaultVisible']})
                else:raise AssertionError(b)
                snapshot['revision']+=1
                route.fulfill(json={'ok':True,'id':key,'revision':snapshot['revision']})
            elif path=='/api/media/asset/201':
                route.fulfill(content_type='image/png',body=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRhcAAAAASUVORK5CYII='))
            else:route.fulfill(status=404,body='')
        page.route('**/*',fixture);page.goto('https://pokelar.test/')
        ui=page.get_by_role('region',name='Luoghi Master')
        ui.get_by_role('button',name='Nuovo luogo',exact=True).click()
        ui.get_by_label('Nome',exact=True).fill('Campo fixture')
        expect(ui.get_by_role('checkbox',name='Pubblicato')).not_to_be_checked()
        expect(ui.get_by_role('checkbox',name='Segreto')).to_be_checked()
        assert not writes
        ui.get_by_role('button',name='Salva scheda').click()
        expect(ui.get_by_role('heading',name='Campo fixture',exact=True)).to_be_visible()
        assert len(writes)==1 and writes[0]['fields']['parentId'] is None
        ui.get_by_role('button',name='Nuovo luogo',exact=True).click()
        ui.get_by_label('Nome',exact=True).fill('Sala fixture')
        expect(ui.get_by_label('Luogo genitore')).to_have_value('101')
        ui.get_by_role('button',name='Salva scheda').click()
        expect(ui.get_by_role('heading',name='Sala fixture',exact=True)).to_be_visible()
        assert len(writes)==2 and writes[1]['fields']['parentId']==101
        ui.get_by_role('button',name='Nuovo POI',exact=True).click()
        ui.get_by_label('Nome',exact=True).fill('Terminale fixture')
        ui.get_by_role('button',name='Salva scheda').click()
        expect(ui.get_by_text('Terminale fixture',exact=True)).to_be_visible()
        assert len(writes)==3 and writes[2]['kind']=='poi' and writes[2]['fields']['locationId']==102
        snapshot['map']=[{'id':201,'name':'Planimetria fixture','location_id':102,'asset_id':201,'width_px':600,'height_px':400}]
        snapshot['area']=[{'id':301,'location_id':102,'map_id':201,'polygon_json':json.dumps([{'x':.1,'y':.1},{'x':.5,'y':.1},{'x':.4,'y':.5}]),'default_visible':False}]
        ui.get_by_role('button',name='Aggiorna luoghi',exact=True).click()
        ui.get_by_role('button',name='Planimetria fixture',exact=True).click()
        delete=ui.get_by_role('button',name='Elimina poligono Sala fixture · 301',exact=True)
        expect(delete).to_be_visible()
        page.once('dialog',lambda dialog:dialog.dismiss())
        delete.click()
        assert len(writes)==3
        expect(delete).to_be_visible()
        page.once('dialog',lambda dialog:dialog.accept())
        delete.click()
        expect(delete).to_have_count(0)
        expect(ui.get_by_text('Nessun poligono su questa mappa.',exact=True)).to_be_visible()
        assert len(writes)==4 and writes[-1]['kind']=='area' and writes[-1]['operation']=='delete'
        assert len(snapshot['location'])==2 and len(snapshot['poi'])==1 and len(snapshot['map'])==1
        page.get_by_role('button',name='Alterna sola lettura').click()
        expect(ui.get_by_role('button',name='Nuovo luogo',exact=True)).to_have_count(0)
        ui.get_by_role('button',name='Campo fixture · Bozza',exact=True).click()
        expect(ui.get_by_role('heading',name='Campo fixture',exact=True)).to_be_visible()
        expect(ui.get_by_role('button',name='Nuovo POI',exact=True)).to_have_count(0)
        expect(ui.get_by_role('button',name='Elimina',exact=True)).to_have_count(0)
        assert len(writes)==4
        page.close()
    browser.close()
    print('PASS R03 archive UI: private drafts, hierarchy, independent POI, explicit saves and read-only')

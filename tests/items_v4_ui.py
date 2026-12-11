import json,tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/items_v4_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    page=browser.new_page();received=[]
    def route(r):
        url=r.request.url
        if url=='https://pokelar.test/':r.fulfill(content_type='text/html',body='<main id="root"></main><script src="/ui.js"></script>')
        elif url.endswith('/ui.js'):r.fulfill(content_type='application/javascript',body=js.read_bytes())
        elif url.endswith('/api/admin/campaign'):
            r.fulfill(content_type='application/json',body=json.dumps({'campaign':{'campaign_hour':0,'campaign_time_revision':1},'effects':[] if received else [{'id':1,'item_name':'Gassosa','target_name':'Test','state':'pending','activate_hour':1,'expire_hour':None,'effect_json':json.dumps({'type':'restHealing'})}]}))
        elif url.endswith('/api/admin/campaign/rest/1'):
            received.append(r.request.method);r.fulfill(content_type='application/json',body='{"ok":true}')
        else:r.abort()
    page.route('**/*',route);page.goto('https://pokelar.test/')
    page.get_by_label('Effetto mentre tenuto').select_option('chanceDiceBonus');page.get_by_role('button',name='Aggiungi effetto tenuto',exact=True).click()
    expect(page.locator('#held')).to_contain_text('"kind":"chanceDiceBonus"')
    expect(page.get_by_label('Quantità',exact=True)).to_have_count(2)
    page.get_by_label('Richiede un’ora di riposo confermata dal Master').check()
    expect(page.locator('#active')).to_contain_text('"requiresRest":true');expect(page.locator('#active')).to_contain_text('"normalDamageOnly":true')
    page.get_by_role('button',name='Conferma almeno un’ora di riposo e ferite normali').click()
    expect(page.get_by_role('button',name='Conferma almeno un’ora di riposo e ferite normali')).to_have_count(0)
    assert received==['PUT']
    browser.close();print('V4 UI: passive editor, rest guards and Master rest confirmation OK')

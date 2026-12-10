"""R02.5: player progression preserves allocation contract in both contexts."""
from pathlib import Path
import os,subprocess,tempfile
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
html='<meta charset="utf-8"><main id="root"></main><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/player_progression_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get('R00_USE_PLAYWRIGHT_CHROMIUM')=='1' else '/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    for width in (1280,390):
        page=browser.new_page(viewport={'width':width,'height':900})
        writes=[]
        data={'rank':{'name':'Starter','skillCap':2,'targets':1,'rankCost':None,'retrainCost':5},'promotion':None,'pending':{'attributes':1,'social':1,'skills':1},'limits':{'str':2,'dex':3,'vit':3,'ins':3,'spe':3},'allocated':{},'baseBreakdown':{},'values':{'attributes':{'str':1,'dex':2,'vit':1,'ins':2},'social':{'tough':1},'skills':{'brawl':1}},'derived':{'moveLimit':4},'points':5,'happiness':0,'loyalty':3,'knownMoves':[],'evolutions':[]}
        def handler(route):
            path=route.request.url.removeprefix('https://pokelar.test')
            if path=='/':route.fulfill(content_type='text/html',body=html)
            elif path=='/ui.js':route.fulfill(content_type='application/javascript',body=js.read_bytes())
            elif path in ('/api/progression/me','/api/progression/pokemon/11'):
                if route.request.method=='POST':
                    writes.append((path,route.request.post_data_json))
                    route.fulfill(json={'ok':True})
                else:route.fulfill(json={'ok':True,'progression':data})
            else:route.fulfill(status=404,json={'ok':False})
        page.route('**/*',handler)
        page.goto('https://pokelar.test/')
        expect(page.get_by_role('heading',name='Progressione Allenatore',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='Conoscenze',exact=True)).to_be_visible()
        expect(page.get_by_role('spinbutton',name='Punti per Medicina',exact=True)).to_be_visible()
        expect(page.get_by_role('spinbutton',name='Punti per Empatia',exact=True)).to_be_visible()
        page.get_by_role('button',name='Aumenta Punti per Forza',exact=True).click()
        expect(page.get_by_role('button',name='Aumenta Punti per Forza',exact=True)).to_be_disabled()
        page.get_by_role('button',name='Aumenta Punti per Medicina',exact=True).click()
        page.get_by_role('button',name='Assegna punti',exact=True).click()
        expect(page.get_by_role('status').filter(has_text='Modifica salvata.')).to_be_visible()
        assert len(writes)==1 and writes[0][0]=='/api/progression/me'
        assert writes[0][1]['allocation']=={'attributes':{'str':1},'social':{},'skills':{'medicine':1}}
        assert writes[0][1]['action']=='allocate' and writes[0][1]['requestId']
        page.get_by_role('button',name='Cambia soggetto fixture').click()
        expect(page.get_by_role('heading',name='Progressione Pokémon',exact=True)).to_be_visible()
        expect(page.get_by_text('Felicità 0/5',exact=False)).to_be_visible()
        expect(page.get_by_role('spinbutton',name='Punti per Medicina',exact=True)).to_have_count(0)
        expect(page.get_by_role('spinbutton',name='Punti per Empatia',exact=True)).to_have_count(0)
        expect(page.get_by_role('heading',name='Conoscenze',exact=True)).to_have_count(0)
        expect(page.get_by_role('button',name='Registra TP',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Aumenta Punti per Rissa',exact=True).click()
        page.get_by_role('button',name='Assegna punti',exact=True).click()
        expect(page.get_by_role('status').filter(has_text='Modifica salvata.')).to_be_visible()
        assert len(writes)==2 and writes[1][0]=='/api/progression/pokemon/11'
        assert writes[1][1]['allocation']=={'attributes':{},'social':{},'skills':{'brawl':1}}
        page.get_by_role('button',name='Cambia ruolo fixture').click()
        expect(page.get_by_role('button',name='Registra TP',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='Conoscenze',exact=True)).to_have_count(0)
        assert len(writes)==2
        page.close()
    browser.close()
    print('PASS R02.5 player allocation payload, categories, budget and Master controls')

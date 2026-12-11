"""R03 MAP module UI: read-only current plan, historical selection and revoke."""
from pathlib import Path
import base64,os,subprocess,tempfile
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==')
# Layout-only fixture CSS (real viewport code and control behavior).
html='<meta charset="utf-8"><style>[aria-label="Planimetria"]{position:relative;width:100%;height:400px;overflow:hidden} button{margin:4px}</style><main id="root"></main><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/location_map_module_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get('R00_USE_PLAYWRIGHT_CHROMIUM')=='1' else '/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    for width in (1280,390):
        page=browser.new_page(viewport={'width':width,'height':900})
        state={'equipped':True}
        maps=[{'id':1,'name':'Current fixture','width':64,'height':32,'current':True},{'id':2,'name':'Previous fixture','width':64,'height':32,'current':False}]
        calls=[]
        def handler(route):
            path=route.request.url.removeprefix('https://pokelar.test')
            if path=='/':route.fulfill(content_type='text/html',body=html)
            elif path=='/ui.js':route.fulfill(content_type='application/javascript',body=js.read_bytes())
            elif path.startswith('/api/'):
                calls.append((route.request.method,path))
                assert route.request.method=='GET'
                if path=='/api/locations/map-history':route.fulfill(json={'equipped':state['equipped'],'maps':maps if state['equipped'] else []})
                elif path in ('/api/locations/map-history/1','/api/locations/map-history/2'):
                    mid=int(path.rsplit('/',1)[1]);route.fulfill(json={'map':{**maps[mid-1],'imageUrl':path+'/image/fixture'}})
                elif path.endswith('/image/fixture'):route.fulfill(content_type='image/png',body=png)
                else:raise AssertionError(path)
            else:route.fulfill(status=404,body='')
        page.route('https://pokelar.test/**',handler);page.goto('https://pokelar.test/')
        ui=page.get_by_role('region',name='MAP planimetrie',exact=True)
        expect(ui.get_by_role('button',name='Corrente · Current fixture')).to_have_attribute('aria-pressed','true')
        img=ui.get_by_role('img',name='Planimetria autorizzata')
        expect(img).to_be_visible()
        expect(ui.get_by_label('Planimetria',exact=True).get_by_role('button')).to_have_count(0)
        ui.get_by_label('Planimetria',exact=True).click(position={'x':40,'y':40})
        assert all(m=='GET' for m,p in calls)
        ui.get_by_role('button',name='Previous fixture',exact=True).click()
        expect(ui.get_by_role('button',name='Previous fixture',exact=True)).to_have_attribute('aria-pressed','true')
        expect(img).to_be_visible()
        assert ('GET','/api/locations/map-history/2/image/fixture') in calls
        state['equipped']=False
        expect(img).to_have_count(0,timeout=10000)
        expect(ui.get_by_role('button',name='Previous fixture',exact=True)).to_have_count(0)
        expect(ui.get_by_role('alert')).to_contain_text('MAP non equipaggiato')
        page.close()
    browser.close()
    print('PASS R03 MAP read-only current, historical selection, no markers or writes, revocation desktop/mobile')

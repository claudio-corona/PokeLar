"""R02.6: startup animation is cosmetic, skip/reduced motion and session persistence."""
import os,subprocess,tempfile
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
html='<meta charset="utf-8"><link rel="stylesheet" href="/ui.css"><main id="root"></main><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js';css=Path(tmp)/'ui.css'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/silph_startup_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get('R00_USE_PLAYWRIGHT_CHROMIUM')=='1' else '/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    def handler(route):
        path=route.request.url.removeprefix('https://pokelar.test')
        if path=='/':route.fulfill(content_type='text/html',body=html)
        elif path=='/ui.js':route.fulfill(content_type='application/javascript',body=js.read_bytes())
        elif path=='/ui.css':route.fulfill(content_type='text/css',body=css.read_bytes())
        elif path in ('/Silph-Bianco.PNG','/Silph-Bianco.png'):route.fulfill(content_type='image/png',body=(root/'public/Silph-Bianco.PNG').read_bytes())
        else:route.fulfill(status=404,body='')
    for width in (1280,390):
        page=browser.new_page(viewport={'width':width,'height':900})
        page.route('**/*',handler);page.goto('https://pokelar.test/')
        intro=page.locator('[data-silph-intro]')
        expect(intro).to_be_visible()
        assert page.locator('.silph-startup-symbol').evaluate("(el)=>getComputedStyle(el).animationName")=='silph-intro-symbol'
        expect(intro.locator('img')).to_have_attribute('src','/Silph-Bianco.PNG')
        expect(page.get_by_role('button',name='Salta introduzione')).to_be_visible()
        page.get_by_role('button',name='Salta introduzione').click()
        expect(intro).to_have_count(0)
        page.reload();expect(intro).to_have_count(0)
        page.get_by_role('button',name='Accesso fixture 0').click()
        expect(page.get_by_role('button',name='Accesso fixture 1')).to_be_visible()
        page.evaluate("sessionStorage.clear()");page.reload();expect(intro).to_be_visible()
        page.get_by_role('button',name='Accesso fixture 0').click()
        expect(intro).to_have_count(0)
        expect(page.get_by_role('button',name='Accesso fixture 1')).to_be_visible()
        page.evaluate("sessionStorage.clear()");page.reload();expect(intro).to_be_visible()
        expect(intro).to_have_count(0,timeout=6000)
        page.evaluate("sessionStorage.clear()");page.emulate_media(reduced_motion='reduce');page.reload()
        expect(page.get_by_role('button',name='Accesso fixture 0')).to_be_visible()
        expect(intro).to_have_count(0)
        page.close()
    browser.close()
    print('PASS R02.6 intro skip, session persistence, auto completion, nonblocking action and reduced motion')

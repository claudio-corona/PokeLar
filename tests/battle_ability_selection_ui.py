import tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/battle_ability_selection_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(js)],check=True)
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    page=browser.new_page()
    def route(r):
        if r.request.url=='https://pokelar.test/':r.fulfill(content_type='text/html',body='<main id="root"></main><script src="/ui.js"></script>')
        elif r.request.url.endswith('/ui.js'):r.fulfill(content_type='application/javascript',body=js.read_bytes())
        else:r.abort()
    page.route('**/*',route);page.goto('https://pokelar.test/')
    expect(page.get_by_role('button',name='Conferma abilità · Alpha')).to_be_disabled()
    expect(page.get_by_label('Abilità per PG altrui')).to_have_count(0)
    expect(page.get_by_label('Abilità per Senza dati')).to_be_disabled()
    page.get_by_label('Abilità per Alpha').select_option('101');page.get_by_role('button',name='Conferma abilità · Alpha').click()
    expect(page.locator('output')).to_contain_text('"action":"select_ability"');expect(page.locator('output')).to_contain_text('"abilityId":101')
    expect(page.get_by_label('Abilità per Alpha')).to_have_count(0)
    expect(page.get_by_text('Alpha · Levitazione · scelta bloccata')).to_be_visible()
    page.get_by_role('button',name='Preparazione',exact=True).click();page.get_by_label('Abilità per Alpha').select_option('102')
    expect(page.get_by_role('button',name='Conferma abilità · Alpha')).to_be_enabled()
    browser.close();print('Ability selection UI: guided choice, ownership, missing data, active lock and draft changes OK')

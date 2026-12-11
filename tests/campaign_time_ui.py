import json,tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    bundle=Path(tmp)/"ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"),str(root/"tests/campaign_time_ui.tsx"),"--bundle","--jsx=automatic","--format=iife","--define:import.meta.env={}","--outfile="+str(bundle)],check=True)
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--no-sandbox","--disable-background-networking"])
    page=browser.new_page()
    clock={"campaign_hour":56,"campaign_time_revision":1}
    calls=[]
    def route(r):
        if r.request.url=="https://pokelar.test/":
            r.fulfill(content_type="text/html",body='<main id="root"></main><script src="/ui.js"></script>')
        elif r.request.url.endswith("/ui.js"):
            r.fulfill(content_type="application/javascript",body=bundle.read_bytes())
        elif "/api/admin/campaign" in r.request.url:
            if r.request.method=="PUT":
                body=r.request.post_data_json
                assert body["expectedRevision"]==clock["campaign_time_revision"]
                calls.append(r.request.url)
                if r.request.url.endswith("/time"):
                    clock["campaign_hour"]=body["day"]*24+body["phase"]*8
                clock["campaign_time_revision"]+=1
                r.fulfill(content_type="application/json",body='{"ok":true}')
            else:r.fulfill(content_type="application/json",body=json.dumps({"campaign":clock,"effects":[]}))
        else:r.abort()
    page.route("**/*",route)
    page.goto("https://pokelar.test/")
    expect(page.get_by_text("Giorno 2 · Pomeriggio · ora 8",exact=True)).to_be_visible()
    page.get_by_role("button",name="Avanza 8 ore").click()
    expect(page.get_by_text("Giorno 2 · Sera · ora 16",exact=True)).to_be_visible()
    page.get_by_role("button",name="Pasto collettivo · PG e Pokémon (8 ore di protezione)").click()
    expect(page.get_by_role("button",name="Pasto collettivo · PG e Pokémon (8 ore di protezione)")).to_be_enabled()
    assert calls[-1].endswith("/feed")
    expect(page.locator("output")).to_contain_text('"durationHours":24')
    page.get_by_label("Attributo",exact=True).select_option("cute")
    page.get_by_label("Ritardo (ore)").fill("8")
    page.get_by_role("button",name="Aggiungi effetto").click()
    page.get_by_label("Effetto 2").select_option("satiety")
    expect(page.locator("output")).to_contain_text('"stat":"cute"')
    expect(page.locator("output")).to_contain_text('"delayHours":8')
    expect(page.locator("output")).to_contain_text('"type":"satiety"')
    expect(page.get_by_text("67% · Appetito",exact=True)).to_be_visible()
    expect(page.get_by_text("Forza +1",exact=False)).to_contain_text("Giratina")
    browser.close()
    print("Editor unico, tratti sociali, durata/ritardo, orologio, pulsante collettivo e scheda OK")

"""Synthetic entity presentation: shared SVG, unchanged payload, terminal ACL and responsive evidence."""
from pathlib import Path
import os,json,subprocess,tempfile
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
css=next((root/"dist/assets").glob("*.css"))
html='<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/"ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"),str(root/"tests/silph_entity_ui.tsx"),"--bundle","--jsx=automatic","--format=iife","--define:import.meta.env={}","--outfile="+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get("R00_USE_PLAYWRIGHT_CHROMIUM")=="1" else "/usr/bin/chromium",args=["--no-sandbox","--disable-background-networking"])
    for width in (1280,390):
        page=browser.new_page(viewport={"width":width,"height":900})
        granted={"value":True}
        writes=[]
        def fixture(route):
            path=route.request.url.removeprefix("https://pokelar.test")
            if path=="/":route.fulfill(content_type="text/html",body=html)
            elif path=="/fixture.css":route.fulfill(content_type="text/css",body=css.read_bytes())
            elif path=="/ui.js":route.fulfill(content_type="application/javascript",body=js.read_bytes())
            elif path=="/api/entities/1/terminal":
                if route.request.method=="GET":
                    route.fulfill(json={"theme":"scientific","mode":"pin","prompt":"Fixture","palette":[],"granted":granted["value"],"documents":[{"id":11,"title":"File fixture","readable":True,"acquirable":False,"replay":False},{"id":12,"title":"Protetto fixture","readable":False,"acquirable":False,"replay":False}] if granted["value"] else [],"items":[],"actions":[]})
                else:
                    writes.append(route.request.post_data_json)
                    assert writes[-1]["documentId"]==11
                    route.fulfill(json={"id":11,"title":"File fixture","text":"Contenuto sintetico","reveal":"permanent","expiresAt":None,"serverNow":0,"filePath":None})
            else:route.fulfill(status=404,body="")
        page.route("**/*",fixture);page.goto("https://pokelar.test/")
        machine=page.get_by_role("region",name="Macchina giocatore")
        expect(machine.get_by_role("meter",name="Stabilità")).to_have_attribute("aria-valuenow","35")
        machine.get_by_role("slider",name="Regolatore").fill("50")
        expect(machine.get_by_text("50% · In banda",exact=True)).to_be_visible()
        expect(machine.get_by_role("button",name="source · 1,1 · 0° · fisso")).to_be_disabled()
        machine.get_by_role("button",name="conductor · 1,2 · 0°").click()
        expect(machine.get_by_role("button",name="conductor · 1,2 · 90°")).to_be_visible()
        assert machine.locator("svg line").count()>0
        machine.get_by_role("button",name="Invia controllo al Master").click()
        assert json.loads(machine.locator("output[aria-label='Payload macchina']").inner_text())=={"machineValues":{"k":50},"circuitOverrides":{"0,1":{"rotation":90}}}
        page.get_by_label("Blocca macchina").check()
        expect(machine.get_by_role("button",name="conductor · 1,2 · 90°")).to_be_disabled()
        expect(machine.get_by_role("button",name="Invia controllo al Master")).to_be_disabled()
        if os.environ.get("SILPH_SCREENSHOTS"):
            out=Path(os.environ["SILPH_SCREENSHOTS"]);out.mkdir(parents=True,exist_ok=True)
            machine.screenshot(path=str(out/f"machine-{width}.png"))
        page.get_by_role("button",name="Consulta",exact=True).click()
        doc=page.get_by_role("dialog",name="File fixture")
        expect(doc.get_by_text("Contenuto sintetico")).to_be_visible()
        if os.environ.get("SILPH_SCREENSHOTS"):doc.screenshot(path=str(out/f"terminal-{width}.png"))
        granted["value"]=False
        expect(doc).not_to_be_visible(timeout=6000)
        expect(page.get_by_text("Contenuto sintetico")).to_have_count(0)
        assert len(writes)==1
        page.close()
    browser.close()
    print("PASS SILPH entity SVG, exact machine payload, lock, terminal revocation, desktop/mobile")

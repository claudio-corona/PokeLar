"""Synthetic entity presentation: shared SVG, unchanged payload, terminal ACL and responsive evidence."""
from pathlib import Path
import os,json,subprocess,tempfile
from playwright.sync_api import expect,sync_playwright
root=Path(__file__).resolve().parents[1]
css=next((root/"dist/assets").glob("index-*.css"))
html='<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/"ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"),str(root/"tests/silph_entity_ui.tsx"),"--bundle","--jsx=automatic","--format=iife","--define:import.meta.env={}","--outfile="+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get("R00_USE_PLAYWRIGHT_CHROMIUM")=="1" else "/usr/bin/chromium",args=["--no-sandbox","--disable-background-networking"])
    for width in (1280,390):
        page=browser.new_page(viewport={"width":width,"height":900})
        granted={"value":True}
        hosted={"value":False}
        porygon_writes=[]
        writes=[]
        def fixture(route):
            path=route.request.url.removeprefix("https://pokelar.test")
            if path=="/":route.fulfill(content_type="text/html",body=html)
            elif path=="/fixture.css":route.fulfill(content_type="text/css",body=css.read_bytes()+b"\n"+js.with_suffix(".css").read_bytes())
            elif path=="/ui.js":route.fulfill(content_type="application/javascript",body=js.read_bytes())
            elif path=="/api/entities/1/terminal":
                if route.request.method=="GET":
                    route.fulfill(json={"theme":"scientific","mode":"pin","prompt":"Fixture","palette":[],"granted":granted["value"],"documents":[{"id":11,"title":"File fixture","readable":True,"acquirable":False,"replay":False},{"id":12,"title":"Protetto fixture","readable":False,"acquirable":False,"replay":False}] if granted["value"] else [],"items":[],"actions":[{"type":"PORYGON","mode":"simple","quantity":0}] if hosted["value"] else []})
                else:
                    writes.append(route.request.post_data_json)
                    assert writes[-1]["documentId"]==11
                    route.fulfill(json={"id":11,"title":"File fixture","text":"Contenuto sintetico","reveal":"permanent","expiresAt":None,"serverNow":0,"filePath":None})
            elif path=="/api/entities/operations":
                porygon_writes.append(route.request.post_data_json)
                route.fulfill(json={"ok":True})
            else:route.fulfill(status=404,body="")
        page.route("**/*",fixture);page.goto("https://pokelar.test/")
        machine=page.get_by_role("region",name="Macchina giocatore")
        machine.get_by_role("button",name="Apri macchinario").click()
        dialog=page.get_by_role("dialog",name="Macchinario")
        avvio=dialog.get_by_role("button",name="Avvio",exact=False)
        expect(avvio).to_be_disabled()
        dialog.get_by_role("slider",name="Regolatore").fill("50")
        expect(avvio).to_be_disabled()
        expect(dialog.get_by_role("button",name="Generatore · 1,1",exact=False)).to_be_disabled()
        dialog.get_by_role("button",name="Conduttore · 1,2",exact=False).click()
        expect(avvio).to_be_disabled()
        dialog.get_by_role("button",name="Leva",exact=False).click()
        expect(avvio).to_be_enabled()
        avvio.click()
        expect(machine.locator("output[aria-label='Payload macchina']")).not_to_have_text("null")
        assert json.loads(machine.locator("output[aria-label='Payload macchina']").inner_text())=={"machineValues":{"k":50,"lever":True,"start":True},"circuitOverrides":{"0,1":{"rotation":90}}}
        expect(dialog.get_by_role("button",name="Invia controllo al Master")).to_have_count(0)
        page.get_by_label("Blocca macchina").evaluate("(el) => el.click()")
        expect(avvio).to_be_disabled()
        if os.environ.get("SILPH_SCREENSHOTS"):
            out=Path(os.environ["SILPH_SCREENSHOTS"]);out.mkdir(parents=True,exist_ok=True)
            dialog.screenshot(path=str(out/f"machine-{width}.png"))
        dialog.get_by_role("button",name="Chiudi",exact=True).click()
        page.get_by_role("button",name="Apri terminale fixture").click()
        page.get_by_role("button",name="Consulta",exact=True).click()
        doc=page.get_by_role("dialog",name="File fixture")
        expect(doc.get_by_text("Contenuto sintetico")).to_be_visible()
        if os.environ.get("SILPH_SCREENSHOTS"):doc.screenshot(path=str(out/f"terminal-{width}.png"))
        granted["value"]=False
        expect(doc).not_to_be_visible(timeout=6000)
        expect(page.get_by_text("Contenuto sintetico")).to_have_count(0)
        assert len(writes)==1
        expect(page.get_by_role("button",name="Porygon",exact=False)).to_have_count(0)
        hosted["value"]=True
        protocol=page.get_by_role("group",name="Protocollo di accesso")
        porygon=protocol.get_by_role("button",name="Porygon",exact=False)
        expect(porygon).to_be_enabled(timeout=6000)
        porygon.click()
        expect(page.get_by_label("Credenziale terminale")).to_have_count(0)
        access=page.get_by_role("button",name="Accedi con Porygon",exact=True)
        expect(access).to_be_enabled()
        if os.environ.get("SILPH_SCREENSHOTS"):page.get_by_role("dialog").screenshot(path=str(out/f"terminal-porygon-{width}.png"))
        access.click()
        expect(page.get_by_text("Richiesta inviata alla regia Master.")).to_be_visible()
        assert len(porygon_writes)==1
        assert {k:v for k,v in porygon_writes[0].items() if k!="requestKey"}=={"action":"start","entityId":1,"type":"PORYGON","terminalPurpose":"unlock"}
        hosted["value"]=False
        expect(access).to_be_disabled(timeout=6000)
        page.close()
    browser.close()
    print("PASS SILPH entity SVG, exact machine payload, lock, terminal revocation, desktop/mobile")

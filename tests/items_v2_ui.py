import json,tempfile,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/"ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"),str(root/"tests/items_v2_ui.tsx"),"--bundle","--jsx=automatic","--format=iife","--define:import.meta.env={}","--outfile="+str(js)],check=True)
    browser=pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--no-sandbox","--disable-background-networking"])
    page=browser.new_page()
    received=[]
    def route(r):
        if r.request.url=="https://pokelar.test/":
            r.fulfill(content_type="text/html",body='<main id="root"></main><script src="/ui.js"></script>')
        elif r.request.url.endswith("/ui.js"):
            r.fulfill(content_type="application/javascript",body=js.read_bytes())
        elif r.request.url.endswith("/api/items/use"):
            received.append(r.request.post_data_json)
            r.fulfill(content_type="application/json",body=json.dumps({"changes":["Bonus sostituito"],"items":[]}))
        else:r.abort()
    page.route("**/*",route)
    page.goto("https://pokelar.test/")
    expect(page.get_by_label("Attributo",exact=True)).to_have_value("defense")
    expect(page.get_by_label("Rispetta il limite dell’attributo")).to_be_checked()
    expect(page.get_by_label("Durata (ore)")).to_have_value("720")
    page.get_by_label("Attributo",exact=True).select_option("willMax")
    expect(page.locator("output")).to_contain_text('"stat":"willMax"')
    page.get_by_label("Caramella Rara · scelta al consumo").check()
    page.get_by_role("button",name="Usa Caramella Rara").click()
    dialog=page.get_by_role("dialog")
    confirm=dialog.get_by_role("button",name="Conferma utilizzo")
    dialog.get_by_role("radio",name="Pokemon",exact=True).check()
    expect(confirm).to_be_disabled()
    dialog.get_by_label("Bonus della Caramella Rara",exact=True).select_option("spe")
    confirm.click()
    expect(page.get_by_text("Salvato",exact=True)).to_be_visible()
    assert len(received)==1 and received[0]["rareStat"]=="spe" and received[0]["pokemonId"]==11
    browser.close()
    print("Editor vitamine: parametri, limite, durata e scelta Caramella Rara OK")

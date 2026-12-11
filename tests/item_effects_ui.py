"""Runs the actual React controls in Chromium with a synthetic HTTP response."""
import json
from pathlib import Path
import tempfile
import subprocess
from playwright.sync_api import sync_playwright, expect

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
    bundle = Path(tmp)/"ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"),str(root/"tests/item_effects_ui.tsx"),
                    "--bundle","--jsx=automatic","--format=iife","--define:import.meta.env={}","--outfile="+str(bundle)],check=True)
    browser = pw.chromium.launch(executable_path="/usr/bin/chromium", args=["--no-sandbox","--disable-background-networking"])
    page = browser.new_page()
    received = []
    def fixture(route):
        path = route.request.url
        if path == "https://pokelar.test/":
            route.fulfill(content_type="text/html", body='<main id="root"></main><script src="/ui.js"></script>')
        elif path == "https://pokelar.test/ui.js":
            route.fulfill(content_type="application/javascript",body=bundle.read_bytes())
        elif path == "https://pokelar.test/api/items/use":
            received.append(route.request.post_data_json)
            route.fulfill(content_type="application/json",body=json.dumps({"changes":["HP: 1 → 3"],"items":[{"quantity":1}]}))
        else:
            route.abort()
    page.route("**/*", fixture)
    page.goto("https://pokelar.test/")
    add = page.get_by_role("button",name="Aggiungi effetto")
    expect(page.get_by_role("button",name="Usa Bevanda di prova")).to_have_count(0)
    add.click()
    page.get_by_label('Effetto 1').select_option('healing')
    page.get_by_label("Bersaglio",exact=True).select_option("pokemon")
    add.click()
    page.get_by_label("Effetto 2").select_option("cure")
    page.get_by_label("Condizione").select_option("burn")
    use = page.get_by_role("button",name="Usa Bevanda di prova")
    use.click()
    dialog = page.get_by_role("dialog")
    expect(dialog.get_by_role("button",name="Conferma utilizzo")).to_be_disabled()
    dialog.get_by_role("radio",name="Alpha").check()
    use = dialog.get_by_role("button",name="Conferma utilizzo")
    use.evaluate("(b) => {b.click(); b.click();}")
    expect(page.locator("output")).to_contain_text("HP: 1 → 3")
    assert len(received) == 1 and received[0]["pokemonId"] == 11 and received[0]["requestId"]
    page.get_by_role("button",name="Rimuovi",exact=True).last.click()
    page.get_by_role("button",name="Rimuovi",exact=True).click()
    expect(page.get_by_role("button",name="Usa Bevanda di prova")).to_have_count(0)
    for action in ("Mangia","Bevi","Usa"):
        button = page.get_by_role("button",name=action+" "+action+" test",exact=True)
        button.click()
        dialog = page.get_by_role("dialog")
        confirm = dialog.get_by_role("button",name="Conferma consumo" if action=="Mangia" else "Conferma bevanda" if action=="Bevi" else "Conferma utilizzo")
        expect(confirm).to_be_disabled()
        dialog.get_by_role("radio",name="Me stesso" if action in ("Mangia","Bevi") else "Alpha",exact=False).check()
        confirm.click()
        expect(page.locator("output")).to_contain_text(action+" 1 HP")
    assert len(received) == 4
    assert received[1]["pokemonId"] is None and received[2]["pokemonId"] is None
    browser.close()
    print("Chromium: configurazione multipla, bersaglio, doppio clic, esito e rimozione OK")

"""Synthetic player battle UI; no calls to a live campaign or server."""
from pathlib import Path
import os
import subprocess
import tempfile
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
html = '<meta charset="utf-8"><main id="root"></main><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as directory, sync_playwright() as pw:
    bundle = Path(directory) / "ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"), str(root/"tests/battle_player_dock_ui.tsx"),
        "--bundle", "--jsx=automatic", "--format=iife", "--define:import.meta.env={}",
        f"--outfile={bundle}"], check=True)
    browser = pw.chromium.launch(executable_path=None if os.environ.get("R00_USE_PLAYWRIGHT_CHROMIUM") == "1" else "/usr/bin/chromium",
        args=["--no-sandbox","--disable-background-networking"])
    for width in (1280,390):
        page=browser.new_page(viewport={"width":width,"height":900})
        writes=[]
        def fixture(route):
            path=route.request.url.removeprefix("https://pokelar.test")
            if path=="/":
                route.fulfill(content_type="text/html; charset=utf-8",body=html)
            elif path=="/ui.js":
                route.fulfill(content_type="application/javascript",body=bundle.read_bytes())
            elif route.request.method=="POST":
                writes.append(route.request.url)
                route.fulfill(json={"ok":True})
            else:
                route.fulfill(status=404,body="")
        page.route("**/*",fixture)
        page.goto("https://pokelar.test/")
        dock=page.get_by_role("region",name="Pannello comandi combattimento")
        expect(dock).to_have_count(1)
        expect(dock.get_by_role("heading",name="Comandi · Alpha")).to_be_visible()
        expect(page.get_by_role("region",name="Abilità per la lotta")).to_have_count(0)
        page.get_by_role("button",name="Turno Beta",exact=True).click()
        expect(dock.get_by_role("heading",name="Comandi · Beta")).to_be_visible()
        dock.get_by_role("button",name="ridotto",exact=True).click()
        expect(dock.get_by_role("navigation",name="Categorie azioni")).to_be_visible()
        dock.get_by_role("button",name="espanso",exact=True).click()
        dock.get_by_label("Nota per il Master").fill("Bozza conservata")
        page.get_by_role("button",name="Turno Alpha",exact=True).click()
        expect(dock.get_by_role("heading",name="Comandi · Beta")).to_be_visible()
        expect(dock.get_by_label("Nota per il Master")).to_have_value("Bozza conservata")
        expect(dock.get_by_text("Il combattimento è cambiato:",exact=False)).to_be_visible()
        expect(dock.get_by_role("button",name="Invia al Master",exact=True)).to_be_disabled()
        page.once("dialog",lambda dialog: dialog.dismiss())
        page.get_by_role("button",name="Attacco due · Beta",exact=True).click()
        expect(dock.get_by_label("Nota per il Master")).to_have_value("Bozza conservata")
        page.once("dialog",lambda dialog: dialog.accept())
        page.get_by_role("button",name="Attacco due · Beta",exact=True).click()
        expect(dock.get_by_text("Attacco due",exact=True)).to_be_visible()
        expect(dock.get_by_role("button",name="Non reagire",exact=True)).to_be_enabled()
        page.get_by_role("button",name="Rimuovi reazioni",exact=True).click()
        expect(dock.get_by_role("button",name="Non reagire",exact=True)).to_be_disabled()
        expect(dock.get_by_text("Questa reazione è scaduta.",exact=False)).to_be_visible()
        page.get_by_role("button",name="Ritira Beta",exact=True).click()
        expect(dock.get_by_role("heading",name="Comandi · Beta")).to_be_visible()
        expect(dock.get_by_text("Attore non più disponibile.",exact=False)).to_be_visible()
        assert not writes, writes
        page.close()
    browser.close()
    print("PASS R01.8 dock, follow turn, drafts, explicit reaction pairs and invalid actor")

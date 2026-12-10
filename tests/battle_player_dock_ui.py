"""Synthetic player battle UI; no calls to a live campaign or server."""
from pathlib import Path
import os
import subprocess
import tempfile
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
html = '<meta charset="utf-8"><link rel="stylesheet" href="/ui.css"><main id="root"></main><script src="/ui.js"></script>'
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
        fail_next=[True]
        def fixture(route):
            path=route.request.url.removeprefix("https://pokelar.test")
            if path=="/":
                route.fulfill(content_type="text/html; charset=utf-8",body=html)
            elif path=="/ui.js":
                route.fulfill(content_type="application/javascript",body=bundle.read_bytes())
            elif path=="/ui.css":
                route.fulfill(content_type="text/css",body=next((root/"dist/assets").glob("*.css")).read_bytes())
            elif route.request.method=="POST":
                writes.append(route.request.post_data_json)
                if fail_next[0]:
                    fail_next[0]=False
                    route.fulfill(status=409,json={"error":"Invio rifiutato fixture"})
                else:route.fulfill(json={"ok":True})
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
        expect(dock.get_by_role("button",name="ridotto",exact=True)).to_have_count(0)
        expect(dock.get_by_role("button",name="normale",exact=True)).to_have_count(0)
        expect(dock.get_by_role("button",name="espanso",exact=True)).to_have_count(0)
        dock.get_by_role("button",name="Altro",exact=True).click()
        dialog=page.get_by_role("dialog")
        expect(dialog).to_be_visible()
        expect(dialog.get_by_role("button",name="Altro",exact=True)).to_have_attribute("aria-pressed","true")
        dialog.get_by_label("Nota per il Master").fill("Bozza conservata")
        dialog.get_by_role("button",name="Chiudi",exact=True).click()
        expect(dialog).not_to_be_visible()
        dock.get_by_role("button",name="Altro",exact=True).click()
        expect(dialog.get_by_label("Nota per il Master")).to_have_value("Bozza conservata")
        dialog.get_by_role("button",name="Chiudi",exact=True).click()
        page.get_by_role("button",name="Turno Alpha",exact=True).click()
        expect(dock.get_by_role("heading",name="Comandi · Beta")).to_be_visible()
        dock.get_by_role("button",name="Altro",exact=True).click()
        expect(dialog.get_by_label("Nota per il Master")).to_have_value("Bozza conservata")
        expect(dialog.get_by_role("button",name="Invia al Master",exact=True)).to_be_disabled()
        dialog.get_by_role("button",name="Chiudi",exact=True).click()
        expect(dock.get_by_text("Il combattimento è cambiato:",exact=False)).to_be_visible()
        page.once("dialog",lambda dialog: dialog.dismiss())
        page.get_by_role("button",name="Attacco due · Beta",exact=True).click()
        expect(dialog).not_to_be_visible()
        page.once("dialog",lambda dialog: dialog.accept())
        page.get_by_role("button",name="Attacco due · Beta",exact=True).click()
        expect(dialog.get_by_text("Attacco due",exact=True)).to_be_visible()
        expect(dialog.get_by_role("button",name="Non reagire",exact=True)).to_be_enabled()
        dialog.get_by_role("button",name="Chiudi",exact=True).click()
        page.get_by_role("button",name="Rimuovi reazioni",exact=True).click()
        dock.get_by_role("button",name="Difesa",exact=True).click()
        expect(dialog.get_by_role("button",name="Non reagire",exact=True)).to_be_disabled()
        dialog.get_by_role("button",name="Chiudi",exact=True).click()
        expect(dock.get_by_text("Questa reazione è scaduta.",exact=False)).to_be_visible()
        page.get_by_role("button",name="Ritira Beta",exact=True).click()
        expect(dock.get_by_text("Attore non più disponibile.",exact=False)).to_be_visible()
        assert not writes, writes
        # Fresh actor: sending errors preserve the modal and draft; success closes it.
        page.reload()
        dock=page.get_by_role("region",name="Pannello comandi combattimento")
        dock.get_by_role("button",name="Altro",exact=True).click()
        dialog=page.get_by_role("dialog")
        dialog.get_by_label("Nota per il Master").fill("Invio da dialog")
        page.screenshot(path=f"/tmp/ui07-dialog-{width}.png")
        dialog.get_by_role("button",name="Invia al Master",exact=True).click()
        expect(dialog.get_by_role("alert")).to_contain_text("Invio rifiutato fixture")
        expect(dialog).to_be_visible()
        expect(dialog.get_by_label("Nota per il Master")).to_have_value("Invio da dialog")
        dialog.get_by_role("button",name="Invia al Master",exact=True).click()
        expect(dialog).not_to_be_visible()
        assert len(writes)==2 and writes[0]['requestId']==writes[1]['requestId'],writes
        page.close()
    browser.close()
    print("PASS UI-07 compact categories, viewport dialog, preserved drafts, stale reactions and successful close")

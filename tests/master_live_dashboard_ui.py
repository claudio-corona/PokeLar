"""R02.3: exercise the existing Console Master with synthetic HTTP responses only."""
import os
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

root=Path(__file__).resolve().parents[1]
css=next((root/"dist/assets").glob("*.css"))
html="""<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><main id="root"></main>
<script>window.google={accounts:{oauth2:{initTokenClient:({callback})=>({
requestAccessToken:()=>callback({access_token:"test"})})}}};</script>
<script src="/ui.js"></script>"""
trainer={"id":1,"name":"Fixture Trainer","trainer_type":"PG","trnr_code":"T01","is_archived":0}
pokemon={"dbId":11,"id":"11","name":"Fixture Pokémon","species":"Pikachu","formName":"Forma speciale","trainerId":1,
         "trainerName":"Fixture Trainer","types":"Elettro","hpCurrent":4,"hpMax":5,"hpPercent":80,"willCurrent":3,"willMax":4,
         "statusCondition":"Sano","happiness":"0","loyalty":"2","hungerPercent":50,"stats":{"str":1,"dex":2,"vit":1,"spe":2,"ins":2},
         "skills":{"brawl":1},"moves":[],"abilities":[],"trainingPoints":3}
bundle={"trainerId":1,"trnrCode":"T01","trainerType":"PG","trainerStatus":{"name":trainer["name"],"hpCurrent":4,"hpMax":5,
        "willCurrent":3,"willMax":4,"stats":{"strength":1,"dexterity":2,"vitality":1,"special":2,"insight":2},
        "socialStats":{"tough":1,"cool":1,"beauty":1,"cute":1,"clever":1},"skills":{},"masterNotes":"Nota privata fixture"},
        "members":[pokemon],"borsaItems":[],"pokedexUpdates":[],"pokelarConfig":{},"archiveDocuments":[]}
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    js=Path(tmp)/"ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"),str(root/"tests/master_live_dashboard_ui.tsx"),
        "--bundle","--jsx=automatic","--format=iife","--define:import.meta.env={}","--outfile="+str(js)],check=True)
    browser=pw.chromium.launch(executable_path=None if os.environ.get("R00_USE_PLAYWRIGHT_CHROMIUM")=="1" else "/usr/bin/chromium",
        args=["--no-sandbox","--disable-background-networking"])
    for width in (1280,390):
        page=browser.new_page(viewport={"width":width,"height":900})
        reads=[]
        writes=[]
        def fixture(route):
            path=route.request.url.removeprefix("https://pokelar.test")
            if path=="/":
                route.fulfill(content_type="text/html; charset=utf-8",body=html)
            elif path=="/fixture.css":
                route.fulfill(content_type="text/css",body=css.read_bytes())
            elif path=="/ui.js":
                route.fulfill(content_type="application/javascript",body=js.read_bytes())
            elif path=="/api/auth/google":
                route.fulfill(json={"ok":True,"sessionToken":"fixture","user":{"uid":"fixture-a","email":"master@example.test","emailVerified":True,"role":"master","status":"active","trainerId":None}})
            elif route.request.method!="GET":
                writes.append(path);route.fulfill(status=400,json={"ok":False,"error":"Unexpected write"})
            else:
                reads.append(path)
                values={"/api/admin/trainers":{"trainers":[trainer]},"/api/admin/trainers/1":{"trainer":bundle},
                        "/api/admin/pokemon":{"pokemon":[pokemon]},"/api/admin/pokemon/11":{"pokemon":pokemon},
                        "/api/admin/campaign":{"campaign":{"campaign_hour":24,"campaign_time_revision":1},"effects":[]},
                        "/api/admin/private-workspace":{"notes":"","revision":0,"rolls":[]},
                        "/api/battle":{"battles":[]}}
                route.fulfill(json={"ok":True,**values[path]}) if path in values else route.fulfill(status=404,json={"ok":False,"error":"Unavailable fixture"})
        page.route("**/*",fixture)
        page.goto("https://pokelar.test/")
        console=page.get_by_role("dialog",name="Console Master",exact=True)
        nav=console.get_by_role("navigation",name="Sezioni Console Master")
        expect(nav.get_by_role("button",name="Dashboard",exact=True)).to_have_attribute("aria-current","page")
        expect(nav.get_by_role("button",name="Magazzino",exact=True)).to_have_count(0)
        expect(nav.get_by_role("button",name="Mensa",exact=True)).to_have_count(0)
        expect(console.get_by_text("Giorno 1 · Mattina · ora 0",exact=True)).to_be_visible()
        expect(console.get_by_role("textbox",name="Appunti privati",exact=True)).to_be_visible()
        console.get_by_role("textbox",name="Appunti privati",exact=True).fill("Bozza privata fixture")
        page.once("dialog",lambda dialog:dialog.dismiss())
        nav.get_by_role("button",name="Allenatori",exact=True).click()
        expect(console.get_by_role("textbox",name="Appunti privati",exact=True)).to_have_value("Bozza privata fixture")
        page.once("dialog",lambda dialog:dialog.accept())
        nav.get_by_role("button",name="Allenatori",exact=True).click()
        console.get_by_role("button",name=trainer["name"],exact=True).click()
        quick=page.get_by_role("dialog",name=trainer["name"],exact=True)
        quick.get_by_role("tab",name="Note",exact=True).click()
        expect(quick.get_by_text("Master · Nota privata fixture",exact=True)).to_be_visible()
        quick.get_by_role("tab",name="Statistiche",exact=True).click()
        expect(quick.get_by_role("meter",name="Punti salute")).to_be_visible()
        expect(quick.get_by_role("meter",name="Punti salute")).to_have_attribute("aria-valuenow","4")
        expect(quick.get_by_role("meter",name="Volontà")).to_be_visible()
        if os.environ.get("SILPH_SCREENSHOTS"):
            out=Path(os.environ["SILPH_SCREENSHOTS"]);out.mkdir(parents=True,exist_ok=True)
            page.screenshot(path=str(out/f"quick-trainer-{width}.png"))
        quick.get_by_role("button",name="Aggiungi preferito").click()
        quick.get_by_role("button",name="Chiudi",exact=True).click()
        expect(console.get_by_role("button",name="Modifica",exact=True)).to_be_visible()
        nav.get_by_role("button",name="Pokémon",exact=True).click()
        expect(console.get_by_role("columnheader",name="Specie / forma")).to_be_visible()
        expect(console.get_by_role("cell",name="Pikachu · Forma speciale")).to_be_visible()
        console.get_by_role("button",name=pokemon["name"],exact=True).click()
        quick=page.get_by_role("dialog",name=pokemon["name"],exact=True)
        expect(quick.get_by_text("Felicità 0/5 · Affiatamento 2/5 · Sazietà 50%",exact=True)).to_be_visible()
        if os.environ.get("SILPH_SCREENSHOTS"):
            page.screenshot(path=str(out/f"quick-pokemon-{width}.png"))
        quick.get_by_role("button",name="Aggiungi preferito").click()
        quick.get_by_role("button",name="Chiudi",exact=True).click()
        nav.get_by_role("button",name="Dashboard",exact=True).click()
        expect(console.get_by_role("button",name=trainer["name"],exact=True)).to_be_visible()
        expect(console.get_by_role("button",name="Fixture Pokémon · Pikachu · Forma speciale",exact=True)).to_be_visible()
        console.get_by_role("button",name="Personalizza dashboard").click()
        console.get_by_role("checkbox",name="Tempo",exact=True).uncheck()
        expect(console.get_by_text("Giorno 1 · Mattina · ora 0",exact=True)).not_to_be_visible()
        console.get_by_role("button",name="Chiudi",exact=True).click()
        page.get_by_role("button",name="Apri console fixture").click()
        expect(console.get_by_role("button",name=trainer["name"],exact=True)).to_be_visible()
        expect(console.get_by_text("Giorno 1 · Mattina · ora 0",exact=True)).not_to_be_visible()
        console.get_by_role("button",name="Chiudi",exact=True).click()
        page.get_by_role("button",name="Cambia account fixture").click()
        page.get_by_role("button",name="Apri console fixture").click()
        expect(console.get_by_role("button",name=trainer["name"],exact=True)).to_have_count(0)
        expect(console.get_by_text("Giorno 1 · Mattina · ora 0",exact=True)).to_be_visible()
        assert not writes,writes
        assert "/api/admin/trainers/1" in reads and "/api/admin/pokemon/11" in reads
        page.close()
    browser.close()
    print("PASS R02.3 dashboard, quick view, species, persisted layout, account separation and no writes")

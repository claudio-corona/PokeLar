"""Synthetic master audio library, responsive UI and persistent config round trip."""
from pathlib import Path
import copy, io, os, subprocess, tempfile, time, wave
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
css = next((root / "dist/assets").glob("index-*.css"))
html = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><div id="root"></div><script src="/ui.js"></script>'
with tempfile.TemporaryDirectory() as temp, sync_playwright() as pw:
    js = Path(temp) / "ui.js"
    subprocess.run([str(root/"node_modules/.bin/esbuild"), str(root/"tests/audio_folders_ui.tsx"), "--bundle", "--jsx=automatic", "--format=iife", "--define:import.meta.env={}", "--outfile="+str(js)], check=True)
    browser = pw.chromium.launch(executable_path=None if os.environ.get("R00_USE_PLAYWRIGHT_CHROMIUM")=="1" else os.environ.get("R00_CHROMIUM_PATH", "/usr/bin/chromium"), args=["--no-sandbox", "--disable-background-networking"])
    for width in (1280,390):
        page = browser.new_page(viewport={"width":width,"height":900})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        first, second, uploaded = "a"*32, "b"*32, "c"*32
        track = {"category":"Ambientale","tags":"","duration":12000,"volume":100,"loop":False,"favorite":False,"fadeIn":1,"fadeOut":1,"parts":1}
        # Legacy config without folders. Keep an existing active cue and playlist.
        state = {"mode":"manual","epoch":123,"tracks":{first:{**track,"name":"Neve"},second:{**track,"name":"Laboratorio"}},"lists":{"playlist":{"name":"Scena","items":[first,second],"shuffle":False,"loop":True,"fadeIn":1,"fadeOut":1}},"channels":{"music":{"source":first,"start":123,"target":"all","ids":[]}}}
        baseline = copy.deepcopy(state)
        revision = 0
        def handler(route):
            global revision, state
            path = route.request.url.removeprefix("https://pokelar.test")
            if path=="/": route.fulfill(content_type="text/html",body=html)
            elif path=="/fixture.css": route.fulfill(content_type="text/css",body=css.read_bytes())
            elif path=="/ui.js": route.fulfill(content_type="application/javascript",body=js.read_bytes())
            elif path.startswith("/api/audio/"):
                if path=="/api/audio/save":
                    body=route.request.post_data_json
                    assert body["revision"]==revision
                    state=body["state"]
                    revision+=1
                if path=="/api/audio/chunk":
                    route.fulfill(json={"id":uploaded})
                    return
                route.fulfill(json={"ready":True,"revision":revision,"now":int(time.time()*1000),"state":state,"play":{},"people":[],"locations":[],"encounters":[]})
            else: route.fulfill(status=404,body="")
        page.route("**/*",handler)
        page.goto("https://pokelar.test/")
        page.get_by_role("button",name="Libreria",exact=True).click()
        nav=page.get_by_role("navigation",name="Cartelle musicali")
        def folder(name): return nav.get_by_role("button",name=name,exact=False)
        def new(name):
            page.get_by_role("button",name="Nuova cartella").click()
            page.get_by_role("textbox",name="Nome cartella").fill(name)
            page.get_by_role("button",name="Salva cartella").click()
            expect(folder(name)).to_have_attribute("aria-pressed","true")
        expect(folder("Senza cartella")).to_contain_text("2")
        new("Esplorazione")
        ancestor=next(iter(state["folders"]))
        new("Neve e vento")
        child=next(k for k in state["folders"] if k!=ancestor)
        assert state["folders"][child]["parent"]==ancestor
        # Select both legacy tracks and move in one save.
        folder("Tutte le tracce").click()
        page.get_by_label("Seleziona tutte le tracce visibili").check()
        page.get_by_label("Cartella di destinazione").select_option(child)
        page.get_by_role("button",name="Sposta",exact=True).click()
        expect(folder("Neve e vento")).to_contain_text("2")
        assert all(t["folderId"]==child for t in state["tracks"].values())
        folder("Esplorazione").click()
        expect(page.get_by_text("Nessuna traccia.",exact=True)).to_be_visible()
        page.get_by_label("Cerca in tutta la libreria").fill("Laboratorio")
        expect(page.get_by_label("Seleziona Laboratorio")).to_be_visible()
        expect(page.get_by_label("Seleziona Neve",exact=True)).to_have_count(0)
        folder("Neve e vento").click()
        page.get_by_role("button",name="Rinomina cartella").click()
        page.get_by_label("Nome cartella").fill("Montagna")
        page.get_by_role("button",name="Salva cartella").click()
        expect(folder("Montagna")).to_be_visible()
        # Upload a synthetic WAV directly into current folder.
        buf=io.BytesIO()
        with wave.open(buf,"wb") as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(8000); w.writeframes(b"\x00\x00"*8000)
        page.get_by_label("Carica file audio").set_input_files({"name":"Vento.wav","mimeType":"audio/wav","buffer":buf.getvalue()})
        expect(page.get_by_label("Seleziona Vento",exact=True)).to_be_visible(timeout=10000)
        assert state["tracks"][uploaded]["folderId"]==child
        if os.environ.get("SILPH_SCREENSHOTS"):
            out = Path(os.environ["SILPH_SCREENSHOTS"])
            out.mkdir(parents=True, exist_ok=True)
            page.screenshot(path=str(out / f"audio-folders-{width}.png"), full_page=True)
        if width==1280:
            page.get_by_label("Seleziona Vento",exact=True).locator("..").drag_to(folder("Senza cartella"))
            expect(folder("Senza cartella")).to_contain_text("1")
        # Reload (server fixture retains config).
        page.reload()
        page.get_by_role("button",name="Libreria",exact=True).click()
        expect(folder("Montagna")).to_be_visible()
        folder("Esplorazione").click()
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button",name="Elimina cartella").click()
        expect(folder("Esplorazione")).to_have_count(0)
        assert state["folders"][child]["parent"]==""
        folder("Montagna").click()
        page.once("dialog", lambda dialog: dialog.accept())
        page.get_by_role("button",name="Elimina cartella").click()
        expect(folder("Senza cartella")).to_contain_text("3")
        assert not state["folders"] and len(state["tracks"])==3
        assert state["channels"]==baseline["channels"] and state["lists"]==baseline["lists"] and state["epoch"]==baseline["epoch"]
        assert all(not t["folderId"] for t in state["tracks"].values())
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        assert not errors, errors
        page.close()
    browser.close()
print("audio folders UI: desktop and mobile passed")

"""Check read-only bottle doses and the existing server-backed use flow in Chromium."""
from pathlib import Path
import os
import re
import subprocess
import tempfile

from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parents[1]
html = """<meta charset="utf-8"><main id="root"></main>
<script>window.google={accounts:{oauth2:{initTokenClient:({callback})=>({
requestAccessToken:()=>callback({access_token:"test"})})}}};</script>
<script src="/ui.js"></script>"""

with tempfile.TemporaryDirectory() as directory, sync_playwright() as pw:
    bundle = Path(directory) / "ui.js"
    subprocess.run([
        str(root / "node_modules/.bin/esbuild"), str(root / "tests/borsa_medicinali_ui.tsx"),
        "--bundle", "--jsx=automatic", "--format=iife", "--define:import.meta.env={}", f"--outfile={bundle}",
    ], check=True)
    browser = pw.chromium.launch(executable_path=None if os.environ.get("R00_USE_PLAYWRIGHT_CHROMIUM") == "1" else "/usr/bin/chromium", args=["--no-sandbox", "--disable-background-networking"])
    for width in (1280, 390):
        page = browser.new_page(viewport={"width": width, "height": 900})
        requests = []

        def fixture(route):
            path = route.request.url.removeprefix("https://pokelar.test")
            if path == "/":
                route.fulfill(content_type="text/html; charset=utf-8", body=html)
            elif path == "/ui.js":
                route.fulfill(content_type="application/javascript; charset=utf-8", body=bundle.read_bytes())
            elif path == "/api/auth/google":
                route.fulfill(json={"ok": True, "sessionToken": "test", "user": {"email": "fixture@example.test", "trainerId": 1}})
            elif path == "/api/items/use":
                requests.append(route.request.post_data_json)
                route.fulfill(json={"ok": True, "changes": ["PS aggiornati"], "items": [{
                    "id": "1", "dbId": 1, "name": "Pozione", "category": "Healing", "section": "HEALING",
                    "slotIndex": 1, "description": "Un medicinale in flacone.", "quantity": 1,
                    "medicine": {"kind": "potion", "capacity": 2, "target": "either"},
                    "units": [{"unitIndex": 1, "maxUses": 2, "usedCount": 0}],
                }]})
            else:
                route.abort()

        page.route("**/*", fixture)
        page.goto("https://pokelar.test/")
        expect(page.get_by_role("button", name="Usa Pozione", exact=True)).to_be_visible()
        expect(page.get_by_role("button", name=re.compile(r"^(?:[-−]\s*1 Dose|Reset)$", re.I))).to_have_count(0)
        expect(page.get_by_title(re.compile("Rimuovi 1 flacone|Aggiungi 1 flacone"))).to_have_count(0)
        expect(page.get_by_text("Healing", exact=True)).to_have_count(0)
        for text in ("1/2 dosi rimaste", "2/2 dosi rimaste", "2/4 dosi rimaste", "11/14 dosi rimaste"):
            expect(page.get_by_text(text, exact=True)).to_have_count(1)
        indicators = page.get_by_title(re.compile(r"^Dose \d+:"))
        expect(indicators).to_have_count(22)
        assert indicators.evaluate_all("(nodes) => nodes.every(node => node.tagName === 'SPAN' && node.tabIndex === -1)")
        assert not requests

        page.get_by_role("button", name="Usa Pozione", exact=True).click()
        dialog = page.get_by_role("dialog", name="Usa · Pozione")
        dialog.get_by_role("radio", name="Scintilla").check()
        dialog.get_by_role("button", name="Conferma utilizzo").click()
        expect(dialog).to_have_count(0)
        expect(page.get_by_text("1/2 dosi rimaste", exact=True)).to_have_count(0)
        expect(indicators).to_have_count(2)
        assert len(requests) == 1
        assert requests[0]["inventoryId"] == 1 and requests[0]["pokemonId"] == 21 and requests[0]["units"] == 1
        page.close()
    browser.close()
    print("Borsa: indicatori non interattivi, nessun comando obsoleto e consumo tramite API.")

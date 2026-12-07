"""Actual generated service worker, synthetic private media and desktop/mobile Chromium."""
import contextlib
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

DIST=Path(__file__).resolve().parents[1]/"dist"
assert (DIST/"sw.js").is_file()
PATHS=["/api/media/asset/1","/nested/api/media/asset/1","/uploads/fixture.png"]
class Fixture(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        if self.path=="/api/fixture-page":
            self.send_response(200)
            self.send_header("Content-Type","text/html")
            self.end_headers()
            self.wfile.write(b"<!doctype html><meta charset=utf-8><title>R00 isolated fixture</title>")
        elif self.path in PATHS:
            allowed=self.headers.get("Authorization")=="Bearer fixture-A"
            self.send_response(200 if allowed else 403)
            self.send_header("Content-Type","text/plain")
            self.send_header("Cache-Control","private, no-store")
            self.end_headers()
            self.wfile.write(b"PRIVATE-FIXTURE" if allowed else b"DENIED")
        else:
            super().do_GET()

with contextlib.ExitStack() as stack,sync_playwright() as pw:
    server=ThreadingHTTPServer(("127.0.0.1",0),partial(Fixture,directory=str(DIST)))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    stack.callback(server.server_close)
    stack.callback(server.shutdown)
    origin=f"http://127.0.0.1:{server.server_port}"
    browser=pw.chromium.launch(args=["--disable-background-networking"])
    for width in (1280,390):
        context=browser.new_context(viewport={"width":width,"height":900})
        page=context.new_page()
        page.goto(origin+"/api/fixture-page")
        page.evaluate("async()=>{await navigator.serviceWorker.register('/sw.js');await navigator.serviceWorker.ready;}")
        page.reload()
        page.wait_for_function("navigator.serviceWorker.controller !== null")
        for path in PATHS:
            with page.expect_response(lambda r:r.url==origin+path) as observed:
                first=page.evaluate("async p=>{const r=await fetch(p,{headers:{Authorization:'Bearer fixture-A'}});return [r.status,await r.text()]}",path)
            assert first==[200,"PRIVATE-FIXTURE"],first
            assert observed.value.from_service_worker,"NetworkOnly route must actually handle "+path
            second=page.evaluate("async p=>{const r=await fetch(p,{headers:{Authorization:'Bearer fixture-B'}});return [r.status,await r.text()]}",path)
            assert second==[403,"DENIED"],second
        cached=page.evaluate("async()=>{const out=[];for(const k of await caches.keys())for(const r of await (await caches.open(k)).keys())out.push(new URL(r.url).pathname);return out}")
        assert not any("/api/" in p or "/uploads/" in p for p in cached),cached
        context.set_offline(True)
        for path in PATHS:
            assert page.evaluate("async p=>{try{await fetch(p);return false}catch{return true}}",path),path
        context.set_offline(False)
        context.close()
    browser.close()
    print("R00 T05/T12: generated service worker NetworkOnly, no private CacheStorage, session change and offline denial on desktop/mobile")

"""Functional coverage for the synergy API using a private, socket-only MariaDB."""
import base64
from concurrent.futures import ThreadPoolExecutor
import itertools
import json
import os
from pathlib import Path
import signal
import socket
import subprocess as sp
import tempfile
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "database/migrations/2026_12_05_module_synergies.sql"

FIXTURE = """
INSERT INTO trainers(id,trnr_code,name,trainer_type,is_archived) VALUES
 (101,'SYN-1','Ada','PG',0),(102,'SYN-2','Bruno','PG',0),(103,'SYN-PNG','Clara','PNG',0);
INSERT INTO app_users(email,display_name,role,status,trainer_id) VALUES
 ('master@fixture.test','Master','master','active',NULL),
 ('ada@fixture.test','Ada','trainer','active',101),('bruno@fixture.test','Bruno','trainer','active',102);
INSERT INTO module_definitions(module_id,display_name,is_enabled,is_secret) VALUES
 ('DEX','DEX',1,0),('MED','MED',1,0),('SCAN','SCAN',1,0),('REPAIR','REPAIR',1,0),
 ('RADAR','RADAR',1,0),('CAMERA','CAMERA',1,0),('TRACE','TRACE',1,0),('ROCKET','ROCKET',1,1);
INSERT INTO trainer_modules(trainer_id,module_id,is_unlocked) VALUES
 (101,'DEX',1),(101,'RADAR',1),(101,'MED',1),(101,'SCAN',1),(101,'REPAIR',1),(101,'CAMERA',1),(101,'TRACE',1);
INSERT INTO master_module_responses(module_id,successes,success_label,title,description,notes) VALUES
 ('MED',1,'1','Risposta MED','Testo MED','Nota MED riservata');
INSERT INTO dex_scan_logs(id,trainer_id,pokemon_name,dex_number) VALUES
 (123,101,'Rattata','019'),(124,102,'Gastly','092');
INSERT INTO archive_documents(id,title,category,visibility,content_type,storage_path,master_notes) VALUES
 (14,'Foto privata','image','restricted','image/png','archive/evidence.png','Nota immagine riservata');
"""


def exercise(call, sql, migrate):
    def get(actor="ada"):
        return call(actor, "GET", "/synergies")

    def master(method, path="", body=None, status=200):
        return call("master", method, "/admin/synergies" + path, body, status)

    def operation(operation_id):
        return next(row for row in get()["operations"] if row["id"] == operation_id)

    def request(pair, key, status=200, **details):
        return call("ada", "POST", "/synergies/request",
                    dict(synergyId=pair, requestKey=key, target="Soggetto A", intention="Analisi", **details), status)

    def install(first, second, first_slot=1, second_slot=2):
        sql(f"""UPDATE trainer_modules SET equipped_slot=CASE module_id
              WHEN '{first}' THEN {first_slot} WHEN '{second}' THEN {second_slot} ELSE NULL END WHERE trainer_id=101""")

    assert not get()["ready"]
    assert not master("GET", "/settings")["ready"]
    migrate()
    migrate()
    assert master("GET", "/settings")["ready"]
    definitions = master("GET", "/settings")["definitions"]
    pairs = {entry["id"]: entry for entry in definitions}
    assert set(pairs) == {"DEX+RADAR", "DEX+MED", "REPAIR+SCAN", "CAMERA+TRACE"}
    registry = json.loads((ROOT / "public/api/module-synergies.json").read_text())
    assert len({entry["id"] for entry in registry}) == 39
    assert all(entry["id"] == "+".join(sorted(entry["modules"])) for entry in registry)
    assert sum(entry["state"] == "deferred" for entry in registry) == 8
    assert sum(entry["state"] == "planned" for entry in registry) == 26
    assert next(entry for entry in registry if entry["id"] == "DEX+REPAIR")["state"] == "none"
    assert not get()["available"]
    for entry in definitions:
        for i, j in itertools.permutations([1, 2, 3], 2):
            install(*entry["modules"], i, j)
            assert [pair["id"] for pair in get()["available"]] == [entry["id"]]
    install("DEX", "RADAR", 2, 2)
    assert not get()["available"]
    install("DEX", "RADAR")
    assert get()["detection"] is None
    sql("UPDATE module_definitions SET is_enabled=0 WHERE module_id='RADAR'")
    request("RADAR+DEX", "disabled-module", 409)
    sql("UPDATE module_definitions SET is_enabled=1,is_secret=1 WHERE module_id='RADAR'")
    request("DEX+RADAR", "secret-module", 409)
    sql("UPDATE module_definitions SET is_secret=0 WHERE module_id='RADAR'")
    master("PUT", "/DEX+RADAR/settings", dict(enabled=False, description="Disabilitata"))
    assert not get()["available"]
    master("PUT", "/DEX+RADAR/settings", dict(enabled=True, description="Monitoraggio reale"))
    assert get()["available"][0]["effect"] == "Monitoraggio reale"
    request("DEX+REPAIR", "no-direct-synergy", 404)
    request("MAP+DEX", "deferred-synergy", 404)
    call("ada", "GET", "/admin/synergies", status=403)
    call("ada", "GET", "/admin/synergies/DEX+RADAR/responses", status=403)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first_device = pool.submit(request, "RADAR+DEX", "device-one")
        second_device = pool.submit(request, "DEX+RADAR", "device-two")
        first = first_device.result()["id"]
        assert second_device.result()["id"] == first
    assert request("DEX+RADAR", "device-one")["id"] == first
    assert request("DEX+RADAR", "device-two")["id"] == first
    assert len(get()["operations"]) == 1
    assert not get("bruno")["operations"]
    call("bruno", "POST", f"/synergies/operations/{first}/roll", {}, 404)
    call("ada", "POST", f"/synergies/operations/{first}/roll", {}, 409)
    install("DEX", "MED")
    master("POST", f"/operations/{first}/authorize", dict(formula="Acume + Allerta", dice=8, difficulty=3), 409)
    install("RADAR", "DEX", 3, 1)
    trial = dict(formula="Acume + Allerta", dice=8, difficulty=3, modifiers="Malus già incluso")
    master("POST", f"/operations/{first}/authorize", trial)
    install("DEX", "MED")
    call("ada", "POST", f"/synergies/operations/{first}/roll", {}, 409)
    install("DEX", "RADAR")
    call("ada", "POST", f"/synergies/operations/{first}/roll", {})
    roll = operation(first)["roll"]
    assert len(roll["dice"]) == 8
    assert roll["successes"] == sum(face >= 4 for face in roll["dice"])
    assert roll["passed"] == (roll["successes"] >= 3)
    call("ada", "POST", f"/synergies/operations/{first}/roll", {})
    assert operation(first)["roll"] == roll and operation(first)["result"] is None

    for scope, tier in itertools.product((None, 101), (0, 1, 2, 3, 4, 7)):
        payload = dict(trainerId=scope, successes=tier, successLabel=f"Tier {tier}", title=f"Titolo {scope} {tier}",
                       description="Testo giocatore", notes="NOTA MASTER", isSecret=scope is None and tier == 7)
        master("POST", "/DEX+RADAR/responses", payload)
        master("POST", "/DEX+RADAR/responses", payload, 409)
    rows = master("GET", "/DEX+RADAR/responses")["responses"]
    assert len(rows) == 12 and {row["successes"] for row in rows} == {0, 1, 2, 3, 4, 7}
    assert not master("GET", "/DEX+MED/responses")["responses"]
    ordinary = call("ada", "GET", "/master/modules/MED")
    assert ordinary["tiers"]["1"]["title"] == "Risposta MED" and ordinary["tiers"]["1"]["notes"] is None
    row = rows[-1]
    master("POST", "/DEX+RADAR/responses", dict(id=row["id"], trainerId=101, successes=7,
        successLabel="7", title="Modificata", notes="NOTA MASTER"))
    master("DELETE", f"/DEX+RADAR/responses/{row['id']}")
    assert len(master("GET", "/DEX+RADAR/responses")["responses"]) == 11

    install("DEX", "MED")
    master("POST", f"/operations/{first}/publish", {"result":{"title":"Rilevata","description":"Dati autorizzati",
        "fields":{"detection":"presence","species":"Rattata"},"notes":"NOTA MASTER"}})
    published = operation(first)
    assert published["result"]["fields"]["detection"] == "identified"
    assert published["roll"] == roll and published["synergyId"] == "DEX+RADAR"
    assert "NOTA MASTER" not in json.dumps(get())
    assert request("DEX+RADAR", "device-two")["id"] == first  # Replay from another device after publication.
    assert not any(pair["id"] == "DEX+RADAR" for pair in get()["available"])
    assert get()["detection"]["id"] == first

    bio = request("DEX+MED", "subject-report", subjectOperationId=first)["id"]
    master("POST", f"/operations/{bio}/publish", {"result":{"title":"Referto","fields":{"conditions":"Ferita osservabile","hp":4}}})
    fields = operation(bio)["result"]["fields"]
    assert fields == {"species": "Rattata", "conditions": "Ferita osservabile"}
    assert [row["id"] for row in call("ada","GET","/synergies/dex-scans")["scans"]] == [123]
    request("DEX+MED", "wrong-scan", 422, dexScanId=124)
    from_scan = request("DEX+MED", "existing-scan", dexScanId=123)["id"]
    master("POST", f"/operations/{from_scan}/publish", {"result":{"title":"Esame","fields":{"consciousness":"Vigile"}}})
    assert operation(from_scan)["result"]["fields"]["dex"] == "Voce DEX 019"

    install("SCAN", "REPAIR")
    tech = request("SCAN+REPAIR", "technical-rejection")["id"]
    master("POST", f"/operations/{tech}/reject", {}, 422)
    master("POST", f"/operations/{tech}/reject", {"reason":"Macchinario spento"})
    assert operation(tech)["decision"] == "Macchinario spento"
    tech = request("SCAN+REPAIR", "technical-cancel")["id"]
    master("POST", f"/operations/{tech}/cancel", {})
    assert operation(tech)["status"] == "cancelled"
    tech = request("SCAN+REPAIR", "technical-result")["id"]
    master("POST", f"/operations/{tech}/publish", {"result":{"title":"Diagnostica","fields":{"component":"Alimentazione"}}})
    assert operation(tech)["result"]["fields"]["component"] == "Alimentazione"

    install("CAMERA", "TRACE")
    request("CAMERA+TRACE", "private-image", 422, imageDocumentId=14)
    evidence = request("CAMERA+TRACE", "trace-evidence")["id"]
    master("POST", f"/operations/{evidence}/publish", {"result":{"title":"Traccia","fields":{
        "imageDocumentId":14,"origin":"Origine probabile","annotations":"Annotazione pubblica"}}})
    result = operation(evidence)["result"]
    assigned_image = result["fields"]["imageDocumentId"]
    assert assigned_image != 14
    call("ada", "GET", "/media/archive/14", status=403)
    call("bruno", "GET", f"/media/archive/{assigned_image}", status=403)
    assert call("ada", "GET", f"/media/archive/{assigned_image}").startswith(b"\x89PNG")
    install("DEX", "RADAR")
    call("ada", "POST", f"/synergies/operations/{evidence}/archive", {})
    doc = operation(evidence)["archiveDocumentId"]
    call("ada", "POST", f"/synergies/operations/{evidence}/archive", {})
    assert operation(evidence)["archiveDocumentId"] == doc
    archive = call("ada", "GET", "/archive/my")
    document = next(row for row in archive["documents"] if row["id"] == doc)
    assert "Origine probabile" in document["contentText"] and document["masterNotes"] is None

    def detect(key, detection, **fields):
        return master("POST", "/detection", dict(trainerId=101, requestKey=key,
            result=dict(title="Rilevazione", fields=dict(detection=detection, **fields))))["id"]

    safe = detect("safe-detection", "presence")
    assert get()["detection"]["result"]["fields"] == {"detection":"presence"}
    threat = detect("confirmed-threat", "threat", distance="150 m", direction="Sud", threat="Alta")
    assert detect("confirmed-threat", "threat") == threat
    assert not get()["detection"]["acknowledged"] and get()["detection"]["id"] == threat
    assert get("bruno")["detection"] is None
    call("ada", "POST", f"/synergies/operations/{threat}/ack", {})
    assert get()["detection"]["acknowledged"]
    assert detect("clear-detection", "presence") != safe
    assert get()["detection"]["result"]["fields"]["detection"] == "presence"
    assert not get("bruno")["operations"]
    print("Sinergie: 24 permutazioni, autorizzazioni, risposte, prove D6, riuso, pubblicazione, ARCHIVE e allarmi verificati")


def run(directory):
    database = "pokelar_synergy_fixture"
    php = os.getenv("TEST_PHP", "php")
    base = ["--basedir=" + os.environ["TEST_MARIA_BASE"]] if "TEST_MARIA_BASE" in os.environ else []
    mariadb_user = ["--user=root"] if os.getuid() == 0 else []
    datadir, sock = directory / "data", directory / "db.sock"
    client = ["mariadb", "--no-defaults", "--protocol=SOCKET", "--socket=" + str(sock), "-uroot", "-N"]
    with (directory / "db.log").open("w+") as database_log, (directory / "api.log").open("w+") as api_log:
        sp.run(["mariadb-install-db", "--no-defaults", *base, "--datadir=" + str(datadir),
                "--auth-root-authentication-method=normal", "--skip-test-db"], stdout=database_log, stderr=database_log, check=True)
        server = sp.Popen(["mariadbd", "--no-defaults", *base, *mariadb_user, "--datadir=" + str(datadir), "--socket=" + str(sock),
                           "--skip-networking", "--pid-file=" + str(directory / "db.pid")],
                          stdout=database_log, stderr=database_log, start_new_session=True)
        web = None
        try:
            for _ in range(100):
                if sock.exists() and sp.run([*client, "-e", "SELECT 1"], capture_output=True).returncode == 0:
                    break
                time.sleep(.05)
            else:
                raise RuntimeError("Private MariaDB socket did not start")
            sp.run([*client, "-e", "CREATE DATABASE " + database + " CHARACTER SET utf8mb4"], check=True)

            def sql(text):
                return sp.check_output([*client, database], text=True, input=text)

            for file in ("schema.sql", "01_upgrade_database.sql"):
                sql((ROOT / "database" / file).read_text())
            sql(FIXTURE)
            with socket.socket() as listener:
                listener.bind(("127.0.0.1", 0))
                port = listener.getsockname()[1]
            env = dict(os.environ, DB_HOST="localhost", DB_NAME=database, DB_USER="root", DB_PASS="",
                       SESSION_SECRET="synergies-local-fixture-session", MASTER_EMAILS="master@fixture.test",
                       UPLOADS_DIR=str(directory / "uploads"), PHP_CLI_SERVER_WORKERS="3")
            archive = directory / "uploads" / "archive"
            archive.mkdir(parents=True)
            (archive / "evidence.png").write_bytes(base64.b64decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=="
            ))
            tokens = {
                name: sp.check_output([php, "-r", 'require "public/api/bootstrap.php"; echo pokelar_sign_session(pokelar_load_config(),["email"=>$argv[1]."@fixture.test"]);', name],
                                      cwd=ROOT, env=env, text=True)
                for name in ("master", "ada", "bruno")
            }
            web = sp.Popen([php, "-d", "pdo_mysql.default_socket=" + str(sock), "-S", f"127.0.0.1:{port}",
                            "-t", "public", "public/api/index.php"],
                           cwd=ROOT, env=env, stdout=api_log, stderr=api_log, start_new_session=True)

            def call(actor, method, path, body=None, status=200):
                req = Request(f"http://127.0.0.1:{port}/api{path}", method=method,
                              headers={"Authorization": "Bearer " + tokens[actor], "Content-Type": "application/json"},
                              data=json.dumps(body).encode() if body is not None else None)
                try:
                    response = urlopen(req, timeout=5)
                except HTTPError as error:
                    response = error
                with response:
                    payload = json.load(response) if "application/json" in response.headers["Content-Type"] else response.read()
                    assert response.status == status, (method, path, response.status, payload)
                    return payload

            for _ in range(100):
                try:
                    assert call("master", "GET", "/health")["dbConnected"]
                    break
                except URLError:
                    time.sleep(.05)
            exercise(call, sql, lambda: sql(MIGRATION.read_text()))
        except BaseException:
            for log in (database_log, api_log):
                log.seek(0)
                print(log.read()[-6000:])
            raise
        finally:
            for process in (web, server):
                if process and process.poll() is None:
                    os.killpg(process.pid, signal.SIGTERM)
                    process.wait(timeout=15)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-synergy-") as tmp:
        run(Path(tmp))

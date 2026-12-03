"""Only the twelve phase-2 healing moves; disposable, socket-only MariaDB."""
import contextlib
import csv
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import subprocess as sp
import tempfile
import time
import urllib.error
import urllib.request
import uuid

ROOT = Path(__file__).resolve().parents[1]
PHP = os.environ.get("TEST_PHP", "php")
DB = "pokelar_item_test"


def run(tmp, stack):
    sock = tmp / "maria.sock"
    api = tmp / "web/public/api"
    shutil.copytree(ROOT / "public/api", api, ignore=shutil.ignore_patterns("*.local.php"))
    env = {k: os.environ[k] for k in ("PATH", "LD_LIBRARY_PATH") if k in os.environ}
    env.update(DB_HOST="localhost", DB_NAME=DB, DB_USER="root", SESSION_SECRET=secrets.token_hex(32),
               MASTER_EMAILS="master@example.test", HOME=str(tmp))
    (tmp / "web/pokelar-config.php").write_text("<?php return ['DB_HOST'=>'localhost','DB_NAME'=>'pokelar_item_test','DB_USER'=>'root'];")
    base = ["--basedir=" + os.environ["TEST_MARIA_BASE"]] if "TEST_MARIA_BASE" in os.environ else []
    log = stack.enter_context((tmp / "log").open("w+"))

    def start(args):
        p = sp.Popen(args, env=env, stdout=log, stderr=log, start_new_session=True)
        def stop():
            if p.poll() is None:
                os.killpg(p.pid, signal.SIGTERM)
                p.wait(timeout=15)
        stack.callback(stop)
        return p

    sp.run(["mariadb-install-db", "--no-defaults", *base, "--datadir="+str(tmp / "data"),
            "--auth-root-authentication-method=normal", "--skip-test-db"], env=env, check=True, stdout=log, stderr=log)
    server = start(["mariadbd", "--no-defaults", *base, "--datadir="+str(tmp / "data"), "--socket="+str(sock),
                    "--skip-networking", "--pid-file="+str(tmp / "db.pid")])
    client = ["mariadb", "--no-defaults", "--protocol=SOCKET", "--socket="+str(sock), "-uroot", "-NB"]
    def sql(statement):
        return sp.check_output([*client, DB], input=statement, text=True, env=env).strip()
    for _ in range(200):
        if sock.exists() and sp.run([*client, "-e", "SELECT 1"], env=env, capture_output=True).returncode == 0:
            break
        assert server.poll() is None
        time.sleep(.05)
    sp.run([*client, "-e", "CREATE DATABASE "+DB+" CHARACTER SET utf8mb4"], env=env, check=True)
    for path in [ROOT / "database/schema.sql", ROOT / "database/01_upgrade_database.sql",
                 *[p for p in sorted((ROOT / "database/migrations").glob("20*.sql")) if p.name != "2026_12_02_item_use_data.sql"],
                 ROOT / "database/02_item_effects_upgrade.sql", ROOT / "database/migrations/move_effects_v1/01_schema.sql"]:
        sql(path.read_text())
    records = [r for r in json.loads((ROOT / "packages/mosse-v2-v3/v2/02_profili_meccaniche_v2.json").read_text())["records"]
               if r["family"] == "cura diretta"]
    assert len(records) == 12
    index = {r["slug"]: r for r in csv.DictReader((ROOT / "packages/mosse-v2-v3/v2/01_indice_890_mosse.csv").open(encoding="utf-8-sig"), delimiter=";")}
    def quote(value):
        return "CONVERT(0x"+str(value).encode().hex()+" USING utf8mb4)" if value else "''"
    for r in records:
        row = index[r["slug"]]
        fields = dict(id=r["id"], slug=r["slug"], name_it=r["name_it"], name_en=r["name_en"],
                      target=r["target"], category="Supporto", move_type=row["tipo"], power=r["power"],
                      accuracy_formula=row["precisione_formula"], damage_formula=r["damage_formula"],
                      effect_description=r["effect_description"], properties_text=r["properties_text"],
                      mechanics_json=json.dumps(r["profile"]))
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    assert sql("SELECT COUNT(*) FROM moves") == "12"
    sp.run([PHP, str(ROOT / "tests/move_healing_v2.php"), str(sock)], env=env, check=True)

    sql("INSERT INTO app_users(email,role,status,trainer_id) VALUES('player@example.test','trainer','active',1),('master@example.test','master','active',NULL)")
    php = [PHP, "-d", "pdo_mysql.default_socket="+str(sock)]
    tokens = {actor: sp.check_output([*php, "-r", "require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['email'=>$argv[2]]);",
                                    str(api / "bootstrap.php"), actor+"@example.test"], text=True, env=env) for actor in ["player", "master"]}
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0)); port = listener.getsockname()[1]
    start([*php, "-S", f"127.0.0.1:{port}", str(api / "index.php")])
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def req(body=None, actor="master", status=200, path="/battle/1"):
        headers = {"Content-Type": "application/json", "Authorization": "Bearer "+tokens[actor]}
        if body is not None:
            body = {"requestId": uuid.uuid4().hex, **body}
        request = urllib.request.Request(f"http://127.0.0.1:{port}/api"+path, None if body is None else json.dumps(body).encode(), headers)
        try:
            response = opener.open(request, timeout=10)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            result = json.load(response)
            assert response.status == status, (status, response.status, result)
        return result
    for _ in range(100):
        try:
            req(path="/health"); break
        except urllib.error.URLError:
            time.sleep(.05)
    def state():
        return json.loads(sql("SELECT state_json FROM battle_encounters WHERE id=1"))
    def vitals():
        return sql("SELECT hp_current,will_current,status_condition FROM trainer_pokemon WHERE id=11")
    before_abilities = state()["abilitySelections"]
    for slug, amount in [("recover", 3), ("rest", 5), ("roost", 3)]:
        # A fresh battle round allows another use without unrelated action-limit tests.
        sql("DELETE FROM battle_events WHERE battle_id=1")
        current = state(); current.update(pending={}, healing={}, conditions={}, combatEffects={}, activeKey="u", turnSequence=0)
        sql("UPDATE battle_encounters SET state_json="+quote(json.dumps(current))+" WHERE id=1")
        sql("UPDATE trainer_pokemon SET hp_current=2,will_current=4,status_condition='Sano'")
        r = next(r for r in records if r["slug"] == slug)
        move_id = sql(f"SELECT id FROM trainer_pokemon_moves WHERE move_id={r['id']} AND trainer_pokemon_id=11")
        pending = uuid.uuid4().hex
        req(dict(action="submit", kind="move", key="u", moveId=int(move_id), targets=["u"], requestId=pending,
                 roll=dict(mode="physical", pool=3, faces=[6, 6, 6])), "player")
        if slug == "rest":
            # Immunity introduced after submission must roll back HP, Will, pending and event.
            current = state(); saved = json.loads(json.dumps(current["abilitySelections"]["11"]))
            current["abilitySelections"]["11"]["ability"] = dict(nameEn="Vital Spirit")
            sql("UPDATE battle_encounters SET state_json="+quote(json.dumps(current))+" WHERE id=1")
            before, hp = sql("SELECT state_json FROM battle_encounters WHERE id=1"), vitals()
            event_count = sql("SELECT COUNT(*) FROM battle_events WHERE battle_id=1")
            req(dict(action="resolve", pendingId=pending, activateHealing=True), status=409)
            assert vitals() == hp and sql("SELECT state_json FROM battle_encounters WHERE id=1") == before
            assert sql("SELECT COUNT(*) FROM battle_events WHERE battle_id=1") == event_count
            current["abilitySelections"]["11"] = saved
            sql("UPDATE battle_encounters SET state_json="+quote(json.dumps(current))+" WHERE id=1")
        request_id = uuid.uuid4().hex
        body = dict(action="resolve", pendingId=pending, activateHealing=True, heal=999, requestId=request_id)
        req(body)
        assert vitals().split("\t")[:2] == [str(2+amount), "3"], (slug, vitals())
        assert state()["healing"]["u"] == amount
        after = vitals(); events = sql("SELECT COUNT(*) FROM battle_events WHERE battle_id=1")
        req(body)
        assert vitals() == after and sql("SELECT COUNT(*) FROM battle_events WHERE battle_id=1") == events
        req({**body, "requestId": uuid.uuid4().hex}, status=409)
        assert vitals() == after
        if slug == "rest":
            assert "Sonno" in vitals() and "sleep" in state()["conditions"]["u"]
        if slug == "roost":
            assert state()["combatEffects"]["u"]["groundVulnerableUntil"] == current["round"]
            req(dict(action="next"))
            assert state()["round"] == current["round"]+1 and not state()["healing"]
            followup = uuid.uuid4().hex
            recover = sql("SELECT id FROM trainer_pokemon_moves WHERE move_id=69 AND trainer_pokemon_id=11")
            req(dict(action="submit", kind="move", key="u", moveId=int(recover), targets=["u"], requestId=followup,
                     roll=dict(mode="physical", pool=3, faces=[6, 6, 6])), "player")
            req(dict(action="resolve", pendingId=followup, activateHealing=True))
            assert vitals().split("\t")[:2] == ["8", "2"] and state()["healing"]["u"] == 3
    assert state()["abilitySelections"] == before_abilities
    print("PASS: authenticated submit/physical accuracy/resolve, Rest immunity rollback, request replay, Roost next round, preserved ability selection")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack)

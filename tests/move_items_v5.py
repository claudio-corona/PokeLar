"""Phase-5 move acceptance on socket-only MariaDB."""
import contextlib
import csv
import json
import os
import sys
from pathlib import Path
import secrets
import shutil
import signal
import subprocess as sp
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
PHP = os.environ.get("TEST_PHP", "php")
DB = "pokelar_item_test"


def run(tmp, stack, family, verify=None):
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
                    "--skip-networking", "--tmpdir="+str(tmp), "--pid-file="+str(tmp / "db.pid")])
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
    sql((ROOT / "database/migrations/items_v2/00_schema.sql").read_text())
    package=ROOT / "packages/mosse-v2-v3/v5"
    records=json.loads((package / "02_profili_v5.json").read_text())
    index={r["slug"]:r for r in csv.DictReader((ROOT / "packages/mosse-v2-v3/v2/01_indice_890_mosse.csv").open(encoding="utf-8-sig"),delimiter=";")}
    def quote(v):
        if v is None:return "NULL"
        return "CONVERT(0x"+str(v).encode().hex()+" USING utf8mb4)" if str(v) else "''"
    previous=[]
    v1=json.loads((ROOT/"tests/fixtures/move_effects_v1/move_effects_v1.json").read_text())["records"]
    phase_records=[json.loads(next((package.parent/f"v{n}").glob("02_*.json")).read_text())["records"] for n in (2,3,4)]
    for phase,entries in enumerate([v1,*phase_records],1):
        for r in entries:
            if r.get("state")=="decision_required":continue
            columns={"id":r["id"],"slug":r["slug"],"name_it":r["name_it"],"name_en":r["name_en"]}
            if phase==1:columns["effects_json"]=json.dumps(r["profile"])
            else:
                columns["mechanics_json"]=json.dumps(r["profile"])
                if r.get("added_profile"):columns["effects_json"]=json.dumps(r["added_profile"])
            sql("INSERT INTO moves("+",".join(columns)+") VALUES("+",".join(quote(v) for v in columns.values())+")")
            previous.append(r["id"])
    fingerprint="SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves WHERE id IN ("+",".join(map(str,previous))+") ORDER BY id"
    before=sql(fingerprint)
    for r in records:
        row=index[r["slug"]]
        fields=dict(id=r["id"],slug=r["slug"],name_it=r["name_it"],name_en=r["name_en"],source_page=r["source_page"],target=r["target"],
                    category=row["categoria"],move_type=row["tipo"],power=row["potenza"],accuracy_formula=row["precisione_formula"],
                    accuracy_penalty=row["penalita_precisione"] or None,damage_formula=row["danno_formula"],properties_text=r["properties_text"],
                    reaction=r["reaction"],effect_description=r["effect_description"])
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    seed=(package/"04_seed_SOLO_DOPO_CODEX.sql").read_text()
    count="SELECT COUNT(*) FROM moves WHERE id IN ("+",".join(str(r["id"]) for r in records)+") AND mechanics_json IS NOT NULL"
    sql(seed);assert sql(count)=="0"
    apply=seed.replace("SET @applica=0","SET @applica=1").replace("SET @motore_compatibile=0","SET @motore_compatibile=1")
    sql(seed.replace("SET @applica=0","SET @applica=1"));assert sql(count)=="0"
    a,b=records[:2]
    sql(f"UPDATE moves SET mechanics_json='{{}}' WHERE id={a['id']}")
    sql(apply);assert sql(count)=="1"
    sql(f"UPDATE moves SET mechanics_json=NULL,effect_description='conflitto' WHERE id={a['id']}")
    sql(apply);assert sql(count)=="0"
    sql(f"UPDATE moves SET effect_description={quote(a['effect_description'])} WHERE id={a['id']}")
    sql(apply);assert sql(count)=="33"
    profiles=sql("SELECT id,SHA2(mechanics_json,256) FROM moves ORDER BY id")
    sql(apply);assert sql("SELECT id,SHA2(mechanics_json,256) FROM moves ORDER BY id")==profiles
    assert sql(fingerprint)==before
    print("PASS seed: preview, both gates, conflicts, 33 inserts and idempotence; previous profiles preserved",flush=True)
    if verify is not None:
        verify(sql, quote, sock, env, index)
        return
    for group in (["switcher","transfer","berry","history"] if family=="all" else [family]):
        sql("DELETE FROM battle_events; DELETE FROM battle_encounters; DELETE FROM trainer_inventory; DELETE FROM trainer_pokemon; DELETE FROM trainers;")
        sp.run([PHP,str(ROOT / "tests/move_items_v5.php"),str(sock),group],env=env,check=True)
if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory,contextlib.ExitStack() as stack:
        run(Path(directory),stack,sys.argv[1])

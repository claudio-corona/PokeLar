"""Phase-4 field acceptance and guarded seed on socket-only MariaDB."""
import argparse
import contextlib
import csv
import json
import os
import re
import sys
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
    package=ROOT / "packages/mosse-v2-v3/v4"
    records=json.loads((package / "02_profili_meccaniche_v4.json").read_text())["records"]
    index={r["slug"]:r for r in csv.DictReader((ROOT / "packages/mosse-v2-v3/v2/01_indice_890_mosse.csv").open(encoding="utf-8-sig"),delimiter=";")}
    def quote(v):
        if v is None:return "NULL"
        return "CONVERT(0x"+str(v).encode().hex()+" USING utf8mb4)" if str(v) else "''"
    legacy=json.loads((ROOT / "tests/fixtures/move_effects_v1/move_effects_v1.json").read_text())["records"]
    phase2=json.loads((ROOT / "packages/mosse-v2-v3/v2/02_profili_meccaniche_v2.json").read_text())["records"]
    phase3=[r for r in json.loads((ROOT / "packages/mosse-v2-v3/v3/02_profili_meccaniche_v3.json").read_text())["records"] if r["state"]=="proposto"]
    previous=[]
    for r in [*legacy,*phase2,*phase3,*records]:
        row=index[r["slug"]]
        fields=dict(id=r["id"],slug=r["slug"],name_it=r["name_it"],name_en=r["name_en"],source_page=r.get("source_page"),target=r["target"],
                    category=row["categoria"],move_type=row["tipo"],power=r.get("power",row["potenza"]),accuracy_formula=r.get("accuracy_formula",row["precisione_formula"]),
                    accuracy_penalty=r.get("accuracy_penalty"),damage_formula=r.get("damage_formula",row["danno_formula"]),properties_text=r.get("properties_text",row["proprieta"]),
                    reaction=r.get("reaction",row["reazione"]),effect_description=r.get("effect_description",row["effetto"]))
        if r not in records:
            if "family" in r:fields.update(mechanics_json=json.dumps(r["profile"]),effects_json=json.dumps(r.get("added_profile")) if r.get("added_profile") else None)
            else:fields.update(effects_json=json.dumps(r["profile"]))
            previous.append(r["id"])
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    fingerprint="SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves WHERE id IN ("+",".join(map(str,previous))+") ORDER BY id"
    original=sql(fingerprint)
    seed=(package / "03_seed_SOLO_DOPO_CODEX.sql").read_text()
    count="SELECT COUNT(*) FROM moves WHERE id IN ("+",".join(str(r["id"]) for r in records)+") AND mechanics_json IS NOT NULL"
    sql(seed);assert sql(count)=="0"
    sql(seed.replace("SET @applica := 0","SET @applica := 1"));assert sql(count)=="0"
    apply=seed.replace("SET @applica := 0","SET @applica := 1").replace("SET @motore_compatibile := 0","SET @motore_compatibile := 1")
    sql(apply);assert sql(count)=="55"
    installed=sql("SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves ORDER BY id")
    sql(apply);assert sql("SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves ORDER BY id")==installed
    for r in records:
        assert json.loads(sql(f"SELECT mechanics_json FROM moves WHERE id={r['id']}"))==r["profile"]
        if r["added_profile"]:assert json.loads(sql(f"SELECT effects_json FROM moves WHERE id={r['id']}"))==r["added_profile"]
    print("PASS G03")
    a,b=records[:2]
    sql(f"UPDATE moves SET mechanics_json='{{}}' WHERE id={a['id']}")
    sql(f"UPDATE moves SET mechanics_json=NULL WHERE id={b['id']}")
    sql(apply);assert sql(f"SELECT mechanics_json IS NULL FROM moves WHERE id={b['id']}")=="1"
    sql(f"UPDATE moves SET mechanics_json={quote(json.dumps(a['profile']))},power='conflict' WHERE id={a['id']}")
    sql(apply);assert sql(f"SELECT mechanics_json IS NULL FROM moves WHERE id={b['id']}")=="1"
    sql(f"UPDATE moves SET power={quote(a['power'])} WHERE id={a['id']}");sql(apply)
    assert sql(fingerprint)==original
    print("PASS G04")
    for slug in ("heat-wave", "electro-shot", "temper-flare"):
        row=index[slug]
        fields=dict(id=int(row["id"]),slug=slug,name_it=row["nome"],name_en=row["nome_en"],
                    move_type=row["tipo"],category=row["categoria"],power=row["potenza"],damage_formula=row["danno_formula"])
        sql("INSERT INTO moves ("+",".join(fields)+") VALUES ("+",".join(quote(v) for v in fields.values())+
            ") ON DUPLICATE KEY UPDATE "+",".join(key+"=VALUES("+key+")" for key in fields if key!="id"))
    result=sp.run([PHP,str(ROOT / "tests/move_fields_v4.php"),str(sock)],env=env,text=True,capture_output=True)
    print(result.stdout,end="")
    if result.stderr:print(result.stderr,file=sys.stderr,end="")
    result.check_returncode()
    assert sql(fingerprint)==original,"Runtime changed a V1–V3 profile"
    passed={"G03","G04"}|set(re.findall(r"^PASS ([A-Z]+[0-9]{2})$",result.stdout,re.M))
    expected={r["id"] for r in json.loads((package / "04_test_accettazione.json").read_text())}
    assert len(expected)==89 and passed==expected,(expected-passed,passed-expected)
    print("PASS all 89 v4 acceptance cases; isolated MariaDB, 55 mechanics + 7 groups, V1–V3 unchanged")

if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory,contextlib.ExitStack() as stack:
        run(Path(directory),stack)

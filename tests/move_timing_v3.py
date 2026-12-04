"""Phase-3 timing acceptance and guarded seeds on socket-only MariaDB."""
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


def run(tmp, stack, family):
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
    records = json.loads((ROOT / "packages/mosse-v2-v3/v3/02_profili_meccaniche_v3.json").read_text())["records"]
    def quote(value):
        if value is None: return "NULL"
        return "CONVERT(0x"+str(value).encode().hex()+" USING utf8mb4) COLLATE utf8mb4_unicode_ci" if str(value) else "''"
    columns = ["id","slug","name_it","name_en","source_page","category","move_type","target","power","accuracy_formula","accuracy_penalty","damage_formula","properties_text","reaction","effect_description"]
    for r in records:
        fields = {k:r[k] for k in columns}
        fields.update(mechanics_json=json.dumps(r["profile"]) if r["state"]=="proposto" and family!="all" else None,
                      effects_json=json.dumps(r["added_profile"]) if r["added_profile"] and family!="all" else None)
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    index={r["slug"]:r for r in csv.DictReader((ROOT / "packages/mosse-v2-v3/v2/01_indice_890_mosse.csv").open(encoding="utf-8-sig"),delimiter=";")}
    guards=set()
    if family=="all":
        legacy=json.loads((ROOT / "tests/fixtures/move_effects_v1/move_effects_v1.json").read_text())["records"]
        phase2=json.loads((ROOT / "packages/mosse-v2-v3/v2/02_profili_meccaniche_v2.json").read_text())["records"]
        previous=[]
        for r in [*legacy,*phase2]:
            row=index[r["slug"]]
            fields=dict(id=r["id"],slug=r["slug"],name_it=r["name_it"],name_en=r["name_en"],target=r["target"],
                        category=row["categoria"],move_type=row["tipo"],power=row["potenza"],damage_formula=row["danno_formula"],effect_description=row["effetto"])
            if "family" in r:
                fields.update(mechanics_json=json.dumps(r["profile"]),effects_json=json.dumps(r["added_profile"]) if r["added_profile"] else None)
            else: fields.update(effects_json=json.dumps(r["profile"]))
            sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
            previous.append(r["id"])
        fingerprint="SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves WHERE id IN ("+",".join(map(str,previous))+") ORDER BY id"
        original=sql(fingerprint)
        seed=(ROOT / "packages/mosse-v2-v3/v3/03_seed_SOLO_DOPO_CODEX.sql").read_text()
        assert "SET @applica := 0" in seed and "SET @motore_compatibile := 0" in seed
        sql(seed);assert sql("SELECT COUNT(*) FROM moves WHERE mechanics_json IS NOT NULL")=="54"
        sql(seed.replace("SET @applica := 0","SET @applica := 1"));assert sql("SELECT COUNT(*) FROM moves WHERE mechanics_json IS NOT NULL")=="54"
        apply=seed.replace("SET @applica := 0","SET @applica := 1").replace("SET @motore_compatibile := 0","SET @motore_compatibile := 1")
        result=sql(apply)
        assert sql("SELECT COUNT(*) FROM moves WHERE mechanics_json IS NOT NULL")=="100",result[-700:]
        assert sql("SELECT COUNT(*) FROM moves WHERE effects_json IS NOT NULL")=="220"
        snapshot=sql("SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves ORDER BY id")
        sql(apply)
        assert sql("SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves ORDER BY id")==snapshot
        guards.add("G01");print("PASS G01")
        proposed=[r for r in records if r["state"]=="proposto"]
        first,second=proposed[:2]
        sql(f"UPDATE moves SET mechanics_json='{{}}' WHERE id={first['id']}")
        sql(f"UPDATE moves SET mechanics_json=NULL WHERE id={second['id']}")
        sql(apply);assert sql(f"SELECT mechanics_json IS NULL FROM moves WHERE id={second['id']}")=="1"
        assert sql(f"SELECT mechanics_json FROM moves WHERE id={first['id']}")=="{}"
        sql(f"UPDATE moves SET mechanics_json={quote(json.dumps(first['profile']))},power='incompatible' WHERE id={first['id']}")
        sql(apply);assert sql(f"SELECT mechanics_json IS NULL FROM moves WHERE id={second['id']}")=="1"
        sql(f"UPDATE moves SET power={quote(first['power'])} WHERE id={first['id']}");sql(apply)
        guards.add("G02");print("PASS G02")
        assert sql(fingerprint)==original
        guards.add("G03");print("PASS G03")
        excluded=[r for r in records if r["state"]=="decision_required"]
        assert len(proposed)==46 and len(excluded)==4
        for r in excluded: assert sql(f"SELECT mechanics_json IS NULL AND effects_json IS NULL FROM moves WHERE id={r['id']}")=="1"
        for r in proposed: assert json.loads(sql(f"SELECT mechanics_json FROM moves WHERE id={r['id']}"))==r["profile"]
        guards.add("G04");print("PASS G04")
        print("PASS SQL: 46 v3 mechanics + 5 v1 groups; default/gates, replay, identity/conflict refusal, 211 v1 + 54 v2 unchanged, four exclusions")
    for slug in ["tackle","thunder","earthquake","surf"]:
        if sql("SELECT COUNT(*) FROM moves WHERE slug="+quote(slug))!="0": continue
        row=index[slug]
        fields=dict(id=row["id"],slug=slug,name_it=row["nome"],name_en=row["nome_en"],category=row["categoria"],move_type=row["tipo"],target=row["bersaglio"],power=row["potenza"],accuracy_formula=row["precisione_formula"],damage_formula=row["danno_formula"],properties_text=row["proprieta"],effect_description=row["effetto"])
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    result=sp.run([PHP,str(ROOT / "tests/move_timing_v3.php"),str(sock),family],env=env,text=True,capture_output=True)
    print(result.stdout,end="")
    if result.stderr: print(result.stderr,file=sys.stderr,end="")
    result.check_returncode()
    if family=="all": assert sql(fingerprint)==original,"Runtime changed a pre-existing profile"
    return guards | set(re.findall(r"^PASS ([ACRDG][0-9]{2})$",result.stdout,re.M))

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("family",choices=["multiple","charge","recharge","ongoing","all"])
    family=parser.parse_args().family
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory,contextlib.ExitStack() as stack:
        passed=run(Path(directory),stack,family)
    if family=="all":
        expected={r["id"] for r in json.loads((ROOT / "packages/mosse-v2-v3/v3/04_test_accettazione.json").read_text())}
        assert len(expected)==49 and passed==expected,(expected-passed,passed-expected)
        print("PASS: all 49 v3 acceptance cases on isolated MariaDB")

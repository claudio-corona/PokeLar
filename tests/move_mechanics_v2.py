"""Phase-2 drain/damage/critical acceptance on a fresh socket-only MariaDB."""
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
    records = json.loads((ROOT / "packages/mosse-v2-v3/v2/02_profili_meccaniche_v2.json").read_text())["records"]
    index = {r["slug"]: r for r in csv.DictReader((ROOT / "packages/mosse-v2-v3/v2/01_indice_890_mosse.csv").open(encoding="utf-8-sig"), delimiter=";")}
    def quote(value):
        if value is None: return "NULL"
        return "CONVERT(0x"+str(value).encode().hex()+" USING utf8mb4)" if str(value) else "''"
    for r in records:
        row = index[r["slug"]]
        fields = dict(id=r["id"], slug=r["slug"], name_it=r["name_it"], name_en=r["name_en"],
                      target=r["target"], category=row["categoria"], move_type=row["tipo"], power=r["power"],
                      accuracy_formula=row["precisione_formula"], damage_formula=r["damage_formula"],
                      effect_description=r["effect_description"], properties_text=r["properties_text"],
                      accuracy_penalty=row["penalita_precisione"] or None, reaction=r["reaction"], source_page=str(r["source_page"]),
                      mechanics_json=None if family == "all" else json.dumps(r["profile"]),
                      effects_json=json.dumps(r["added_profile"]) if r["added_profile"] and family != "all" else None)
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    if family == "all":
        legacy = json.loads((ROOT / "tests/fixtures/move_effects_v1/move_effects_v1.json").read_text())["records"]
        for r in legacy:
            row = index[r["slug"]]
            sql("INSERT INTO moves(id,slug,name_it,name_en,target,category,move_type,power,damage_formula,effect_description,effects_json) VALUES("+
                ",".join(quote(v) for v in [r["id"],r["slug"],r["name_it"],r["name_en"],r["target"],row["categoria"],row["tipo"],row["potenza"],row["danno_formula"],row["effetto"],json.dumps(r["profile"])])+")")
        legacy_ids = ",".join(str(r["id"]) for r in legacy)
        fingerprint = "SELECT id,SHA2(effects_json,256) FROM moves WHERE id IN ("+legacy_ids+") ORDER BY id"
        original_v1 = sql(fingerprint)
        schema = (ROOT / "packages/mosse-v2-v3/v2/03_schema_SOLO_DOPO_CODEX.sql").read_text()
        sql(schema); sql(schema)
        seed = (ROOT / "packages/mosse-v2-v3/v2/04_seed_SOLO_DOPO_CODEX.sql").read_text()
        assert "SET @applica := 0" in seed and "SET @motore_compatibile := 0" in seed
        sql(seed)
        assert sql("SELECT COUNT(*) FROM moves WHERE mechanics_json IS NOT NULL") == "0"
        sql(seed.replace("SET @applica := 0", "SET @applica := 1"))
        assert sql("SELECT COUNT(*) FROM moves WHERE mechanics_json IS NOT NULL") == "0"
        apply = seed.replace("SET @applica := 0", "SET @applica := 1").replace("SET @motore_compatibile := 0", "SET @motore_compatibile := 1")
        result = sql(apply)
        assert sql("SELECT COUNT(*) FROM moves WHERE mechanics_json IS NOT NULL") == "54", result[-600:]
        assert sql("SELECT COUNT(*) FROM moves WHERE effects_json IS NOT NULL") == "215"
        expected = sql("SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves ORDER BY id")
        sql(apply)
        assert sql("SELECT id,SHA2(mechanics_json,256),SHA2(effects_json,256) FROM moves ORDER BY id") == expected
        first, second = records[0], records[1]
        sql(f"UPDATE moves SET mechanics_json='{{}}' WHERE id={first['id']}")
        sql(f"UPDATE moves SET mechanics_json=NULL WHERE id={second['id']}")
        sql(apply)
        assert sql(f"SELECT mechanics_json FROM moves WHERE id={first['id']}") == "{}"
        assert sql(f"SELECT mechanics_json IS NULL FROM moves WHERE id={second['id']}") == "1"
        sql(f"UPDATE moves SET mechanics_json={quote(json.dumps(first['profile']))},source_page='incompatible' WHERE id={first['id']}")
        sql(apply)
        assert sql(f"SELECT mechanics_json IS NULL FROM moves WHERE id={second['id']}") == "1"
        sql(f"UPDATE moves SET source_page={quote(first['source_page'])} WHERE id={first['id']}")
        sql(apply)
        assert sql("SELECT COUNT(*) FROM moves WHERE mechanics_json IS NOT NULL") == "54"
        assert sql(fingerprint) == original_v1
        invalid = sp.run([*client, DB], input=f"UPDATE moves SET mechanics_json='not-json' WHERE id={first['id']}", text=True, env=env, capture_output=True)
        assert invalid.returncode != 0
        for r in records:
            assert json.loads(sql(f"SELECT mechanics_json FROM moves WHERE id={r['id']}")) == r["profile"]
        print("PASS SQL: additive/idempotent schema, 54 mechanics + 4 v1 groups, dry-run, compatibility gate, replay, identity/conflict guards, 211 v1 preserved")
        row = index["flare-blitz"]
        fields = dict(id=row["id"],slug=row["slug"],name_it=row["nome"],name_en=row["nome_en"],category=row["categoria"],
                      move_type=row["tipo"],power=row["potenza"],target=row["bersaglio"],damage_formula=row["danno_formula"],
                      properties_text=row["proprieta"],effect_description=row["effetto"])
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    result = sp.run([PHP, str(ROOT / "tests/move_mechanics_v2.php"), str(sock), family], env=env, text=True, capture_output=True)
    print(result.stdout, end="")
    if result.stderr: print(result.stderr, file=sys.stderr, end="")
    result.check_returncode()
    return set(re.findall(r"^PASS ([DMCR][0-9]{2})$", result.stdout, re.M))

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("family", choices=["drain", "damage", "critical", "all"])
    family = parser.parse_args().family
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        passed = run(Path(directory), stack, family)
    if family == "all":
        regression = sp.run([sys.executable, str(ROOT / "tests/move_healing_v2.py")], text=True, capture_output=True)
        print(regression.stdout, end="")
        if regression.stderr: print(regression.stderr, file=sys.stderr, end="")
        regression.check_returncode()
        passed |= set(re.findall(r"^PASS ([HR][0-9]{2})$", regression.stdout, re.M))
        expected = {r["id"] for r in json.loads((ROOT / "packages/mosse-v2-v3/v2/05_test_accettazione.json").read_text())["cases"]}
        assert len(expected) == 40 and passed == expected, (expected - passed, passed - expected)
        print("PASS: all 40 v2 acceptance cases executed against production PHP on isolated MariaDB")

"""Phase-5 move acceptance on socket-only MariaDB."""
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
    package=ROOT / "packages/mosse-v2-v3/v5"
    records=json.loads((package / "02_profili_v5.json").read_text())
    index={r["slug"]:r for r in csv.DictReader((ROOT / "packages/mosse-v2-v3/v2/01_indice_890_mosse.csv").open(encoding="utf-8-sig"),delimiter=";")}
    def quote(v):
        if v is None:return "NULL"
        return "CONVERT(0x"+str(v).encode().hex()+" USING utf8mb4)" if str(v) else "''"
    for r in records:
        row=index[r["slug"]]
        fields=dict(id=r["id"],slug=r["slug"],name_it=r["name_it"],name_en=r["name_en"],source_page=r["source_page"],target=r["target"],
                    category=row["categoria"],move_type=row["tipo"],power=row["potenza"],accuracy_formula=row["precisione_formula"],
                    accuracy_penalty=row["penalita_precisione"] or None,damage_formula=row["danno_formula"],properties_text=r["properties_text"],
                    reaction=r["reaction"],effect_description=r["effect_description"],mechanics_json=json.dumps(r["profile"]))
        sql("INSERT INTO moves("+",".join(fields)+") VALUES("+",".join(quote(v) for v in fields.values())+")")
    sp.run([PHP,str(ROOT / "tests/move_items_v5.php"),str(sock),family],env=env,check=True)
if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory,contextlib.ExitStack() as stack:
        run(Path(directory),stack,sys.argv[1])

"""Targeted item-profile tests on a fresh socket-only MariaDB."""
import secrets, contextlib, json, os, re, signal, shutil, subprocess as sp, tempfile, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
PHP = os.environ.get("TEST_PHP","php")
DB = "pokelar_item_test"
def run(tmp,stack):
    data = tmp / "data"
    sock = tmp / "maria.sock"
    api = tmp / "web/public/api"
    shutil.copytree(ROOT / "public/api", api, ignore=shutil.ignore_patterns("*.local.php"))
    env = {k: os.environ[k] for k in ("PATH", "LD_LIBRARY_PATH") if k in os.environ}
    env.update(DB_HOST="localhost", DB_NAME=DB, DB_USER="root", SESSION_SECRET=secrets.token_hex(32),
               MASTER_EMAILS="master@example.test", PHP_CLI_SERVER_WORKERS="4", HOME=str(tmp))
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

    sp.run(["mariadb-install-db", "--no-defaults", *base, "--datadir="+str(data),
            "--auth-root-authentication-method=normal", "--skip-test-db"], env=env, check=True, stdout=log, stderr=log)
    server = start(["mariadbd", "--no-defaults", *base, "--datadir="+str(data), "--socket="+str(sock),
                    "--skip-networking", "--pid-file="+str(tmp/"db.pid")])
    client = ["mariadb","--no-defaults","--protocol=SOCKET","--socket="+str(sock),"-uroot","-NB"]
    def sql(statement):
        return sp.check_output([*client, DB], input=statement, text=True, env=env).strip()
    for _ in range(200):
        if sock.exists() and sp.run([*client,"-e","SELECT 1"], env=env, capture_output=True).returncode == 0:
            break
        assert server.poll() is None
        time.sleep(.05)
    sp.run([*client,"-e","CREATE DATABASE "+DB+" CHARACTER SET utf8mb4"], env=env, check=True)
    for path in [ROOT/"database/schema.sql",ROOT/"database/01_upgrade_database.sql",
                 *[p for p in sorted((ROOT/"database/migrations").glob("20*.sql")) if p.name != "2026_12_02_item_use_data.sql"],ROOT/"database/02_item_effects_upgrade.sql"]:
        sql(path.read_text())
    sql((ROOT/"database/migrations/items_v2/00_schema.sql").read_text())
    for name in ("02_potenziatori_tipo_18.json","03_integratori_proposta.json"):
        for record in json.loads((ROOT/"tests/fixtures/items_v2"/name).read_text()):
            q=lambda value: "CONVERT(0x"+value.encode().hex()+" USING utf8mb4)"
            sql(f"INSERT INTO items(id,slug,name,effect,is_consumable) VALUES({record['id']},{q(record['slug'])},{q(record['nome'])},{q(record['effetto_dump'])},1)")
    for file in ("02_seed_potenziatori_DOPO_SUPPORTO.sql","03_seed_vitamine_DOPO_SUPPORTO.sql","04_seed_caramella_rara_DOPO_SUPPORTO.sql"):
        seed=(ROOT/"database/migrations/items_v2"/file).read_text()
        sql(seed)
        sql(seed.replace("SET @applica := 0","SET @applica := 1").replace("SET @motore_compatibile := 0","SET @motore_compatibile := 1"))
        sql(seed.replace("SET @applica := 0","SET @applica := 1").replace("SET @motore_compatibile := 0","SET @motore_compatibile := 1"))
    assert sql("SELECT COUNT(*) FROM items WHERE effect_definitions_json IS NOT NULL")=="18"
    assert sql("SELECT COUNT(*) FROM items WHERE use_profile_json IS NOT NULL")=="8"
    sp.run([PHP,str(ROOT/"tests/items_v2.php"),str(sock)],env=env,check=True)
if __name__=="__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack)

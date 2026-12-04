"""Targeted move-profile tests on a fresh socket-only MariaDB."""
import sys
import secrets, contextlib, json, os, re, signal, shutil, subprocess as sp, tempfile, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
PHP = os.environ.get("TEST_PHP","php")
DB = "pokelar_item_test"
def run(tmp,stack,test="campaign_time.php"):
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
    sql("""INSERT INTO items(slug,name,category,effect,use_profile_json) VALUES('giratina','Giratina','Dolci','Aumenta di 1 la Forza per un giorno.','{"target":"pokemon","effects":[{"type":"healing","amount":1}]}')""")
    correction=(ROOT/"database/migrations/campaign_giratina_profile.sql").read_text()
    sql(correction)
    assert sql("SELECT JSON_UNQUOTE(JSON_EXTRACT(use_profile_json,'$.effects[0].type')) FROM items WHERE slug='giratina'") == "campaignTrait"
    sql(correction)
    sql("DELETE FROM items WHERE slug='giratina'")
    sp.run([PHP,str(ROOT/"tests"/test),str(sock)],env=env,check=True)
if __name__=="__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack,sys.argv[1] if len(sys.argv)>1 else "campaign_time.php")

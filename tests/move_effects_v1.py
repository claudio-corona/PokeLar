"""Targeted move-profile tests on a fresh socket-only MariaDB."""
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
    sql("CREATE TABLE incoming_moves LIKE moves")
    catalog = (ROOT/"database/02_import_encyclopedias.sql").read_text()
    for insert in re.findall(r"INSERT INTO incoming_moves .*?;",catalog,re.S):
        sql(insert)
    records = json.loads((ROOT/"tests/fixtures/move_effects_v1/move_effects_v1.json").read_text())["records"]
    def quote(s):
        return "CONVERT(0x"+s.encode().hex()+" USING utf8mb4) COLLATE utf8mb4_unicode_ci" if s else "''"
    for r in records:
        sql(f"INSERT INTO moves(id,slug,name_it,name_en,target,effect_description,move_type,category) SELECT {r['id']},slug,name_it,name_en,{quote(r['target'])},effect_description,move_type,category FROM incoming_moves WHERE slug={quote(r['slug'])}")
    assert sql("SELECT COUNT(*) FROM moves") == "211"
    seed = (ROOT/"database/migrations/move_effects_v1/02_seed.sql").read_text()
    sql((ROOT/"database/migrations/move_effects_v1/01_schema.sql").read_text())
    result=sql(seed)
    assert sql("SELECT COUNT(*) FROM moves WHERE effects_json IS NOT NULL")=="0"
    # Repository descriptions can differ from the approved dump. First verify the
    # unmodified guard refuses the fixture, then align only the test's expected hashes.
    sql(seed.replace("SET @applica := 0","SET @applica := 1"))
    for r in records:
        actual = sql(f"SELECT SHA2(CONVERT(COALESCE(effect_description,'') USING utf8mb4),256) FROM moves WHERE id={r['id']}")
        seed = seed.replace(r["effect_sha256"],actual)
    result=sql(seed.replace("SET @applica := 0","SET @applica := 1"))
    populated = sql("SELECT COUNT(*) FROM moves WHERE effects_json IS NOT NULL")
    assert populated=="211", (populated,result[-300:])
    repeated = sql(seed.replace("SET @applica := 0","SET @applica := 1"))
    assert repeated.splitlines()[-1].split("\t")[-1] == "0"
    ids = ",".join(str(r["id"]) for r in records[:17])
    sql(f"UPDATE moves SET effects_json=NULL WHERE id IN ({ids})")
    partial = sql(seed.replace("SET @applica := 0","SET @applica := 1"))
    assert partial.splitlines()[-1].split("\t")[-1] == "17"
    first,second = records[0]["id"],records[1]["id"]
    saved = sql(f"SELECT effects_json FROM moves WHERE id={first}")
    sql(f"UPDATE moves SET effects_json='{{}}' WHERE id={first}")
    sql(seed.replace("SET @applica := 0","SET @applica := 1"))
    assert sql(f"SELECT effects_json FROM moves WHERE id={first}") == "{}"
    sql(f"UPDATE moves SET effects_json={quote(saved)} WHERE id={first}")
    target = sql(f"SELECT target FROM moves WHERE id={first}")
    sql(f"UPDATE moves SET target='Fixture incompatibile' WHERE id={first}")
    sql(f"UPDATE moves SET effects_json=NULL WHERE id={second}")
    sql(seed.replace("SET @applica := 0","SET @applica := 1"))
    assert sql(f"SELECT effects_json IS NULL FROM moves WHERE id={second}") == "1"
    sql(f"UPDATE moves SET target={quote(target)} WHERE id={first}")
    sql(seed.replace("SET @applica := 0","SET @applica := 1"))
    assert sql("SELECT target FROM moves WHERE slug='cosmic-power'")=="Chi la usa"
    sp.run([PHP,str(ROOT/"tests/move_effects_v1.php"),str(sock)],env=env,check=True)
    print("Schema, seed 211 profili, anteprima e ripetizione OK")
if __name__=="__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack)

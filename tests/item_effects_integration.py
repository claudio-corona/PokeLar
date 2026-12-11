"""Integration suite. Creates its own MariaDB and a temporary copy of the HTTP API."""
import concurrent.futures
import contextlib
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


def run_fixture(tmp, stack):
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
    # Retry schema changes and reverse them before creating any test profiles.
    for path in ("02_item_effects_upgrade.sql","migrations/item_effects_verify.sql","migrations/item_effects_rollback.sql","02_item_effects_upgrade.sql"):
        sql((ROOT/"database"/path).read_text())
    assert sql("SELECT @@skip_networking") == "1"
    sql("""INSERT INTO trainers(id,trnr_code,name,hp_current,vitality) VALUES (1,'A','Uno',1,3),(2,'B','Due',1,1);
        INSERT INTO app_users(email,role,status,trainer_id) VALUES ('player@example.test','trainer','active',1),
        ('other@example.test','trainer','active',2),('blocked@example.test','trainer','revoked',1),('master@example.test','master','active',NULL);
        INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,hp_base,stats_json,status_condition,hunger_percent)
        VALUES (11,1,'Alpha',1,4,'{"vit":3,"ins":2}','Avvelenato, Paralisi',50),(22,2,'Beta',1,4,NULL,'Sano',NULL);""")
    php = [PHP,"-d","pdo_mysql.default_socket="+str(sock)]
    def token(actor):
        return sp.check_output([*php,"-r","require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['email'=>$argv[2]]);",
                                str(api/"bootstrap.php"),actor+"@example.test"], text=True, env=env)
    tokens = {x:token(x) for x in ("player","other","blocked","master")}
    with socket.socket() as listener:
        listener.bind(("127.0.0.1",0))
        port = listener.getsockname()[1]
    trace = tmp/"connect.trace"
    start(["strace","-f","-qq","-s","256","-e","trace=connect","-o",str(trace),*php,"-S",f"127.0.0.1:{port}",str(api/"index.php")])
    host = f"http://127.0.0.1:{port}/api"
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def req(path, body=None, actor="player", status=200, method=None):
        headers = {"Content-Type":"application/json"}
        if actor: headers["Authorization"] = "Bearer "+tokens[actor]
        request = urllib.request.Request(host+path, None if body is None else json.dumps(body).encode(),headers,method=method)
        try:
            response = opener.open(request,timeout=10)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            result = json.load(response)
            assert response.status == status, (path,status,response.status,result)
        return result

    for _ in range(100):
        try:
            health = req("/health")
            break
        except urllib.error.URLError:
            time.sleep(.05)
    assert health["dbConnected"] and health["schemaReady"], health
    # Capture startup before exercising any gameplay requests. A Linux
    # loopback-only network namespace may have libc address-selection probes
    # to port 0 on localhost; they do not contact an external service.
    startup_lines = [line for line in trace.read_text().splitlines() if "connect(" in line]
    loopback_only = {name for _, name in socket.if_nameindex()} == {"lo"}
    assert "Asset" in req("/media/asset/999",status=404)["error"]
    req("/items/use",{},None,401)
    req("/items/use",{},"blocked",403)
    req("/admin/items",{"name":"Test"},status=403)
    print("Router, health, Media, autorizzazioni OK")

    def configure(name, effects, target="pokemon", **extra):
        return req("/admin/items", {"name":name,"useProfile":{"target":target,"effects":effects},**extra},"master")["dbId"]
    effects = [{"type":"healing","amount":2},{"type":"cure","condition":"poison"},{"type":"hunger","amount":-10}]
    food = configure("Minestra", effects)
    req("/admin/items",{"dbId":food,"name":"Da rifiutare","useProfile":{"target":"pokemon","effects":[{"type":"unknown"}]}},"master",422)
    assert sql(f"SELECT name FROM items WHERE id={food}") == "Minestra"
    sql(f"INSERT INTO mensa_items(slug,item_id,item_name,available,stock_qty) VALUES ('minestra',{food},'Minestra',1,3)")
    before = sql("SELECT pokedollars FROM trainers WHERE id=1")
    denied = req("/mensa/purchase",{"itemName":"Minestra","quantity":2},status=409)
    assert denied["code"] == "LOCATION_SERVICE_REQUIRED"
    req("/warehouse/withdraw",{"itemName":"Minestra","quantity":2},status=409)
    assert sql("SELECT stock_qty FROM mensa_items WHERE slug='minestra'") == "3"
    assert sql("SELECT COUNT(*) FROM mensa_transactions") == "0"
    assert sql("SELECT pokedollars FROM trainers WHERE id=1") == before
    # Food already in inventory (e.g. historic grant). Distribution is R04-D.
    sql(f"INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,quantity) VALUES (1,{food},'BORSA',0,'Minestra',2)")
    stock = next(r for r in req("/trainers/me")["trainer"]["borsaItems"] if r["name"]=="Minestra")
    def command(row, pokemon=11):
        return {"inventoryId":row["dbId"],"revision":row["useRevision"],"requestId":str(uuid.uuid4()),"pokemonId":pokemon}
    body = command(stock)
    def use(b, actor="player", status=200, method=None):
        return req("/items/use",b,actor,status)
    use(dict(body,trainerId=2),status=409)
    use(body,"other",409)
    use(dict(body,pokemonId=22),status=409)
    use(dict(body,pokemonId=None),status=409)
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        results = list(pool.map(lambda _:use(body), range(2)))
    assert results[0]["changes"] == results[1]["changes"] and len(results[0]["changes"]) == 3
    assert sql("SELECT hp_current,status_condition,hunger_percent FROM trainer_pokemon WHERE id=11") == "3\tParalisi\t40"
    assert sql("SELECT COUNT(*) FROM operation_logs WHERE action='item_use'") == "1"
    assert sql("SELECT quantity FROM trainer_inventory WHERE id="+str(stock["dbId"])) == "1"
    use(dict(body,requestId=str(uuid.uuid4())),status=409)
    use(dict(body,pokemonId=22),status=409)
    print("Mensa, bersagli, effetti multipli, consumo e richieste concorrenti OK")

    def inventory(name):
        return next(r for r in req("/trainers/me")["trainer"]["borsaItems"] if r["name"]==name)
    # A missing second resource fails after the dose was debited.
    # Historical mixed profile: not permitted in new configuration.
    legacy={"target":"pokemon","effects":[effects[0],{"type":"happiness","amount":1}]}
    req("/admin/items",{"dbId":food,"name":"Minestra","useProfile":legacy},"master",422)
    sql("UPDATE items SET use_profile_json=CONVERT(0x"+json.dumps(legacy).encode().hex()+" USING utf8mb4) WHERE id="+str(food))
    use(command(inventory("Minestra")),status=409)
    assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=11") == "3"
    assert inventory("Minestra")["quantity"] == 1
    assert sql("SELECT COUNT(*) FROM item_use_receipts") == "1"

    potion = configure("Bevanda di prova",[{"type":"healing","amount":1}],"trainer",defaultMaxUses=2)
    sql(f"""INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,quantity,max_uses,used_count)
          VALUES (1,{potion},'BORSA',4,'Bevanda di prova',2,2,1)""")
    initial = command(inventory("Bevanda di prova"),None)
    def independent(_):
        try:
            use(dict(initial,requestId=str(uuid.uuid4())))
            return 200
        except AssertionError as e:
            assert e.args[0][2] == 409, e
            return 409
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(independent, range(2))) == [200,409]
    for _ in range(2): use(command(inventory("Bevanda di prova"),None))
    end = inventory("Bevanda di prova")
    assert [u["usedCount"] for u in end["units"]] == [2,2] and end["quantity"] == 2
    use(command(end,None),status=409)
    assert sql("SELECT hp_current FROM trainers WHERE id=1") == "4"

    # Force a real DB error after all three writes: stock, target and receipt.
    configure("Minestra",[effects[0]],dbId=food)
    sql("CREATE TRIGGER reject_test_log BEFORE INSERT ON operation_logs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT='fixture'")
    before = sql("SELECT COUNT(*) FROM item_use_receipts")
    use(command(inventory("Minestra")),status=500)
    sql("DROP TRIGGER reject_test_log")
    assert inventory("Minestra")["quantity"] == 1 and sql("SELECT hp_current FROM trainer_pokemon WHERE id=11") == "3"
    assert sql("SELECT COUNT(*) FROM item_use_receipts") == before
    print("Rollback applicativo e SQL, dosi legacy e units_json OK")

    configure("Infuso personalizzato",[{"type":"healing","amount":20}],"trainer",isConsumable=False)
    sql("INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity) VALUES(1,'BORSA',7,'Infuso personalizzato',1)")
    use(command(inventory("Infuso personalizzato"),None))
    assert inventory("Infuso personalizzato")["quantity"] == 1
    assert sql("SELECT hp_current FROM trainers WHERE id=1") == "7"
    sql("INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity) VALUES (1,'TASCA',1,'Oggetto manuale',1)")
    manual = inventory("Oggetto manuale")
    assert manual["useProfile"] is None
    use(command(manual,None),status=409)
    assert inventory("Oggetto manuale")["quantity"] == 1
    print("Articolo senza ID, riutilizzabile, HP derivati e articolo manuale OK")
    sql("""INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity,units_json) VALUES
        (1,'HEALING',1,'Superpozione',2,'[{"unitIndex":1,"usedCount":3,"maxUses":4},{"unitIndex":2,"usedCount":0,"maxUses":4}]'),
        (1,'HEALING',2,'Antidoto',1,NULL),(1,'BORSA',9,'Lemonsoda',1,NULL);
        UPDATE trainer_pokemon SET hp_current=0,status_condition='Avvelenato, Iperavvelenamento, Paralisi' WHERE id=11""")
    # Baseline medicine engine permits stabilization at 0 HP, not awakening.
    # Check that this consumes doses once and records treatment, then reset only
    # the synthetic fixture for the separate conscious multi-bottle scenario.
    body = dict(command(inventory("Superpozione")),units=3)
    result = use(body)
    assert any("rimane svenuto" in change for change in result["changes"])
    assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=11") == "0"
    assert sql("SELECT JSON_CONTAINS_PATH(battle_profile_json,'one','$.potionStabilization') FROM trainer_pokemon WHERE id=11") == "1"
    stock = inventory("Superpozione")
    assert stock["quantity"] == 1 and stock["units"] == [{"unitIndex":2,"usedCount":2,"maxUses":4}]
    use(body)
    assert inventory("Superpozione")["units"] == stock["units"]
    assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=11") == "0"
    sql("""UPDATE trainer_inventory SET quantity=2,used_count=3,max_uses=4,
        units_json='[{"unitIndex":1,"usedCount":3,"maxUses":4},{"unitIndex":2,"usedCount":0,"maxUses":4}]'
        WHERE trainer_id=1 AND item_name='Superpozione';
        UPDATE trainer_pokemon SET hp_current=1,battle_profile_json=JSON_REMOVE(battle_profile_json,'$.potionStabilization') WHERE id=11""")
    use(dict(command(inventory("Superpozione")),units=3))
    stock = inventory("Superpozione")
    assert stock["quantity"] == 1 and stock["units"] == [{"unitIndex":2,"usedCount":2,"maxUses":4}]
    moved = req(f"/trainers/me/inventory/{stock['dbId']}/pocket",{"section":"TASCA","quantity":1})
    stock = next(r for r in moved["items"] if r["dbId"]==stock["dbId"])
    assert stock["section"] == "TASCA" and stock["units"][0]["usedCount"] == 2
    use(dict(command(stock),units=2))
    assert sql("SELECT COUNT(*) FROM trainer_inventory WHERE item_name='Superpozione'") == "0"
    use(command(inventory("Antidoto")))
    assert sql("SELECT status_condition FROM trainer_pokemon WHERE id=11") == "Paralisi"
    original = sql("SELECT hp_current FROM trainer_pokemon WHERE id=11")
    result = use(command(inventory("Lemonsoda")))
    assert "6 HP" in result["changes"][0] and inventory("Lemonsoda")["quantity"] == 0
    assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=11") == original
    print("Svenimento, flaconi multipli, antidoto selettivo e ora di riposo manuale OK")
    # New category names on old inventory copies inherit catalog actions and profiles.
    sql("""INSERT INTO items(slug,name,category,effect,is_consumable) VALUES
        ('cioccolato','Cioccolato','Dolci','Ripristina fino a 1 PS.',1),
        ('esamiele','Esamiele','Dolci','Aumenta di 1 la Vitalità per un giorno.',1);
        INSERT INTO mensa_items(slug,item_name,available) VALUES ('cioccolato','Cioccolato',1);
        INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity,category)
        VALUES (1,'BORSA',15,'Cioccolato',2,'Sweets'),(1,'BORSA',16,'Esamiele',1,'Sweets');
        UPDATE trainer_pokemon SET hp_current=1,happiness='2',happiness_percent=64 WHERE id=11""")
    migration = (ROOT/"database/migrations/2026_12_02_item_use_data.sql").read_text()
    sql(migration)
    sql(migration)
    chocolate = inventory("Cioccolato")
    assert chocolate["category"] == "Dolci" and chocolate["useAction"] == "Mangia"
    use(command(chocolate))
    assert inventory("Cioccolato")["quantity"] == 1
    assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=11") == "2"
    sql("UPDATE trainers SET hp_current=1 WHERE id=1")
    use(command(inventory("Cioccolato"),None))
    assert inventory("Cioccolato")["quantity"] == 0
    assert sql("SELECT hp_current FROM trainers WHERE id=1") == "2"
    sql("UPDATE trainers SET hp_current=7 WHERE id=1")
    assert sql("SELECT COUNT(*) FROM mensa_items WHERE slug='cioccolato' AND item_id IS NOT NULL") == "1"
    manual = inventory("Esamiele")
    use(command(manual))
    assert inventory("Esamiele")["quantity"] == 0
    assert sql("SELECT stats_json FROM trainer_pokemon WHERE id=11") == '{"vit":3,"ins":2}'
    configure("Premio",[{"type":"happinessScore","amount":1}])
    sql("INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity) VALUES(1,'BORSA',17,'Premio',1)")
    use(command(inventory("Premio")))
    assert sql("SELECT happiness,happiness_percent FROM trainer_pokemon WHERE id=11") == "3\t64"
    print("Categorie italiane, vecchie copie senza ID, Mangia, cura, SQL idempotente e Felicità distinta OK")
    sp.run([*php,str(ROOT/"tests/item_medicine_battle.php"),str(sock)],env=env,check=True)
    req("/admin/campaign/time",{"day":0,"phase":0,"expectedRevision":0},status=403)
    req("/admin/campaign/feed",{"expectedRevision":0},None,401)
    req("/admin/campaign/time",{"day":0,"phase":0,"expectedRevision":0},"master",method="PUT")
    configure("Snack temporale",[{"type":"campaignTrait","stat":"str","amount":1,"delayHours":0,"durationHours":24}],"either")
    sql("INSERT INTO trainer_inventory(trainer_id,section,slot_index,item_name,quantity) VALUES(1,'BORSA',25,'Snack temporale',2)")
    use(command(inventory("Snack temporale"),None))
    trainer = req("/trainers/me")["trainer"]["trainerStatus"]
    assert trainer["stats"]["strength"] == trainer["baseStats"]["strength"] + 1
    assert trainer["campaignEffects"][0]["effect"]["durationHours"] == 24
    req("/admin/campaign/feed",{"expectedRevision":1},"master",method="PUT")
    assert inventory("Snack temporale")["quantity"] == 1
    req("/admin/campaign/time",{"day":0,"phase":1,"expectedRevision":2},"master",method="PUT")
    saved = req("/master/bootstrap",actor="master")["encyclopedias"]["items"]
    profile = next(row["useProfile"] for row in saved if row["name"]=="Snack temporale")
    assert profile["effects"][0]["durationHours"] == 24 and profile["effects"][0]["delayHours"] == 0
    print("API Master protette, salvataggio/rilettura timing, consumo e proiezione della scheda OK")
    lines = [line for line in trace.read_text().splitlines() if "connect(" in line]
    assert lines[:len(startup_lines)] == startup_lines, "startup trace changed"
    def private_socket(line):
        return "AF_UNIX" in line and (str(sock) in line or ("/var/run/nscd/socket" in line and "ENOENT" in line))
    def startup_loopback_probe(line):
        return loopback_only and (
            'sa_family=AF_INET, sin_port=htons(0), sin_addr=inet_addr("127.0.0.1")' in line or
            'sa_family=AF_INET6, sin6_port=htons(0)' in line and 'inet_pton(AF_INET6, "::1"' in line
        )
    unexpected = [line for i,line in enumerate(lines) if not private_socket(line) and
                  not (i < len(startup_lines) and startup_loopback_probe(line))]
    assert lines and any(str(sock) in line for line in lines), "missing MariaDB socket trace"
    assert not unexpected, unexpected
    print("Connessioni PHP verificate: esclusivamente il socket MariaDB privato durante le operazioni; eventuali probe localhost porta 0 solo all’avvio in namespace isolato.")

if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run_fixture(Path(directory),stack)

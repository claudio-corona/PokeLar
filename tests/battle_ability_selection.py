"""Selected battle abilities on a fresh socket-only MariaDB."""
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
    sp.run([PHP,str(ROOT/"tests/battle_ability_selection.php"),str(sock)],env=env,check=True)
    # Exercise the actual authenticated routes, using only the disposable database.
    import socket,urllib.request,urllib.error,uuid
    sql("""INSERT INTO app_users(email,role,status,trainer_id) VALUES
      ('player@example.test','trainer','active',1),('other@example.test','trainer','active',3),('master@example.test','master','active',NULL)""")
    def member(key,pokemon,trainer,player):
        return dict(key=key,pokemonId=pokemon,trainerId=trainer,team='A' if player else 'B',active=True,name=key,
                    kind='pokemon',sourceId=pokemon,isPlayer=player,isPokemon=True,visible=True,publicName=key,photo=None,initiative=None,modifiers=[])
    battle=dict(round=1,participants={'p':member('p',11,1,True),'n':member('n',22,2,False)},pending={},effects={},
                activeKey=None,allowNormal=False,moduleRules={},moduleGrants={})
    raw=json.dumps(battle).encode().hex()
    sql(f"INSERT INTO battle_encounters(id,name,status,state_json) VALUES(2,'Selection HTTP','draft',CONVERT(0x{raw} USING utf8mb4))")
    sql("INSERT INTO battle_memberships(battle_id,trainer_id) VALUES(2,1)")
    permanent=sql("SELECT JSON_ARRAYAGG(JSON_ARRAY(id,trainer_pokemon_id,ability_id,ability_name,is_active)) FROM trainer_pokemon_abilities")
    php=[PHP,'-d','pdo_mysql.default_socket='+str(sock)]
    tokens={actor:sp.check_output([*php,'-r',"require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['email'=>$argv[2]]);",str(api/'bootstrap.php'),actor+'@example.test'],text=True,env=env) for actor in ['player','other','master']}
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0));port=listener.getsockname()[1]
    trace=tmp/'connect.trace'
    start(['strace','-f','-qq','-s','256','-e','trace=connect','-o',str(trace),*php,'-S',f'127.0.0.1:{port}',str(api/'index.php')])
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def req(path,body=None,actor='player',status=200):
        headers={'Content-Type':'application/json'}
        if actor:headers['Authorization']='Bearer '+tokens[actor]
        if body is not None:body={'requestId':uuid.uuid4().hex,**body}
        r=urllib.request.Request(f'http://127.0.0.1:{port}/api'+path,None if body is None else json.dumps(body).encode(),headers)
        try:response=opener.open(r,timeout=10)
        except urllib.error.HTTPError as error:response=error
        with response:
            data=json.load(response);assert response.status==status,(path,status,response.status,data)
        return data
    for _ in range(100):
        try:req('/health');break
        except urllib.error.URLError:time.sleep(.05)
    # Match the isolated item-effects fixture: allow libc address-selection
    # probes only in a loopback-only namespace and only before gameplay.
    startup_lines=[line for line in trace.read_text().splitlines() if 'connect(' in line]
    loopback_only={name for _,name in socket.if_nameindex()}=={'lo'}
    req('/battle/2',{'action':'select_ability','pokemonId':11,'abilityId':101},None,401)
    draft=req('/battle/me')['battle'];assert draft['status']=='draft' and not draft['state']['abilitySelectionReady']
    assert 'abilitySelections' not in draft['state']
    assert all(r['pokemonId']==11 for r in draft['state']['abilitySelection'])
    req('/battle/2',{'action':'start'},'master',409)
    req('/battle/2',{'action':'select_ability','pokemonId':11,'abilityId':101},'other',403)
    req('/battle/2',{'action':'select_ability','pokemonId':11,'abilityId':101},'master',403)
    req('/battle/2',{'action':'select_ability','pokemonId':22,'abilityId':201},'player',403)
    req('/battle/2',{'action':'select_ability','pokemonId':11,'abilityId':301},'player',409)
    req('/battle/2',{'action':'select_ability','pokemonId':11,'abilityId':101})
    req('/battle/2',{'action':'select_ability','pokemonId':22,'abilityId':201},'master')
    req('/battle/2',{'action':'start'},'master')
    active=req('/battle/me')['battle'];assert active['status']=='active' and active['state']['abilitySelectionReady']
    own=[p for p in active['state']['participants'] if p.get('own') and p.get('pokemon')][0]
    assert len(own['pokemon']['abilities'])==1 and own['pokemon']['abilities'][0]['id']==101
    req('/battle/2',{'action':'select_ability','pokemonId':11,'abilityId':102},'player',409)
    req('/battle/2',{'action':'participant','key':'p','active':False},'master')
    req('/battle/2',{'action':'participant','key':'p','active':True},'master')
    req('/battle/2',{'action':'select_ability','pokemonId':11,'abilityId':102},'player',409)
    assert sql("SELECT JSON_ARRAYAGG(JSON_ARRAY(id,trainer_pokemon_id,ability_id,ability_name,is_active)) FROM trainer_pokemon_abilities")==permanent
    lines=[line for line in trace.read_text().splitlines() if 'connect(' in line]
    assert lines[:len(startup_lines)]==startup_lines
    def private_socket(line):
        return 'AF_UNIX' in line and (str(sock) in line or ('/var/run/nscd/socket' in line and 'ENOENT' in line))
    def startup_probe(line):
        return loopback_only and (
            'sa_family=AF_INET, sin_port=htons(0), sin_addr=inet_addr("127.0.0.1")' in line or
            'sa_family=AF_INET6, sin6_port=htons(0)' in line and 'inet_pton(AF_INET6, "::1"' in line
        )
    unexpected=[line for i,line in enumerate(lines) if not private_socket(line) and not (i<len(startup_lines) and startup_probe(line))]
    assert lines and any(str(sock) in line for line in lines)
    assert not unexpected,unexpected
    print('Selection HTTP: draft visibility, start gate, authenticated permissions, active lock and permanent sheet unchanged OK')

if __name__=="__main__":
    with tempfile.TemporaryDirectory(prefix="pokelar-items-") as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack)

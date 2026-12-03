"""Only collective meal and real editor profile-save checks, using socket-only MariaDB."""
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
                    "--skip-networking", "--tmpdir="+str(tmp), "--pid-file="+str(tmp/"db.pid")])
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
    sp.run([PHP,str(ROOT/"tests/collective_meal.php"),str(sock)],env=env,check=True)
    editor_checks(tmp,stack,env,api,sock,sql,start)

def editor_checks(tmp,stack,env,api,sock,sql,start):
    import socket,urllib.request,urllib.error
    from playwright.sync_api import sync_playwright,expect
    sql("INSERT INTO app_users(email,role,status) VALUES('master@example.test','master','active')")
    php=[PHP,'-d','pdo_mysql.default_socket='+str(sock)]
    token=sp.check_output([*php,'-r',"require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['email'=>'master@example.test']);",str(api/'bootstrap.php')],text=True,env=env)
    def port():
        with socket.socket() as listener:
            listener.bind(('127.0.0.1',0));return listener.getsockname()[1]
    api_port,ui_port=port(),port()
    start([*php,'-S',f'127.0.0.1:{api_port}',str(api/'index.php')])
    start([str(ROOT/'node_modules/.bin/vite'),'--host','127.0.0.1','--port',str(ui_port),'--strictPort'])
    opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
    def request(path,body=None,method='GET'):
        req=urllib.request.Request(f'http://127.0.0.1:{api_port}/api'+path,body,{'Content-Type':'application/json','Authorization':'Bearer '+token},method=method)
        try: return opener.open(req,timeout=15)
        except urllib.error.HTTPError as error:return error
    for _ in range(150):
        try:
            with request('/health') as response:assert response.status==200
            with opener.open(f'http://127.0.0.1:{ui_port}/',timeout=1):pass
            break
        except (urllib.error.URLError,ConnectionError):time.sleep(.1)
    else:raise RuntimeError('Local test servers unavailable')
    initial_active={'target':'pokemon','effects':[{'type':'campaignTrait','stat':'str','amount':1,'delayHours':8,'durationHours':24,'respectAttributeLimit':True},{'type':'healing','amount':3,'normalDamageOnly':True,'outsideBattleOnly':True,'requireConscious':True,'maxLethalDamageHealed':1}]}
    initial_held={'version':1,'trigger':'held','effects':[{'kind':'damageDice','moveType':'fire','amount':1,'moveCategories':['physical','special'],'speciesDex':[649],'evolutionStages':[3],'requiresMultiAction':True},{'kind':'ignoreWeatherEffects','weathers':['sunny','rain','hail']},{'kind':'consumeHeld','event':'damage_received','minDamage':1}]}
    (ROOT/'work').mkdir(exist_ok=True)
    html=ROOT/'work/master-meal-editors.html'
    html.write_text('<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body><div id="root"></div><script type="module" src="/tests/master_meal_editors_ui.tsx"></script></body></html>')
    stack.callback(lambda:html.unlink(missing_ok=True))
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
        page=browser.new_page(viewport={'width':1366,'height':1000});errors=[];calls=[]
        page.on('pageerror',lambda error:(errors.append(str(error)),print('PAGE ERROR:',error,flush=True)))
        page.on('console',lambda message:print('CONSOLE:',message.text,flush=True) if message.type=='error' else None)
        def relay(route):
            req=route.request;path=req.url.split('/api',1)[1]
            with request(path,req.post_data_buffer,req.method) as response:
                payload=response.read();calls.append((path,req.method,json.loads(req.post_data) if req.post_data else None,response.status))
                route.fulfill(status=response.status,content_type='application/json; charset=utf-8',body=payload)
        page.route(re.compile(r'^https?://[^/]+/api/'),relay)
        page.goto(f'http://127.0.0.1:{ui_port}/work/master-meal-editors.html')
        expect(page.get_by_role('button',name='Salva profili')).to_be_visible()
        save=page.get_by_role('button',name='Salva profili')
        def saved_profiles():
            save.click();page.wait_for_function("document.querySelector('output').textContent.includes('dbId')")
            assert calls[-1][3]==200,calls[-1]
            row=sql("SELECT use_profile_json,effect_definitions_json FROM items WHERE slug='profilo-editor-mirato'").split('\t')
            return tuple(map(json.loads,row))
        actual=saved_profiles();assert actual==(initial_active,initial_held),actual
        active=page.get_by_role('region',name='Effetto all’utilizzo 1',exact=True)
        active.get_by_label('Attributo',exact=True).select_option('cute');active.get_by_label('Quantità',exact=True).fill('2')
        held=page.get_by_role('region',name='Effetto tenuto 1',exact=True)
        held.get_by_label('Tipo',exact=True).select_option('water');held.get_by_label('Quantità',exact=True).fill('2')
        # Synchronize on the actual successful POST, even when the response ID stays unchanged.
        with page.expect_response(lambda response:'/api/admin/items' in response.url and response.request.method=='POST') as pending:
            save.click()
        assert pending.value.status==200
        row=sql("SELECT use_profile_json,effect_definitions_json FROM items WHERE slug='profilo-editor-mirato'").split('\t')
        expected_active=json.loads(json.dumps(initial_active));expected_active['effects'][0].update(stat='cute',amount=2)
        expected_held=json.loads(json.dumps(initial_held));expected_held['effects'][0].update(moveType='water',amount=2)
        assert tuple(map(json.loads,row))==(expected_active,expected_held)
        assert active.locator('select optgroup').count()==6
        assert page.get_by_label('Effetto mentre tenuto',exact=True).locator('optgroup').count()==6
        page.get_by_label('Bersaglio',exact=True).select_option('trainer')
        option=active.locator('option[value="cure"]');expect(option).to_have_js_property('disabled',True)
        colors=option.evaluate('(element)=>({background:getComputedStyle(element).backgroundColor,color:getComputedStyle(element).color})')
        assert colors['background']!='rgba(0, 0, 0, 0)' and colors['background']!=colors['color'],colors
        page.get_by_label('Bersaglio',exact=True).select_option('pokemon')
        text=page.locator('main').inner_text()
        for technical in ['damage_received','requiresMultiAction','physical','specialDefense','sunny','ignoreWeatherEffects']:
            assert technical not in text,technical
        screenshot=ROOT/'work/editor-desktop.png';page.screenshot(path=str(screenshot),full_page=True)
        page.set_viewport_size({'width':390,'height':844});page.screenshot(path=str(ROOT/'work/editor-mobile.png'),full_page=True)
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'),'Mobile editor overflows'
        page.set_viewport_size({'width':1366,'height':1000})
        mode=page.get_by_label('Modalità di utilizzo',exact=True)
        page.once('dialog',lambda dialog:dialog.dismiss());mode.select_option('rareCandy');expect(mode).to_have_value('standard')
        assert sql("SELECT JSON_UNQUOTE(JSON_EXTRACT(use_profile_json,'$.effects[0].stat')) FROM items WHERE slug='profilo-editor-mirato'")=='cute'
        page.once('dialog',lambda dialog:dialog.accept());mode.select_option('rareCandy');expect(mode).to_have_value('rareCandy')
        assert page.get_by_role('checkbox',name='Caramella Rara · scelta al consumo').count()==0
        with page.expect_response(lambda response:'/api/admin/items' in response.url and response.request.method=='POST') as pending:save.click()
        assert pending.value.status==200
        saved=json.loads(sql("SELECT use_profile_json FROM items WHERE slug='profilo-editor-mirato'"))
        assert saved=={'target':'pokemon','rule':'rareCandy','choose':'one_attribute_or_trait','amount':1,'duration':'permanent','replacePrevious':True,'allowBeyondLimit':True,'stackWithVitamins':True,'progressionCost':0},saved
        assert json.loads(sql("SELECT effect_definitions_json FROM items WHERE slug='profilo-editor-mirato'"))==expected_held
        # Collective-meal confirmation and the existing owner refresh callback, through the real API.
        sql('UPDATE trainers SET hunger_percent=27 WHERE id=1; UPDATE trainer_pokemon SET hunger_percent=19 WHERE trainer_id=1')
        page.get_by_role('button',name='Tutti i PG e Pokémon hanno mangiato oggi',exact=True).click()
        expect(page.get_by_role('status').filter(has_text='Pasto collettivo registrato')).to_contain_text('sazietà al 100%')
        expect(page.get_by_label('Aggiornamenti schede')).to_have_text('1')
        assert sql('SELECT hunger_percent FROM trainers WHERE id=1')=='100'
        assert sql('SELECT MIN(hunger_percent) FROM trainer_pokemon WHERE trainer_id=1')=='100'
        assert not errors,errors
        browser.close()
    print('PASS editor profile saves: untouched JSON, edited fields with all restrictions preserved, rare-candy cancel/confirm, Italian labels, dark disabled options, desktop/mobile; meal confirmation + sheet refresh')

if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='pokelar-items-') as directory,contextlib.ExitStack() as stack:
        run(Path(directory),stack)

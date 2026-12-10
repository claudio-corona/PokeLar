"""Production build, PHP and disposable MariaDB; only Google provider simulated."""
import contextlib,json,os,re,secrets,signal,socket,subprocess as sp,tempfile,time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
OUT=Path(os.environ.get('SILPH_SCREENSHOTS',str(ROOT/'test-evidence')))
OUT.mkdir(parents=True,exist_ok=True)
DB='pokelar_ui_fixture'
B='b'*32

def run(tmp,stack):
    sock=tmp/'maria.sock';data=tmp/'db';uploads=tmp/'uploads';uploads.mkdir()
    env={k:os.environ[k] for k in ('PATH','LD_LIBRARY_PATH') if k in os.environ}
    env.update(HOME=str(tmp),DB_HOST='localhost',DB_NAME=DB,DB_USER='root',
        SESSION_SECRET=secrets.token_hex(32),GOOGLE_OAUTH_CLIENT_ID='fixture-client',UPLOADS_DIR=str(uploads))
    log=stack.enter_context((tmp/'fixture.log').open('w+'))
    def start(args):
        proc=sp.Popen(args,env=env,stdout=log,stderr=log,start_new_session=True)
        def stop():
            if proc.poll() is None:
                os.killpg(proc.pid,signal.SIGTERM);proc.wait(timeout=15)
        stack.callback(stop);return proc
    sp.run(['mariadb-install-db','--no-defaults','--datadir='+str(data),
        '--auth-root-authentication-method=normal','--skip-test-db'],
        env=env,check=True,stdout=log,stderr=log)
    server=start(['mariadbd','--no-defaults',*(['--user=root'] if os.getuid()==0 else []),
        '--datadir='+str(data),'--socket='+str(sock),'--skip-networking','--pid-file='+str(tmp/'db.pid')])
    client=['mariadb','--no-defaults','--protocol=SOCKET','--socket='+str(sock),'-uroot','-NB']
    for _ in range(200):
        if sock.exists() and sp.run([*client,'-e','SELECT 1'],env=env,capture_output=True).returncode==0:break
        assert server.poll() is None;time.sleep(.05)
    else: raise RuntimeError('private DB unavailable')
    sp.run([*client,'-e','CREATE DATABASE '+DB+' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'],env=env,check=True)
    def sql(statement):return sp.check_output([*client,DB],input=statement,env=env,text=True).strip()
    assert sql('SELECT @@skip_networking')=='1'
    for p in [ROOT/'database/schema.sql',ROOT/'database/01_upgrade_database.sql',
        *[p for p in sorted((ROOT/'database/migrations').glob('20*.sql')) if p.name!='2026_12_02_item_use_data.sql'],
        ROOT/'database/02_item_effects_upgrade.sql',ROOT/'database/migrations/items_v2/00_schema.sql']:
        sql(p.read_text())
    sql("""INSERT IGNORE INTO campaign_config(id,campaign_name,data_mode) VALUES ('master','Campagna A','db_only');
      UPDATE campaign_config SET campaign_name='Campagna A',campaign_hour=24,campaign_time_revision=0 WHERE id='master';
      INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES (1,'A01','Allenatore A','PG');
      INSERT INTO app_users(id,email,google_sub,role,status,trainer_id) VALUES
        (1,'player@fixture.test','fixture-player','trainer','active',1),(2,'master@fixture.test','fixture-master','master','active',NULL);
      INSERT INTO items(id,slug,name,category) VALUES (1,'fixture-bag','Strumento fixture','Strumento Base');
      INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,category,quantity)
        VALUES (1,1,1,'BORSA',1,'Strumento fixture','Strumento Base',2);
      INSERT IGNORE INTO module_definitions(module_id,display_name) VALUES ('DEX','DEX'),('MAP','MAP'),('REPAIR','REPAIR');
      INSERT INTO trainer_modules(trainer_id,module_id,is_unlocked,equipped_slot) VALUES (1,'DEX',1,1),(1,'MAP',1,2),(1,'REPAIR',1,3);
      INSERT INTO locations(id,slug,name,is_published,is_secret) VALUES(1,'fixture-a','Luogo A',1,0);""")
    php=['php','-d','pdo_mysql.default_socket='+str(sock)]
    installer=tmp/'install.php'
    installer.write_text("""<?php
    $root=$argv[1];
    foreach(['bootstrap','schema_migrator','schema_readiness','campaign_backfill','campaign_scope_schema',
      'location_foundation','campaign_device','campaign_entities','entity_operations','campaign_distribution',
      'campaign_activities','campaign_activity_operations','campaign_activity_sessions','campaign_activity_collaboration',
      'campaign_activity_control','campaign_cf_config','campaign_activity_training','campaign_activity_repair'] as $f)
        require_once $root.'/public/api/'.$f.'.php';
    $pdo=pokelar_get_pdo(pokelar_load_config());
    if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1 || $pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_ui_fixture')exit(2);
    pokelar_cam_schema_install($pdo);
    pokelar_cam_backfill_legacy($pdo,false);
    pokelar_cam_finalize_schema($pdo,true);
    foreach(['pokelar_locations_install','pokelar_locations_backfill','pokelar_device_install','pokelar_entities_install',
      'pokelar_entity_operations_install','pokelar_terminals_install','pokelar_distribution_install','pokelar_as_install',
      'pokelar_as_operations_install','pokelar_as_sessions_install','pokelar_as_collaboration_install','pokelar_as_control_install',
      'pokelar_cf_config_install','pokelar_as_training_install','pokelar_as_repair_install'] as $fn)$fn($pdo,true);
    """)
    sp.run([*php,str(installer),str(ROOT)],env=env,check=True)
    sql(f"""INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES ('{B}','Campagna B','db_only',24);
      INSERT INTO trainers(id,trnr_code,name,trainer_type,campaign_id,battery_percent) VALUES (2,'B01','Allenatore B','PG','{B}',100);
      INSERT INTO app_users(id,email,google_sub,role,status,platform_role) VALUES (3,'master-b@fixture.test','fixture-master-b','master','active','standard');
      INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES ('{B}',1,'trainer','active',2),('{B}',3,'master','active',NULL);
      UPDATE app_users SET platform_role='admin' WHERE id=2;
      INSERT IGNORE INTO location_runtime(campaign_id,default_movement_mode,revision) VALUES ('{B}','locked',0);
      INSERT IGNORE INTO campaign_module_settings(campaign_id,module_id) SELECT '{B}',module_id FROM module_definitions;""")
    # Simulate Google only inside CLI fixture. No HTTP test endpoint.
    auth=tmp/'auth.php'
    auth.write_text("""<?php
    require $argv[1].'/public/api/bootstrap.php';
    require $argv[1].'/public/api/campaign_auth.php';
    $cfg=pokelar_load_config();$pdo=pokelar_get_pdo($cfg);
    if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2);
    $role=$argv[2];if(!in_array($role,['player','master'],true))exit(2);
    $sub='fixture-'.$role;$email=$role.'@fixture.test';
    $provider=static function($url,$bearer)use($sub,$email,$role){
      if(str_starts_with($url,'https://oauth2.googleapis.com/tokeninfo?'))return ['status'=>200,'data'=>['aud'=>'fixture-client','sub'=>$sub,'expires_in'=>'3600']];
      if($url==='https://www.googleapis.com/oauth2/v3/userinfo'&&$bearer==='fixture-google')return ['status'=>200,'data'=>['sub'=>$sub,'email'=>$email,'email_verified'=>true,'name'=>$role]];
      throw new RuntimeException('Unexpected provider request');
    };
    echo json_encode(pokelar_cam_exchange_google($pdo,$cfg,'fixture-google',$provider),JSON_THROW_ON_ERROR);
    """)
    payload={r:json.loads(sp.check_output([*php,str(auth),str(ROOT),r],env=env,text=True)) for r in ('player','master')}
    router=tmp/'router.php'
    router.write_text("""<?php
    $path=parse_url($_SERVER['REQUEST_URI'],PHP_URL_PATH);
    if(str_starts_with($path,'/api/')){require getcwd().'/public/api/index.php';return true;}
    if($path==='/'||$path==='/index.html'){header('Content-Type: text/html');readfile(getcwd().'/dist/index.html');return true;}
    return false;
    """)
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0));port=listener.getsockname()[1]
    start([*php,'-S',f'127.0.0.1:{port}','-t',str(ROOT/'dist'),str(router)])
    origin=f'http://127.0.0.1:{port}'
    with sync_playwright() as pw:
        # Exercise the reported regressions on real PHP / MariaDB, with signed
        # campaign sessions and a genuine multipart upload.
        import base64
        png=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1sAAAAASUVORK5CYII=')
        def headers(role,scope='master'):
            return {'Authorization':'Bearer '+payload[role]['sessionToken'],
                'X-Pokelar-Campaign':scope,'X-Pokelar-Context-Revision':'0:0:0'}
        master=pw.request.new_context(base_url=origin,extra_http_headers=headers('master'))
        player=pw.request.new_context(base_url=origin,extra_http_headers=headers('player'))
        def checked(response):
            assert response.ok,(response.status,response.text())
            return response.json()
        image={'assetType':'trainer_avatar','file':{'name':'avatar.png','mimeType':'image/png','buffer':png}}
        denied=player.post('/api/admin/upload',multipart=image)
        assert denied.status in (403,404),denied.text()
        uploaded=checked(master.post('/api/admin/upload',multipart=image))['asset']
        record=checked(master.get('/api/admin/trainers/1'))['trainer']['trainerStatus']
        record['imageUrl']=uploaded['url']
        saved=checked(master.put('/api/admin/trainers/1',data=record))
        assert saved['trainer']['trainerStatus']['imageUrl']==uploaded['url']
        assert master.get(uploaded['url']).body()==png
        assert player.get(uploaded['url']).body()==png
        cross=player.get(uploaded['url'],headers=headers('player',B))
        assert cross.status in (403,404,409),cross.text()
        sql("""INSERT INTO trainers(id,trnr_code,name,trainer_type,campaign_id) VALUES(3,'MC02','Destinazione MC02','PNG','master');
            INSERT INTO trainer_pokemon(id,trainer_id,campaign_id,name,skills_json,training_points)
            VALUES(91,1,'master','Pokémon storico','{"Empatia":2,"Medicina":1,"brawl":3}',7);""")
        before=sql("SELECT skills_json,training_points,COALESCE(progression_json,'NULL') FROM trainer_pokemon WHERE id=91")
        card=checked(master.get('/api/admin/pokemon/91'))['pokemon']
        assert card['skills']=={'brawl':3},card
        saved=checked(master.put('/api/admin/pokemon/91',data={**card,'trainerId':3}))
        assert saved['pokemon']['trainerId']==3,saved
        assert sql("SELECT skills_json,training_points,COALESCE(progression_json,'NULL') FROM trainer_pokemon WHERE id=91")==before
        change=master.put('/api/admin/pokemon/91',data={'skills':{'brawl':4}})
        assert change.status==409 and 'MC02' in change.text(),change.text()
        assert sql("SELECT skills_json,training_points,COALESCE(progression_json,'NULL') FROM trainer_pokemon WHERE id=91")==before
        foreign=master.put('/api/admin/pokemon/91',data={'trainerId':2})
        assert foreign.status in (403,404,409),foreign.text()
        assert sql("SELECT trainer_id FROM trainer_pokemon WHERE id=91")=='3'
        editor='/api/admin/location-editor'
        def archive_mutate(kind,fields,target=None):
            rev=checked(master.get(editor))['revision']
            return checked(master.post(editor,data={'kind':kind,'id':target,'operation':'patch' if target else 'create','expectedRevision':rev,'fields':fields}))
        lab=archive_mutate('location',{'name':'Lab-02 fixture','parentId':1,'isPublished':True,'isSecret':False})['id']
        link=archive_mutate('link',{'name':'Al Lab02 fixture','linkType':'Porta','from':{'locationId':1},'to':{'locationId':lab},'accessState':'blocked','bidirectional':True,'requiresMasterApproval':True,'defaultVisible':True,'requirementsNote':'ACCESS LV 2'})['id']
        # Foraging is configured from existing locations, independent of position.
        cfg=checked(master.get('/api/admin/activities/cf'))
        assert lab in [int(l['id']) for l in cfg['locations']]
        policy={'collection':{'profile':'forest_collect','enabledRare':[],'excluded':[]}}
        resource={'locationId':lab,'biome':'forest','capacity':8,'activities':policy,'enabled':True,'restock':False,'expectedRevision':None}
        # Use the pinned official references from the real seed, only inside this disposable DB.
        refs={x['slug']:x for x in json.loads((ROOT/'database/seeds/activities/CATALOGO_RIFERIMENTI.json').read_text())['items']}
        eligible=[m for m in cfg['foragingProfiles']['forest_collect'] if not m['rareFamilies']]
        assert 'legno' in [m['slug'] for m in eligible]
        for m in eligible:
            r=refs[m['slug']]
            if r['item_id'] is not None:
                def quoted(v):
                    return "'" + v.replace("'","''") + "'"
                sql("INSERT INTO items(id,slug,name,category,is_custom) VALUES("+str(r['item_id'])+","+','.join(quoted(r[k]) for k in ('slug','name','category'))+",0)")
        resource['prepareMaterials']=True
        before_items=sql("SELECT COUNT(*) FROM items")
        missing=master.put('/api/admin/activities/cf/resources',data=resource)
        assert missing.status==409 and 'Legno' in missing.text(),missing.text()
        assert sql("SELECT COUNT(*) FROM items")==before_items
        # Explicit administrative provisioning, not a side effect of saving a location.
        proposed=[m['slug'] for m in eligible if refs[m['slug']]['item_id'] is None]
        checked(master.put('/api/admin/activities/cf/materials',data={'slugs':proposed,'createMissing':True}))
        saved_resource=checked(master.put('/api/admin/activities/cf/resources',data=resource))
        report=checked(master.get('/api/admin/activities/cf'))
        assert all(next(r for r in report['references']['rows'] if r['slug']==m['slug'])['usable'] for m in eligible)
        assert sql("SELECT COUNT(*) FROM items WHERE slug='legno'")=='1'
        before_items=sql("SELECT COUNT(*) FROM items")
        resource['expectedRevision']=saved_resource['revision']
        checked(master.put('/api/admin/activities/cf/resources',data=resource))
        assert sql("SELECT COUNT(*) FROM items")==before_items
        print('PASS canonical Foraging material preparation and idempotence',flush=True)
        catalogue=checked(player.get('/api/activities/cf'))
        assert catalogue['current'] is None
        assert [x['locationId'] for x in catalogue['foragingLocations']]==[lab],catalogue
        assert catalogue['foragingLocations'][0]['remaining']==8
        assert {m['slug'] for m in catalogue['foragingLocations'][0]['materials']['collection']}=={m['slug'] for m in eligible}
        rejected=player.put('/api/admin/activities/cf/resources',data=resource)
        assert rejected.status in (403,404),rejected.text()
        # Gate enforced by the server even when bypassing the frontend.
        archive_mutate('link',{'accessState':'available','minAccessLevel':2,'requirementsNote':'','requiresMasterApproval':False},link)
        sql("""INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES('master','00000000-0000-4000-8000-000000000001',1,1);
            UPDATE location_runtime SET default_movement_mode='free' WHERE campaign_id='master';
            UPDATE trainer_modules SET level=1 WHERE trainer_id=1 AND module_id='ACCESS';""")
        scene=checked(player.get('/api/locations/me'))
        gate=next(x for x in scene['links'] if x['id']==link)
        assert gate['accessState']=='blocked' and gate['minAccessLevel']==2 and gate['accessDenied'],gate
        transfer={'type':'transfer','linkId':link,'expectedPositionRevision':scene['current']['positionRevision'],'requestKey':'fixture-access-denied-0001'}
        rejected=player.post('/api/locations/actions',data=transfer)
        assert rejected.status==403 and 'ACCESS_LEVEL_REQUIRED' in rejected.text(),rejected.text()
        sql("UPDATE trainer_modules SET level=2 WHERE trainer_id=1 AND module_id='ACCESS'")
        scene=checked(player.get('/api/locations/me'))
        assert next(x for x in scene['links'] if x['id']==link)['accessState']=='available'
        transfer.update(expectedPositionRevision=scene['current']['positionRevision'],requestKey='fixture-access-allowed-0001')
        result=checked(player.post('/api/locations/actions',data=transfer))
        assert result['status']=='applied',result
        assert sql("SELECT location_id FROM location_positions WHERE trainer_id=1")==str(lab)
        # Restore the base smoke fixture without touching production data.
        sql("DELETE FROM location_action_requests WHERE campaign_id='master'; DELETE FROM location_positions WHERE campaign_id='master'; DELETE FROM location_visibility WHERE campaign_id='master'; UPDATE location_runtime SET default_movement_mode='locked' WHERE campaign_id='master'; UPDATE trainer_modules SET level=1 WHERE trainer_id=1 AND module_id='ACCESS'")
        archive_mutate('link',{'accessState':'blocked','minAccessLevel':0,'requirementsNote':'ACCESS LV 2','requiresMasterApproval':True},link)
        print('PASS Master-selected Foraging catalog and server-side ACCESS level gate',flush=True)
        # A real crafting fixture is prepared in the disposable DB. Position is
        # restored before each smoke session and set only when testing Crafting.
        poi=archive_mutate('poi',{'locationId':1,'name':'Banco crafting fixture','defaultVisible':True})['id']
        # The existing entity API is exercised elsewhere; create the fixture via
        # the same domain service, outside the browser, on the private DB.
        craft_fixture=tmp/'craft-fixture.php'
        craft_fixture.write_text("""<?php
        $root=$argv[1];
        foreach(['bootstrap','db_ops','schema_migrator','campaign_admin','campaign_inventory','progression','type_effectiveness','battle_routes','admin_routes','com_routes','synergy_routes','campaign_http','campaign_device','entity_operations','locations/Runtime','campaign_cf_config','campaign_cf_api'] as $m)require_once $root.'/public/api/'.$m.'.php';
        $pdo=pokelar_get_pdo(pokelar_load_config());
        if((int)$pdo->query('SELECT @@skip_networking')->fetchColumn()!==1 || $pdo->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_ui_fixture')exit(2);
        $pdo->beginTransaction();
        $ctx=['role'=>'master','write'=>true,'campaignId'=>'master','userId'=>'2'];
        $e=pokelar_entity_master($pdo,$ctx,['action'=>'instance_create','newModel'=>['category'=>'machine','config'=>['name'=>'Banco crafting fixture'],'initialState'=>['power'=>'on','integrity'=>'intact']],'poiId'=>(int)$argv[2]],true)['id'];
        pokelar_cf_station_configure($pdo,$ctx,$e,'crafts',1,[],true,null);
        $pdo->commit();
        """)
        sp.run([*php,str(craft_fixture),str(ROOT),str(poi)],env=env,check=True)
        checked(master.put('/api/admin/activities/cf/materials',data={'slugs':['fibre-vegetali','metallo'],'createMissing':True}))
        ref=refs['corda-di-fuga']
        # The local PNG is only a disposable image fixture, not campaign artwork.
        fixture_image=ROOT/'dist'/'crafting-fixture.png'
        fixture_image.write_bytes(png)
        stack.callback(lambda:fixture_image.unlink(missing_ok=True))
        sql("INSERT INTO items(id,slug,name,category,is_custom,image_url) VALUES("+str(ref['item_id'])+","+
            ','.join("'"+ref[k].replace("'","''")+"'" for k in ('slug','name','category'))+",0,'/crafting-fixture.png') ON DUPLICATE KEY UPDATE image_url=VALUES(image_url)")
        sql("""INSERT INTO trainer_inventory(trainer_id,item_id,section,slot_index,item_name,category,quantity)
            SELECT 1,id,'BORSA',10+id,name,category,20 FROM items WHERE slug IN ('fibre-vegetali','metallo');
            UPDATE trainers SET dexterity=3 WHERE id=1;
            INSERT INTO trainer_skills(trainer_id,skill_key,skill_name,value) VALUES(1,'crafts','Artigianato',2)
            ON DUPLICATE KEY UPDATE value=2""")
        day=checked(player.get('/api/activities/day'))
        checked(master.put('/api/admin/activities/window',data={'day':day['day'],'enabled':True,'expectedRevision':day['window']['revision']}))
        checked(master.put('/api/admin/activities/budgets',data={'day':day['day'],'trainerId':1,'totalBudgetUT':8,'enabled':True,'expectedRevision':day['budget']['revision']}))
        # Distribution: real authorized catalog, using only disposable fixture data.
        distribution_poi=archive_mutate('poi',{'locationId':1,'name':'Distribuzione fixture','defaultVisible':True})['id']
        station=checked(master.post('/api/admin/entities',data={'action':'instance_create','newModel':{'category':'distribution','config':{'name':'Distribuzione fixture'},'initialState':{'power':'on','access':'free'}},'poiId':distribution_poi}))['id']
        checked(master.post('/api/admin/distribution',data={'action':'policy','stationId':station,'expectedRevision':None,'operations':{'withdraw':'free','deposit':'disabled','purchase':'disabled','sell':'disabled'},'acceptUnlisted':False}))
        sql("INSERT INTO items(slug,name,category,description,effect,image_url,is_custom) VALUES('r04-browser-dist-fixture','Razione fixture','Cibo','Descrizione razione fixture','Effetto razione fixture','/crafting-fixture.png',0)")
        dist_item=int(sql("SELECT id FROM items WHERE slug='r04-browser-dist-fixture'"))
        checked(master.post('/api/admin/distribution',data={'action':'add_row','stationId':station,'itemId':dist_item,'stock':5,'buyPrice':None,'sellPrice':None,'delivery':'bag'}))
        master.dispose();player.dispose()
        print('PASS Master avatar upload, campaign ACL, MC02 unchanged skills transfer and real edit rejection',flush=True)
        browser=pw.chromium.launch(args=['--no-sandbox','--disable-background-networking'])
        for width in (1280,390):
            for role in ('player','master'):
                ctx=browser.new_context(viewport={'width':width,'height':900},service_workers='block',reduced_motion='reduce')
                ctx.add_init_script("window.google={accounts:{oauth2:{initTokenClient:c=>({requestAccessToken:()=>c.callback({access_token:'fixture-google',expires_in:3600})})}}};")
                page=ctx.new_page();errors=[];seen=[]
                page.on('pageerror',lambda e:errors.append(str(e)))
                def network(route):
                    req=route.request
                    if req.url==origin+'/api/auth/google':
                        assert req.post_data_json=={'accessToken':'fixture-google'}
                        return route.fulfill(json=payload[role])
                    if req.url.startswith(origin+'/api/'):
                        if not req.url.endswith('/api/auth/me') and not req.url.endswith('/api/health'):
                            seen.append((req.url,req.headers.get('x-pokelar-campaign'),req.headers.get('x-pokelar-context-revision')))
                        return route.continue_()
                    if req.url.startswith(origin+'/'):return route.continue_()
                    return route.abort()
                page.route('**/*',network)
                for _ in range(20):
                    try:page.goto(origin+'/',wait_until='domcontentloaded');break
                    except Exception:time.sleep(.1)
                expect(page.get_by_role('button',name='Accedi con Google')).to_be_visible(timeout=15000)
                page.get_by_role('button',name='Accedi con Google').click()
                if role=='player':
                    expect(page.get_by_role('button',name='Campagna A · Giocatore')).to_be_visible()
                    page.screenshot(path=str(OUT/f'selezione-{width}.png'),full_page=True)
                    page.get_by_role('button',name='Campagna A · Giocatore').click()
                bag=page.get_by_role('button',name=re.compile(r'^BORSA'))
                expect(bag).to_be_visible(timeout=20000)
                expect(page.get_by_text('Servizi della campagna',exact=True)).to_have_count(0)
                if width==1280:expect(page.get_by_role('button',name='Ingrandisci Schermo (Solo Schermo Touch)')).to_be_visible()
                if role=='player':
                    expect(page.get_by_role('button',name=re.compile(r'STATUS ALLENATORE.*Allenatore A'))).to_be_visible(timeout=15000)
                    expect(page.get_by_text('Allenatore B',exact=False)).to_have_count(0)
                page.screenshot(path=str(OUT/f'pokelar-{role}-{width}.png'),full_page=True)
                if role=='player':
                    status=page.get_by_role('button',name=re.compile(r'STATUS ALLENATORE.*Allenatore A'))
                    status.click()
                    page.get_by_title('Configura ritratto allenatore').click()
                    with page.expect_response(lambda r:r.url.endswith('/api/player/avatar-upload') and r.request.method=='POST') as response:
                        page.get_by_label('Carica immagine').set_input_files({'name':'ritratto.png','mimeType':'image/png','buffer':png})
                    assert response.value.ok,response.value.text()
                    asset=response.value.json()['asset']
                    expect(page.get_by_role('img',name='Allenatore A',exact=True)).to_have_attribute('src',re.compile(r'^blob:'),timeout=15000)
                    page.wait_for_function("() => Array.from(document.images).some(i=>i.alt==='Allenatore A'&&i.complete&&i.naturalWidth>0)")
                    assert sql("SELECT image_url FROM trainers WHERE id=1")==asset['url']
                    page.screenshot(path=str(OUT/f'status-avatar-{width}.png'),full_page=True)
                    page.get_by_role('button',name=re.compile('Indietro',re.I)).first.click()
                    expect(status).to_be_visible()
                    expect(status.get_by_role('img',name='Trainer')).to_have_attribute('src',re.compile(r'^blob:'),timeout=15000)
                    bag.click()
                    expect(page.get_by_text('Strumento fixture',exact=False).first).to_be_visible(timeout=15000)
                    page.screenshot(path=str(OUT/f'borsa-{width}.png'),full_page=True)
                    page.get_by_role('button',name=re.compile('Indietro',re.I)).first.click()
                    page.get_by_role('button',name='Luoghi',exact=True).click()
                    expect(page.get_by_text('Posizione non disponibile',exact=False).first).to_be_visible(timeout=15000)
                    page.screenshot(path=str(OUT/f'luoghi-{width}.png'),full_page=True)
                    sql("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES('master','00000000-0000-4000-8000-000000000001',1,1)")
                    page.get_by_role('button',name='Interazioni',exact=True).click()
                    page.get_by_role('button',name='Apri distribuzione',exact=True).click(timeout=15000)
                    dist=page.get_by_role('dialog',name='Distribuzione fixture',exact=True)
                    expect(dist).to_be_visible(timeout=15000)
                    card=dist.get_by_role('group',name='Selezione articolo').get_by_role('button',name=re.compile('Razione fixture'))
                    expect(card).to_be_visible()
                    expect(card.get_by_text('Descrizione razione fixture',exact=True)).to_be_visible()
                    expect(card.get_by_text('Effetto razione fixture',exact=True)).to_be_visible()
                    expect(card.get_by_role('img',name='Razione fixture')).to_be_visible()
                    page.wait_for_function("() => Array.from(document.images).some(i=>i.alt==='Razione fixture'&&i.complete&&i.naturalWidth>0)")
                    card.click()
                    expect(card).to_have_attribute('aria-pressed','true')
                    dist.get_by_role('button',name='Aumenta quantità').click()
                    expect(dist.get_by_label('Quantità',exact=True)).to_have_value('2')
                    expect(dist.get_by_role('button',name='Aggiungi alla Borsa',exact=True)).to_be_enabled()
                    page.screenshot(path=str(OUT/f'distribuzione-{width}.png'),full_page=True)
                    dist.get_by_role('button',name='Chiudi',exact=True).click()
                    expect(dist).to_have_count(0)
                    sql("DELETE FROM location_positions WHERE campaign_id='master' AND trainer_id=1")
                    page.get_by_role('button',name='Schermo Touch' if width==1280 else 'Terminale',exact=True).click()
                    page.get_by_role('button',name=re.compile(r'^Attività Secondarie')).click()
                    page.get_by_role('button',name='Foraging',exact=True).click()
                    destination=page.get_by_role('region',name='Luogo di raccolta')
                    expect(destination).to_be_visible(timeout=15000)
                    expect(destination.get_by_role('button')).to_have_count(1)
                    destination.get_by_role('button').first.click()
                    expect(destination.get_by_role('button').first).to_have_attribute('aria-pressed','true')
                    expect(page.get_by_text('Capacità locale: 8 UT')).to_be_visible()
                    expect(page.get_by_label('Tipo di ricerca')).to_be_visible()
                    page.get_by_label('Tipo di ricerca').select_option('collection')
                    expect(page.get_by_label('Ricerca mirata (facoltativa)').locator('option[value="legno"]')).to_have_count(1)
                    page.screenshot(path=str(OUT/f'foraging-{width}.png'),full_page=True)
                    sql("INSERT INTO location_positions(campaign_id,public_key,trainer_id,location_id) VALUES('master','00000000-0000-4000-8000-000000000001',1,1)")
                    page.get_by_role('button',name='Indietro',exact=True).click()
                    page.get_by_role('button',name='Apri Crafting e cucina').click()
                    toolbar_refresh=page.get_by_title('Aggiorna schermata',exact=True)
                    expect(toolbar_refresh).to_have_count(1)
                    toolbar_refresh.click()
                    expect(page.get_by_text('Postazioni accessibili',exact=True)).to_be_visible(timeout=15000)
                    page.screenshot(path=str(OUT/f'crafting-postazioni-{width}.png'),full_page=True)
                    page.get_by_role('button',name=re.compile('Banco crafting fixture')).click()
                    expect(page.get_by_text('Ricettario',exact=True)).to_be_visible()
                    expect(page.get_by_label('Ricetta',exact=True)).to_have_count(0)
                    page.get_by_role('searchbox',name='Cerca nel ricettario').fill('Corda di Fuga')
                    expect(page.get_by_role('button',name=re.compile('Corda di Fuga'))).to_have_count(1)
                    page.screenshot(path=str(OUT/f'crafting-ricettario-{width}.png'),full_page=True)
                    page.get_by_role('button',name=re.compile('Corda di Fuga')).click()
                    expect(page.get_by_text('Materiali necessari',exact=True)).to_be_visible()
                    expect(page.get_by_text('Risultati possibili',exact=True)).to_be_visible()
                    expect(page.get_by_role('img',name='Corda di Fuga',exact=True)).to_be_visible()
                    page.wait_for_function("() => Array.from(document.images).some(i=>i.alt==='Corda di Fuga'&&i.complete&&i.naturalWidth>0)")
                    expect(page.get_by_text('Richiesti: 4 · Disponibili: 20',exact=True)).to_be_visible()
                    page.screenshot(path=str(OUT/f'crafting-preparazione-{width}.png'),full_page=True)
                    spent_before=sql("SELECT spent_ut FROM as_trainer_days WHERE campaign_id='master' AND trainer_id=1")
                    with page.expect_response(lambda r:r.url.endswith('/api/activities/cf/preview') and r.request.method=='POST') as quote:
                        page.get_by_role('button',name='Calcola anteprima',exact=True).click()
                    assert quote.value.ok,quote.value.text()
                    expect(page.get_by_text('Riepilogo lavorazione',exact=True)).to_be_visible()
                    expect(page.get_by_role('button',name='Conferma lavorazione',exact=True)).to_be_enabled()
                    assert sql("SELECT spent_ut FROM as_trainer_days WHERE campaign_id='master' AND trainer_id=1")==spent_before
                    page.screenshot(path=str(OUT/f'crafting-conferma-{width}.png'),full_page=True)
                    # Preview is intentionally not confirmed: no RNG, expense or
                    # inventory mutation between the desktop/mobile screenshots.
                    page.get_by_role('button',name='Modifica preparazione',exact=True).click()
                    expect(page.get_by_text('Materiali necessari',exact=True)).to_be_visible()
                    sql("DELETE FROM location_positions WHERE campaign_id='master' AND trainer_id=1")
                    print(f'PASS station-first Crafting, photo, actual quantities and free preview at {width}px',flush=True)
                    deny_scope='master'
                else:
                    page.get_by_title('Apri Console Master PokéLar').click()
                    dialog=page.get_by_role('dialog',name='Console Master',exact=True)
                    expect(dialog).to_be_visible()
                    nav=dialog.get_by_role('navigation',name='Sezioni Console Master')
                    expect(nav.get_by_role('button',name='Dashboard',exact=True)).to_be_visible()
                    page.screenshot(path=str(OUT/f'console-master-{width}.png'),full_page=True)
                    for section in ('Allenatori','Archivio Luoghi','Regia Luoghi','Entità','Regia Entità','Regia Attività','Crafting e cucina','Foraging','Riparazioni','Allenamento Pokémon'):
                        nav.get_by_role('button',name=section,exact=True).click()
                        expect(nav.get_by_role('button',name=section,exact=True)).to_have_attribute('aria-current','page')
                        if section=='Regia Attività':
                            expect(dialog.get_by_role('region',name='Registro Attività Secondarie')).to_be_visible()
                        if section=='Foraging':
                            form=dialog.get_by_role('region',name='Configurazione Foraging')
                            form.get_by_label('Luogo',exact=True).select_option(str(lab))
                            expect(form.get_by_text('Legno',exact=True)).to_be_visible(timeout=15000)
                            expect(form.get_by_text('Postazioni di lavorazione',exact=True)).to_have_count(0)
                        if section=='Allenatori':
                            expect(dialog.get_by_text('Allenatore A',exact=False).first).to_be_visible()
                            expect(dialog.get_by_text('Allenatore B',exact=False)).to_have_count(0)
                        if section=='Archivio Luoghi' and width==1280:
                            archive=dialog.get_by_role('region',name='Archivio Luoghi Master')
                            archive.get_by_role('button',name='Luogo A',exact=True).click()
                            link_row=archive.locator(f'[data-location-link-id="{link}"]')
                            link_row.get_by_role('button',name='Modifica',exact=True).click()
                            archive.get_by_label('Stato accesso',exact=True).select_option('available')
                            archive.get_by_label('Livello minimo ACCESS').select_option('2')
                            # Simulate a live-scene revision increment with no link change.
                            sql("UPDATE location_runtime SET revision=revision+1 WHERE campaign_id='master'")
                            archive.get_by_role('button',name='Salva scheda').click()
                            expect(archive.get_by_role('button',name='Salva scheda')).to_have_count(0,timeout=15000)
                            assert sql(f"SELECT access_state FROM location_links WHERE id={link}")=='available'
                            assert sql(f"SELECT min_access_level FROM location_links WHERE id={link}")=='2'
                            assert sql(f"SELECT requirements_note FROM location_links WHERE id={link}")=='ACCESS LV 2'
                            # A concurrent edit of the actual link must not be overwritten.
                            link_row.get_by_role('button',name='Modifica',exact=True).click()
                            archive.get_by_label('Stato accesso',exact=True).select_option('blocked')
                            sql(f"UPDATE location_links SET requirements_note='Modifica concorrente' WHERE id={link}; UPDATE location_runtime SET revision=revision+1 WHERE campaign_id='master'")
                            archive.get_by_role('button',name='Salva scheda').click()
                            expect(archive.get_by_role('alert')).to_contain_text('La scheda è stata conservata')
                            assert sql(f"SELECT access_state,requirements_note FROM location_links WHERE id={link}")=='available\\tModifica concorrente'.replace('\\t','\t')
                            archive.get_by_role('button',name='Annulla scheda').click()
                            print('PASS archive link stale live revision recovery and concurrent edit protection',flush=True)
                        page.screenshot(path=str(OUT/f'master-{section.lower().replace(" ","-")}-{width}.png'),full_page=True)
                    deny_scope=B
                denied=ctx.request.get(origin+'/api/admin/trainers',headers={'Authorization':'Bearer '+payload[role]['sessionToken'],'X-Pokelar-Campaign':deny_scope,'X-Pokelar-Context-Revision':'0:0:0'})
                assert denied.status in (403,404),denied.status
                assert seen and all(cid=='master' and rev=='0:0:0' for _,cid,rev in seen),seen
                assert not errors,errors
                ctx.close()
        browser.close()
    print('Real Chromium + PHP/MariaDB campaign UI smoke test PASS; Google provider simulated only.')

with tempfile.TemporaryDirectory(prefix='pokelar-original-ui-') as name,contextlib.ExitStack() as stack:
    try:run(Path(name),stack)
    except BaseException:
        log=Path(name)/'fixture.log'
        if log.exists():print(log.read_text(errors='replace')[-10000:])
        raise

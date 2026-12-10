"""R00 HTTP/concurrency regression; private disposable MariaDB and synthetic assets only."""
import base64
import concurrent.futures
import contextlib
import copy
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
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, ProxyHandler, Request

ROOT = Path(__file__).resolve().parents[1]
DB = 'pokelar_r00_test'
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==')


def run(tmp, stack):
    api, data, sock = tmp/'web/public/api', tmp/'db', tmp/'maria.sock'
    shutil.copytree(ROOT/'public/api', api, ignore=shutil.ignore_patterns('*.local.php'))
    env = {k: os.environ[k] for k in ('PATH', 'LD_LIBRARY_PATH') if k in os.environ}
    env.update(HOME=str(tmp), DB_HOST='localhost', DB_NAME=DB, DB_USER='root',
               SESSION_SECRET=secrets.token_hex(32), MASTER_EMAILS='master@fixture.test',
               UPLOADS_DIR=str(tmp/'uploads'), PHP_CLI_SERVER_WORKERS='4')
    (tmp/'web/pokelar-config.php').write_text("<?php return ['DB_HOST'=>'localhost','DB_NAME'=>'pokelar_r00_test','DB_USER'=>'root'];")
    log = stack.enter_context((tmp/'fixture.log').open('w+'))
    def start(args, extra_env=None):
        proc = sp.Popen(args, env={**env, **(extra_env or {})}, stdout=log, stderr=log, start_new_session=True)
        def stop():
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGTERM)
                proc.wait(timeout=15)
        stack.callback(stop)
        return proc
    base = ['--basedir='+os.environ['TEST_MARIA_BASE']] if 'TEST_MARIA_BASE' in os.environ else []
    sp.run(['mariadb-install-db','--no-defaults',*base,'--datadir='+str(data),
            '--auth-root-authentication-method=normal','--skip-test-db'], env=env, check=True, stdout=log, stderr=log)
    server = start(['mariadbd','--no-defaults',*base,*(['--user=root'] if os.getuid()==0 else []),
                    '--datadir='+str(data),'--socket='+str(sock),'--skip-networking','--pid-file='+str(tmp/'db.pid')])
    client = ['mariadb','--no-defaults','--protocol=SOCKET','--socket='+str(sock),'-uroot','-NB']
    for _ in range(200):
        if sock.exists() and sp.run([*client,'-e','SELECT 1'],env=env,capture_output=True).returncode == 0: break
        assert server.poll() is None, 'fixture server exited'
        time.sleep(.05)
    else: raise RuntimeError('private database socket unavailable')
    sp.run([*client,'-e','CREATE DATABASE '+DB+' CHARACTER SET utf8mb4'],env=env,check=True)
    def sql(statement):
        return sp.check_output([*client,DB],input=statement,text=True,env=env).strip()
    assert sql('SELECT @@skip_networking')=='1' and sql('SELECT DATABASE()')==DB
    migrations = [ROOT/'database/schema.sql', ROOT/'database/01_upgrade_database.sql',
        *[p for p in sorted((ROOT/'database/migrations').glob('20*.sql')) if p.name!='2026_12_02_item_use_data.sql'],
        ROOT/'database/02_item_effects_upgrade.sql', ROOT/'database/migrations/items_v2/00_schema.sql']
    for _ in range(2):
        for p in migrations: sql(p.read_text())
    # Minimum schema checks for existing features, no DDL against production.
    required = {'trainer_inventory':['units_json','slot_index'], 'items':['use_profile_json','effect_definitions_json'],
        'item_use_receipts':['request_id','result_json'], 'trainer_pokemon':['held_inventory_id','progression_json','battle_conditions_json'],
        'campaign_config':['campaign_hour','campaign_time_revision'], 'campaign_item_effects':['request_id','effect_index'],
        'battle_encounters':['revision','state_json'], 'battle_events':['request_id','actor_user_id'],
        'pokemon_training_history':['request_id','points_after'], 'locations':['is_secret','map_image_url','camera_image_url'],
        'media_assets':['asset_type','storage_path'], 'archive_document_assignments':['document_id','can_copy'],
        'trainer_modules':['is_unlocked','equipped_slot'], 'module_definitions':['config_json','is_enabled'],
        'synergy_operations':['request_key','open_key'], 'synergy_request_replays':['request_key','operation_id']}
    columns = set(sql('SELECT CONCAT(TABLE_NAME,".",COLUMN_NAME) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE()').splitlines())
    missing = [t+'.'+c for t, cs in required.items() for c in cs if t+'.'+c not in columns]
    assert not missing, missing
    engines = dict(x.split('\t') for x in sql("SELECT TABLE_NAME,ENGINE FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE'").splitlines())
    assert all(engines.get(t)=='InnoDB' for t in required), 'nontransactional required table'
    expected_indexes = {'trainer_inventory.uq_trainer_inv_slot':'trainer_id,section,slot_index',
        'item_use_receipts.PRIMARY':'trainer_id,request_id', 'battle_events.uq_battle_request':'battle_id,actor_user_id,request_id',
        'campaign_item_effects.uq_campaign_item_use_effect':'trainer_id,request_id,effect_index',
        'archive_document_assignments.uq_archive_assign':'document_id,trainer_id',
        'pokemon_training_history.uq_pokemon_training_request':'pokemon_id,request_id',
        'synergy_request_replays.PRIMARY':'trainer_id,request_key'}
    indexes = dict(x.split('\t') for x in sql("SELECT CONCAT(TABLE_NAME,'.',INDEX_NAME),GROUP_CONCAT(COLUMN_NAME ORDER BY SEQ_IN_INDEX) FROM INFORMATION_SCHEMA.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND NON_UNIQUE=0 GROUP BY TABLE_NAME,INDEX_NAME HAVING SUM(SUB_PART IS NOT NULL)=0").splitlines())
    assert all(indexes.get(k)==v for k,v in expected_indexes.items()), 'required unique index missing or mismatched'
    print('R00 schema minimum: fresh DDL sequence and repeat, columns/engines/indexes present')
    sql("""INSERT IGNORE INTO campaign_config(id,campaign_name,data_mode) VALUES ('master','Fixture','db_only');
      INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES (1,'A','Fixture A','PG'),(2,'B','Fixture B','PG');
      INSERT INTO app_users(email,role,status,trainer_id) VALUES ('player@fixture.test','trainer','active',1),('other@fixture.test','trainer','active',2),('master@fixture.test','master','active',NULL);
      INSERT INTO items(id,slug,name,category) VALUES (1,'fixture-a','Fixture A','Strumento Base'),(2,'fixture-b','Fixture B','Strumento Base');
      INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity) VALUES (1,1,1,'BORSA',1,'Fixture A',3),(2,2,2,'BORSA',1,'Fixture B',2);
      INSERT INTO module_definitions(module_id,display_name,config_json,is_enabled,is_secret) VALUES ('ROCKET','Fixture NERO','{"scanFolder":"PC-Fixture"}',1,1) ON DUPLICATE KEY UPDATE config_json=VALUES(config_json),is_enabled=1;
      INSERT INTO trainer_modules(trainer_id,module_id,is_unlocked,equipped_slot) VALUES (1,'ROCKET',1,NULL);
      INSERT INTO archive_folders(label,visibility) VALUES ('PC-Fixture','restricted');
      INSERT INTO archive_documents(id,title,folder_label,visibility) VALUES (1,'Fixture doc','PC-Fixture','restricted');
      INSERT INTO locations(id,slug,name,map_image_url,camera_image_url,is_published,is_secret,radar_notes) VALUES
      (1,'pub','Public','/api/media/asset/1','/api/media/asset/4',1,0,'PRIVATE'),
      (2,'secret','Secret','/api/media/asset/2','/api/media/asset/4',1,1,'PRIVATE'),
      (3,'unpublished','Unpublished','/api/media/asset/5',NULL,0,0,'PRIVATE');
      INSERT INTO location_loot(id,location_id,item_name,quantity,notes) VALUES (1,1,'Fixture A',1,'PRIVATE');
    """)
    assets = tmp/'uploads/locations'; assets.mkdir(parents=True)
    for i in range(1,6):
        (assets/f'{i}.png').write_bytes(PNG)
        sql(f"INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path) VALUES ({i},'location_image','{i}.png','image/png',{len(PNG)},'locations/{i}.png')")
    php = [os.getenv('TEST_PHP','php'),'-d','pdo_mysql.default_socket='+str(sock)]
    tokens = {x:sp.check_output([*php,'-r',"require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['email'=>$argv[2]]);",str(api/'bootstrap.php'),x+'@fixture.test'],env=env,text=True) for x in ('player','other','master')}
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0)); port=listener.getsockname()[1]
    start([*php,'-S',f'127.0.0.1:{port}',str(api/'index.php')])
    host=f'http://127.0.0.1:{port}/api'
    def req(path,body=None,actor='player',status=200,method=None,extra_headers=None):
        headers={'Content-Type':'application/json'}
        if actor: headers['Authorization']='Bearer '+tokens[actor]
        if extra_headers: headers.update(extra_headers)
        request=Request(host+path,None if body is None else json.dumps(body).encode(),headers,method=method)
        try: response=build_opener(ProxyHandler({})).open(request,timeout=10)
        except HTTPError as error: response=error
        with response:
            result=json.load(response) if 'application/json' in response.headers.get('Content-Type','') else response.read()
            assert response.status in (status if isinstance(status,tuple) else (status,)), (path,response.status,status,result)
            return response.status,result,response.headers
    for _ in range(100):
        try:
            health=req('/health')[1]; break
        except URLError: time.sleep(.05)
    else: raise RuntimeError('fixture API unavailable')
    assert health['dbConnected'] and health['schemaReady'] and health['r00Ready'], health
    assert all(health['featureReadiness'].values()), health['featureReadiness']
    def bundle(actor='player'): return req('/trainers/me',actor=actor)[1]['trainer']
    def snap(b): return dict(borsaItems=copy.deepcopy(b['borsaItems']),expectedTrainerId=b['trainerId'],expectedInventoryToken=b['inventorySnapshotToken'])
    old=snap(bundle())
    req('/admin/trainers/1/inventory',{'name':'Fixture B','itemId':2,'quantity':1},'master',201)
    req('/trainers/me/sync',old,status=409)
    assert len(bundle()['borsaItems'])==2 and sql('SELECT SUM(quantity) FROM trainer_inventory WHERE trainer_id=1')=='4'
    req('/trainers/me/sync',{'borsaItems':[],'expectedTrainerId':1},status=409)
    req('/trainers/me/sync',old,actor='other',status=409)
    current=snap(bundle())
    def save(delta):
        b=copy.deepcopy(current); b['borsaItems'][0]['quantity']+=delta
        return req('/trainers/me/sync',b,status=(200,409))[0]
    with concurrent.futures.ThreadPoolExecutor(2) as pool: assert sorted(pool.map(save,(1,2)))==[200,409]
    assert sql('SELECT quantity FROM trainer_inventory WHERE id=1') in ('4','5')
    assert sql('SELECT COUNT(*) FROM trainer_inventory WHERE trainer_id=1')=='2'
    print('R00 T01/T02: stale/missing/wrong-trainer snapshot denied, concurrent saves single winner')
    before_transfer=snap(bundle())
    def transfer(args): return req('/admin/inventory/'+str(args[0])+'/transfer',{'targetTrainerId':args[1]},'master')[0]
    with concurrent.futures.ThreadPoolExecutor(2) as pool: assert list(pool.map(transfer,[(1,2),(2,1)]))==[200,200]
    assert sql('SELECT trainer_id FROM trainer_inventory WHERE id=1')=='2' and sql('SELECT trainer_id FROM trainer_inventory WHERE id=2')=='1'
    after_transfer=snap(bundle())
    req('/trainers/me/sync',before_transfer,status=409)
    assert snap(bundle())==after_transfer
    # Two direct collection requests must not change even the inventory token.
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        assert list(pool.map(lambda _:req('/locations/loot/1/collect',{},status=403)[0],range(2)))==[403,403]
    assert sql('SELECT is_collected FROM location_loot WHERE id=1')=='0'
    assert snap(bundle())==after_transfer
    # Exercise the already authorized legacy Master path with a linked fixture
    # trainer, without introducing the future E18 approval queue.
    req('/locations/loot/1/collect',{},actor='master',status=400)
    sql("UPDATE app_users SET trainer_id=1 WHERE email='master@fixture.test'")
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        results=list(pool.map(lambda _:req('/locations/loot/1/collect',{},actor='master',status=(200,409))[0],range(2)))
    assert sorted(results)==[200,409]
    assert sql('SELECT is_collected, collected_by_trainer_id FROM location_loot WHERE id=1')=='1\t1'
    assert sql("SELECT COUNT(*) FROM trainer_inventory WHERE trainer_id=1 AND category='Oggetto Raccolto'")=='1'
    after_loot=snap(bundle())
    req('/trainers/me/sync',after_transfer,status=409)
    assert snap(bundle())==after_loot
    assert all('PRIVATE' not in row['description'] for row in after_loot['borsaItems'])
    sql("UPDATE app_users SET trainer_id=NULL WHERE email='master@fixture.test'")
    print('R00 T01/T06: stale snapshot after transfer/loot rejected, concurrent player denial and Master single collection, private notes never copied')
    locations=req('/locations/published')[1]['locations']; assert len(locations)==1 and locations[0]['radar_notes'] is None and locations[0]['loot'][0]['notes'] is None
    req('/media/asset/1',actor=None,status=401)
    _, image, headers=req('/media/asset/1'); assert image==PNG and 'no-store' in headers['Cache-Control'] and 'Authorization' in headers['Vary']
    for i in (2,3,4,5): req('/media/asset/'+str(i),status=404)
    assert req('/media/asset/2',actor='master')[1]==PNG
    # Legacy cross-type, absolute reference, alias and direct-path cases.
    sql("""INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path) VALUES
        (6,'general','alias.png','image/png',1,'locations/2.png'),
        (7,'general','legacy.png','image/png',1,'misc/7.png'),
        (8,'general','public.png','image/png',1,'misc/8.png'),
        (9,'general','alias-archive.png','image/png',1,'archive/9.png');
        UPDATE locations SET camera_image_url='https://fixture.invalid/api/media/asset/7?legacy=1' WHERE id=2;
        UPDATE locations SET map_image_url='https://external.invalid/map.png' WHERE id=3;
        INSERT INTO locations(slug,name,map_image_url,is_published,is_secret) VALUES
        ('legacy','Legacy','https://external.invalid/map.png',1,0)""")
    for folder,i in [('misc',7),('misc',8),('archive',9)]:
        dest=tmp/'uploads'/folder
        dest.mkdir(exist_ok=True)
        (dest/f'{i}.png').write_bytes(PNG)
    req('/media/asset/6',actor=None,status=401)
    req('/media/asset/6',status=404)
    req('/media/asset/7',actor=None,status=401)
    req('/media/asset/7',status=404)
    assert req('/media/asset/8',actor=None)[1]==PNG
    req('/media/asset/9',actor=None,status=403)
    assert next(l for l in req('/locations/published')[1]['locations'] if l['slug']=='legacy')['map_image_url'] is None
    req('/admin/locations',{'name':'Invalid new location','mapImageUrl':'/api/media/asset/8'},'master',422)
    req('/admin/locations',{'name':'Invalid external location','mapImageUrl':'https://external.invalid/map.png'},'master',422)
    req('/admin/locations',{'name':'Valid new location','mapImageUrl':'/api/media/asset/1'},'master')
    # Preserve the old mixed camera reference for the schema failure tests.
    sql("UPDATE locations SET camera_image_url='/api/media/asset/4' WHERE id=2")
    print('R00 T04/T05/T06: published media, cross-type/legacy/alias denial, private notes and loot')
    selection={'folder':'PC-Fixture','documentIds':[1]}
    req('/rocket/terminal',status=403); req('/rocket/terminal',selection,status=403)
    req('/trainers/me/sync',{'installedSlots':['NERO',None,None]})
    assert req('/rocket/terminal')[1]['folder']=='PC-Fixture'
    # The entire request must fail if even one selected ID is foreign.
    sql("""INSERT INTO archive_folders(label,visibility) VALUES ('Other-Fixture','restricted');
      INSERT INTO archive_documents(id,title,folder_label,visibility) VALUES
        (2,'Second fixture doc','PC-Fixture','restricted'),(3,'Foreign fixture doc','Other-Fixture','restricted')""")
    req('/rocket/terminal',{'folder':'PC-Fixture','documentIds':[2,3]},status=404)
    assert sql('SELECT COUNT(*) FROM archive_document_assignments WHERE trainer_id=1')=='0'
    sql("""UPDATE module_definitions SET config_json='{"scanFolder":"Other-Fixture"}' WHERE module_id='ROCKET'""")
    req('/rocket/terminal',selection,status=409)
    assert sql('SELECT COUNT(*) FROM archive_document_assignments WHERE trainer_id=1')=='0'
    sql("""UPDATE module_definitions SET config_json='{"scanFolder":"PC-Fixture"}' WHERE module_id='ROCKET'""")
    req('/rocket/terminal',selection); req('/rocket/terminal',selection)
    req('/trainers/me/sync',{'installedSlots':[None,None,None]})
    req('/rocket/terminal',status=403)
    req('/rocket/terminal',{'folder':'PC-Fixture','documentIds':[2]},status=403)
    assert sql('SELECT COUNT(*) FROM archive_document_assignments WHERE trainer_id=1')=='1'
    req('/trainers/me/sync',{'installedSlots':['NERO',None,None]})
    assert sql('SELECT COUNT(*) FROM archive_document_assignments WHERE trainer_id=1 AND document_id=1 AND can_copy=0')=='1'
    sql("UPDATE module_definitions SET is_enabled=0 WHERE module_id='ROCKET'")
    req('/rocket/terminal',status=403); req('/rocket/terminal',selection,status=403)
    assert sql('SELECT COUNT(*) FROM archive_document_assignments WHERE trainer_id=1 AND document_id=1')=='1'
    print('R00 T07: possession/slot, disabled module, assignment replay and preservation')
    # Two real PDO connections: closeout must wait on trainer before touching
    # a Pokemon row held by a concurrent inventory/ownership writer.
    sp.run([*php,str(ROOT/'tests/r00_closeout_concurrency.php'),str(sock)],env=env,check=True)
    # Check reordering a real inventory with partial doses and a reserved
    # unit; rejected full-list updates must roll back temporary slot changes.
    sql("""INSERT INTO items(id,slug,name,category,is_stackable,default_max_uses) VALUES
      (30,'fixture-dose','Fixture dose','Strumento Base',1,4);
      INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity,max_uses,used_count,units_json) VALUES
      (30,1,30,'HEALING',80,'Fixture dose',3,4,1,'[{"unitIndex":1,"usedCount":1,"maxUses":4},{"unitIndex":2,"usedCount":0,"maxUses":4},{"unitIndex":3,"usedCount":0,"maxUses":4}]'),
      (31,1,2,'TASCA',80,'Fixture B',2,NULL,0,NULL);
      INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,held_item_id,held_item_name,held_inventory_id)
      VALUES (30,1,'Fixture reserved',1,30,'Fixture dose',30)""")
    base=snap(bundle())
    dose=next(x for x in base['borsaItems'] if x['dbId']==30)
    assert dose['availableQuantity']==2 and dose['usedCount']==1
    reordered=copy.deepcopy(base)
    reordered['borsaItems'].reverse()
    for i,row in enumerate(reordered['borsaItems'],1): row['slotIndex']=i
    req('/trainers/me/sync',reordered)
    new=snap(bundle())
    row=next(x for x in new['borsaItems'] if x['dbId']==30)
    assert row['units']==dose['units'] and row['availableQuantity']==2 and row['usedCount']==1
    assert sql('SELECT held_inventory_id FROM trainer_pokemon WHERE id=30')=='30'
    bad=copy.deepcopy(new)
    bad['borsaItems']=[x for x in bad['borsaItems'] if x['dbId']!=30]
    req('/trainers/me/sync',bad,status=409)
    assert snap(bundle())==new
    req('/trainers/me/inventory/30/pocket',{'section':'TASCA','quantity':3})
    assert sql('SELECT section,quantity,used_count FROM trainer_inventory WHERE id=30')=='TASCA\t3\t1'
    assert sql('SELECT held_inventory_id FROM trainer_pokemon WHERE id=30')=='30'
    moved=snap(bundle())
    req('/trainers/me/sync',new,status=409)
    assert snap(bundle())==moved
    # Force a duplicate-slot database error through an actual public route;
    # the entire failed insert must leave the canonical inventory unchanged.
    target=next(x for x in moved['borsaItems'] if x['dbId']==30)
    _,err,_=req('/admin/trainers/1/inventory',{'name':'Fixture failure','section':target['section'],'slotIndex':target['slotIndex']},'master',500)
    assert all(word not in json.dumps(err) for word in ('SQLSTATE','Duplicate entry','trainer_inventory','fixture.test'))
    assert snap(bundle())==moved
    print('R00 T03/T11: reorder, doses, held reservation rollback, whole-row pocket transfer and unexpected SQL error sanitized')
    # Deliberately incomplete isolated schema: connection alone is not readiness.
    sql('ALTER TABLE locations DROP COLUMN radar_notes')
    incomplete = req('/health')[1]
    assert incomplete['dbConnected'] and not incomplete['r00Ready']
    assert not incomplete['featureReadiness']['locationMedia'] and incomplete['featureReadiness']['inventorySnapshot']
    _, denied, _ = req('/locations/published',status=503)
    assert 'radar_notes' not in json.dumps(denied) and 'SQLSTATE' not in json.dumps(denied)
    req('/media/asset/1',status=503)
    sql('ALTER TABLE locations ADD COLUMN radar_notes TEXT NULL')
    assert req('/health')[1]['r00Ready']
    print('R00 T09/T11: incomplete schema flagged and affected routes fail closed, restored fixture ready')

    # CAM-G negative acceptance probes. Deliberately inject synthetic B into
    # a private additive fixture; no second campaign is created by the app.
    # These probes report release blockers, not successful isolation.
    install="require $argv[1]; $p=new PDO('mysql:unix_socket='.$argv[2].';dbname=pokelar_r00_test','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]); if((int)$p->query('SELECT @@skip_networking')->fetchColumn()!==1 || $p->query('SELECT DATABASE()')->fetchColumn()!=='pokelar_r00_test')exit(2); pokelar_cam_schema_install($p);"
    sp.run([*php,'-r',install,str(api/'campaign_schema.php'),str(sock)],env=env,check=True)
    b='b'*32
    sql(f"""INSERT INTO campaign_config(id,campaign_name,data_mode,campaign_hour) VALUES('{b}','Synthetic CAM B','db_only',48);
        UPDATE campaign_config SET campaign_hour=0,campaign_time_revision=0 WHERE id='master';
        UPDATE trainers SET campaign_id='master',hunger_percent=100;
        UPDATE trainers SET campaign_id='{b}' WHERE id=2;
        UPDATE trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id SET p.campaign_id=t.campaign_id;
        UPDATE trainer_pokemon SET campaign_id='master' WHERE trainer_id IS NULL;
        UPDATE locations SET campaign_id='master';
        UPDATE media_assets SET campaign_id='master',scope_kind='campaign';
        INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path,campaign_id,scope_kind)
        VALUES(90,'location_image','cam-b.png','image/png',{len(PNG)},'locations/90.png','{b}','campaign');
        INSERT INTO locations(id,slug,name,map_image_url,is_published,is_secret,campaign_id)
        VALUES(90,'cam-b-only','Synthetic B location','/api/media/asset/90',1,0,'{b}');
        INSERT INTO com_messages(id,channel,sender_name,message,recipient_trainer_id,campaign_id,recipient_has_read)
        VALUES(90,'CAM fixture','Fixture base','Synthetic B message',2,'{b}',0);
        INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id)
        SELECT 'master',id,'trainer','active',1 FROM app_users WHERE email='player@fixture.test';
        INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status)
        SELECT 'master',id,'master','active' FROM app_users WHERE email='master@fixture.test';
        INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id)
        SELECT '{b}',id,'trainer','active',2 FROM app_users WHERE email='other@fixture.test';""")
    (assets/'90.png').write_bytes(PNG)
    headers={'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':'0:0:0'}
    # Legacy routes fail closed once a second root exists, even with no CAM headers.
    for path in ('/auth/me','/trainers/peers','/locations/published','/media/asset/90','/admin/com/messages','/health'):
        _,body,_=req(path,actor='master',status=503)
        assert body['code']=='CAM_ACTIVATION_GATE'
    print('CAM-D3 legacy activation barrier PASS',flush=True)
    # Private scoped HTTP mode uses verified claims, not legacy email-only JWTs.
    sql("""UPDATE app_users SET google_sub=CONCAT('fixture-google-',id);
        INSERT INTO app_users(email,google_sub,role,status,platform_role) VALUES
        ('master-b@fixture.test','fixture-google-master-b','trainer','active','standard'),
        ('platform@fixture.test','fixture-google-platform','master','active','admin');""")
    sql(f"""INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status)
        SELECT '{b}',id,'master','active' FROM app_users WHERE email='master-b@fixture.test';
        INSERT INTO com_messages(id,channel,sender_name,message,recipient_trainer_id,campaign_id,recipient_has_read)
        VALUES(91,'CAM fixture','Fixture base','Synthetic A message',1,'master',0);""")
    tokens['old']=tokens['player']
    for actor in ('player','other','master','master-b','platform'):
        uid,sub,rev=sql(f"SELECT id,google_sub,auth_revision FROM app_users WHERE email='{actor}@fixture.test'").split('\t')
        tokens[actor]=sp.check_output([*php,'-r',"require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['uid'=>$argv[2],'email'=>$argv[3],'googleSub'=>$argv[4],'authRevision'=>$argv[5],'role'=>'master']);",str(api/'bootstrap.php'),uid,actor+'@fixture.test',sub,rev],env=env,text=True)
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0)); scoped_port=listener.getsockname()[1]
    start([*php,'-S',f'127.0.0.1:{scoped_port}',str(api/'index.php')],{'CAM_API_MODE':'scoped_preview'})
    host=f'http://127.0.0.1:{scoped_port}/api'
    # Provider transport is injected only into the CLI test; real HTTP cannot
    # supply or select it. Use the resulting signed token on actual HTTP.
    sql(f"INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status) SELECT '{b}',id,'master','active' FROM app_users WHERE email='player@fixture.test'")
    verified=json.loads(sp.check_output([*php,str(ROOT/'tests/cam_google_auth.php'),str(sock),str(api)],env=env,text=True))
    tokens['player']=verified['token']
    for _ in range(100):
        try:
            session=req('/auth/me')[1]; break
        except URLError: time.sleep(.05)
    else: raise RuntimeError('private CAM preview unavailable')
    assert session['selectedCampaignId'] is None and {m['role'] for m in session['campaigns']}=={'trainer','master'}
    assert session['sessionKind']=='campaign' and session['account']['email']=='player@fixture.test'
    req('/auth/google',{},actor=None,status=400)
    assert req('/admin/com/messages',extra_headers={**headers,'X-Pokelar-Campaign':b})[1]['messages'][0]['id']==90
    sql(f"DELETE FROM campaign_memberships WHERE campaign_id='{b}' AND user_id=(SELECT id FROM app_users WHERE email='player@fixture.test')")
    assert req('/auth/me')[1]['selectedCampaignId']=='master'
    print('CAM-D6 OAuth provider fixture: exact audience, subject binding, disabled allowlist, no unknown creation, signed claims and real HTTP dual-role session PASS',flush=True)
    bheaders={**headers,'X-Pokelar-Campaign':b}
    req('/auth/me',actor='old',status=401)
    req('/trainers/peers',status=409)
    req('/trainers/peers',status=404,extra_headers=bheaders)
    req('/trainers/peers',actor='platform',status=404,extra_headers=headers)
    assert req('/auth/me',actor='platform')[1]['campaigns']==[]
    # CAM-E1: a platform-only Admin can inspect metadata, never game content.
    campaigns=req('/platform/campaigns',actor='platform')[1]['campaigns']
    assert {c['campaignId'] for c in campaigns}=={'master',b}
    assert all(set(c)=={'campaignId','name','status','lifecycleRevision','activeMasters','activeMemberships'} for c in campaigns)
    assert all(c['activeMasters']==1 and c['activeMemberships']==2 for c in campaigns)
    assert all(isinstance(c['lifecycleRevision'],str) for c in campaigns)
    req('/platform/campaigns',actor='master',status=403,extra_headers=headers)
    req('/platform/campaigns',actor='player',status=403,extra_headers=headers)
    req('/platform/campaigns',actor='old',status=401)
    req('/platform/campaigns',{'name':'Missing request key'},actor='platform',status=422)
    print('CAM-E1: platform-only metadata, no inherited narrative access, required create key PASS',flush=True)
    req('/admin/com/messages',status=403,extra_headers=headers)
    assert [p['id'] for p in req('/trainers/peers',extra_headers=headers)[1]['peers']]==[1]
    assert [p['id'] for p in req('/trainers/peers',actor='other',extra_headers=bheaders)[1]['peers']]==[2]
    print('CAM-D3 T09_PEERS: scoped positive A/B, denied foreign and Admin-only context PASS',flush=True)
    locs=req('/locations/published',extra_headers=headers)[1]['locations']
    assert locs and all(int(l['id'])!=90 for l in locs)
    assert all(l['radar_notes'] is None for l in locs)
    assert [int(l['id']) for l in req('/locations/published',actor='other',extra_headers=bheaders)[1]['locations']]==[90]
    print('CAM-D3 T18_LOCATIONS: scoped positive A/B and PG redaction PASS',flush=True)
    req('/media/asset/90',status=404,extra_headers=headers)
    status,bytes_,media_headers=req('/media/asset/90',actor='other',extra_headers=bheaders)
    assert bytes_==PNG and 'no-store' in media_headers['Cache-Control'] and 'X-Pokelar-Campaign' in media_headers['Vary']
    req('/media/asset/2',status=404,extra_headers=headers)
    assert req('/media/asset/2',actor='master',extra_headers=headers)[1]==PNG
    # Deliberately create a cross-scope physical alias and deny both records.
    sql(f"""INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path,campaign_id,scope_kind)
        VALUES(92,'location_image','cam-alias.png','image/png',{len(PNG)},'locations/90.png','master','campaign');""")
    req('/media/asset/90',actor='other',status=404,extra_headers=bheaders)
    req('/media/asset/92',actor='master',status=404,extra_headers=headers)
    print('CAM-D3 T19_MEDIA: scoped bytes, no-store, private references and foreign aliases PASS',flush=True)
    # D7-E2: Master-only location edits and atomic fixed loot collection.
    req('/admin/locations',status=403,extra_headers=headers)
    req('/admin/locations',actor='platform',status=404,extra_headers=headers)
    req('/admin/locations/90',{'name':'Forbidden'},actor='master',method='PUT',status=404,extra_headers=headers)
    req('/admin/locations',{'name':'Foreign image','mapImageUrl':'/api/media/asset/90'},actor='master',status=422,extra_headers=headers)
    loc=req('/admin/locations',{'name':'A isolated location','isSecret':True,'mapImageUrl':'/api/media/asset/2'},actor='master',extra_headers=headers)[1]['id']
    req('/admin/locations/'+str(loc),{'name':'A edited location'},actor='master',method='PUT',extra_headers=headers)
    assert loc in {int(x['id']) for x in req('/admin/locations',actor='master',extra_headers=headers)[1]['locations']}
    assert loc not in {int(x['id']) for x in req('/locations/published',extra_headers=headers)[1]['locations']}
    assert loc not in {int(x['id']) for x in req('/admin/locations',actor='master-b',extra_headers=bheaders)[1]['locations']}
    loot=req('/admin/locations/'+str(loc)+'/loot',{'itemId':1,'itemName':'Fixture A','quantity':2},actor='master',status=201,extra_headers=headers)[1]['id']
    req('/locations/loot/'+str(loot)+'/collect',{'targetTrainerId':1},status=403,extra_headers=headers)
    req('/locations/loot/'+str(loot)+'/collect',{'targetTrainerId':2},actor='master',status=404,extra_headers=headers)
    req('/locations/loot/'+str(loot)+'/collect',{'targetTrainerId':2},actor='master-b',status=404,extra_headers=bheaders)
    before=int(sql('SELECT COALESCE(SUM(quantity),0) FROM trainer_inventory WHERE trainer_id=1 AND item_id=1'))
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        results=list(pool.map(lambda _:req('/locations/loot/'+str(loot)+'/collect',{'targetTrainerId':1},actor='master',status=(200,409),extra_headers=headers)[0],range(2)))
    assert sorted(results)==[200,409]
    assert int(sql('SELECT COALESCE(SUM(quantity),0) FROM trainer_inventory WHERE trainer_id=1 AND item_id=1'))==before+2
    assert sql(f'SELECT CONCAT(is_collected,":",collected_by_trainer_id) FROM location_loot WHERE id={loot}')=='1:1'
    req('/admin/location-loot/'+str(loot),{'isCollected':False},actor='master',method='PATCH',status=409,extra_headers=headers)
    req('/admin/locations/'+str(loc),actor='master',method='DELETE',status=409,extra_headers=headers)
    # Keep subsequent inventory fixtures unchanged; cleanup synthetic rows only.
    sql(f"DELETE FROM trainer_inventory WHERE trainer_id=1 AND item_id=1 AND description='Raccolto sul campo' AND quantity=2; DELETE FROM locations WHERE id={loc}")
    print('CAM-D7-E2: scoped location/loot, explicit Master grant, duplicate and foreign denial PASS',flush=True)
    assert [int(m['id']) for m in req('/admin/com/messages',actor='master',extra_headers=headers)[1]['messages']]==[91]
    assert [int(m['id']) for m in req('/admin/com/messages',actor='master-b',extra_headers=bheaders)[1]['messages']]==[90]
    assert [int(m['id']) for m in req('/com/messages',extra_headers=headers)[1]['messages']]==[91]
    print('CAM-D3 T20_COM: scoped reads for Master/PG PASS',flush=True)
    # D4: same shared COM service is now exercised through authenticated HTTP.
    sql("INSERT INTO trainers(id,trnr_code,name,trainer_type,campaign_id) VALUES(3,'C','Fixture A second PG','PG','master')")
    before=sql('SELECT COUNT(*) FROM com_messages')
    req('/com/messages',{'recipientTrainerId':2,'message':'foreign'},status=400,extra_headers=headers)
    req('/admin/com/messages',{'recipientTrainerIds':[1,2],'message':'mixed'},actor='master',status=400,extra_headers=headers)
    req('/admin/com/messages',{'recipientTrainerIds':[1],'senderTrainerId':2,'message':'foreign sender'},actor='master',status=400,extra_headers=headers)
    req('/admin/com/messages',{'recipientTrainerIds':[1],'message':'not a master'},status=403,extra_headers=headers)
    req('/admin/com/messages/90',actor='master',method='DELETE',status=404,extra_headers=headers)
    req('/com/messages/read',{'messageIds':[91,90]},status=404,extra_headers=headers)
    assert sql('SELECT COUNT(*) FROM com_messages')==before
    assert sql('SELECT recipient_has_read FROM com_messages WHERE id=91')=='0'
    broadcast=req('/admin/com/messages',{'recipientTrainerIds':[1,3,1],'message':'A broadcast'},actor='master',status=201,extra_headers=headers)[1]['ids']
    assert len(broadcast)==2
    direct=req('/com/messages',{'recipientTrainerId':3,'message':'A direct'},status=201,extra_headers=headers)[1]['id']
    baseid=req('/com/messages',{'recipientIsBase':True,'message':'A base'},status=201,extra_headers=headers)[1]['id']
    bmsg=req('/admin/com/messages',{'recipientTrainerIds':[2],'message':'B broadcast'},actor='master-b',status=201,extra_headers=bheaders)[1]['id']
    assert sql(f"SELECT campaign_id FROM com_messages WHERE id={bmsg}")==b
    assert sql(f"SELECT COUNT(*) FROM com_messages WHERE campaign_id='master' AND id IN ({','.join(map(str,[*broadcast,direct,baseid]))})")=='4'
    assert req('/com/unread',extra_headers=headers)[1]['base']==2
    req('/com/messages/read',{'messageIds':[91,broadcast[0]]},extra_headers=headers)
    req('/com/messages/read',{'messageIds':[91,broadcast[0]]},extra_headers=headers)
    assert req('/com/unread',extra_headers=headers)[1]['base']==0
    assert req('/com/unread',actor='other',extra_headers=bheaders)[1]['base']==2
    assert sql(f"SELECT recipient_is_base,sender_trainer_id FROM com_messages WHERE id={baseid}")=='1\t1'
    req(f'/admin/com/messages/{direct}',actor='master',method='DELETE',extra_headers=headers)
    assert sql(f'SELECT COUNT(*) FROM com_messages WHERE id={direct}')=='0'
    assert sql(f'SELECT COUNT(*) FROM com_messages WHERE id={bmsg}')=='1'
    assert sql("SELECT COUNT(*) FROM operation_logs WHERE campaign_id='master' AND scope_kind='campaign' AND action IN ('send_com_messages','read_com_messages','delete_com_message')")=='5'
    sql("UPDATE campaign_config SET status='archived',lifecycle_revision=lifecycle_revision+1 WHERE id='master'")
    archived={**headers,'X-Pokelar-Context-Revision':'0:0:1'}
    req('/admin/com/messages',actor='master',extra_headers=archived)
    req('/admin/com/messages',{'recipientTrainerIds':[1],'message':'archived'},actor='master',status=403,extra_headers=archived)
    req('/com/unread',status=404,extra_headers=archived)
    sql("UPDATE campaign_config SET status='active',lifecycle_revision=lifecycle_revision+1 WHERE id='master'")
    headers={**headers,'X-Pokelar-Context-Revision':'0:0:2'}
    print('CAM-D4 COM: direct/base/broadcast, atomic mixed batch rejection, unread/mark/delete, audit and archived gate PASS',flush=True)

    # D5 real A/B clock, active/paused battle gate, expiry, delayed activation,
    # historical target corruption and collective feeding. No new clock engine.
    sql(f"""UPDATE trainers SET hunger_percent=100 WHERE id IN (1,2,3);
        UPDATE trainer_pokemon SET hunger_percent=100 WHERE id IN (20,30);
        INSERT INTO trainer_pokemon(id,trainer_id,name,hunger_percent,campaign_id) VALUES(93,2,'Fixture B pokemon',100,'{b}'),(94,2,'Fixture inconsistent owner',100,'master');
        INSERT INTO battle_encounters(id,name,status,state_json,campaign_id) VALUES(90,'Synthetic B battle','active','{{}}','{b}');
        INSERT INTO campaign_item_effects(id,trainer_id,request_id,effect_index,item_name,effect_json,used_hour,activate_hour,expire_hour,state,campaign_id)
        VALUES(101,1,'00000000-0000-4000-8000-000000000101',0,'A satiety','{{"type":"satiety","durationHours":8}}',0,0,8,'active','master'),
        (102,3,'00000000-0000-4000-8000-000000000102',0,'A delayed','{{"type":"hunger","amount":10}}',0,8,NULL,'pending','master'),
        (103,2,'00000000-0000-4000-8000-000000000103',0,'B satiety','{{"type":"satiety","durationHours":8}}',48,48,56,'active','{b}'),
        (104,2,'00000000-0000-4000-8000-000000000104',0,'Corrupt foreign target','{{"type":"hunger","amount":-20}}',0,8,NULL,'pending','master'),
        (105,1,'00000000-0000-4000-8000-000000000105',0,'A rest','{{"type":"restHealing","amount":1,"requiresRest":true}}',0,1,NULL,'pending','master'),
        (106,2,'00000000-0000-4000-8000-000000000106',0,'B rest','{{"type":"restHealing","amount":1,"requiresRest":true}}',48,49,NULL,'pending','{b}');
        UPDATE trainers SET hp_current=1,vitality=2 WHERE id=1;""")
    req('/admin/campaign/time',{'day':0,'phase':1,'expectedRevision':0},method='PUT',status=403,extra_headers=headers)
    req('/admin/campaign/time',{'day':2,'phase':1,'expectedRevision':0},actor='master-b',method='PUT',status=409,extra_headers=bheaders)
    assert req('/admin/campaign/time',{'day':0,'phase':1,'expectedRevision':0},actor='master',method='PUT',extra_headers=headers)[1]['hour']==8
    assert sql("SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id='master'")=='8\t1'
    assert sql(f"SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id='{b}'")=='48\t0'
    assert sql('SELECT hunger_percent FROM trainers WHERE id=1')=='100'
    assert sql('SELECT hunger_percent FROM trainers WHERE id=3')=='77'
    assert sql('SELECT hunger_percent FROM trainers WHERE id=2')=='100'
    assert sql('SELECT hunger_percent FROM trainer_pokemon WHERE id=93')=='100'
    assert sql('SELECT hunger_percent FROM trainer_pokemon WHERE id=20')=='100'
    assert sql('SELECT hunger_percent FROM trainer_pokemon WHERE id=94')=='100'
    assert sql('SELECT state FROM campaign_item_effects WHERE id=101')=='expired'
    assert sql('SELECT state FROM campaign_item_effects WHERE id=102')=='resolved'
    assert sql('SELECT state FROM campaign_item_effects WHERE id=104')=='skipped'
    assert sql('SELECT state FROM campaign_item_effects WHERE id=103')=='active'
    assert [int(e['id']) for e in req('/admin/campaign',actor='master',extra_headers=headers)[1]['effects']]==[105]
    req('/admin/campaign/rest/106',{},actor='master',method='PUT',status=404,extra_headers=headers)
    req('/admin/campaign/rest/105',{},actor='master',method='PUT',extra_headers=headers)
    assert sql('SELECT hp_current FROM trainers WHERE id=1')=='2'
    req('/admin/campaign/rest/105',{},actor='master',method='PUT',extra_headers=headers)
    assert sql('SELECT hp_current FROM trainers WHERE id=1')=='2'
    print('CAM-D5 T14/T15: A advances despite B active battle; local hunger, expiry, delayed effect, invalid target and rest replay PASS',flush=True)
    def advance_a(_):
        return req('/admin/campaign/time',{'day':0,'phase':2,'expectedRevision':1},actor='master',method='PUT',status=(200,409),extra_headers=headers)[0]
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(advance_a,range(2)))==[200,409]
    assert sql("SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id='master'")=='16\t2'
    req('/admin/campaign/feed',{'expectedRevision':2},actor='master',method='PUT',extra_headers=headers)
    assert sql('SELECT hunger_percent FROM trainers WHERE id=3')=='100'
    assert sql('SELECT hunger_percent FROM trainer_pokemon WHERE id=30')=='100'
    # Other earlier regression probes may have populated additional owned Pokemon.
    expected=set(sql("SELECT CONCAT(t.id,':0') FROM trainers t WHERE t.campaign_id='master' AND t.trainer_type='PG' AND t.is_archived=0 UNION SELECT CONCAT(t.id,':',p.id) FROM trainers t JOIN trainer_pokemon p ON p.trainer_id=t.id AND p.campaign_id=t.campaign_id WHERE t.campaign_id='master' AND t.trainer_type='PG' AND t.is_archived=0").splitlines())
    actual=sql("SELECT CONCAT(trainer_id,':',COALESCE(pokemon_id,0)) FROM campaign_item_effects WHERE campaign_id='master' AND item_name='Pasto collettivo del Master' AND state='active'").splitlines()
    assert {'1:0','3:0','1:30'} <= expected and len(actual)==len(set(actual)) and set(actual)==expected,(expected,actual)
    assert sql(f"SELECT COUNT(*) FROM campaign_item_effects WHERE campaign_id='{b}' AND item_name='Pasto collettivo del Master'")=='0'
    sql("UPDATE battle_encounters SET status='paused' WHERE id=90")
    req('/admin/campaign/time',{'day':2,'phase':1,'expectedRevision':0},actor='master-b',method='PUT',status=409,extra_headers=bheaders)
    sql("UPDATE battle_encounters SET status='ended' WHERE id=90")
    req('/admin/campaign/time',{'day':2,'phase':1,'expectedRevision':0},actor='master-b',method='PUT',extra_headers=bheaders)
    assert sql('SELECT state FROM campaign_item_effects WHERE id=103')=='expired'
    assert sql('SELECT hunger_percent FROM trainers WHERE id=2')=='100'
    assert sql('SELECT hunger_percent FROM trainer_pokemon WHERE id=93')=='67'
    assert sql('SELECT hunger_percent FROM trainer_pokemon WHERE id=20')=='67'
    assert sql('SELECT hunger_percent FROM trainer_pokemon WHERE id=94')=='100'
    assert sql("SELECT campaign_hour,campaign_time_revision FROM campaign_config WHERE id='master'")=='16\t3'
    assert sql("SELECT COUNT(*) FROM operation_logs WHERE campaign_id='master' AND scope_kind='campaign' AND action='campaign_time'")=='3'
    print('CAM-D5 clock: concurrent revision single winner, scoped collective feed and independent B progression PASS',flush=True)

    # D7-A1: reuse the real bundle/inventory and pocket/held writers. Other
    # subdomains are explicitly omitted, not served by global legacy queries.
    sql(f"""UPDATE trainers SET notes='MASTER A secret' WHERE id=1;
        INSERT INTO items(id,slug,name,category,is_custom) VALUES
        (95,'cam-local-berry','Local A berry','Bacche',1),
        (96,'cam-foreign-berry','Shared B model','Bacche',1);
        INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity) VALUES
        (95,1,95,'BORSA',95,'Local A berry',1),(96,2,96,'BORSA',96,'Shared B model',1),
        (97,1,96,'BORSA',97,'Shared B snapshot',1);
        UPDATE trainer_pokemon SET master_notes='MASTER Pokemon secret' WHERE id=30;""")
    # D7-E1: actual initial catalog projection with deliberate foreign links.
    sql(f"""INSERT INTO items(id,slug,name,category,is_custom,image_url) VALUES
        (96001,'cam-quarantined-model','Custom fixture universal','Bacche',1,NULL),
        (96002,'cam-inconsistent-model','Official fixture universal','Bacche',0,NULL),
        (96003,'cam-image-model','Local image fixture','Bacche',1,'/api/media/asset/90');
        INSERT INTO warehouse_items(id,slug,item_id,item_name,stock_qty,campaign_id,notes) VALUES
        (96001,'cam-stock-a',95,'A scoped stock',4,'master','A stock note'),
        (96002,'cam-stock-b',96,'B PRIVATE stock',8,'{b}','B PRIVATE note'),
        (96003,'cam-stock-bad',96,'A stock using shared B model',9,'master','A shared link');
        INSERT INTO mensa_items(id,slug,item_id,item_name,stock_qty,campaign_id) VALUES
        (96001,'cam-mensa-a',95,'A scoped meal',3,'master'),
        (96002,'cam-mensa-b',96,'B PRIVATE meal',7,'{b}');""")
    def encyclopedia(actor,h):
        return req('/master/bootstrap',actor=actor,extra_headers=h)[1]['encyclopedias']
    ea=encyclopedia('player',headers); eb=encyclopedia('other',bheaders)
    assert {1,95,96,96001,96002,96003}.issubset({i['dbId'] for i in ea['items']})
    assert {i['dbId'] for i in ea['items']}=={i['dbId'] for i in eb['items']}
    assert all(i['imageUrl'] is None for i in ea['items'])
    assert ea['warehouse']==ea['mensa']==eb['warehouse']==eb['mensa']==[]
    ma=encyclopedia('master',headers); mb=encyclopedia('master-b',bheaders)
    assert {96001,96003}.issubset({i['dbId'] for i in ma['warehouse']}) and 96002 not in {i['dbId'] for i in ma['warehouse']}
    assert 96002 in {i['dbId'] for i in mb['warehouse']} and 96001 not in {i['dbId'] for i in mb['warehouse']}
    assert 96001 in {i['dbId'] for i in ma['mensa']} and 96002 not in {i['dbId'] for i in ma['mensa']}
    assert 'B PRIVATE stock' not in json.dumps(ma) and 'B PRIVATE note' not in json.dumps(ma)
    req('/master/bootstrap',actor='platform',status=404,extra_headers=headers)
    req('/master/bootstrap',status=404,extra_headers=bheaders)
    req('/master/bootstrap',status=409)
    sql("DELETE FROM warehouse_items WHERE id IN (96001,96002,96003); DELETE FROM mensa_items WHERE id IN (96001,96002); DELETE FROM items WHERE id IN (96001,96002,96003)")
    print('CAM-D7-E1: scoped bootstrap/catalog, administrative stock, foreign link and media denial PASS',flush=True)
    a_bundle=req('/trainers/me',extra_headers=headers)[1]['trainer']
    b_bundle=req('/trainers/me',actor='other',extra_headers=bheaders)[1]['trainer']
    assert a_bundle['trainerId']==1 and b_bundle['trainerId']==2
    assert {m['dbId'] for m in a_bundle['members']}.isdisjoint({20,93,94})
    assert {m['dbId'] for m in b_bundle['members']}.isdisjoint({10,30,94})
    assert 'B PRIVATE' not in json.dumps(a_bundle) and 'MASTER A secret' not in json.dumps(a_bundle) and 'MASTER Pokemon secret' not in json.dumps(a_bundle)
    assert 'archiveDocuments' not in a_bundle and 'pokelarConfig' in a_bundle and 'pokedexUpdates' in a_bundle and 'media' in a_bundle['unavailableDomains']
    assert next(x for x in a_bundle['borsaItems'] if x['dbId']==97)['itemId'] is not None
    assert next(x for x in a_bundle['borsaItems'] if x['dbId']==30)['availableQuantity']==2
    assert req('/admin/trainers/1',actor='master',extra_headers=headers)[1]['trainer']['trainerStatus']['masterNotes']=='MASTER A secret'
    req('/admin/trainers/2',actor='master',status=404,extra_headers=headers)
    req('/admin/trainers/1',status=403,extra_headers=headers)
    req('/trainers/me/inventory/96/pocket',{'section':'TASCA','quantity':1},status=404,extra_headers=headers)
    req('/trainers/me/inventory/97/pocket',{'section':'TASCA','quantity':1},extra_headers=headers)
    req('/trainers/me/inventory/30/pocket',{'section':'BORSA','quantity':3},extra_headers=headers)
    assert sql('SELECT section,quantity,used_count FROM trainer_inventory WHERE id=30')=='BORSA\t3\t1'
    assert sql('SELECT held_inventory_id FROM trainer_pokemon WHERE id=30')=='30'
    a_after=req('/trainers/me',extra_headers=headers)[1]['trainer']
    assert next(x for x in a_after['borsaItems'] if x['dbId']==30)['units']==next(x for x in a_bundle['borsaItems'] if x['dbId']==30)['units']
    assert a_after['inventorySnapshotToken']!=a_bundle['inventorySnapshotToken']
    req('/trainers/me/pokemon/93/vitals',{'heldInventoryId':95},method='PATCH',status=404,extra_headers=headers)
    req('/trainers/me/pokemon/30/vitals',{'heldInventoryId':96},method='PATCH',status=404,extra_headers=headers)
    req('/trainers/me/pokemon/30/vitals',{'heldInventoryId':95},method='PATCH',extra_headers=headers)
    assert sql('SELECT held_inventory_id,held_item_id FROM trainer_pokemon WHERE id=30')=='95\t95'
    req('/trainers/me/pokemon/10/vitals',{'heldInventoryId':95},method='PATCH',status=409,extra_headers=headers)
    req('/trainers/me/pokemon/30/vitals',{'heldInventoryId':None},method='PATCH',extra_headers=headers)
    assert sql('SELECT COUNT(*) FROM trainer_pokemon WHERE id=30 AND held_inventory_id IS NULL')=='1'
    assert req('/trainers/me',actor='other',extra_headers=bheaders)[1]['trainer']==b_bundle
    req('/trainers/me/sync',{'borsaItems':[]},status=409,extra_headers=headers)
    # D7-A2: correct the deliberately corrupt test row before reordering.
    sql('DELETE FROM trainer_inventory WHERE id=97')
    baseline=req('/trainers/me',extra_headers=headers)[1]['trainer']
    def inv_payload(bundle):
        return {'expectedTrainerId':bundle['trainerId'],'expectedInventoryToken':bundle['inventorySnapshotToken'],'borsaItems':copy.deepcopy(bundle['borsaItems'])}
    reorder=inv_payload(baseline)
    for i,row in enumerate(reorder['borsaItems'],100): row['slotIndex']=i
    def save_reorder(_):
        return req('/trainers/me/sync',reorder,status=(200,409),extra_headers=headers)[0]
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(save_reorder,range(2)))==[200,409]
    reordered=req('/trainers/me',extra_headers=headers)[1]['trainer']
    assert baseline['inventorySnapshotToken']!=reordered['inventorySnapshotToken']
    for row in reordered['borsaItems']:
        old=next(x for x in baseline['borsaItems'] if x['dbId']==row['dbId'])
        assert {k:v for k,v in row.items() if k not in ('slotIndex','cellLocation')}=={k:v for k,v in old.items() if k not in ('slotIndex','cellLocation')}
    forged=inv_payload(reordered)
    forged['borsaItems'][0]['quantity']+=1
    req('/trainers/me/sync',forged,status=409,extra_headers=headers)
    assert req('/trainers/me',extra_headers=headers)[1]['trainer']==reordered
    req('/trainers/me/sync',{**inv_payload(reordered),'installedSlots':['NERO']},status=409,extra_headers=headers)
    req('/trainers/me/inventory/30/transfer',{'targetTrainerId':2,'quantity':1},status=404,extra_headers=headers)
    req('/trainers/me/inventory/30/transfer',{'targetTrainerId':0,'quantity':1},status=503,extra_headers=headers)
    assert req('/trainers/me',extra_headers=headers)[1]['trainer']==reordered
    req('/trainers/me/inventory/30/transfer',{'targetTrainerId':3,'quantity':1},extra_headers=headers)
    assert sql('SELECT quantity,used_count FROM trainer_inventory WHERE id=30')=='2\t0'
    dest=json.loads(sql('SELECT units_json FROM trainer_inventory WHERE trainer_id=3 AND item_id=30'))
    remain=json.loads(sql('SELECT units_json FROM trainer_inventory WHERE id=30'))
    assert dest==[{'unitIndex':1,'maxUses':4,'usedCount':1}] and [u['unitIndex'] for u in remain]==[1,2] and all(u['usedCount']==0 for u in remain)
    assert req('/trainers/me',actor='other',extra_headers=bheaders)[1]['trainer']==b_bundle
    assert sql("SELECT COUNT(*) FROM operation_logs WHERE campaign_id='master' AND scope_kind='campaign' AND action IN ('reorder_inventory','transfer_inventory')")=='2'
    print('CAM-D7-A2: stale snapshot concurrent single winner, layout-only reorder, partial dose transfer and no warehouse/foreign writes PASS',flush=True)
    # D7-A3a: actual receipt, dose, effects and ownership.
    sql(f"""INSERT INTO items(id,slug,name,category,is_custom,is_consumable,use_profile_json,default_max_uses) VALUES
        (110,'cam-potion','Pozione','Medicinali',1,1,NULL,2),
        (111,'cam-snack','A snack','Alimenti',1,1,'{{"target":"trainer","effects":[{{"type":"hunger","amount":20}},{{"type":"satiety","durationHours":8}}]}}',NULL),
        (112,'cam-b-snack','B snack','Alimenti',1,1,'{{"target":"trainer","effects":[{{"type":"hunger","amount":20}}]}}',NULL);
        INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity,max_uses,used_count) VALUES
        (110,1,110,'HEALING',110,'Pozione',2,2,0),(111,1,111,'BORSA',111,'A snack',2,NULL,0),(112,2,112,'BORSA',112,'B snack',2,NULL,0);
        UPDATE trainers SET hunger_percent=40 WHERE id IN (1,2);
        UPDATE trainer_pokemon SET hp_current=1 WHERE id=30;""")
    def use_payload(inv,pid,key,units=1):
        row=next(x for x in req('/trainers/me',extra_headers=headers)[1]['trainer']['borsaItems'] if x['dbId']==inv)
        return {'inventoryId':inv,'pokemonId':pid,'requestId':f'00000000-0000-4000-8000-{key:012d}','revision':row['useRevision'],'units':units}
    pot=use_payload(110,30,110)
    req('/items/use',{**pot,'pokemonId':93},status=409,extra_headers=headers)
    req('/items/use',{**pot,'inventoryId':112},status=404,extra_headers=headers)
    assert sql('SELECT used_count FROM trainer_inventory WHERE id=110')=='0'
    res=req('/items/use',pot,extra_headers=headers)[1]
    assert sql('SELECT quantity,used_count FROM trainer_inventory WHERE id=110')=='2\t1'
    assert sql('SELECT hp_current FROM trainer_pokemon WHERE id=30')=='2'
    assert req('/items/use',pot,extra_headers=headers)[1]['changes']==res['changes']
    assert sql('SELECT used_count FROM trainer_inventory WHERE id=110')=='1'
    req('/items/use',{**pot,'units':2},status=409,extra_headers=headers)
    snack=use_payload(111,None,111)
    req('/items/use',snack,extra_headers=headers)
    assert sql('SELECT hunger_percent FROM trainers WHERE id=1')=='60'
    assert sql('SELECT hunger_percent FROM trainers WHERE id=2')=='40'
    assert sql('SELECT quantity FROM trainer_inventory WHERE id=111')=='1'
    assert sql("SELECT CONCAT(campaign_id,':',used_hour,':',expire_hour) FROM campaign_item_effects WHERE request_id='00000000-0000-4000-8000-000000000111'")=='master:16:24'
    assert sql("SELECT COUNT(*) FROM item_use_receipts WHERE trainer_id=1 AND cam_actor_user_id IS NOT NULL AND request_id IN ('00000000-0000-4000-8000-000000000110','00000000-0000-4000-8000-000000000111')")=='2'
    sql("""INSERT INTO app_users(email,google_sub,role,status,platform_role) VALUES('co@fixture.test','fixture-google-co','trainer','active','standard');
        INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id)
        SELECT 'master',id,'trainer','active',1 FROM app_users WHERE email='co@fixture.test';""")
    uid=sql("SELECT id FROM app_users WHERE email='co@fixture.test'")
    tokens['co']=sp.check_output([*php,'-r',"require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['uid'=>$argv[2],'email'=>'co@fixture.test','googleSub'=>'fixture-google-co','authRevision'=>'0']);",str(api/'bootstrap.php'),uid],env=env,text=True)
    req('/items/use',pot,actor='co',status=409,extra_headers=headers)
    assert sql('SELECT used_count FROM trainer_inventory WHERE id=110')=='1'
    req('/items/use',{},status=409,extra_headers=headers)
    assert sql("SELECT COUNT(*) FROM operation_logs WHERE campaign_id='master' AND scope_kind='campaign' AND action='item_use'")=='2'
    print('CAM-D7-A3a: scoped item use, dose, actor-bound replay, foreign targets, timed satiety and audit PASS',flush=True)
    assert sql("SELECT COUNT(*) FROM operation_logs WHERE campaign_id='master' AND scope_kind='campaign' AND action IN ('set_held_inventory','transfer_inventory_section')")=='3'
    print('CAM-D7-A1: scoped trainer/Pokemon projections, catalog redaction, pocket dose/ID preservation, local held capacity and foreign rejection PASS',flush=True)
    # D7-A3b: actual vital and roster routes, same writer in legacy/scoped.
    before_b=req('/trainers/me',actor='other',extra_headers=bheaders)[1]['trainer']
    req('/trainers/me/pokemon/93/vitals',{'hpCurrent':1},method='PATCH',status=404,extra_headers=headers)
    req('/trainers/me/pokemon/30/vitals',{'hpDelta':-1,'hpCurrent':1},method='PATCH',status=400,extra_headers=headers)
    req('/trainers/me/pokemon/30/vitals',{'hpDelta':-1,'notes':'A local note','hungerPercent':55},method='PATCH',extra_headers=headers)
    assert sql('SELECT hp_current,hunger_percent,notes FROM trainer_pokemon WHERE id=30')=='1\t55\tA local note'
    req('/trainers/me/vitals',{'hpCurrent':1,'publicNotes':'A trainer note'},method='PATCH',extra_headers=headers)
    assert sql('SELECT hp_current,public_notes FROM trainers WHERE id=1')=='1\tA trainer note'
    req('/trainers/me/vitals',{'porygonInsideIds':[93]},method='PATCH',status=400,extra_headers=headers)
    req('/trainers/peers/2/slots',status=404,extra_headers=headers)
    assert req('/trainers/peers/3/slots',extra_headers=headers)[1]['available']==list(range(1,13))
    req('/trainers/me/pokemon/93/transfer',{'isReserve':True},status=404,extra_headers=headers)
    req('/trainers/me/pokemon/30/transfer',{'isReserve':True,'slotNumber':101},extra_headers=headers)
    assert sql('SELECT is_reserve,slot_number FROM trainer_pokemon WHERE id=30')=='1\t101'
    req('/trainers/me/pokemon/30/transfer',{'isReserve':False,'slotNumber':12},extra_headers=headers)
    assert sql('SELECT is_reserve,slot_number FROM trainer_pokemon WHERE id=30')=='0\t12'
    req('/trainers/me/pokemon/30/gift',{'targetTrainerId':2,'slotNumber':1},status=404,extra_headers=headers)
    req('/trainers/me/pokemon/93/gift',{'targetTrainerId':3,'slotNumber':1},status=404,extra_headers=headers)
    req('/trainers/me/pokemon/30/vitals',{'heldInventoryId':95},method='PATCH',extra_headers=headers)
    req('/trainers/me/pokemon/30/gift',{'targetTrainerId':3,'slotNumber':1},extra_headers=headers)
    assert sql("SELECT CONCAT(trainer_id,':',campaign_id,':',slot_number) FROM trainer_pokemon WHERE id=30")=='3:master:1'
    assert sql('SELECT COUNT(*) FROM trainer_pokemon WHERE id=30 AND held_inventory_id IS NULL AND held_item_id IS NULL')=='1'
    assert sql('SELECT trainer_id FROM trainer_inventory WHERE id=95')=='1'
    assert sql("SELECT COUNT(*) FROM item_use_receipts WHERE trainer_id=1 AND pokemon_id=30 AND request_id='00000000-0000-4000-8000-000000000110'")=='1'
    req('/trainers/me/pokemon/30/vitals',{'hpDelta':1},method='PATCH',status=404,extra_headers=headers)
    assert req('/trainers/me',actor='other',extra_headers=bheaders)[1]['trainer']==before_b
    assert 30 in {m['dbId'] for m in req('/admin/trainers/3',actor='master',extra_headers=headers)[1]['trainer']['members']}
    print('CAM-D7-A3b: scoped trainer and Pokemon vitals, roster movement, gift, held release and historical receipt preservation PASS',flush=True)
    # Ordinary progression remains one service, no cross-scope or cross-role award.
    req('/progression/pokemon/93',status=404,extra_headers=headers)
    req('/progression/pokemon/30',status=403,extra_headers=headers)
    req('/progression/trainer/2',actor='master',status=404,extra_headers=headers)
    p=req('/progression/pokemon/30',actor='master',extra_headers=headers)[1]['progression']
    assert 'technicalMoves' in p and 'megaForms' in p and 'evolutions' in p
    old=p['points']
    award={'action':'award','points':5,'reason':'Fixture local award','requestId':'cam-a3-award-001'}
    req('/progression/pokemon/30',award,status=403,extra_headers=headers)
    req('/progression/pokemon/93',award,actor='master',status=404,extra_headers=headers)
    req('/progression/pokemon/30',award,actor='master',extra_headers=headers)
    assert req('/progression/pokemon/30',actor='master',extra_headers=headers)[1]['progression']['points']==old+5
    assert req('/progression/pokemon/30',award,actor='master',extra_headers=headers)[1]['alreadySaved']
    req('/progression/pokemon/30',{**award,'points':6},actor='master',status=409,extra_headers=headers)
    req('/progression/pokemon/30',{'action':'bonds','happiness':3,'loyalty':4,'requestId':'cam-a3-bonds-001'},actor='master',extra_headers=headers)
    assert sql('SELECT happiness,loyalty FROM trainer_pokemon WHERE id=30')=='3\t4'
    req('/progression/pokemon/30',{'action':'technical'},actor='master',status=409,extra_headers=headers)
    assert req('/progression/rules',extra_headers=headers)[1]['ok']
    assert req('/trainers/me',actor='other',extra_headers=bheaders)[1]['trainer']==before_b
    print('CAM-D7-A3c: scoped progression read, master-only award and bonds, actor/payload replay and foreign denial PASS',flush=True)
    # D7-B: document ACL and physical file bytes, not just metadata.
    sql(f"""UPDATE archive_folders SET campaign_id='master';
        UPDATE archive_documents SET campaign_id='master';
        INSERT INTO archive_folders(label,visibility,campaign_id) VALUES('B private','restricted','{b}');
        INSERT INTO archive_documents(id,title,folder_label,visibility,campaign_id,content_text) VALUES(130,'B secret doc','B private','restricted','{b}','B secret text');
        INSERT INTO archive_document_assignments(document_id,trainer_id,can_copy) VALUES(130,2,1),(130,1,1);
        INSERT INTO archive_folder_assignments(folder_label,trainer_id) VALUES('B private',2),('B private',1);
        INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path,campaign_id,scope_kind) VALUES
        (130,'archive_doc','A.txt','text/plain',7,'archive/130.txt','master','campaign'),
        (131,'archive_doc','B.txt','text/plain',7,'archive/131.txt','{b}','campaign');
        UPDATE archive_documents SET storage_path='archive/131.txt',content_type='text/plain',original_filename='B.txt',file_size_bytes=7 WHERE id=130;""")
    adir=tmp/'uploads/archive';adir.mkdir(exist_ok=True)
    (adir/'130.txt').write_bytes(b'A bytes');(adir/'131.txt').write_bytes(b'B bytes')
    req('/admin/archive/folders',{'label':'A private','assignedTrainerIds':[1,2]},actor='master',status=404,extra_headers=headers)
    req('/admin/archive/folders',{'label':'A private','assignedTrainerIds':[1]},actor='master',extra_headers=headers)
    req('/admin/archive',{'title':'Bad batch','folderLabel':'A private','assignedTrainerIds':[1,2]},actor='master',status=404,extra_headers=headers)
    req('/admin/archive',{'title':'Foreign asset','assetId':131},actor='master',status=400,extra_headers=headers)
    doc=req('/admin/archive',{'title':'A doc','folderLabel':'A private','assetId':130,'assignedTrainerIds':[1]},actor='master',status=201,extra_headers=headers)[1]['id']
    req('/admin/archive',status=403,extra_headers=headers)
    docs=req('/archive/my',extra_headers=headers)[1]
    assert 'B secret' not in json.dumps(docs) and 'B private' not in docs['folders']
    assert doc in {d['id'] for d in docs['documents']}
    assert req('/media/archive/'+str(doc),extra_headers=headers)[1]==b'A bytes'
    assert req('/media/archive/130',actor='other',extra_headers=bheaders)[1]==b'B bytes'
    req('/media/archive/130',status=404,extra_headers=headers)
    req('/media/admin/archive/130',actor='master',status=404,extra_headers=headers)
    req('/media/admin/archive/'+str(doc),status=403,extra_headers=headers)
    req('/media/asset/130',status=404,extra_headers=headers)
    sql(f'UPDATE archive_document_assignments SET can_copy=0 WHERE document_id={doc} AND trainer_id=1')
    req('/archive/'+str(doc)+'/copy',{'recipientTrainerId':3},status=403,extra_headers=headers)
    sql(f'UPDATE archive_document_assignments SET can_copy=1 WHERE document_id={doc} AND trainer_id=1')
    req('/archive/'+str(doc)+'/copy',{'recipientTrainerId':2},status=404,extra_headers=headers)
    req('/archive/'+str(doc)+'/copy',{'recipientTrainerId':3},extra_headers=headers)
    req('/archive/'+str(doc)+'/copy',{'recipientTrainerId':3},extra_headers=headers)
    assert sql(f'SELECT COUNT(*) FROM archive_document_assignments WHERE document_id={doc} AND trainer_id=3 AND can_copy=0')=='1'
    req('/admin/archive/'+str(doc)+'/assign',{'trainerIds':[2]},actor='master',status=404,extra_headers=headers)
    assert sql(f'SELECT COUNT(*) FROM archive_document_assignments WHERE document_id={doc}')=='2'
    req('/admin/archive/'+str(doc)+'/assign',{'trainerIds':[3]},actor='master',extra_headers=headers)
    req('/media/archive/'+str(doc),status=404,extra_headers=headers)
    req('/admin/archive/130',actor='master',method='DELETE',status=404,extra_headers=headers)
    assert 'B secret' not in json.dumps(req('/admin/archive',actor='master',extra_headers=headers)[1])
    # Deliberate cross-scope file alias must deny even a local Master.
    sql(f"""INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path,campaign_id,scope_kind)
        VALUES(132,'archive_doc','alias.txt','text/plain',7,'archive/130.txt','{b}','campaign')""")
    req('/media/admin/archive/'+str(doc),actor='master',status=404,extra_headers=headers)
    req('/admin/archive/'+str(doc),actor='master',method='DELETE',extra_headers=headers)
    assert (adir/'130.txt').exists() and sql('SELECT COUNT(*) FROM archive_documents WHERE id=130')=='1'
    print('CAM-D7-B: scoped Archive list, folder/document grants, copy, binary ACL, alias denial and local deletion PASS',flush=True)
    # D7-C module overlay, slots, local terminal and DEX. Distinct scopes and
    # actual HTTP permissions. No client-supplied role or target trainer scope.
    sql(f"""INSERT INTO module_definitions(module_id,display_name,is_enabled,is_secret) VALUES('DEX','DEX',1,0),('MED','MED',1,0),('RADAR','RADAR',1,0) ON DUPLICATE KEY UPDATE is_enabled=1;
        INSERT INTO trainer_modules(trainer_id,module_id,level,is_unlocked,equipped_slot) VALUES(1,'DEX',1,1,NULL),(2,'DEX',3,1,NULL),(1,'MED',2,1,NULL),(2,'RADAR',1,1,NULL) ON DUPLICATE KEY UPDATE level=VALUES(level),is_unlocked=1,equipped_slot=NULL;
        INSERT INTO campaign_module_settings(campaign_id,module_id,is_enabled) VALUES('master','ROCKET',1),('{b}','ROCKET',0) ON DUPLICATE KEY UPDATE is_enabled=VALUES(is_enabled);""")
    req('/admin/archive/folders',{'label':'PC-A-terminal','assignedTrainerIds':[]},actor='master',extra_headers=headers)
    terminal_doc=req('/admin/archive',{'title':'A terminal doc','folderLabel':'PC-A-terminal'},actor='master',status=201,extra_headers=headers)[1]['id']
    req('/admin/archive/rocket-folder',{'folder':'PC-A-terminal'},method='PUT',actor='master',extra_headers=headers)
    req('/admin/archive/rocket-folder',{'folder':'PC-A-terminal'},method='PUT',actor='master-b',status=404,extra_headers=bheaders)
    req('/trainers/me/sync',{'installedSlots':['DEX','NERO','MED']},extra_headers=headers)
    req('/trainers/me/sync',{'installedSlots':['DEX','RADAR',None]},status=409,extra_headers=headers)
    req('/trainers/me/sync',{'installedSlots':['DEX','DEX',None]},status=409,extra_headers=headers)
    assert req('/rocket/terminal',extra_headers=headers)[1]['folder']=='PC-A-terminal'
    req('/rocket/terminal',{'folder':'PC-A-terminal','documentIds':[terminal_doc,130]},status=404,extra_headers=headers)
    assert sql(f'SELECT COUNT(*) FROM archive_document_assignments WHERE document_id={terminal_doc}')=='0'
    req('/rocket/terminal',{'folder':'PC-A-terminal','documentIds':[terminal_doc]},extra_headers=headers)
    assert sql(f'SELECT COUNT(*) FROM archive_document_assignments WHERE document_id={terminal_doc} AND trainer_id=1 AND can_copy=0')=='1'
    req('/rocket/terminal',actor='other',status=403,extra_headers=bheaders)
    req('/admin/modules',{'moduleId':'ROCKET','isEnabled':False},actor='master',extra_headers=headers)
    req('/rocket/terminal',status=403,extra_headers=headers)
    assert sql("SELECT is_enabled FROM campaign_module_settings WHERE campaign_id='master' AND module_id='ROCKET'")=='0'
    req('/admin/modules',{'moduleId':'ROCKET','isEnabled':True},actor='master',extra_headers=headers)
    med=next(m for m in req('/trainers/me/modules',extra_headers=headers)[1]['modules'] if m['moduleId']=='MED')
    req('/trainers/me/modules/'+str(med['id'])+'/transfer',{'targetTrainerId':2},status=404,extra_headers=headers)
    req('/trainers/me/modules/'+str(med['id'])+'/transfer',{'targetTrainerId':3},extra_headers=headers)
    assert sql(f"SELECT CONCAT(trainer_id,':',level,':',COALESCE(equipped_slot,0)) FROM trainer_modules WHERE id={med['id']}")=='3:2:0'
    req('/trainers/me/sync',{'installedSlots':['DEX',None,None]},extra_headers=headers)
    req('/trainers/me/sync',{'installedSlots':['DEX','RADAR',None]},actor='other',extra_headers=bheaders)
    req('/admin/dex-target',{'pokemonName':'A target','dexNumber':'#001','rank':'A rank','sheetHp':{'current':1,'max':6},'sheetMoves':['A move'],'sheetStats':{'str':2}},actor='master',method='PUT',extra_headers=headers)
    req('/admin/dex-target',{'pokemonName':'B target','dexNumber':'#002','sheetMoves':['B secret move']},actor='master-b',method='PUT',extra_headers=bheaders)
    req('/admin/dex-target',{'pokemonId':93},actor='master',method='PUT',status=404,extra_headers=headers)
    at=req('/master/modules/DEX',extra_headers=headers)[1]['dexTarget']
    bt=req('/master/modules/DEX',actor='other',extra_headers=bheaders)[1]['dexTarget']
    assert at['pokemonName']=='A target' and 'sheetStats' not in at and 'sheetMoves' not in at and 'currentHp' not in at
    assert bt['pokemonName']=='B target' and bt['sheetMoves']==['B secret move']
    req('/dex/scan',{'pokemonName':'B target'},status=409,extra_headers=headers)
    req('/dex/scan',{'pokemonName':'A target'},extra_headers=headers)
    req('/dex/scan',{'pokemonName':'B target'},actor='other',extra_headers=bheaders)
    assert all(r['pokemon_name']=='A target' for r in req('/admin/dex-logs',actor='master',extra_headers=headers)[1]['logs'])
    assert all(r['pokemon_name']=='B target' for r in req('/admin/dex-logs',actor='master-b',extra_headers=bheaders)[1]['logs'])
    req('/admin/responses',{'moduleId':'MED','trainerId':2,'successes':1,'title':'foreign'},actor='master',status=404,extra_headers=headers)
    req('/admin/responses',{'moduleId':'MED','trainerId':1,'successes':1,'title':'A response'},actor='master',extra_headers=headers)
    req('/admin/responses',{'moduleId':'MED','trainerId':2,'successes':1,'title':'B response'},actor='master-b',extra_headers=bheaders)
    assert 'A response' in json.dumps(req('/master/modules/MED',extra_headers=headers)[1]) and 'B response' not in json.dumps(req('/master/modules/MED',extra_headers=headers)[1])
    print('CAM-D7-C1: scoped module slots, transfer, ROCKET grants, local DEX targets and scans, tier redaction and responses PASS',flush=True)
    # C2: use existing operational synergies only; same DEX+MED settings on
    # both campaigns require the already-approved final composite key.
    sql("""ALTER TABLE synergy_settings DROP PRIMARY KEY, ADD PRIMARY KEY(campaign_id,synergy_id);
        ALTER TABLE synergy_responses DROP INDEX uq_synergy_response, ADD UNIQUE KEY uq_cam_synergy_response(campaign_id,synergy_id,trainer_scope_id,successes)""")
    req('/admin/trainers/1/modules',{'installableModuleIds':['DEX','MED'],'installedSlots':['DEX','MED',None],'dexLevel':1},actor='master',method='PUT',extra_headers=headers)
    req('/admin/trainers/2/modules',{'installableModuleIds':['DEX','MED'],'installedSlots':['DEX','MED',None],'dexLevel':3},actor='master-b',method='PUT',extra_headers=bheaders)
    req('/admin/synergies/DEX+MED/settings',{'description':'A local synergy','enabled':True},actor='master',method='PUT',extra_headers=headers)
    req('/admin/synergies/DEX+MED/settings',{'description':'B local synergy','enabled':False},actor='master-b',method='PUT',extra_headers=bheaders)
    assert 'A local synergy' in json.dumps(req('/synergies',extra_headers=headers)[1]['available'])
    assert 'DEX+MED' not in {x['id'] for x in req('/synergies',actor='other',extra_headers=bheaders)[1]['available']}
    assert 'B local synergy' not in json.dumps(req('/admin/synergies/settings',actor='master',extra_headers=headers)[1])
    scanA=req('/synergies/dex-scans',extra_headers=headers)[1]['scans'][0]['id']
    scanB=req('/synergies/dex-scans',actor='other',extra_headers=bheaders)[1]['scans'][0]['id']
    request={'synergyId':'DEX+MED','requestKey':'cam-synergy-a001','target':'A subject','intention':'Medical profile','dexScanId':int(scanA)}
    req('/synergies/request',{**request,'requestKey':'cam-synergy-invalid','dexScanId':int(scanB)},status=422,extra_headers=headers)
    op=req('/synergies/request',request,extra_headers=headers)[1]['id']
    assert req('/synergies/request',request,extra_headers=headers)[1]['id']==op
    req('/admin/synergies/operations/'+str(op)+'/authorize',{'formula':'Test','dice':2,'difficulty':1},actor='master-b',status=404,extra_headers=bheaders)
    req('/admin/synergies/operations/'+str(op)+'/authorize',{'formula':'Test','dice':2,'difficulty':1},actor='master',extra_headers=headers)
    req('/synergies/operations/'+str(op)+'/roll',{},extra_headers=headers)
    req('/admin/synergies/operations/'+str(op)+'/publish',{'result':{'title':'A result','description':'A local profile'}},actor='master',extra_headers=headers)
    a_ops=req('/synergies',extra_headers=headers)[1]['operations']
    assert any(o['id']==op and o['status']=='published' and o['result']['title']=='A result' for o in a_ops)
    assert op not in {o['id'] for o in req('/admin/synergies',actor='master-b',extra_headers=bheaders)[1]['operations']}
    req('/synergies/operations/'+str(op)+'/roll',{},actor='other',status=404,extra_headers=bheaders)
    response={'successes':1,'successLabel':'1','title':'A tier','description':'local','isActive':True}
    req('/admin/synergies/DEX+MED/responses',response,actor='master',extra_headers=headers)
    req('/admin/synergies/DEX+MED/responses',{**response,'title':'B tier'},actor='master-b',extra_headers=bheaders)
    assert 'B tier' not in json.dumps(req('/admin/synergies/DEX+MED/responses',actor='master',extra_headers=headers)[1])
    print('CAM-D7-C2: local synergy settings, hardware gate, scan reuse, request/authorize/roll/publish, replay and response isolation PASS',flush=True)
    # C3: bundle and log integration, independent global-response tier keys,
    # and CAMERA+TRACE with real private image bytes and local archive grants.
    sql("""INSERT INTO pokemon_species(id,dex_number,name,catalog_name) VALUES(90001,'#9001','CAM fixture species','CAM fixture species');
        INSERT INTO module_definitions(module_id,display_name,is_enabled,is_secret) VALUES('CAMERA','CAMERA',1,0),('TRACE','TRACE',1,0) ON DUPLICATE KEY UPDATE is_enabled=1;
        ALTER TABLE master_module_responses ADD KEY idx_cam_fixture_module(module_id), DROP INDEX uq_module_scope_tier, ADD UNIQUE KEY uq_cam_module_scope_tier(campaign_id,module_id,trainer_scope_id,successes)""")
    req('/trainers/me/pokedex',{'speciesId':90001,'field':'caught','value':True},extra_headers=headers)
    assert req('/trainers/me/pokedex',extra_headers=headers)[1]['entries'][0]['caught']
    assert any(p['speciesId']==90001 and p['caught'] for p in req('/trainers/me',extra_headers=headers)[1]['trainer']['pokedexUpdates'])
    assert not any(p['speciesId']==90001 for p in req('/trainers/me',actor='other',extra_headers=bheaders)[1]['trainer']['pokedexUpdates'])
    assert req('/trainers/me',extra_headers=headers)[1]['trainer']['pokelarConfig']['installedSlots']==['DEX','MED','']
    response={'moduleId':'MED','successes':2,'title':'A common response'}
    req('/admin/responses',response,actor='master',extra_headers=headers)
    req('/admin/responses',{**response,'title':'B common response'},actor='master-b',extra_headers=bheaders)
    assert 'A common response' in json.dumps(req('/master/modules/MED',extra_headers=headers)[1]) and 'B common response' not in json.dumps(req('/master/modules/MED',extra_headers=headers)[1])
    req('/admin/modules',{'moduleId':'MED','isSecret':True},actor='master',status=403,extra_headers=headers)
    roll={'moduleId':'MED','actionName':'A local roll','diceCount':2,'results':[4,2],'successes':1}
    ra=req('/dice/logs',roll,status=201,extra_headers=headers)[1]['id']
    rb=req('/dice/logs',{**roll,'actionName':'B local roll'},actor='other',status=201,extra_headers=bheaders)[1]['id']
    assert ra in {int(x['id']) for x in req('/dice/logs',extra_headers=headers)[1]['logs']} and rb not in {int(x['id']) for x in req('/dice/logs',extra_headers=headers)[1]['logs']}
    assert rb not in {int(x['id']) for x in req('/admin/modules/operations',actor='master',extra_headers=headers)[1]['operations']}
    req('/admin/trainers/1/modules',{'installableModuleIds':['CAMERA','TRACE'],'installedSlots':['CAMERA','TRACE',None]},actor='master',method='PUT',extra_headers=headers)
    (adir/'cam-a.png').write_bytes(PNG);(adir/'cam-b.png').write_bytes(PNG)
    sql(f"""INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path,campaign_id,scope_kind) VALUES
        (140,'archive_doc','cam-a.png','image/png',{len(PNG)},'archive/cam-a.png','master','campaign'),
        (141,'archive_doc','cam-b.png','image/png',{len(PNG)},'archive/cam-b.png','{b}','campaign')""")
    imgA=req('/admin/archive',{'title':'A image','category':'image','assetId':140},actor='master',status=201,extra_headers=headers)[1]['id']
    imgB=req('/admin/archive',{'title':'B image','category':'image','assetId':141},actor='master-b',status=201,extra_headers=bheaders)[1]['id']
    ev={'synergyId':'CAMERA+TRACE','requestKey':'cam-evidence-001','target':'Trace','intention':'Analyze evidence'}
    req('/synergies/request',{**ev,'imageDocumentId':imgB},status=422,extra_headers=headers)
    evidence=req('/synergies/request',ev,extra_headers=headers)[1]['id']
    publication={'result':{'title':'A evidence','description':'Trace analysis','fields':{'imageDocumentId':imgB,'trace':'Marks'}}}
    req('/admin/synergies/operations/'+str(evidence)+'/publish',publication,actor='master',status=422,extra_headers=headers)
    publication['result']['fields']['imageDocumentId']=imgA
    req('/admin/synergies/operations/'+str(evidence)+'/publish',publication,actor='master',extra_headers=headers)
    result=next(x for x in req('/synergies',extra_headers=headers)[1]['operations'] if x['id']==evidence)
    authorized=result['result']['fields']['imageDocumentId']
    assert authorized!=imgA and req('/media/archive/'+str(authorized),extra_headers=headers)[1]==PNG
    req('/media/archive/'+str(imgA),status=404,extra_headers=headers)
    req('/media/archive/'+str(authorized),actor='other',status=404,extra_headers=bheaders)
    req('/synergies/operations/'+str(evidence)+'/archive',{},extra_headers=headers)
    archived=next(x for x in req('/synergies',extra_headers=headers)[1]['operations'] if x['id']==evidence)['archiveDocumentId']
    assert req('/media/archive/'+str(archived),extra_headers=headers)[1]==PNG
    req('/synergies/operations/'+str(evidence)+'/archive',{},extra_headers=headers)
    assert next(x for x in req('/synergies',extra_headers=headers)[1]['operations'] if x['id']==evidence)['archiveDocumentId']==archived
    print('CAM-D7-C3: Pokédex bundle, local module dice history, same response tiers, immutable type metadata and authorized CAMERA+TRACE archive PASS',flush=True)
    # D7-D1: real scoped draft creation, local participant setup and private views.
    aid=req('/battle',{'name':'A private encounter'},actor='master',status=201,extra_headers=headers)[1]['id']
    bid=req('/battle',{'name':'B private encounter'},actor='master-b',status=201,extra_headers=bheaders)[1]['id']
    assert aid!=bid
    assert aid in {int(x['id']) for x in req('/battle',actor='master',extra_headers=headers)[1]['battles']} and bid not in {int(x['id']) for x in req('/battle',actor='master',extra_headers=headers)[1]['battles']}
    req('/battle/'+str(bid),actor='master',status=404,extra_headers=headers)
    req('/battle',{'name':'PG cannot create'},status=403,extra_headers=headers)
    def command(bid,action,request,actor='master',h=headers,status=200,**fields):
        return req('/battle/'+str(bid),{'action':action,'requestId':'cam-battle-'+request,**fields},actor=actor,status=status,extra_headers=h)[1]
    command(aid,'add','foreign-trainer',sourceId=2,kind='trainer',team='A',status=404)
    command(aid,'add','foreign-pokemon',sourceId=93,kind='pokemon',team='A',status=404)
    command(aid,'add','bad-owner',sourceId=94,kind='pokemon',team='A',status=404)
    command(aid,'add','trainer-local',sourceId=1,kind='trainer',team='A',visible=True)
    command(bid,'add','trainer-b-local',actor='master-b',h=bheaders,sourceId=2,kind='trainer',team='B',visible=True)
    assert command(aid,'add','trainer-local',sourceId=1,kind='trainer',team='A',visible=True)['duplicate']
    command(aid,'add','trainer-local',sourceId=3,kind='trainer',team='A',visible=True,status=409)
    command(aid,'settings','secret-notes',notes='A MASTER BATTLE SECRET',description='A public scene')
    sql(f"""INSERT INTO trainer_pokemon(id,trainer_id,name,campaign_id) VALUES(151,NULL,'A concealed wild','master'),(152,2,'B foreign','{b}');
        INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_name) VALUES(151,151,'Fixture ability'),(152,152,'B secret ability');""")
    command(aid,'add','wild-local',sourceId=151,kind='pokemon',team='wild')
    command(aid,'select_ability','foreign-ability',pokemonId=152,abilityId=152,status=404)
    command(aid,'select_ability','wild-selection',pokemonId=151,abilityId=151)
    av=req('/battle/me',extra_headers=headers)[1]['battle'];bv=req('/battle/me',actor='other',extra_headers=bheaders)[1]['battle']
    assert av['id']==aid and bv['id']==bid
    assert 'A MASTER BATTLE SECRET' not in json.dumps(av) and 'A concealed wild' not in json.dumps(av)
    assert req('/battle/'+str(aid),actor='master',extra_headers=headers)[1]['battle']['state']['abilitySelectionReady']
    assert req('/battle/me?version='+str(aid)+'-'+str(av['revision']),extra_headers=headers)[1]['unchanged']
    command(aid,'start','not-yet-ready',status=503)
    command(aid,'settings','not-master',actor='player',status=403,notes='PG cannot')
    command(aid,'settings','stale-rev',expectedRevision=0,status=409,name='not saved')
    req('/battle/'+str(aid),actor='master',method='DELETE',status=409,extra_headers=headers)
    # Deliberately corrupt a stored participant and ensure reads fail closed.
    snapshot=sql(f'SELECT state_json FROM battle_encounters WHERE id={aid}')
    corrupted=json.loads(snapshot)
    first=next(iter(corrupted['participants']))
    corrupted['participants'][first]['trainerId']=2
    sql(f"UPDATE battle_encounters SET state_json=CONVERT(UNHEX('{json.dumps(corrupted).encode().hex()}') USING utf8mb4) WHERE id={aid}")
    req('/battle/me',status=409,extra_headers=headers)
    req('/battle/'+str(aid),actor='master',status=409,extra_headers=headers)
    sql(f"UPDATE battle_encounters SET state_json=CONVERT(UNHEX('{snapshot.encode().hex()}') USING utf8mb4) WHERE id={aid}")
    # Seed valid active states only for module-event integration, not proof
    # of combat lifecycle. Roll logging must share the enclosing transaction.
    sql(f"""UPDATE battle_encounters SET status='active',state_json=JSON_SET(state_json,'$.moduleGrants',JSON_OBJECT('1',JSON_ARRAY('CAMERA'))) WHERE id={aid};
        UPDATE battle_encounters SET status='active',state_json=JSON_SET(state_json,'$.moduleGrants',JSON_OBJECT('2',JSON_ARRAY('MED'))) WHERE id={bid};""")
    b_rev=sql(f'SELECT revision FROM battle_encounters WHERE id={bid}')
    a_rev=int(sql(f'SELECT revision FROM battle_encounters WHERE id={aid}'))
    event_id=req('/dice/logs',{'moduleId':'CAMERA','actionName':'A camera roll','diceCount':2,'results':[4,2],'successes':1},status=201,extra_headers=headers)[1]['id']
    assert sql(f"SELECT COUNT(*) FROM battle_events WHERE battle_id={aid} AND request_id='dice-log-{event_id}'")=='1'
    assert sql(f"SELECT COUNT(*) FROM battle_events WHERE battle_id={bid} AND request_id='dice-log-{event_id}'")=='0'
    assert int(sql(f'SELECT revision FROM battle_encounters WHERE id={aid}'))==a_rev+1 and sql(f'SELECT revision FROM battle_encounters WHERE id={bid}')==b_rev
    req('/battle/me',status=503,extra_headers=headers)
    print('CAM-D7-D1: local drafts, roster ACL, concealed projection, replay, corrupt-state denial and atomic local module event PASS',flush=True)
    # D2a: independent DEX battle scan, canonical scope card, manual captures
    # outside live encounters. Active states here are fixtures, not a lifecycle test.
    sql(f"""UPDATE trainer_pokemon SET species_id=90001,dex_number='#9001',name='A battle subject',hp_current=1 WHERE id=151;
        INSERT INTO trainer_pokemon(id,trainer_id,name,species_id,campaign_id) VALUES(153,NULL,'A capturable',90001,'master'),(154,NULL,'B wild',90001,'{b}');
        INSERT INTO items(id,slug,name,category,is_custom) VALUES
        (153,'a-fixture-ball','A Ball','poke-ball',1),
        (154,'b-fixture-ball','B Ball','poke-ball',1);
        UPDATE battle_encounters SET state_json=JSON_SET(state_json,'$.moduleGrants',JSON_OBJECT('1',JSON_ARRAY('DEX')),'$.registerDex',TRUE) WHERE id={aid};""")
    req('/admin/trainers/1/modules',{'installedSlots':['DEX',None,None],'installableModuleIds':['DEX'],'dexLevel':1},actor='master',method='PUT',extra_headers=headers)
    target=next(k for k,m in json.loads(sql(f'SELECT state_json FROM battle_encounters WHERE id={aid}'))['participants'].items() if m.get('pokemonId')==151)
    # Legacy module-wide permission is not an authorization for a target.
    req('/battle/'+str(aid)+'/dex',{'key':target},status=403,extra_headers=headers)
    sql(f"""UPDATE battle_encounters SET state_json=JSON_SET(state_json,'$.dexGrants',JSON_OBJECT('1',JSON_OBJECT('{target}',151))) WHERE id={aid}""")
    scan=req('/battle/'+str(aid)+'/dex',{'key':target},extra_headers=headers)[1]['dexTarget']
    assert scan['pokemonName']=='A battle subject' and scan['authorizedDexLevel']==1 and 'stats' not in scan['pokemon'] and 'currentHp' not in scan
    req('/battle/'+str(aid)+'/dex',{'key':target},actor='other',status=404,extra_headers=bheaders)
    assert sql("SELECT COUNT(*) FROM dex_scan_logs WHERE campaign_id='master' AND pokemon_name='A battle subject'")=='1'
    assert sql(f"SELECT COUNT(*) FROM dex_scan_logs WHERE campaign_id='{b}' AND pokemon_name='A battle subject'")=='0'
    sql(f"UPDATE battle_encounters SET state_json=JSON_SET(state_json,'$.moduleRules',JSON_OBJECT('DEX','blocked')) WHERE id={aid}")
    req('/battle/'+str(aid)+'/dex',{'key':target},status=403,extra_headers=headers)
    sql(f"""UPDATE battle_encounters SET state_json=JSON_SET(state_json,'$.moduleRules',JSON_OBJECT('DEX','approval'),'$.moduleGrants',JSON_OBJECT(),'$.round',2) WHERE id={aid}""")
    assert req('/battle/'+str(aid)+'/dex',{'key':target},extra_headers=headers)[1]['dexTarget']['pokemonName']=='A battle subject'
    sql(f"""UPDATE battle_encounters SET state_json=JSON_REMOVE(state_json,'$.dexGrants') WHERE id={aid}""")
    req('/battle/'+str(aid)+'/dex',{'key':target},status=403,extra_headers=headers)
    capture={'pokemonId':153,'trainerId':1,'reserve':True,'happiness':3,'loyalty':2,'pokeballItemId':153}
    req('/battle/capture',capture,status=403,extra_headers=headers)
    req('/battle/capture',{**capture,'trainerId':2},actor='master',status=404,extra_headers=headers)
    req('/battle/capture',{**capture,'pokemonId':154},actor='master',status=404,extra_headers=headers)
    req('/battle/capture',{**capture,'pokeballItemId':95},actor='master',status=409,extra_headers=headers)
    req('/battle/capture',{**capture,'pokemonId':151},actor='master',status=409,extra_headers=headers)
    req('/battle/capture',capture,actor='master',extra_headers=headers)
    assert sql("SELECT CONCAT(trainer_id,':',campaign_id,':',is_reserve,':',happiness,':',loyalty,':',pokeball_item_id) FROM trainer_pokemon WHERE id=153")=='1:master:1:3:2:153'
    assert sql('SELECT COUNT(*) FROM trainer_pokemon WHERE id=154 AND trainer_id IS NULL')=='1'
    req('/battle/capture',capture,actor='master',status=409,extra_headers=headers)
    print('CAM-D7-D2a: battle DEX level and grant, local scan history, manual capture scope, Pokeball ACL and open encounter guard PASS',flush=True)
    # D2b: actual lifecycle through the shared engine, without fixture-started
    # combat states. Trainer-only scenes until Pokemon hooks are converted.
    sql(f"UPDATE battle_encounters SET status='ended' WHERE id IN ({aid},{bid}); UPDATE trainers SET hp_current=2,will_current=1 WHERE id IN (1,2)")
    a2=req('/battle',{'name':'A trainer encounter'},actor='master',status=201,extra_headers=headers)[1]['id']
    b2=req('/battle',{'name':'B trainer encounter'},actor='master-b',status=201,extra_headers=bheaders)[1]['id']
    command(a2,'add','live-trainer-a',sourceId=1,kind='trainer',team='A',visible=True)
    command(b2,'add','live-trainer-b',actor='master-b',h=bheaders,sourceId=2,kind='trainer',team='B',visible=True)
    ak=req('/battle/'+str(a2),actor='master',extra_headers=headers)[1]['battle']['state']['participants'][0]['key']
    bk=req('/battle/'+str(b2),actor='master-b',extra_headers=bheaders)[1]['battle']['state']['participants'][0]['key']
    # R01.1: trainer-only regression now explicitly places both subjects in melee.
    command(a2,'settings','official-a',official=True)
    command(a2,'participant','official-zone-denied',key=ak,inArena=True,status=409)
    command(a2,'settings','unofficial-a',official=False)
    command(a2,'participant','init-a',key=ak,initiative=5,inArena=True)
    command(b2,'participant','init-b',actor='master-b',h=bheaders,key=bk,initiative=4,inArena=True)
    command(a2,'reorder','order-a',keys=[ak])
    command(a2,'start','start-a')
    command(b2,'start','start-b',actor='master-b',h=bheaders)
    assert req('/battle/me',extra_headers=headers)[1]['battle']['status']=='active'
    bb=req('/battle/me',actor='other',extra_headers=bheaders)[1]['battle']
    assert bb['status']=='active' and bb['state']['activeKey']==bk
    busy=req('/battle',{'name':'A busy encounter'},actor='master',status=201,extra_headers=headers)[1]['id']
    command(busy,'add','busy-add',sourceId=1,kind='trainer',team='A')
    command(busy,'start','busy-start',status=409)
    command(a2,'participant','zone-invalid',key=ak,inArena='false',status=400)
    command(a2,'participant','zone-player',actor='player',key=ak,inArena=False,status=403)
    command(a2,'participant','zone-schedule',key=ak,inArena=False)
    zone=req('/battle/'+str(a2),actor='master',extra_headers=headers)[1]['battle']['state']
    assert zone['participants'][0]['inArena'] is True and zone['participants'][0]['pendingArena'] is False and zone['activeKey']==ak
    assert command(a2,'participant','zone-schedule',key=ak,inArena=False)['duplicate']
    command(a2,'participant','zone-cancel',key=ak,inArena=True)
    assert 'pendingArena' not in req('/battle/me',extra_headers=headers)[1]['battle']['state']['participants'][0]
    command(a2,'advance_turn','turn-a')
    command(a2,'next','round-a')
    assert req('/battle/me',extra_headers=headers)[1]['battle']['state']['round']==2
    assert req('/battle/me',actor='other',extra_headers=bheaders)[1]['battle']==bb
    command(a2,'spend_will','will-a',actor='player',key=ak,purpose='reroll')
    assert sql('SELECT will_current FROM trainers WHERE id=1')=='0' and sql('SELECT will_current FROM trainers WHERE id=2')=='1'
    assert command(a2,'spend_will','will-a',actor='player',key=ak,purpose='reroll')['duplicate']
    command(a2,'participant','foreign-vitals',actor='player',key=ak,hpDelta=-1,status=403)
    command(a2,'pause','pause-a',allowNormal=True)
    assert req('/battle/me',extra_headers=headers)[1]['battle']['state']['allowNormal']
    command(a2,'resume','resume-a')
    command(a2,'participant','zone-leave',key=ak,inArena=False)
    command(a2,'next','zone-round')
    protected=req('/battle/me',extra_headers=headers)[1]['battle']['state']
    assert protected['round']==3 and protected['activeKey'] is None
    assert protected['participants'][0]['active'] is True and protected['participants'][0]['inArena'] is False and 'pendingArena' not in protected['participants'][0]
    command(a2,'reorder','zone-reorder-denied',keys=[ak],status=409)
    command(a2,'participant','zone-focus-denied',key=ak,focus=True,status=409)
    command(a2,'participant','zone-enter',key=ak,inArena=True)
    assert req('/battle/me',extra_headers=headers)[1]['battle']['state']['activeKey'] is None
    command(a2,'next','zone-enter-round')
    assert req('/battle/me',extra_headers=headers)[1]['battle']['state']['activeKey']==ak
    assert req('/battle/me',actor='other',extra_headers=bheaders)[1]['battle']==bb
    print('R01.1: protected/active independent, boundary scheduling, official guard, cancel/replay, no protected ordinary turn and campaign isolation PASS',flush=True)
    command(a2,'end','end-a',outcome='Fixture outcome',endScene=False)
    assert sql('SELECT hp_current FROM trainers WHERE id=1')=='2'
    command(a2,'close_scene','close-a')
    assert sql('SELECT hp_current FROM trainers WHERE id=1')=='0' and sql('SELECT hp_current FROM trainers WHERE id=2')=='2'
    end=req('/battle/'+str(a2),actor='master',extra_headers=headers)[1]['battle']
    assert end['status']=='ended' and end['state']['sceneEnded']
    assert req('/battle/me',actor='other',extra_headers=bheaders)[1]['battle']==bb
    req('/battle/'+str(a2),actor='master-b',method='DELETE',status=404,extra_headers=bheaders)
    req('/battle/'+str(a2),actor='master',method='DELETE',extra_headers=headers)
    print('CAM-D7-D2b: shared trainer-only lifecycle, simultaneous campaigns, busy guard, round/turn, Will replay, pause/resume/end/close scene PASS',flush=True)
    # A4: progression settings are local; foreign models cannot be equipped.
    sql(f"""INSERT INTO items(id,slug,name,category,is_custom) VALUES
        (170,'a-key-stone','A Key Stone','Strumento Base',1),
        (171,'b-key-stone','B Key Stone','Strumento Base',1);
        INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity) VALUES
        (170,1,170,'BORSA',170,'A Key Stone',1),(171,2,171,'BORSA',171,'B Key Stone',1);
        UPDATE campaign_config SET settings_json=JSON_SET(COALESCE(settings_json,'{{}}'),'$.megaDeviceItemIds',JSON_ARRAY(170,171)) WHERE id='master';
        UPDATE campaign_config SET settings_json=JSON_SET(COALESCE(settings_json,'{{}}'),'$.megaDeviceItemIds',JSON_ARRAY(171)) WHERE id='{b}';""")
    req('/progression/me',{'action':'equip_mega_device','inventoryId':171,'requestId':'cam-a4-foreign-device'},status=409,extra_headers=headers)
    req('/progression/me',{'action':'equip_mega_device','inventoryId':170,'requestId':'cam-a4-local-device'},extra_headers=headers)
    assert req('/progression/me',extra_headers=headers)[1]['progression']['megaDevice']==170
    assert {x['id'] for x in req('/progression/me',extra_headers=headers)[1]['progression']['megaDevices']}=={170}
    req('/progression/me',{'action':'equip_mega_device','inventoryId':None,'requestId':'cam-a4-remove-device'},extra_headers=headers)
    assert req('/progression/me',extra_headers=headers)[1]['progression']['megaDevice'] is None
    assert 'evolutions' in req('/progression/pokemon/30',actor='master',extra_headers=headers)[1]['progression']
    print('CAM-D7-A4: scoped special progression projections and local Mega device selection PASS',flush=True)
    # A5: Master CRUD with local roots and parent-child ACL.
    req('/admin/trainers',status=403,extra_headers=headers)
    assert 2 not in {int(x['id']) for x in req('/admin/trainers',actor='master',extra_headers=headers)[1]['trainers']}
    new=req('/admin/trainers',{'name':'A new trainer','trnrCode':'TRNR-A5','rank':'Starter'},actor='master',status=201,extra_headers=headers)[1]['trainerId']
    newB=req('/admin/trainers',{'name':'B new trainer','trnrCode':'TRNR-B5','rank':'Starter'},actor='master-b',status=201,extra_headers=bheaders)[1]['trainerId']
    assert sql(f'SELECT campaign_id FROM trainers WHERE id={new}')=='master'
    req('/admin/trainers/'+str(newB),{'name':'foreign','trnrCode':'BAD'},method='PUT',actor='master',status=404,extra_headers=headers)
    req('/admin/trainers/'+str(new),{'name':'A edited trainer','trnrCode':'TRNR-A5','rank':'Starter'},method='PUT',actor='master',extra_headers=headers)
    req('/admin/trainers/'+str(new)+'/skills',{'skillList':[{'key':'athletic','name':'Atletica','category':'Fight','value':2}]},actor='master',method='PUT',extra_headers=headers)
    dup=req('/admin/trainers/'+str(new)+'/duplicate',{},actor='master',status=201,extra_headers=headers)[1]['trainerId']
    assert sql(f'SELECT campaign_id FROM trainers WHERE id={dup}')=='master'
    req('/admin/trainers/'+str(dup)+'/archive',{'isArchived':True},method='PATCH',actor='master',extra_headers=headers)
    assert sql(f'SELECT is_archived FROM trainers WHERE id={dup}')=='1'
    req('/admin/trainers/'+str(dup),actor='master',method='DELETE',extra_headers=headers)
    req('/admin/trainers/1',actor='master',method='DELETE',status=409,extra_headers=headers)
    inv=req('/admin/trainers/'+str(new)+'/inventory',{'itemId':170,'name':'A Key Stone','quantity':1},actor='master',status=201,extra_headers=headers)[1]['inventoryId']
    sharedinv=req('/admin/trainers/'+str(new)+'/inventory',{'itemId':171,'name':'B Key Stone','quantity':1},actor='master',status=201,extra_headers=headers)[1]['inventoryId']
    req('/admin/inventory/'+str(sharedinv),actor='master-b',method='DELETE',status=404,extra_headers=bheaders)
    req('/admin/inventory/'+str(sharedinv),actor='master',method='DELETE',extra_headers=headers)
    req('/admin/inventory/'+str(inv),{'description':'Edited local item'},actor='master',method='PATCH',extra_headers=headers)
    req('/admin/inventory/'+str(inv),{'quantity':1},actor='master-b',method='PATCH',status=404,extra_headers=bheaders)
    req('/admin/inventory/'+str(inv)+'/transfer',{'targetTrainerId':newB},actor='master',status=404,extra_headers=headers)
    req('/admin/inventory/'+str(inv),actor='master',method='DELETE',extra_headers=headers)
    pk=req('/admin/trainers/'+str(new)+'/pokemon',{'name':'A test Pokemon','rank':'Starter','speciesId':90001,'isReserve':True},actor='master',status=201,extra_headers=headers)[1]['pokemon']['dbId']
    assert sql(f'SELECT campaign_id FROM trainer_pokemon WHERE id={pk}')=='master'
    req('/admin/pokemon/'+str(pk),{'nickname':'Updated nickname'},actor='master',method='PUT',extra_headers=headers)
    req('/admin/pokemon/'+str(pk),actor='master-b',status=404,extra_headers=bheaders)
    req('/admin/pokemon/'+str(pk)+'/transfer',{'targetTrainerId':newB,'isReserve':True},actor='master',status=404,extra_headers=headers)
    pd=req('/admin/pokemon/'+str(pk)+'/duplicate',{},actor='master',status=201,extra_headers=headers)[1]['pokemon']['dbId']
    req('/admin/pokemon/'+str(pd),actor='master',method='DELETE',extra_headers=headers)
    req('/admin/trainers/'+str(new)+'/pokemon/reorder',{'order':[{'id':pk,'slotNumber':12,'isReserve':True}]},actor='master',method='PATCH',extra_headers=headers)
    assert sql(f'SELECT slot_number FROM trainer_pokemon WHERE id={pk}')=='12'
    req('/admin/pokemon/'+str(pk),actor='master',method='DELETE',extra_headers=headers)
    req('/admin/trainers/'+str(new),actor='master',method='DELETE',extra_headers=headers)
    assert sql(f'SELECT name FROM trainers WHERE id={newB}')=='B new trainer'
    print('CAM-D7-A5: scoped Master trainer and Pokemon CRUD, inventory models and deletion history guard PASS',flush=True)
    # A6: scoped explicit stock edits with current snapshot, and Porygon
    # hosting references limited to active local Pokemon. Close test-only
    # draft/active encounters for trainer 1 before editing stock.
    sql("""UPDATE battle_encounters SET status='ended' WHERE campaign_id='master' AND status IN ('draft','active','paused');
        INSERT INTO trainer_pokemon(id,trainer_id,name,species_name,dex_number,campaign_id,is_reserve,slot_number) VALUES
        (181,1,'A Porygon','Porygon','#137','master',0,10),(182,1,'Reserve Porygon','Porygon','#137','master',1,11),
        (183,1,'Other species','Pikachu','#025','master',0,11)""")
    req('/trainers/me/sync',{'porygonInsideIds':['db-pkmn-181'],'trainerStatus':{'hpCurrent':1,'willCurrent':1,'hpMax':99}},extra_headers=headers)
    assert req('/trainers/me',extra_headers=headers)[1]['trainer']['trainerStatus']['porygonInsideIds']==['db-pkmn-181']
    req('/trainers/me/vitals',{'porygonInsideIds':['db-pkmn-93']},method='PATCH',status=404,extra_headers=headers)
    req('/trainers/me/vitals',{'porygonInsideIds':['db-pkmn-182']},method='PATCH',status=404,extra_headers=headers)
    req('/trainers/me/vitals',{'porygonInsideIds':['db-pkmn-183']},method='PATCH',status=404,extra_headers=headers)
    req('/trainers/me/vitals',{'porygonInsideIds':['db-pkmn-181','db-pkmn-181']},method='PATCH',status=400,extra_headers=headers)
    req('/trainers/me/pokemon/181/transfer',{'isReserve':True,'slotNumber':101},extra_headers=headers)
    assert req('/trainers/me',extra_headers=headers)[1]['trainer']['trainerStatus']['porygonInsideIds']==[]
    req('/trainers/me/pokemon/181/transfer',{'isReserve':False,'slotNumber':10},extra_headers=headers)
    req('/trainers/me/sync',{'porygonInsideIds':['db-pkmn-181']},extra_headers=headers)
    req('/trainers/me/pokemon/181/gift',{'targetTrainerId':3,'slotNumber':10},extra_headers=headers)
    assert req('/trainers/me',extra_headers=headers)[1]['trainer']['trainerStatus']['porygonInsideIds']==[]
    def adjust(body,status=200,token=None):
        t=req('/trainers/me',extra_headers=headers)[1]['trainer']['inventorySnapshotToken'] if token is None else token
        return req('/trainers/me/inventory/adjust',{'expectedTrainerId':1,'expectedInventoryToken':t,**body},status=status,extra_headers=headers)[1]
    stale=req('/trainers/me',extra_headers=headers)[1]['trainer']['inventorySnapshotToken']
    shared=adjust({'itemId':171,'name':'B Key Stone','quantity':1},201)['dbId']
    adjust({'dbId':shared,'action':'delete'})
    stale=req('/trainers/me',extra_headers=headers)[1]['trainer']['inventorySnapshotToken']
    iid=adjust({'itemId':110,'name':'Pozione','quantity':2},201)['dbId']
    adjust({'dbId':iid,'quantity':3},409,stale)
    adjust({'dbId':iid,'quantity':2,'usedCount':1,'units':[{'unitIndex':1,'maxUses':2,'usedCount':1},{'unitIndex':2,'maxUses':2,'usedCount':0}]})
    assert sql(f'SELECT CONCAT(quantity,":",used_count,":",max_uses) FROM trainer_inventory WHERE id={iid}')=='2:1:2'
    adjust({'dbId':iid,'quantity':1,'usedCount':0,'units':[{'unitIndex':1,'maxUses':2,'usedCount':1}]},409)
    adjust({'dbId':iid,'section':'TASCA'})
    assert sql(f'SELECT section FROM trainer_inventory WHERE id={iid}')=='TASCA'
    adjust({'dbId':112,'action':'delete'},404)
    adjust({'dbId':iid,'action':'delete'})
    assert sql(f'SELECT COUNT(*) FROM trainer_inventory WHERE id={iid}')=='0'
    assert sql('SELECT quantity FROM trainer_inventory WHERE id=112')=='2'
    # The Master uses the same canonical hosting cleanup after roster edits.
    req('/admin/pokemon/181/transfer',{'targetTrainerId':1,'isReserve':False},actor='master',extra_headers=headers)
    req('/trainers/me/sync',{'porygonInsideIds':['db-pkmn-181']},extra_headers=headers)
    req('/admin/trainers/1/pokemon/reorder',{'order':[{'id':181,'slotNumber':101,'isReserve':True}]},actor='master',method='PATCH',extra_headers=headers)
    assert req('/trainers/me',extra_headers=headers)[1]['trainer']['trainerStatus']['porygonInsideIds']==[]
    assert 'db-pkmn-181' not in sql("SELECT COALESCE(porygon_state_json,'[]') FROM trainers WHERE id=1")
    print('CAM-D7-A6: local Porygon hosting, roster cleanup, vital sync, explicit stock adjustments, snapshot and dose guards PASS',flush=True)
    # D7-E3: dashboard/logs and local item model writes.
    sql(f"""INSERT INTO operation_logs(action,entity_type,scope_kind,campaign_id,details_json) VALUES
        ('fixture-a-dashboard','fixture','campaign','master','A AUDIT'),
        ('fixture-b-dashboard','fixture','campaign','{b}','B PRIVATE AUDIT'),
        ('fixture-global-dashboard','fixture','global',NULL,'GLOBAL PRIVATE AUDIT'),
        ('fixture-q-dashboard','fixture','quarantine',NULL,'QUARANTINE PRIVATE AUDIT');""")
    da=req('/admin/dashboard',actor='master',extra_headers=headers)[1]
    db=req('/admin/dashboard',actor='master-b',extra_headers=bheaders)[1]
    assert da['counts']['trainersTotal']==int(sql("SELECT COUNT(*) FROM trainers WHERE campaign_id='master'"))
    assert db['counts']['trainersTotal']==int(sql(f"SELECT COUNT(*) FROM trainers WHERE campaign_id='{b}'"))
    assert 'A AUDIT' in json.dumps(da) and 'B PRIVATE AUDIT' not in json.dumps(da)
    assert 'B PRIVATE AUDIT' in json.dumps(db) and 'A AUDIT' not in json.dumps(db)
    logs=req('/admin/logs',actor='master',extra_headers=headers)[1]['logs']
    assert 'A AUDIT' in json.dumps(logs) and 'PRIVATE AUDIT' not in json.dumps(logs)
    req('/admin/dashboard',status=403,extra_headers=headers)
    req('/admin/logs',actor='platform',status=404,extra_headers=headers)
    item={'name':'CAM model E3','id':'cam-model-e3','isCustom':True,'category':'Bacche'}
    model=req('/admin/items',item,actor='master',extra_headers=headers)[1]['dbId']
    assert sql(f"SELECT is_custom FROM items WHERE id={model}")=='1'
    assert model in {i['dbId'] for i in encyclopedia('other',bheaders)['items']}
    req('/admin/items',{**item,'dbId':model,'name':'B attempted edit'},actor='master-b',status=403,extra_headers=bheaders)
    req('/admin/items',{**item,'dbId':1},actor='master',status=403,extra_headers=headers)
    req('/admin/items',{**item,'id':'fixture-a'},actor='master',status=409,extra_headers=headers)
    req('/admin/items',{**item,'id':'cam-model-official-attempt','isCustom':False},actor='master',status=403,extra_headers=headers)
    req('/admin/items',{**item,'dbId':model,'name':'CAM model revised'},actor='master',status=403,extra_headers=headers)
    assert sql(f'SELECT name FROM items WHERE id={model}')=='CAM model E3'
    req('/admin/items/'+str(model),actor='master-b',method='DELETE',status=403,extra_headers=bheaders)
    req('/admin/items/95',actor='master',method='DELETE',status=403,extra_headers=headers)
    req('/admin/items/'+str(model),actor='master',method='DELETE',status=403,extra_headers=headers)
    assert sql(f'SELECT COUNT(*) FROM items WHERE id={model}')=='1'
    req('/admin/items',item,status=403,extra_headers=headers)
    req('/warehouse/withdraw',{'itemName':'Fixture A'},status=503,extra_headers=headers)
    req('/mensa/purchase',{'itemName':'Fixture A'},status=503,extra_headers=headers)
    print('CAM-D7-E3: scoped dashboard, audit, local models and closed legacy distribution PASS',flush=True)
    # D7-E4: multipart HTTP uploads; no public/foreign access or path exposure.
    def upload(actor,h,asset_type,data=PNG,status=200,path='/admin/upload'):
        boundary='cam-fixture-multipart'
        prefix=(f'--{boundary}\r\nContent-Disposition: form-data; name="assetType"\r\n\r\n{asset_type}\r\n'
            f'--{boundary}\r\nContent-Disposition: form-data; name="file"; filename="synthetic.png"\r\nContent-Type: image/png\r\n\r\n').encode()
        raw=prefix+data+f'\r\n--{boundary}--\r\n'.encode()
        request=Request(host+path,raw,{'Authorization':'Bearer '+tokens[actor],
            'Content-Type':'multipart/form-data; boundary='+boundary,**h},method='POST')
        try: response=build_opener(ProxyHandler({})).open(request,timeout=10)
        except HTTPError as error: response=error
        with response:
            result=json.load(response)
            assert response.status==status,(response.status,status,result)
            return result
    upload('player',headers,'location_image',status=403)
    upload('platform',headers,'location_image',status=404)
    upload('master',headers,'species_sprite',status=422)
    upload('master',headers,'location_image',data=b'not an image',status=400)
    asset=upload('master',headers,'location_image')['asset']
    assert 'storagePath' not in asset and asset['assetType']=='location_image'
    assert sql(f"SELECT CONCAT(campaign_id,':',scope_kind) FROM media_assets WHERE id={asset['id']}")=='master:campaign'
    req(asset['url'][4:],status=404,extra_headers=headers)
    req(asset['url'][4:],actor='other',status=404,extra_headers=bheaders)
    assert req(asset['url'][4:],actor='master',extra_headers=headers)[1]==PNG
    location=req('/admin/locations',{'name':'CAM upload fixture','mapImageUrl':asset['url']},actor='master',extra_headers=headers)[1]['id']
    assert req(asset['url'][4:],extra_headers=headers)[1]==PNG
    req('/admin/locations/'+str(location),{'isSecret':True},actor='master',method='PUT',extra_headers=headers)
    req(asset['url'][4:],status=404,extra_headers=headers)
    docasset=upload('master',headers,'archive_doc')['asset']
    assert docasset['url'] is None and 'storagePath' not in docasset
    req('/media/asset/'+str(docasset['id']),actor='master',status=404,extra_headers=headers)
    document=req('/admin/archive',{'title':'CAM uploaded document','category':'image','assetId':docasset['id']},actor='master',status=201,extra_headers=headers)[1]['id']
    assert req('/media/admin/archive/'+str(document),actor='master',extra_headers=headers)[1]==PNG
    req('/media/admin/archive/'+str(document),actor='master-b',status=404,extra_headers=bheaders)
    print('CAM-D7-E4: scoped multipart location and ARCHIVE upload, private bytes and foreign denial PASS',flush=True)
    # CAM-E6: one official catalog, independent of membership and local models.
    official=req('/platform/catalog/items',actor='platform')[1]['items']
    assert {1,95,96,model}.issubset({i['dbId'] for i in official})
    assert next(i for i in official if i['dbId']==95)['isCustom']
    assert all(i['imageUrl'] is None for i in official)
    req('/platform/catalog/items',actor='master',status=403,extra_headers=headers)
    customrev=req('/platform/catalog/items/95',actor='platform')[1]['item']['modelRevision']
    req('/platform/catalog/items/95',{'description':'Shared custom model','expectedModelRevision':customrev},actor='platform',method='PATCH')
    assert sql('SELECT is_custom FROM items WHERE id=95')=='1'
    modelbody={'name':'CAM global fixture','id':'cam-global-fixture','isCustom':False}
    globalid=req('/platform/catalog/items',modelbody,actor='platform')[1]['dbId']
    globalpath='/platform/catalog/items/'+str(globalid)
    assert globalid in {i['dbId'] for i in encyclopedia('player',headers)['items']}
    assert globalid in {i['dbId'] for i in encyclopedia('other',bheaders)['items']}
    rev=req(globalpath,actor='platform')[1]['item']['modelRevision']
    req(globalpath,{'description':'Revised global model','expectedModelRevision':rev},actor='platform',method='PATCH')
    req(globalpath,{'description':'Stale revision','expectedModelRevision':rev},actor='platform',method='PATCH',status=409)
    req('/platform/catalog/items/95',{'description':'Stale revision','expectedModelRevision':rev},actor='platform',method='PATCH',status=409)
    req('/admin/items',{**modelbody,'dbId':globalid,'isCustom':True},actor='master',status=403,extra_headers=headers)
    assert sql(f"SELECT is_custom FROM items WHERE id={globalid}")=='0'
    assert sql(f"SELECT COUNT(*) FROM operation_logs WHERE scope_kind='global' AND campaign_id IS NULL AND action='cam.official.save_item' AND entity_id='{globalid}'")=='2'
    req(globalpath,actor='platform',method='DELETE',status=503)
    print('CAM-E6: official catalog ACL, shared definition, revision guard and global audit PASS',flush=True)
    # D7-E6: local item icon ownership and projection, no global fallback.
    icon=upload('master',headers,'item_icon')['asset']
    p=icon['url'][4:]
    req(p,status=404,extra_headers=headers)
    assert req(p,actor='master',extra_headers=headers)[1]==PNG
    req(p,actor='master-b',status=404,extra_headers=bheaders)
    body={'name':'CAM icon fixture','id':'cam-icon-fixture','isCustom':True,'imageUrl':icon['url']}
    req('/admin/items',body,actor='master-b',status=422,extra_headers=bheaders)
    req('/admin/items',{**body,'imageUrl':asset['url']},actor='master',status=422,extra_headers=headers)
    iconmodel=req('/admin/items',body,actor='master',extra_headers=headers)[1]['dbId']
    assert next(i for i in encyclopedia('player',headers)['items'] if i['dbId']==iconmodel)['imageUrl']==icon['url']
    assert req(p,extra_headers=headers)[1]==PNG
    req(p,actor='other',status=404,extra_headers=bheaders)
    sql(f"UPDATE items SET image_url='{icon['url']}' WHERE id=96")
    assert req(p,extra_headers=headers)[1]==PNG
    req(p,actor='other',status=404,extra_headers=bheaders)
    assert next(i for i in encyclopedia('other',bheaders)['items'] if i['dbId']==iconmodel)['imageUrl'] is None
    # Explicitly global catalog icons are shared; private media is not promoted by a link.
    sql(f"UPDATE media_assets SET campaign_id=NULL,scope_kind='global' WHERE id={icon['id']}")
    assert req(p,actor='other',extra_headers=bheaders)[1]==PNG
    assert next(i for i in encyclopedia('other',bheaders)['items'] if i['dbId']==iconmodel)['imageUrl']==icon['url']
    sql(f"UPDATE items SET image_url=NULL WHERE id IN (96,{iconmodel})")
    req(p,status=404,extra_headers=headers)
    print('CAM-D7-E6: shared item definitions with protected local icons PASS',flush=True)
    # D7-E5: durable personal media isolation, ownership and revocation.
    avatar=upload('player',headers,'location_image',path='/player/avatar-upload')['asset']
    screen=upload('player',headers,'location_image',path='/player/screensaver-upload')['asset']
    assert avatar['assetType']=='trainer_avatar' and screen['assetType']=='screensaver'
    personal=req('/trainers/me',extra_headers=headers)[1]['trainer']['trainerStatus']
    assert personal['imageUrl']==avatar['url'] and personal['screensaverUrl']==screen['url']
    for media in (avatar,screen):
        p=media['url'][4:]
        assert req(p,extra_headers=headers)[1]==PNG
        assert req(p,actor='master',extra_headers=headers)[1]==PNG
        req(p,actor='other',status=404,extra_headers=bheaders)
        req(p,actor='platform',status=404,extra_headers=headers)
    upload('master',headers,'trainer_avatar',status=403,path='/player/avatar-upload')
    sql(f"UPDATE trainers SET image_url='{avatar['url']}' WHERE id=2")
    req(avatar['url'][4:],status=404,extra_headers=headers)
    req(avatar['url'][4:],actor='other',status=404,extra_headers=bheaders)
    sql("UPDATE trainers SET image_url=NULL WHERE id=2")
    req('/player/avatar',method='DELETE',extra_headers=headers)
    assert 'imageUrl' not in req('/trainers/me',extra_headers=headers)[1]['trainer']['trainerStatus']
    req(avatar['url'][4:],status=404,extra_headers=headers)
    req(avatar['url'][4:],actor='master',status=404,extra_headers=headers)
    print('CAM-D7-E5: personal media upload, bundle, canonical reference, foreign and orphan denial PASS',flush=True)
    # Copy is explicitly out of current scope; no public copy route.
    req('/platform/item-model-copies',{},actor='platform',status=503)
    req('/platform/item-model-copies/master/'+b+'/95',actor='platform',status=503)
    # CAM-E2: real HTTP admin mutations with synthetic independent identities.
    sql("""INSERT INTO app_users(email,google_sub,role,status,platform_role) VALUES
        ('cam-e2@fixture.test','fixture-google-e2','trainer','active','standard')""")
    uid=sql("SELECT id FROM app_users WHERE email='cam-e2@fixture.test'")
    mid=sql("SELECT id FROM app_users WHERE email='master@fixture.test'")
    aid=sql("SELECT id FROM app_users WHERE email='platform@fixture.test'")
    tokens['e2']=sp.check_output([*php,'-r',"require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['uid'=>$argv[2],'email'=>'cam-e2@fixture.test','googleSub'=>'fixture-google-e2','authRevision'=>'0']);",str(api/'bootstrap.php'),uid],env=env,text=True)
    pu=req('/platform/users/'+uid,actor='platform')[1]['user']
    assert pu['verified'] and set(pu)=={'userId','email','displayName','status','platformRole','authRevision','verified'}
    assert any(u['userId']==uid for u in req('/platform/users',actor='platform')[1]['users'])
    found=req('/platform/users?q=cam-e2',actor='platform')[1]
    assert [u['userId'] for u in found['users']]==[uid] and found['nextAfter'] is None
    assert req('/platform/users?q=cam-e2&after='+uid,actor='platform')[1]['users']==[]
    req('/platform/users?q=cam-e2',actor='master',status=403,extra_headers=headers)
    req('/platform/users/'+uid,actor='master',status=403,extra_headers=headers)
    assert 'cam-e2@fixture.test' not in json.dumps(req('/admin/users',actor='master',extra_headers=headers)[1])
    req('/admin/users',status=403,extra_headers=headers)
    req('/admin/users',actor='platform',status=404,extra_headers=headers)
    # Exact email invitations are pending, not global discovery or activation.
    invite={'email':'cam-e2@fixture.test','expectedMembershipRevision':None,'trainerId':None,'status':'pending'}
    req('/admin/users',{**invite,'status':'active','trainerId':'1'},actor='master',status=422,extra_headers=headers)
    req('/admin/users',invite,status=403,extra_headers=headers)
    req('/admin/users',{**invite,'email':'missing@fixture.test'},actor='master',status=404,extra_headers=headers)
    req('/admin/users',invite,actor='master',extra_headers=headers)
    assert req('/auth/me',actor='e2')[1]['campaigns']==[]
    req('/admin/users',invite,actor='master',status=409,extra_headers=headers)
    # Reset synthetic pending row only, so the existing E2 test can still
    # exercise direct assignment independently.
    sql(f"DELETE FROM campaign_memberships WHERE campaign_id='master' AND user_id={uid} AND status='pending'")
    grant={'userId':uid,'expectedMembershipRevision':None,'trainerId':'1','status':'active'}
    req('/admin/users',{**grant,'trainerId':'2'},actor='master',status=422,extra_headers=headers)
    req('/admin/users',{**grant,'platformRole':'admin'},actor='master',status=422,extra_headers=headers)
    req('/admin/users',grant,actor='master',extra_headers=headers)
    assert req('/auth/me',actor='e2')[1]['selectedCampaignId']=='master'
    assert req('/trainers/me',actor='e2',extra_headers=headers)[1]['trainer']['trainerId']==1
    assert 'cam-e2@fixture.test' not in json.dumps(req('/admin/users',actor='master-b',extra_headers=bheaders)[1])
    path='/platform/campaigns/master/masters/'
    req(path+uid,{'expectedMembershipRevision':'0'},actor='master',method='PUT',status=403,extra_headers=headers)
    req(path+uid,{'expectedMembershipRevision':'0'},actor='platform',method='PUT',status=409)
    req(path+uid,{'expectedMembershipRevision':'0','replaceTrainer':True},actor='platform',method='PUT')
    e2h={**headers,'X-Pokelar-Context-Revision':'0:1:'+headers['X-Pokelar-Context-Revision'].split(':')[2]}
    req('/admin/dashboard',actor='e2',extra_headers=e2h)
    req('/admin/dashboard',actor='e2',status=409,extra_headers=headers)
    req('/admin/users/'+uid,{'expectedMembershipRevision':'1','status':'revoked'},actor='master',method='PATCH',status=403,extra_headers=headers)
    req(path+uid,{'expectedMembershipRevision':'1'},actor='platform',method='DELETE')
    req('/admin/dashboard',actor='e2',status=404,extra_headers=e2h)
    req(path+mid,{'expectedMembershipRevision':'0'},actor='platform',method='DELETE',status=409)
    req('/platform/users/'+aid,{'expectedAuthRevision':'0','status':'disabled','platformRole':'admin'},actor='platform',method='PATCH',status=409)
    req('/platform/users/'+uid,{'expectedAuthRevision':'0','status':'disabled','platformRole':'standard'},actor='platform',method='PATCH')
    req('/auth/me',actor='e2',status=403)
    # Use B for lifecycle after all B game assertions; do not activate any new root.
    sql(f"UPDATE battle_encounters SET status='ended' WHERE campaign_id='{b}' AND status IN ('active','paused')")
    sql("UPDATE synergy_operations SET status='cancelled' WHERE trainer_id=2 AND status IN ('pending','authorized','rolled')")
    lifecycle='/platform/campaigns/'+b+'/status'
    req(lifecycle,{'status':'archived','expectedLifecycleRevision':'0'},actor='master-b',method='PATCH',status=403,extra_headers=bheaders)
    req(lifecycle,{'status':'archived','expectedLifecycleRevision':'0'},actor='platform',method='PATCH')
    req('/trainers/peers',actor='other',status=404,extra_headers=bheaders)
    req('/admin/dashboard',actor='master-b',status=409,extra_headers=bheaders)
    archived={**bheaders,'X-Pokelar-Context-Revision':'0:0:1'}
    req('/admin/dashboard',actor='master-b',extra_headers=archived)
    req('/admin/locations',{'name':'Must remain read-only'},actor='master-b',status=403,extra_headers=archived)
    req(lifecycle,{'status':'active','expectedLifecycleRevision':'0'},actor='platform',method='PATCH',status=409)
    req(lifecycle,{'status':'active','expectedLifecycleRevision':'1'},actor='platform',method='PATCH')
    req('/trainers/peers',actor='other',extra_headers={**bheaders,'X-Pokelar-Context-Revision':'0:0:2'})
    print('CAM-E2: HTTP account security, local membership, explicit Master role, last Admin/Master, stale context and lifecycle PASS',flush=True)
    # CAM-E8: synthetic third root only, created via HTTP in isolated DB.
    before=sql("SELECT COUNT(*) FROM campaign_config")
    create={'name':'CAM empty fixture','masterUserId':mid,'requestKey':'fixture-create-campaign-01'}
    req('/platform/campaigns',create,actor='master',status=403,extra_headers=headers)
    req('/platform/campaigns',{**create,'masterUserId':uid},actor='platform',status=422)
    req('/platform/campaigns',{**create,'sourceCampaign':'master'},actor='platform',status=422)
    made=req('/platform/campaigns',create,actor='platform')[1]
    fresh=made['campaignId']
    assert len(fresh)==32 and fresh not in ('master',b) and not made['replayed']
    assert req('/platform/campaigns',create,actor='platform')[1]=={'ok':True,'campaignId':fresh,'replayed':True}
    req('/platform/campaigns',{**create,'name':'Conflicting replay'},actor='platform',status=409)
    assert int(sql("SELECT COUNT(*) FROM campaign_config"))==int(before)+1
    assert sql(f"SELECT COUNT(*) FROM campaign_memberships WHERE campaign_id='{fresh}'")=='1'
    assert sql(f"SELECT COUNT(*) FROM campaign_config WHERE id='{fresh}' AND settings_json IS NULL AND campaign_hour IS NULL AND legacy_master_sheet_id IS NULL AND legacy_archive_folder_id IS NULL")=='1'
    fh={'X-Pokelar-Campaign':fresh,'X-Pokelar-Context-Revision':'0:0:0'}
    req('/admin/dashboard',actor='platform',status=404,extra_headers=fh)
    req('/admin/dashboard',status=404,extra_headers=fh)
    dash=req('/admin/dashboard',actor='master',extra_headers=fh)[1]['counts']
    assert all(dash[k]==0 for k in ('trainersTotal','pokemonTotal','archiveDocs','locations','warehouseItems','mensaItems'))
    boot=req('/master/bootstrap',actor='master',extra_headers=fh)[1]
    assert boot['moduleResponses']==[] or boot['moduleResponses']=={}
    assert boot['dexTarget'] is None and {1,95,96,model,globalid}.issubset({x['dbId'] for x in boot['encyclopedias']['items']})
    for table in ('trainers','trainer_pokemon','locations','warehouse_items','mensa_items','archive_documents','battle_encounters','campaign_module_settings','com_messages'):
        assert sql(f"SELECT COUNT(*) FROM {table} WHERE campaign_id='{fresh}'")=='0',table
    assert fresh in {m['campaignId'] for m in req('/auth/me',actor='master')[1]['campaigns']}
    assert req('/auth/me',actor='platform')[1]['campaigns']==[]
    # No Master is an explicit setup state, not inherited Admin access.
    unassigned=req('/platform/campaigns',{'name':'CAM pending setup','masterUserId':None,'requestKey':'fixture-create-campaign-02'},actor='platform')[1]['campaignId']
    pendingh={'X-Pokelar-Campaign':unassigned,'X-Pokelar-Context-Revision':'0:0:0'}
    listing={c['campaignId']:c for c in req('/platform/campaigns',actor='platform')[1]['campaigns']}
    assert listing[unassigned]['activeMasters']==listing[unassigned]['activeMemberships']==0
    req('/admin/dashboard',actor='platform',status=404,extra_headers=pendingh)
    req('/admin/dashboard',actor='master',status=404,extra_headers=pendingh)
    req('/platform/campaigns/'+unassigned+'/masters/'+mid,{'expectedMembershipRevision':None},actor='platform',method='PUT')
    assert req('/admin/dashboard',actor='master',extra_headers=pendingh)[1]['counts']['trainersTotal']==0
    listing={c['campaignId']:c for c in req('/platform/campaigns',actor='platform')[1]['campaigns']}
    assert listing[unassigned]['activeMasters']==listing[unassigned]['activeMemberships']==1
    # Read-only aggregate impact, no secrets or destructive authorization.
    impact='/platform/campaigns/'+fresh+'/deletion-impact'
    req(impact,actor='master',status=403,extra_headers=fh)
    detail=req(impact,actor='platform')[1]
    assert not detail['deleteAllowed'] and not detail['completeManifest']
    assert detail['counts']['trainers']==detail['counts']['locations']==detail['counts']['archive_documents']==0
    assert detail['counts']['campaign_memberships']==1 and 'PURGE_DB_STORAGE_GATE' in detail['blockers']
    req('/platform/campaigns/'+fresh+'/delete',{},actor='platform',status=503)
    assert sql(f"SELECT COUNT(*) FROM campaign_config WHERE id='{fresh}'")=='1'
    # D7 client integration: a freshly created root can actually host a
    # character, a Pokemon and an independent player membership.
    fresh_pg=req('/admin/trainers',{'name':'New campaign PG','trnrCode':'TRNR-FRESH-CAM','rank':'Starter'},actor='master',status=201,extra_headers=fh)[1]['trainerId']
    fresh_pokemon=req('/admin/trainers/'+str(fresh_pg)+'/pokemon',{'name':'New campaign Pokemon','rank':'Starter','speciesId':90001,'isReserve':True},actor='master',status=201,extra_headers=fh)[1]['pokemon']['dbId']
    assert [int(t['id']) for t in req('/admin/trainers',actor='master',extra_headers=fh)[1]['trainers']]==[fresh_pg]
    req('/admin/trainers/'+str(fresh_pg),actor='master',status=404,extra_headers=headers)
    req('/admin/pokemon/'+str(fresh_pokemon),actor='master',status=404,extra_headers=headers)
    coid=sql("SELECT id FROM app_users WHERE email='co@fixture.test'")
    req('/admin/users',{'userId':coid,'trainerId':str(fresh_pg),'status':'active','expectedMembershipRevision':None},actor='master',extra_headers=fh)
    fresh_bundle=req('/trainers/me',actor='co',extra_headers=fh)[1]['trainer']
    assert fresh_bundle['trainerId']==fresh_pg and [p['dbId'] for p in fresh_bundle['members']]==[fresh_pokemon]
    assert fresh_bundle['borsaItems']==[]
    assert req('/trainers/me',actor='co',extra_headers=headers)[1]['trainer']['trainerId']==1
    # Platform-only onboarding and diagnostics: no account membership or narrative.
    inv=req('/platform/users',{'email':'cam-new-invite@fixture.test'},actor='platform')[1]['userId']
    req('/platform/users',{'email':'cam-new-invite@fixture.test'},actor='platform',status=409)
    req('/platform/users',{'email':'cam-denied@fixture.test'},actor='master',status=403,extra_headers=headers)
    assert sql(f"SELECT CONCAT(status,':',platform_role,':',IFNULL(google_sub,'')) FROM app_users WHERE id={inv}")=='pending:standard:'
    assert sql(f"SELECT COUNT(*) FROM campaign_memberships WHERE user_id={inv}")=='0'
    st=req('/platform/status',actor='platform')[1]
    assert st['mode']=='private_preview' and not st['purgeEnabled'] and not st['productionReady']
    assert all(set(log)=={'action','entity_type','entity_id','created_at'} for log in st['audit'])
    req('/platform/status',actor='master',status=403,extra_headers=headers)
    # Catalog metadata: global only and revision-guarded; do not test future battle mechanics.
    rule=req('/platform/catalog/species/90001',actor='platform')[1]['entry']
    req('/platform/catalog/species/90001',{'fields':{'notes':'CAM shared metadata fixture'},'expectedModelRevision':rule['modelRevision']},actor='master',method='PATCH',status=403,extra_headers=headers)
    req('/platform/catalog/species/90001',{'fields':{'notes':'CAM shared metadata fixture'},'expectedModelRevision':rule['modelRevision']},actor='platform',method='PATCH')
    req('/platform/catalog/species/90001',{'fields':{'notes':'stale'},'expectedModelRevision':rule['modelRevision']},actor='platform',method='PATCH',status=409)
    assert req('/platform/catalog/species/90001',actor='platform')[1]['entry']['fields']['notes']=='CAM shared metadata fixture'
    print('CAM-E8/E9/D7: empty campaign setup, independent roster and co-control, impact inspection and isolation PASS',flush=True)
    req('/com/messages',{'recipientTrainerId':2,'message':'fixture'},status=400,extra_headers=headers)
    sql("UPDATE campaign_memberships SET status='revoked',revision=revision+1 WHERE campaign_id='master' AND campaign_role='trainer'")
    req('/auth/me',status=404,extra_headers=headers)
    req('/trainers/peers',status=404,extra_headers=headers)
    assert req('/auth/me')[1]['campaigns']==[]
    sql("UPDATE app_users SET auth_revision=auth_revision+1 WHERE email='other@fixture.test'")
    req('/auth/me',actor='other',status=409)
    print('CAM-D3 T07_REVOCATION: local membership and stale global session denied PASS',flush=True)
    print('CAM-D5_HTTP_SUMMARY '+json.dumps({'com':'read_write','clock':'scoped','trainer_inventory':'partial','other_writers':'closed','activation_allowed':False}),flush=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='pokelar-r00-') as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack)

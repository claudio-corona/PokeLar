"""R00 restore rehearsal: tracked pre-migration schema, populated synthetic DB,
private socket only, logical dumps and storage manifests. No production config.
"""
import contextlib
import hashlib
import os
import re
from pathlib import Path
import shutil
import signal
import subprocess as sp
import tempfile
import time

ROOT=Path(__file__).resolve().parents[1]
LEGACY='pokelar_r00_legacy'
UPGRADE='pokelar_r00_upgrade'
RESTORE='pokelar_r00_restore'
FRESH='pokelar_cam_fresh'
GENERAL='pokelar_cam_general'
CAM_RESTORE='pokelar_cam_restore'
R03_RESTORE='pokelar_r03_restore'
CAM_CLI='pokelarcamcli'
CAM_CLI_RESTORE='pokelar_cam_cli_restore'
NAMES={LEGACY,UPGRADE,RESTORE,FRESH,GENERAL,CAM_RESTORE,R03_RESTORE,CAM_CLI,CAM_CLI_RESTORE}

def sha(data):
    return hashlib.sha256(data).hexdigest()

def storage_manifest(root):
    return {str(p.relative_to(root)):sha(p.read_bytes()) for p in sorted(root.rglob('*')) if p.is_file()}

def run(tmp,stack):
    sock=tmp/'maria.sock'
    data=tmp/'db'
    env={k:os.environ[k] for k in ('PATH','LD_LIBRARY_PATH') if k in os.environ}
    env['HOME']=str(tmp)
    log=stack.enter_context((tmp/'db.log').open('w+'))
    sp.run(['mariadb-install-db','--no-defaults','--datadir='+str(data),
            '--auth-root-authentication-method=normal','--skip-test-db'],
           env=env,check=True,stdout=log,stderr=log)
    server=sp.Popen(['mariadbd','--no-defaults',*(['--user=root'] if os.getuid()==0 else []),
        '--datadir='+str(data),'--socket='+str(sock),'--skip-networking','--pid-file='+str(tmp/'db.pid')],
        env=env,stdout=log,stderr=log,start_new_session=True)
    def stop():
        if server.poll() is None:
            os.killpg(server.pid,signal.SIGTERM)
            server.wait(timeout=15)
    stack.callback(stop)
    conn=['--no-defaults','--protocol=SOCKET','--socket='+str(sock),'-uroot']
    client=['mariadb',*conn,'-NB']
    for _ in range(200):
        if sock.exists() and sp.run([*client,'-e','SELECT 1'],env=env,capture_output=True).returncode==0:break
        assert server.poll() is None,'private MariaDB exited'
        time.sleep(.05)
    else: raise RuntimeError('private socket unavailable')
    assert sp.check_output([*client,'-e','SELECT @@skip_networking'],env=env,text=True).strip()=='1'
    def create(db):
        assert db in NAMES
        sp.run([*client,'-e','CREATE DATABASE '+db+' CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'],env=env,check=True)
    def sql(db,statement):
        assert db in NAMES
        return sp.check_output([*client,db],input=statement,env=env,text=True).strip()
    def dump(db):
        assert db in NAMES
        return sp.check_output(['mariadb-dump',*conn,'--single-transaction','--skip-lock-tables',
            '--skip-comments','--skip-dump-date','--order-by-primary','--skip-extended-insert',
            '--hex-blob','--routines','--events','--triggers',db],env=env)
    def restore(db,backup):
        create(db)
        sp.run([*client,db],input=backup,env=env,check=True)
    def tables(db):
        return sql(db,"SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_TYPE='BASE TABLE' ORDER BY TABLE_NAME").splitlines()
    def counts(db):
        return {t:sql(db,'SELECT COUNT(*) FROM '+chr(96)+t+chr(96)) for t in tables(db)}
    def verify_dump(db,backup):
        actual=dump(db)
        assert sha(actual)==sha(backup),'logical schema/data dump mismatch'
    create(LEGACY)
    # This is the actual tracked baseline schema and legacy upgrade file,
    # before the dated feature migrations, not a purported Cloudways dump.
    for p in [ROOT/'database/schema.sql',ROOT/'database/01_upgrade_database.sql']:
        sql(LEGACY,p.read_text())
    assert sql(LEGACY,"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='campaign_config' AND COLUMN_NAME='campaign_hour'")=='0'
    sql(LEGACY,"""INSERT IGNORE INTO campaign_config(id,campaign_name,data_mode) VALUES ('master','Fixture legacy','db_only');
      UPDATE campaign_config SET campaign_name='Fixture legacy',settings_json='{"fixture":true}' WHERE id='master';
      INSERT INTO trainers(id,trnr_code,name,pokedollars,will_current,notes) VALUES(1001,'FIX-LEGACY','Fixture trainer',135,2,'Private fixture');
      INSERT INTO app_users(id,email,role,status,trainer_id) VALUES(1001,'legacy@fixture.test','trainer','disabled',1001);
      INSERT INTO items(id,slug,name,is_custom,default_max_uses) VALUES(1001,'fixture-legacy','Fixture bottle',1,4);
      INSERT INTO trainer_inventory(id,trainer_id,item_id,section,slot_index,item_name,quantity,max_uses,used_count,units_json) VALUES
      (1001,1001,1001,'HEALING',1,'Fixture bottle',2,4,1,'[{"unitIndex":1,"usedCount":1,"maxUses":4},{"unitIndex":2,"usedCount":0,"maxUses":4}]');
      INSERT INTO trainer_pokemon(id,trainer_id,name,hp_current,will_current,happiness,training_points,held_item_id,held_item_name,held_inventory_id)
      VALUES(1001,1001,'Fixture Pokemon',2,1,'0',7,1001,'Fixture bottle',1001);
      INSERT INTO archive_folders(label,visibility) VALUES('Fixture','restricted');
      INSERT INTO archive_documents(id,owner_trainer_id,title,folder_label,visibility,content_text,storage_path)
      VALUES(1001,1001,'Fixture doc','Fixture','restricted','Private fixture','archive/fixture.txt');
      INSERT INTO archive_document_assignments(document_id,trainer_id,can_copy) VALUES(1001,1001,0);
      INSERT INTO media_assets(id,asset_type,original_filename,mime_type,size_bytes,storage_path)
      VALUES(1001,'location_image','fixture.png','image/png',7,'locations/fixture.png');
      INSERT INTO locations(id,slug,name,map_image_url,is_published,is_secret,radar_notes)
      VALUES(1001,'fixture-legacy','Fixture location','/api/media/asset/1001',0,1,'Private fixture');
    """)
    # These are byte-level storage fixtures, not a media decoder test.
    live=tmp/'uploads'
    for name,payload in [('archive/fixture.txt',b'Private fixture'),('locations/fixture.png',b'fixture')]:
        p=live/name;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(payload)
    fields={
      'campaign_config':"SELECT id,campaign_name,settings_json FROM campaign_config WHERE id='master'",
      'trainers':'SELECT id,trnr_code,name,pokedollars,will_current,notes FROM trainers WHERE id=1001',
      'app_users':'SELECT id,email,role,status,trainer_id FROM app_users WHERE id=1001',
      'items':'SELECT id,slug,name,is_custom,default_max_uses FROM items WHERE id=1001',
      'inventory':'SELECT id,trainer_id,item_id,section,slot_index,quantity,max_uses,used_count,units_json FROM trainer_inventory WHERE id=1001',
      'pokemon':'SELECT id,trainer_id,hp_current,will_current,happiness,training_points,held_item_id,held_inventory_id FROM trainer_pokemon WHERE id=1001',
      'archive':'SELECT id,owner_trainer_id,visibility,content_text,storage_path FROM archive_documents WHERE id=1001',
      'assignment':'SELECT document_id,trainer_id,can_copy FROM archive_document_assignments WHERE document_id=1001',
      'media':'SELECT id,asset_type,storage_path,size_bytes FROM media_assets WHERE id=1001',
      'location':'SELECT id,is_published,is_secret,map_image_url,radar_notes FROM locations WHERE id=1001',
    }
    def invariant(db):
        return {k:sql(db,q) for k,q in fields.items()}
    old=invariant(LEGACY)
    assert all(old.values())
    original=dump(LEGACY)
    old_counts=counts(LEGACY)
    (tmp/'legacy.sql').write_bytes(original)
    shutil.copytree(live,tmp/'backup-uploads')
    old_media=storage_manifest(live)
    assert storage_manifest(tmp/'backup-uploads')==old_media
    restore(UPGRADE,original)
    verify_dump(UPGRADE,original)
    assert counts(UPGRADE)==old_counts and invariant(UPGRADE)==old
    print('R00 backup: pre-migration schema and every table restored exactly; storage hashes match',flush=True)
    migrations=[ROOT/'database/01_upgrade_database.sql',
       *[p for p in sorted((ROOT/'database/migrations').glob('20*.sql')) if p.name!='2026_12_02_item_use_data.sql'],
       ROOT/'database/02_item_effects_upgrade.sql',ROOT/'database/migrations/items_v2/00_schema.sql']
    def migrate():
        for p in migrations:
            try:sql(UPGRADE,p.read_text())
            except sp.CalledProcessError as e:raise RuntimeError('Migration failed: '+p.name) from e
    migrate()
    assert invariant(UPGRADE)==old,'legacy records changed'
    # Actual production helper, pointed exclusively at the private fixture.
    php=os.getenv('TEST_PHP','php')
    code="require $argv[1]; $p=new PDO('mysql:unix_socket='.$argv[2].';dbname=pokelar_r00_upgrade','root',''); if((int)$p->query('SELECT @@skip_networking')->fetchColumn()!==1)exit(2); echo json_encode(pokelar_feature_readiness($p));"
    import json
    ready=json.loads(sp.check_output([php,'-r',code,str(ROOT/'public/api/schema_readiness.php'),str(sock)],env=env,text=True))
    assert len(ready)==8 and all(ready.values()),ready
    upgraded_counts=counts(UPGRADE)
    migrate()
    assert counts(UPGRADE)==upgraded_counts and invariant(UPGRADE)==old,'repeat migration changed preserved data/counts'
    print('R00 upgrade: populated pre-feature schema migrated twice; 8 readiness contracts and legacy invariants PASS',flush=True)
    restore(CAM_CLI,dump(UPGRADE))
    sql(CAM_CLI,"""INSERT INTO trainers(id,trnr_code,name,trainer_type) VALUES (1002,'FIX-PNG','Fixture PNG','PNG');
      INSERT INTO trainer_pokemon(id,trainer_id,name) VALUES (1002,1002,'Fixture Pokemon PNG');
      INSERT INTO items(id,slug,name,is_custom) VALUES (1002,'fixture-official','Fixture official item',0);
      INSERT INTO pokemon_species(id,dex_number,name) VALUES (1002,'025','Fixture species');
      INSERT INTO moves(id,slug,name_it) VALUES (1002,'fixture-move','Fixture move');
      INSERT INTO abilities(id,slug,name_it) VALUES (1002,'fixture-ability','Fixture ability');""")
    config=tmp/'migration.php'
    manifest=tmp/'manifest.json'
    config.write_text(f"<?php return ['DB_HOST'=>'localhost','DB_SOCKET'=>'{sock}',"
                      f"'DB_NAME'=>'{CAM_CLI}','DB_USER'=>'root','CAM_MIGRATION_MANIFEST'=>'{manifest}'];")
    command=['bash',str(ROOT/'scripts/upgrade_db_3_0.sh')]
    classification=json.loads(sp.check_output([*command,'--manifest-template',str(config),CAM_CLI],env=env,text=True))
    assert 'items' not in classification,'universal catalog must not require classification'
    # Shared-host guard: root is forbidden even on a private server.
    stage_config=tmp/'staging.php'
    stage_config.write_text(config.read_text().replace("];",f",'CAM_STAGING_DATABASE'=>'{CAM_CLI}','CAM_PRODUCTION_DATABASE'=>'{LEGACY}'];"))
    denied=sp.run([*command,'--staging-manifest',str(stage_config),CAM_CLI],env=env,capture_output=True)
    assert denied.returncode==1 and (b'Privilegi non limitati' in denied.stderr or b'concedere privilegi' in denied.stderr or b'ruolo DB attivo' in denied.stderr),denied.stderr
    assert 'campaign_memberships' not in tables(CAM_CLI)
    sql(CAM_CLI,f"CREATE USER 'stage_fixture'@'localhost'; GRANT ALL PRIVILEGES ON `{CAM_CLI}`.* TO 'stage_fixture'@'localhost';")
    stage_config.write_text(stage_config.read_text().replace("'DB_USER'=>'root'","'DB_USER'=>'stage_fixture'"))
    assert json.loads(sp.check_output([*command,'--staging-manifest',str(stage_config),CAM_CLI],env=env,text=True))==classification
    denied=sp.run([*command,'--apply-to-staging',str(stage_config),CAM_CLI],env=env,capture_output=True)
    assert denied.returncode==1 and b'manutenzione' in denied.stderr and 'campaign_memberships' not in tables(CAM_CLI)
    manifest.write_text(json.dumps(classification))
    invalid=sp.run([*command,'--apply-to-copy',str(config),CAM_CLI],env=env,capture_output=True)
    assert invalid.returncode==1 and b'Classificazione' in invalid.stderr and 'campaign_memberships' not in tables(CAM_CLI)
    for table,rows in classification.items():
        for key,row in rows.items():
            row['scope']='campaign'
    manifest.write_text(json.dumps(classification))
    sql(CAM_CLI,"INSERT INTO battle_encounters(id,name,status,state_json) VALUES (1003,'Fixture open scene','ended','{\"sceneEnded\":false}')")
    open_scene=sp.run([*command,'--apply-to-copy',str(config),CAM_CLI],env=env,capture_output=True)
    assert open_scene.returncode==1 and b'scene aperte' in open_scene.stderr and 'campaign_memberships' not in tables(CAM_CLI)
    sql(CAM_CLI,"UPDATE battle_encounters SET state_json='{\"sceneEnded\":true}' WHERE id=1003")
    stage_config.write_text(stage_config.read_text().replace("];",",'CAM_STAGING_MAINTENANCE_CONFIRMED'=>true];"))
    # Inspect before any DDL, including real legacy inconsistencies.
    diag_cmd=[*command,'--diagnose-staging',str(stage_config),CAM_CLI]
    before_diag=dump(CAM_CLI)
    diagnostic=json.loads(sp.check_output(diag_cmd,env=env,text=True))
    assert not any(diagnostic['legacy_blockers'].values()),diagnostic
    assert not any(diagnostic['cam_schema_present'].values()),diagnostic
    verify_dump(CAM_CLI,before_diag)
    sql(CAM_CLI,"INSERT INTO app_users(id,email,role,status,trainer_id) VALUES (1003,'invalid@fixture.test','trainer','active',1002)")
    diagnostic=json.loads(sp.check_output(diag_cmd,env=env,text=True))
    assert diagnostic['legacy_blockers']['active_trainer_archived_or_non_pg']==1,diagnostic
    blocked=sp.run([*command,'--apply-to-staging',str(stage_config),CAM_CLI],env=env,capture_output=True)
    assert blocked.returncode==1 and b'active_trainer_archived_or_non_pg' in blocked.stderr and 'campaign_memberships' not in tables(CAM_CLI),blocked.stderr
    sql(CAM_CLI,"DELETE FROM app_users WHERE id=1003")
    sp.run([*command,'--apply-to-staging',str(stage_config),CAM_CLI],env=env,check=True)
    diagnostic=json.loads(sp.check_output(diag_cmd,env=env,text=True))
    assert diagnostic['cam_backfill_completed'] and all(diagnostic['cam_schema_present'].values()),diagnostic
    assert invariant(CAM_CLI)==old
    assert sql(CAM_CLI,"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='moves' AND COLUMN_NAME='effects_json'")=='1'
    assert sql(CAM_CLI,"SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='items' AND COLUMN_NAME IN ('campaign_id','scope_kind','scope_namespace')")=='0'
    assert sql(CAM_CLI,"SELECT CONCAT(id,':',is_custom) FROM items WHERE id=1002")=='1002:0'
    assert sql(CAM_CLI,"SELECT CONCAT(id,':',is_custom) FROM items WHERE id=1001")=='1001:1'
    assert sql(CAM_CLI,"SELECT p.name FROM trainer_pokemon p JOIN trainers t ON t.id=p.trainer_id WHERE t.id=1002 AND t.trainer_type='PNG' AND p.campaign_id='master'")=='Fixture Pokemon PNG'
    migrated=dump(CAM_CLI)
    restore(CAM_CLI_RESTORE,migrated)
    verify_dump(CAM_CLI_RESTORE,migrated)
    print('CAM CLI: verified manifest, staged migration, populated legacy preservation and exact restore PASS',flush=True)
    # CAM-A uses the same already validated temporary database. Metadata only.
    sp.run([php,str(ROOT/'tests/cam_schema_preflight.php'),str(sock)],env=env,check=True)
    # CAM-B: explicit staged migration, never activated by application bootstrap.
    sp.run([php,str(ROOT/'tests/cam_foundation.php'),str(sock),UPGRADE],env=env,check=True)
    assert invariant(UPGRADE)==old,'CAM-B changed legacy records'
    upgraded_counts=counts(UPGRADE)
    # Fresh install follows the same feature migrations plus CAM-B helper.
    create(FRESH)
    # full_install includes legacy account and narrative seed: execute only table DDL.
    full=(ROOT/'database/full_install.sql').read_text()
    ddl=re.findall(r'^CREATE TABLE IF NOT EXISTS\s+`?\w+`?\s*\([\s\S]*?^\)\s*ENGINE=[^;\n]+;',full,re.M|re.I)
    # R02.4 adds exactly one private workspace table to the fresh install.
    assert len(ddl)==36 and sum('master_private_workspace (' in d for d in ddl)==1
    assert not any(re.search(r'^\s*(INSERT|REPLACE|UPDATE|DELETE|DROP|USE)\s',d,re.M|re.I) for d in ddl)
    sql(FRESH,'\n'.join(ddl))
    for p in migrations:sql(FRESH,p.read_text())
    sp.run([php,str(ROOT/'tests/cam_foundation.php'),str(sock),FRESH],env=env,check=True)
    # CAM-C candidate: exercise mapping and one-time bootstrap exclusively on synthetic fresh fixture.
    sp.run([php,str(ROOT/'tests/cam_backfill.php'),str(sock),FRESH],env=env,check=True)
    # CAM-D scoped identity/context and ACL primitives, not HTTP cutover.
    sp.run([php,str(ROOT/'tests/cam_context.php'),str(sock),FRESH],env=env,check=True)
    # CAM-D2 candidate final scoped keys, exclusively on the separate fresh fixture.
    sp.run([php,str(ROOT/'tests/cam_scope_schema.php'),str(sock),FRESH],env=env,check=True)
    # CAM-E service tests on the isolated finalized fixture, no HTTP activation.
    sp.run([php,str(ROOT/'tests/cam_admin.php'),str(sock),FRESH],env=env,check=True)
    # Backup the migrated database and media as a pair during quiescence.
    sql(UPGRADE,"INSERT INTO master_private_workspace(campaign_id,user_id,notes,notes_revision) VALUES ('master',1001,'Synthetic private backup fixture',1)")
    upgraded_counts=counts(UPGRADE)
    upgraded=dump(UPGRADE)
    (tmp/'upgraded.sql').write_bytes(upgraded)
    # Full populated CAM B/C/D migration + exact restore on separate disposable copies.
    restore(GENERAL,upgraded)
    sp.run([php,str(ROOT/'tests/cam_general.php'),str(sock),GENERAL],env=env,check=True)
    cam_backup=dump(GENERAL)
    cam_counts=counts(GENERAL)
    restore(CAM_RESTORE,cam_backup)
    verify_dump(CAM_RESTORE,cam_backup)
    assert counts(CAM_RESTORE)==cam_counts
    assert sql(CAM_RESTORE,"SELECT notes,notes_revision FROM master_private_workspace WHERE campaign_id='master' AND user_id=1001")== 'Synthetic private backup fixture\t1'
    shutil.copytree(tmp/'backup-uploads',tmp/'cam-restored-uploads')
    assert storage_manifest(tmp/'cam-restored-uploads')==old_media
    sp.run([php,str(ROOT/'tests/cam_general.php'),str(sock),CAM_RESTORE],env=env,check=True)
    print('CAM-G_RESTORE: full migrated logical dump and storage manifest match exactly',flush=True)
    # Deliberately damage only the disposable working copy after its backup.
    sql(UPGRADE,"UPDATE trainers SET pokedollars=0 WHERE id=1001")
    (live/'archive/fixture.txt').write_bytes(b'changed')
    assert invariant(UPGRADE)!=old and storage_manifest(live)!=old_media
    restore(RESTORE,upgraded)
    shutil.copytree(tmp/'backup-uploads',tmp/'restored-uploads')
    verify_dump(RESTORE,upgraded)
    assert counts(RESTORE)==upgraded_counts and invariant(RESTORE)==old
    assert storage_manifest(tmp/'restored-uploads')==old_media
    # Rollback rehearsal retains the original untouched pre-migration backup.
    verify_dump(LEGACY,original)
    print('R00 restore: migrated schema and all rows recovered to separate database; media bytes recovered; original backup retained',flush=True)
    # R03 is post-CAM: run separately after all old-schema restore invariants.
    for db in (FRESH,CAM_RESTORE):
        # The scoped combat fixture exercises structured added effects.
        # Apply the existing migration only on these disposable databases,
        # after verifying the original backup and restore invariants.
        sql(db,(ROOT/'database/migrations/move_effects_v1/01_schema.sql').read_text())
        sp.run([php,str(ROOT/'tests/location_foundation_db.php'),str(sock),db],env=env,check=True)
    # R03 runtime data + actual protected image HTTP round-trip, followed by
    # a real populated R03 logical backup and independent storage restore.
    from location_http_restore import location_http
    media=tmp/'r03-uploads'
    media.mkdir()
    fixture=location_http(ROOT,tmp,stack,sock,CAM_RESTORE,env,media,lambda q:sql(CAM_RESTORE,q))
    r03_backup=dump(CAM_RESTORE)
    r03_media=storage_manifest(media)
    restore(R03_RESTORE,r03_backup)
    verify_dump(R03_RESTORE,r03_backup)
    restored_media=tmp/'r03-restored-uploads'
    shutil.copytree(media,restored_media)
    assert storage_manifest(restored_media)==r03_media
    location_http(ROOT,tmp,stack,sock,R03_RESTORE,env,restored_media,lambda q:sql(R03_RESTORE,q),fixture)
    print('R03 L8 populated runtime and protected media restored, exact logical dump and storage manifest PASS',flush=True)
    for db in (FRESH,R03_RESTORE):
        sp.run([php,str(ROOT/'tests/device_foundation_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/entity_foundation_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/entity_operations_db.php'),str(sock),db],env=env,check=True)
        results=[sp.run([php,str(ROOT/'tests'/name),str(sock),db],env=env,check=False) for name in ('entity_terminals_db.php','distribution_foundation_db.php')]
        for result in results: result.check_returncode()
    sp.run([php,str(ROOT/'tests/entity_machinery.php')],env=env,check=True)
    sp.run([php,str(ROOT/'tests/entity_puzzles.php')],env=env,check=True)
    sp.run([php,str(ROOT/'tests/distribution/v02/rules_test.php')],env=env,check=True)
    sp.run([php,str(ROOT/'tests/distribution/v03/service_test.php')],env=env,check=True)
    sp.run(['python3',str(ROOT/'tests/cf_seed_static.py')],env=env,check=True)
    sp.run([php,str(ROOT/'tests/cf_rules.php')],env=env,check=True)
    for db in (FRESH,CAM_RESTORE):
        sp.run([php,str(ROOT/'tests/as_foundation_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_operations_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_sessions_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_collaboration_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_scene_support_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_budget_api_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_control_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/cf_catalog_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/cf_integration_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_training_db.php'),str(sock),db],env=env,check=True)
        sp.run([php,str(ROOT/'tests/as_repair_db.php'),str(sock),db],env=env,check=True)

if __name__=='__main__':
    with tempfile.TemporaryDirectory(prefix='pokelar-r00-backup-') as directory,contextlib.ExitStack() as stack:
        run(Path(directory),stack)

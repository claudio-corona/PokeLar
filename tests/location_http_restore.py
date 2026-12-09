"""R03 real private HTTP and protected PNG tests. Called by socket-only backup rehearsal."""
import json
import os
import secrets
import shutil
import signal
import socket
import subprocess as sp
import time
from urllib.error import HTTPError, URLError
from urllib.request import build_opener, ProxyHandler, Request

def location_http(root,tmp,stack,sock,db,base_env,media,sql,fixture=None):
    assert db in ('pokelar_cam_restore','pokelar_r03_restore')
    assert sql('SELECT @@skip_networking')=='1' and sql('SELECT DATABASE()')==db
    work=tmp/('http-'+db)
    api=work/'web/public/api'
    shutil.copytree(root/'public/api',api,ignore=shutil.ignore_patterns('*.local.php'))
    env={**base_env,'DB_HOST':'localhost','DB_NAME':db,'DB_USER':'root','SESSION_SECRET':secrets.token_hex(32),'UPLOADS_DIR':str(media),'CAM_API_MODE':'scoped_preview'}
    (work/'web/pokelar-config.php').write_text("<?php return ['DB_HOST'=>'localhost','DB_NAME'=>'"+db+"','DB_USER'=>'root'];")
    php=['php','-d','pdo_mysql.default_socket='+str(sock)]
    if fixture is None:
        sql("""INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type) VALUES (98001,'master','R03-HTTP-PG','HTTP PG','PG');
INSERT INTO app_users(id,email,google_sub,role,status,platform_role) VALUES (98001,'r03-http@fixture.invalid','fixture-http-pg','trainer','active','standard');
INSERT INTO campaign_memberships(campaign_id,user_id,campaign_role,status,trainer_id) VALUES ('master',98001,'trainer','active',98001);
INSERT INTO module_definitions(module_id,display_name) VALUES ('MAP','Map') ON DUPLICATE KEY UPDATE is_enabled=1;
INSERT INTO trainer_modules(trainer_id,module_id,is_unlocked,equipped_slot) VALUES (98001,'MAP',1,1);""")
        (media/'locations').mkdir(exist_ok=True)
        src=media/'locations/r03-http.png'
        sp.run([*php,'-r','$i=imagecreatetruecolor(32,16);imagefilledrectangle($i,0,0,15,15,0xff0000);imagefilledrectangle($i,16,0,31,15,0x00ff00);imagepng($i,$argv[1]);',str(src)],env=env,check=True)
        sql("INSERT INTO media_assets(id,campaign_id,scope_kind,asset_type,original_filename,mime_type,size_bytes,storage_path) VALUES (98001,'master','campaign','location_image','r03-http.png','image/png',"+str(src.stat().st_size)+",'locations/r03-http.png')")
    # Claims are signed by the real verifier, with current DB revision.
    tokens={};heads={}
    for actor,uid in [('master',1002),('pg',98001),('co',1004)]:
        row=sql("SELECT CONCAT_WS('|',u.id,u.email,u.google_sub,u.auth_revision,m.revision,c.lifecycle_revision) FROM app_users u JOIN campaign_memberships m ON m.user_id=u.id JOIN campaign_config c ON c.id=m.campaign_id WHERE c.id='master' AND u.id="+str(uid)).split('|')
        assert len(row)==6 and row[0]==str(uid)
        tokens[actor]=sp.check_output([*php,'-r',"require $argv[1];echo pokelar_sign_session(pokelar_load_config(),['uid'=>$argv[2],'email'=>$argv[3],'googleSub'=>$argv[4],'authRevision'=>$argv[5]]);",str(api/'bootstrap.php'),*row[:4]],env=env,text=True)
        heads[actor]={'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':':'.join(row[3:])}
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0));port=listener.getsockname()[1]
    log=stack.enter_context((work/'http.log').open('w+'))
    server=sp.Popen([*php,'-S','127.0.0.1:'+str(port),str(api/'index.php')],env=env,stdout=log,stderr=log,start_new_session=True)
    def stop():
        if server.poll() is None:os.killpg(server.pid,signal.SIGTERM);server.wait(timeout=15)
    stack.callback(stop)
    def req(path,actor='pg',body=None,status=200,method=None,extra=None):
        headers={'Authorization':'Bearer '+tokens[actor],'Content-Type':'application/json',**heads[actor],**(extra or {})}
        request=Request('http://127.0.0.1:'+str(port)+'/api'+path,None if body is None else json.dumps(body).encode(),headers,method=method)
        try:response=build_opener(ProxyHandler({})).open(request,timeout=10)
        except HTTPError as e:response=e
        with response:
            result=json.load(response) if 'application/json' in response.headers.get('Content-Type','') else response.read()
            if response.status!=status:
                log.flush()
                raise AssertionError((path,actor,status,response.status,result,(work/'http.log').read_text()[-3000:]))
            if status==200 and isinstance(result,bytes):assert 'no-store' in response.headers.get('Cache-Control','')
            return result
    for _ in range(100):
        try:req('/auth/me','master');break
        except URLError:
            if server.poll() is not None:raise
            time.sleep(.05)
    else:raise RuntimeError('private R03 HTTP fixture unavailable')
    def live():return req('/admin/location-live','master')
    def archive(kind,fields):
        rev=req('/admin/location-editor','master')['revision']
        return req('/admin/location-editor','master',{'kind':kind,'operation':'create','expectedRevision':rev,'fields':fields})['id']
    def change(body):
        return req('/admin/location-live','master',{'expectedRevision':live()['revision'],**body})
    def pixel(blob):
        p=work/'decoded.png';p.write_bytes(blob)
        return sp.check_output([*php,'-r','$i=imagecreatefrompng($argv[1]);printf("%06x %06x",imagecolorat($i,7,8)&0xffffff,imagecolorat($i,24,8)&0xffffff);',str(p)],env=env,text=True)
    try:
        if fixture is None:
            room=archive('location',{'name':'HTTP room','isPublished':True,'isSecret':False,'battleEnvironments':['mountain','snow']})
            hidden=archive('location',{'name':'HTTP hidden room','parentId':room,'isPublished':True,'isSecret':True,'masterNotes':'HTTP PRIVATE'})
            mid=archive('map',{'name':'HTTP plan','locationId':room,'assetId':98001,'initialVisibility':'full','defaultVisible':True})
            archive('area',{'locationId':hidden,'mapId':mid,'polygon':[{'x':.5,'y':0},{'x':1,'y':0},{'x':1,'y':1},{'x':.5,'y':1}]})
            archive('poi',{'locationId':hidden,'name':'HTTP HIDDEN POI','defaultVisible':True})
            change({'type':'place','kind':'trainer','ids':[98001],'position':{'locationId':room,'mapId':mid,'x':.25,'y':.5},'pokemonMode':None})
            change({'type':'movement','viewerId':None,'mode':'request'})
            req('/admin/location-editor','pg',status=403)
            req('/admin/location-live','pg',status=403)
            req('/admin/location-preview/98001','pg',status=403)
            assert req('/locations/published')['locations']==[]
            req('/media/asset/98001',status=404)
            scene=req('/locations/me')
            assert scene['location']['id']==room and not scene['presences'] and not scene['pois']
            assert 'HTTP PRIVATE' not in json.dumps(scene) and 'HTTP HIDDEN POI' not in json.dumps(scene)
            # Even with full MAP knowledge, moving into the hidden room fails.
            move={'type':'move','requestKey':'r03-http-hidden','expectedPositionRevision':scene['current']['positionRevision'],'target':{'mapId':mid,'x':.8,'y':.5}}
            req('/locations/actions',body=move,status=403)
            move={**move,'requestKey':'r03-http-move','target':{'mapId':mid,'x':.3,'y':.5}}
            receipt=req('/locations/actions',body=move)
            assert receipt['status']=='pending' and req('/locations/me')['current']['x']==.25
            assert req('/locations/actions',body=move)==receipt
            rid=receipt['requestId']
            req('/admin/location-live/requests/'+str(rid),'pg',{'decision':'approve'},status=403,method='PATCH')
            resolved=req('/admin/location-live/requests/'+str(rid),'master',{'decision':'approve'},method='PATCH')
            assert resolved['status']=='applied'
            assert req('/admin/location-live/requests/'+str(rid),'master',{'decision':'approve'},method='PATCH')==resolved
            # New campaign after R03 has empty runtime; no data copied.
            made=req('/platform/campaigns','master',{'name':'HTTP independent fixture','masterUserId':'1002','requestKey':'r03-http-new-root-001'})
            foreign=made['campaignId']
            fh={'X-Pokelar-Campaign':foreign,'X-Pokelar-Context-Revision':heads['master']['X-Pokelar-Context-Revision'].split(':')[0]+':0:0'}
            assert req('/admin/location-live','master',extra=fh)['positions']==[]
            req('/locations/me','pg',status=404,extra={'X-Pokelar-Campaign':foreign})
            req('/admin/location-editor','master',{'kind':'map','operation':'create','expectedRevision':0,'fields':{'name':'Foreign','locationId':room,'assetId':98001}},status=409,extra=fh)
            # Real trainer-only lifecycle in canonical battle engine. No
            # synthetic status writes and no promotion of Pokemon hooks.
            sql("INSERT INTO trainers(id,campaign_id,trnr_code,name,trainer_type,hp_current,will_current) VALUES (98002,'master','R03-HTTP-NPC','HTTP NPC','PNG',2,1)")
            sql("UPDATE trainers SET hp_current=2,will_current=1 WHERE id=98001")
            change({'type':'place','kind':'trainer','ids':[98002],'position':{'locationId':room,'mapId':mid,'x':.35,'y':.5}})
            # Co-controller belongs to a different character (1001) and
            # must remain free to explore while our PG is in battle.
            change({'type':'place','kind':'trainer','ids':[1001],'position':{'locationId':room}})
            change({'type':'movement','viewerId':1001,'mode':'free'})
            positions=live()['positions']
            picks=[{'positionId':int(p['id']),'team':'A' if int(p['trainer_id'])==98001 else 'B'} for p in positions if p['trainer_id'] is not None and int(p['trainer_id']) in (98001,98002)]
            # COM-25 snapshots the authorised room and existing campaign clock.
            clock=sql("SELECT COALESCE(CAST(campaign_hour AS CHAR),'NULL') FROM campaign_config WHERE id='master'")
            draft=req('/admin/location-live/prepare-battle','master',{'expectedRevision':live()['revision'],'name':'HTTP battle fixture','participants':picks},status=201)
            bid=draft['battleId'];path='/battle/'+str(bid)
            original_context={'naturalEnvironments':['mountain','snow'],'campaignHour':None if clock=='NULL' else int(clock)}
            assert draft['locationContext']==original_context
            initial_battle=req(path,'master')['battle']['state']
            assert initial_battle['locationContext']==original_context
            assert 'locationContext' not in req('/battle/me')['battle']['state']
            assert not initial_battle.get('environment',{}).get('v6')
            req(path,'master',{'action':'settings','environmentsV6':['forest'],'nightV6':True,'requestId':'r03-http-context-override'})
            override=req(path,'master')['battle']['state']
            assert override['locationContext']==original_context and override['environment']['v6']==['forest'] and override['environment']['v6Night'] is True
            assert json.loads(sql('SELECT battle_environments_json FROM locations WHERE id='+str(room)))==['mountain','snow']
            assert sql("SELECT COALESCE(CAST(campaign_hour AS CHAR),'NULL') FROM campaign_config WHERE id='master'")==clock
            roster=override['participants']
            for i,p in enumerate(roster):req(path,'master',{'action':'participant','key':p['key'],'initiative':5-i,'inArena':True,'requestId':'r03-http-init-'+str(i)})
            req(path,'master',{'action':'reorder','keys':[p['key'] for p in roster],'requestId':'r03-http-order'})
            # A second draft from the ordinary battle organizer must not
            # start while this PG is already in a live or unclosed scene.
            duplicate=req('/battle','master',{'name':'HTTP conflicting draft'},status=201)['id']
            conflict='/battle/'+str(duplicate)
            req(conflict,'master',{'action':'add','kind':'trainer','sourceId':98001,'team':'A','requestId':'r03-http-conflict-add'})
            conflict_revision=req(conflict,'master')['battle']['revision']
            # D13: preparing a draft is not a reservation of physical
            # presence. Moving the NPC away prevents actual start.
            rev=req(path,'master')['battle']['revision']
            change({'type':'place','kind':'trainer','ids':[98002],'position':{'locationId':hidden}})
            req(path,'master',{'action':'start','requestId':'r03-http-origin-stale'},status=409)
            assert req(path,'master')['battle']['revision']==rev
            assert not req('/locations/me').get('suspended')
            change({'type':'place','kind':'trainer','ids':[98002],'position':{'locationId':room,'mapId':mid,'x':.35,'y':.5}})
            scene=req('/locations/me')
            waiting=req('/locations/actions',body={'type':'move','requestKey':'r03-http-battle-wait','expectedPositionRevision':scene['current']['positionRevision'],'target':{'mapId':mid,'x':.4,'y':.5}})
            assert waiting['status']=='pending'
            req(path,'master',{'action':'start','requestId':'r03-http-start'})
            req(conflict,'master',{'action':'start','requestId':'r03-http-conflict-active'},status=409)
            assert req(conflict,'master')['battle']['revision']==conflict_revision
            active=req('/locations/me')
            assert active['suspended'] and active['movementMode']=='locked'
            assert any(r['id']==waiting['requestId'] and r['status']=='cancelled' for r in active['requests'])
            # D14 remains true even when the Master hides the player's room.
            change({'type':'visibility','kind':'location','id':room,'viewerId':98001,'visibility':'hidden'})
            obscured=req('/locations/me')
            assert obscured['current'] is None and obscured['movementMode']=='locked' and obscured['suspended']
            change({'type':'visibility','kind':'location','id':room,'viewerId':98001,'visibility':'identified'})
            assert req('/locations/me','co')['movementMode']=='free'
            req('/locations/actions',body={**move,'requestKey':'r03-http-battle-lock','expectedPositionRevision':active['current']['positionRevision']},status=409)
            req(path,'master',{'action':'end','endScene':False,'outcome':'HTTP fixture','requestId':'r03-http-end'})
            assert req('/locations/me')['suspended']
            req(conflict,'master',{'action':'start','requestId':'r03-http-conflict-ended'},status=409)
            assert req(conflict,'master')['battle']['revision']==conflict_revision
            req(path,'master',{'action':'close_scene','requestId':'r03-http-close'})
            end=req('/locations/me')
            assert end['movementMode']=='request' and not end.get('suspended') and end['current']['x']==.3
            # D15: manual capture uses canonical ownership, removes the
            # old map presence, and records ball even without a prior position.
            assert sql("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='trainer_pokemon' AND COLUMN_NAME='pokeball_item_id'")=='1'
            sql("INSERT INTO trainer_pokemon(id,campaign_id,name) VALUES (98003,'master','HTTP wild placed'),(98004,'master','HTTP wild unplaced')")
            change({'type':'place','kind':'pokemon','ids':[98003],'pokemonMode':'stay','position':{'locationId':room,'mapId':mid,'x':.4,'y':.5}})
            wild=next(p for p in live()['positions'] if p['pokemon_id'] is not None and int(p['pokemon_id'])==98003)
            change({'type':'visibility','kind':'position','id':int(wild['id']),'viewerId':98001,'visibility':'identified'})
            assert any(p['publicKey']==wild['public_key'] for p in req('/locations/me')['presences'])
            req('/battle/capture','pg',{'pokemonId':98003,'trainerId':98001},status=403)
            req('/battle/capture','master',{'pokemonId':98003,'trainerId':98001})
            req('/battle/capture','master',{'pokemonId':98004,'trainerId':98001})
            assert not any(p['publicKey']==wild['public_key'] for p in req('/locations/me')['presences'])
            fixture={'room':room,'map':mid,'request':rid}
        room,mid,rid=(fixture[k] for k in ('room','map','request'))
        scene=req('/locations/me')
        assert scene['current']['locationId']==room and scene['current']['x']==.3
        assert any(r['id']==rid and r['status']=='applied' for r in scene['requests'])
        squad={p['pokemonId']:p for p in scene['squad']}
        assert all(squad[pid]['mode']=='ball' and squad[pid]['positionRevision'] is not None for pid in (98003,98004))
        assert sql("SELECT COUNT(*) FROM trainer_pokemon p JOIN location_positions lp ON lp.pokemon_id=p.id AND lp.campaign_id=p.campaign_id WHERE p.campaign_id='master' AND p.id IN (98003,98004) AND p.trainer_id=98001 AND lp.pokemon_mode='ball' AND lp.location_id IS NULL AND lp.map_id IS NULL AND lp.x IS NULL AND lp.y IS NULL")=='2'
        assert pixel(req(scene['map']['imageUrl'][4:]))=='ff0000 101820'
        maps=req('/locations/map-history')
        assert maps['equipped'] and any(m['id']==mid and m['current'] for m in maps['maps'])
        full=req('/locations/map-history/'+str(mid))
        assert set(full)=={'ok','map'} and set(full['map'])=={'id','name','width','height','current','imageUrl'}
        image=full['map']['imageUrl'][4:]
        assert pixel(req(image))=='ff0000 00ff00'
        req(image,'co',status=404)
        assert req('/locations/me')==scene
        if db=='pokelar_cam_restore':
            sql("UPDATE trainer_modules SET equipped_slot=NULL WHERE trainer_id=98001 AND module_id='MAP'")
            assert req('/locations/map-history')=={'ok':True,'equipped':False,'maps':[]}
            req(image,status=404)
            sql("UPDATE trainer_modules SET equipped_slot=1 WHERE trainer_id=98001 AND module_id='MAP'")
            # Same physical file accidentally linked by a foreign domain must fail closed.
            sql("INSERT INTO media_assets(campaign_id,scope_kind,asset_type,original_filename,mime_type,storage_path) SELECT id,'campaign','location_image','alias.png','image/png','locations/r03-http.png' FROM campaign_config WHERE id<>'master' LIMIT 1")
            req(image,status=404)
            sql("DELETE FROM media_assets WHERE original_filename='alias.png' AND storage_path='locations/r03-http.png'")
            assert pixel(req(image))=='ff0000 00ff00'
        # R05 budget HTTP: absent schema is safe; install on the disposable
        # R03 restore only, after the exact restore comparison. No live SQL.
        assert req('/activities/day')['ready'] is False
        assert req('/activities/cf')=={'ok':True,'ready':False}
        req('/admin/activities/cf','pg',status=403)
        assert req('/activities/history')=={'ok':True,'ready':False,'rows':[],'nextBefore':None}
        req('/admin/activities/history','pg',status=403)
        req('/admin/activities/day','pg',status=403)
        if db=='pokelar_r03_restore':
            sp.run([*php,'-r',"require $argv[1].'/bootstrap.php';require $argv[1].'/db_ops.php';require $argv[1].'/campaign_activities.php';$pdo=new PDO('mysql:unix_socket='.$argv[2].';dbname='.$argv[3].';charset=utf8mb4','root','',[PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);pokelar_as_install($pdo,true);",str(root/'public/api'),str(sock),db],env=env,check=True)
            sql("UPDATE campaign_config SET campaign_hour=0 WHERE id='master'")
            day=req('/activities/day')
            assert day['day']==0 and not day['available'] and day['budget']['remainingUT']==8
            master=req('/admin/activities/day','master')
            assert master['day']==0 and any(t['trainerId']==98001 for t in master['trainers'])
            req('/admin/activities/window','pg',{'day':0,'enabled':True,'expectedRevision':'0'},status=403,method='PUT')
            window={'day':0,'enabled':True,'expectedRevision':'0'}
            req('/admin/activities/window','master',window,method='PUT')
            req('/admin/activities/window','master',window,status=409,method='PUT')
            budget={'day':0,'trainerId':98001,'enabled':True,'expectedRevision':'0','totalBudgetUT':6}
            req('/admin/activities/budgets','master',budget,method='PUT')
            assert req('/activities/day')['budget']['remainingUT']==6 and req('/activities/day')['available']
            assert req('/activities/day','co')['trainerId']!=98001
            req('/admin/activities/budgets','master',budget,status=409,method='PUT')
            req('/activities/day',extra={'X-Pokelar-Context-Revision':'999:0:0'},status=409)
            print('R05 budget authenticated HTTP: role, own PG, scope, day zero and CAS PASS',flush=True)
        print('R03 HTTP '+db+': role/scope, real PNG pixels, MAP versus Luoghi, receipt replay and isolation PASS',flush=True)
        return fixture
    finally:stop()

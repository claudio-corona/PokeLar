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
    # In the disposable HTTP copy only, log the exact fail-closed callsite.
    # No request body or campaign data is printed.
    import re
    for php_file in api.rglob('*.php'):
        source=php_file.read_text()
        match=re.search(r'(function\s+pokelar_cam_deny\s*\([^)]*\)\s*(?::\s*\w+)?\s*\{)',source)
        if match:
            source=source[:match.end()]+"\n    $site=debug_backtrace(DEBUG_BACKTRACE_IGNORE_ARGS,1)[0]; error_log('CAM guard at '.basename($site['file']??'').':'.($site['line']??0));"+source[match.end():]
            php_file.write_text(source)
            break
    guard_file=api/'campaign_battle.php'
    source=guard_file.read_text()
    # Report names of newly generated domains only, never their values.
    source=source.replace("if(!$emptyTree($v))pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');",
        "if(!$emptyTree($v)){error_log('CAM unexpected domain: '.$k);pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');}",1)
    for domain in ('combatEffects','closeout'):
        # A guard error records only field names, never the state values.
        pattern=r"(foreach\(\$state\['"+domain+r"'\]\?\?\[\] as \$record\)\s+if\([^\n]+\)\s+)pokelar_cam_deny\(503,'CAM_BATTLE_STATE_NOT_READY'\);"
        source=re.sub(pattern,lambda m:m.group(1)+"{error_log('CAM "+domain+" fields: '.implode(',',array_keys((array)$record)));pokelar_cam_deny(503,'CAM_BATTLE_STATE_NOT_READY');}",source,count=1)
    guard_file.write_text(source)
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

            # RES-01: actual private CAM API (not a synthetic state promotion).
            # Exercise the certified ordinary hit contract as PG and Master,
            # then a complete round and closeout, with another root unchanged.
            sql("""INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,hp_base,will_current,rank_label,stats_json,loyalty,types) VALUES
              (98005,'master',98001,'HTTP attacker',10,10,5,'Standard','{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}',5,'Normale'),
              (98006,'master',NULL,'HTTP hidden defender',10,10,5,'Standard','{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}',5,'Normale'),
              (98008,'master',98001,'HTTP replacement',10,10,5,'Standard','{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}',5,'Normale');
              UPDATE trainers SET rank_label='Standard',hp_current=5,will_current=5 WHERE id=98001;
              INSERT INTO abilities(slug,name_it,name_en) VALUES('pressure','Pressione','Pressure') ON DUPLICATE KEY UPDATE slug=VALUES(slug);
              INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_id,ability_name)
                SELECT 98005,98005,id,name_it FROM abilities WHERE slug='pressure';
              INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_id,ability_name)
                SELECT 98006,98006,id,name_it FROM abilities WHERE slug='pressure';
              INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_id,ability_name)
                SELECT 98008,98008,id,name_it FROM abilities WHERE slug='pressure';
              INSERT INTO moves(slug,name_it,name_en,category,move_type,power,target,accuracy_formula,damage_formula)
                VALUES('tackle','Azione','Tackle','Fisico','Normale','2','Un avversario','Destrezza + Lotta','Forza + 2') ON DUPLICATE KEY UPDATE slug=VALUES(slug);
              INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared)
                SELECT 98005,98005,id,1,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE slug='tackle';""")
            sql("INSERT INTO trainer_pokemon(id,campaign_id,name,hp_current) VALUES(98007,'"+foreign+"','Foreign combat fixture',7)")
            change({'type':'place','kind':'pokemon','ids':[98005],'pokemonMode':'follow','position':{'locationId':room,'mapId':mid,'x':.3,'y':.5}})
            change({'type':'place','kind':'pokemon','ids':[98008],'pokemonMode':'ball','position':{}})
            combat_id=req('/battle','master',{'name':'HTTP Pokemon combat'},status=201)['id']
            combat_path='/battle/'+str(combat_id)
            req(combat_path,'master',{'action':'add','kind':'pokemon','sourceId':98005,'team':'A','visible':True,'requestId':'cam-combat-add-pg'})
            req(combat_path,'master',{'action':'add','kind':'pokemon','sourceId':98006,'team':'B','visible':False,'requestId':'cam-combat-add-npc'})
            req(combat_path,'master',{'action':'add','kind':'trainer','sourceId':98001,'team':'A','requestId':'cam-combat-add-trainer'})
            req(combat_path,'master',{'action':'add','kind':'pokemon','sourceId':98007,'team':'B','requestId':'cam-combat-foreign-add'},status=404)
            roster=req(combat_path,'master')['battle']['state']['participants']
            attacker=next(p['key'] for p in roster if p['pokemonId']==98005)
            defender=next(p['key'] for p in roster if p['pokemonId']==98006)
            assert not any(p['pokemonId']==98008 for p in roster)
            trainer_key=next(p['key'] for p in roster if p['kind']=='trainer')
            req(combat_path,'master',{'action':'participant','key':attacker,'initiative':10,'requestId':'cam-combat-init-pg'})
            req(combat_path,'master',{'action':'participant','key':defender,'initiative':1,'requestId':'cam-combat-init-npc'})
            req(combat_path,'pg',{'action':'select_ability','pokemonId':98005,'abilityId':98005,'requestId':'cam-combat-select-pg'})
            req(combat_path,'master',{'action':'select_ability','pokemonId':98006,'abilityId':98006,'requestId':'cam-combat-select-npc'})
            req(combat_path,'master',{'action':'start','requestId':'cam-combat-start'})
            battle=req('/battle/me')['battle']
            assert battle['id']==combat_id and battle['status']=='active' and battle['state']['activeKey']==attacker
            hidden_card=next(p for p in battle['state']['participants'] if p['key']==defender)
            assert 'pokemon' not in hidden_card and 'pokemonId' not in hidden_card and 'trainerId' not in hidden_card
            req(combat_path,'master',status=404,extra=fh)
            attack={'action':'submit','key':attacker,'kind':'move','moveId':98005,'targets':[defender],'deferAccuracy':True,'requestId':'cam-combat-submit'}
            req(combat_path,'co',attack,status=403)
            # Cancellation before the deferred precision roll is legal, and
            # does not apply HP changes or charge a resolved action.
            cancel_attack={**attack,'requestId':'cam-combat-cancel-submit'}
            req(combat_path,'pg',cancel_attack)
            cancel={'action':'resolve','pendingId':cancel_attack['requestId'],'decision':'cancel','requestId':'cam-combat-cancel'}
            req(combat_path,'pg',cancel,status=403)
            req(combat_path,'master',cancel)
            assert req(combat_path,'master',cancel).get('duplicate')
            assert not req('/battle/me')['battle']['state']['pending']
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=98006")=='10'
            req(combat_path,'pg',attack)
            assert req(combat_path,'pg',attack).get('duplicate')
            req(combat_path,'pg',{'action':'roll_accuracy','pendingId':attack['requestId'],'targetKey':defender,'roll':{'mode':'successes','successes':5},'requestId':'cam-combat-illegal-roll'},status=403)
            req(combat_path,'master',{'action':'roll_accuracy','pendingId':attack['requestId'],'targetKey':defender,'roll':{'mode':'successes','successes':5},'requestId':'cam-combat-accuracy'})
            req(combat_path,'master',{'action':'submit','key':defender,'kind':'noDefense','reactionTo':attack['requestId'],'requestId':'cam-combat-defense'})
            req(combat_path,'master',{'action':'roll_damage','pendingId':attack['requestId'],'targetKey':defender,'roll':{'mode':'successes','successes':1},'requestId':'cam-combat-damage'})
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=98006")=='10'
            resolve={'action':'resolve','pendingId':attack['requestId'],'targetKey':defender,'decision':'confirm','requestId':'cam-combat-resolve'}
            req(combat_path,'pg',resolve,status=403)
            req(combat_path,'master',resolve)
            hp=sql("SELECT hp_current FROM trainer_pokemon WHERE id=98006")
            assert int(hp)<10 and sql("SELECT hp_current FROM trainer_pokemon WHERE id=98007")=='7'
            assert req(combat_path,'master',resolve).get('duplicate')
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=98006")==hp
            assert not req('/battle/me')['battle']['state']['pending']
            req(combat_path,'master',{'action':'advance_turn','requestId':'cam-combat-turn'})
            req(combat_path,'master',{'action':'next','requestId':'cam-combat-round'})
            assert req('/battle/me')['battle']['state']['round']==2
            # Approved lineup uses the same canonical engine as the DB fixture.
            def modes():
                return dict((int(p['pokemon_id']),p['pokemon_mode']) for p in live()['positions'] if p['pokemon_id'] is not None)
            assert modes()[98005]=='follow' and modes()[98008]=='ball'
            switch={'action':'submit','key':trainer_key,'kind':'switch','recallKey':attacker,'deployPokemonId':98008,'requestId':'cam-combat-switch'}
            req(combat_path,'co',switch,status=403)
            req(combat_path,'pg',{**switch,'deployPokemonId':98007,'requestId':'cam-combat-foreign-deploy'},status=409)
            req(combat_path,'pg',switch,status=409)
            select={'action':'select_ability','pokemonId':98008,'abilityId':98008,'requestId':'cam-combat-select-reserve'}
            req(combat_path,'co',select,status=403)
            req(combat_path,'pg',select)
            assert req(combat_path,'pg',select).get('duplicate')
            req(combat_path,'pg',{**switch,'requestId':'cam-combat-switch-cancel'})
            req(combat_path,'master',{'action':'resolve','pendingId':'cam-combat-switch-cancel','decision':'cancel','requestId':'cam-combat-cancel-new-entry'})
            assert modes()[98005]=='follow' and modes()[98008]=='ball'
            assert not any(p['pokemonId']==98008 for p in req(combat_path,'master')['battle']['state']['participants'])
            req(combat_path,'pg',switch)
            assert modes()[98005]=='follow' and modes()[98008]=='ball'
            assert not any(p['pokemonId']==98008 for p in req(combat_path,'master')['battle']['state']['participants'])
            confirm={'action':'resolve','pendingId':switch['requestId'],'decision':'confirm','requestId':'cam-combat-switch-confirm'}
            req(combat_path,'master',confirm)
            assert req(combat_path,'master',confirm).get('duplicate')
            assert modes()[98005]=='ball' and modes()[98008]=='follow'
            roster={p['key']:p for p in req('/battle/me')['battle']['state']['participants']}
            replacement=next(p['key'] for p in roster.values() if p.get('pokemonId')==98008)
            assert not roster[attacker]['active'] and roster[replacement]['active']
            req(combat_path,'master',{'action':'next','requestId':'cam-combat-round-three'})
            recall={'action':'submit','key':trainer_key,'kind':'withdraw','recallKey':replacement,'requestId':'cam-combat-recall'}
            req(combat_path,'pg',recall)
            req(combat_path,'master',{'action':'resolve','pendingId':recall['requestId'],'decision':'confirm','requestId':'cam-combat-recall-confirm'})
            assert modes()[98008]=='ball'
            deploy={'action':'submit','key':trainer_key,'kind':'deploy','pokemonId':98005,'requestId':'cam-combat-deploy'}
            req(combat_path,'pg',deploy)
            req(combat_path,'master',{'action':'resolve','pendingId':deploy['requestId'],'decision':'confirm','requestId':'cam-combat-deploy-confirm'})
            assert modes()[98005]=='follow'
            # Explicit deployment of a different previously unregistered
            # member. Reserve and KO never grant a new participant.
            sql("""INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,hp_base,will_current,rank_label,stats_json,loyalty,types,is_reserve)
                VALUES(98010,'master',98001,'HTTP new deployment',10,10,5,'Standard','{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}',5,'Normale',1);
                INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_id,ability_name)
                SELECT 98010,98010,id,name_it FROM abilities WHERE slug='pressure';""")
            pick={'action':'select_ability','pokemonId':98010,'abilityId':98010,'requestId':'cam-combat-select-new-deploy'}
            req(combat_path,'pg',pick,status=409)
            sql("UPDATE trainer_pokemon SET is_reserve=0 WHERE id=98010")
            change({'type':'place','kind':'pokemon','ids':[98010],'pokemonMode':'ball','position':{}})
            req(combat_path,'master',{'action':'next','requestId':'cam-combat-new-deploy-round'})
            req(combat_path,'pg',pick)
            new_deploy={**deploy,'pokemonId':98010,'requestId':'cam-combat-deploy-new-member'}
            req(combat_path,'pg',new_deploy)
            assert modes()[98010]=='ball'
            assert not any(p['pokemonId']==98010 for p in req(combat_path,'master')['battle']['state']['participants'])
            new_confirm={'action':'resolve','pendingId':new_deploy['requestId'],'decision':'confirm','requestId':'cam-combat-confirm-new-member'}
            req(combat_path,'pg',new_confirm,status=403)
            # Simulate a changed sheet between request and approval.
            sql("UPDATE trainer_pokemon SET hp_current=0 WHERE id=98010")
            before=req(combat_path,'master')['battle']['revision']
            req(combat_path,'master',new_confirm,status=409)
            assert modes()[98010]=='ball' and req(combat_path,'master')['battle']['revision']==before
            sql("UPDATE trainer_pokemon SET hp_current=10 WHERE id=98010")
            req(combat_path,'master',new_confirm)
            assert req(combat_path,'master',new_confirm).get('duplicate')
            assert modes()[98010]=='follow'
            entries=[p for p in req(combat_path,'master')['battle']['state']['participants'] if p['pokemonId']==98010]
            assert len(entries)==1 and entries[0]['active']
            req(combat_path,'master',{'action':'next','requestId':'cam-combat-new-recall-round'})
            recall_new={**recall,'recallKey':entries[0]['key'],'requestId':'cam-combat-recall-new-member'}
            req(combat_path,'pg',recall_new)
            req(combat_path,'master',{'action':'resolve','pendingId':recall_new['requestId'],'decision':'confirm','requestId':'cam-combat-confirm-new-recall'})
            assert modes()[98010]=='ball' and modes()[98005]=='follow'
            print('PASS CAM HTTP outside-roster switch, deploy, cancel, KO rollback, recall and location presence',flush=True)
            # Self-target stat support using the canonical explicit profile,
            # without a damage roll or an opponent's defense.
            profile=json.dumps({'version':1,'groups':[{'id':'g1','recipient':'user','chanceDice':0,'rollScope':'per_action','effects':[{'kind':'stat','stat':'str','amount':2}]}]},separators=(',',':'))
            sql(f"""INSERT INTO moves(slug,name_it,name_en,category,move_type,power,target,accuracy_formula,damage_formula,effects_json)
                VALUES('swords-dance','Danzaspada','Swords Dance','Supporto','Normale','0','Chi la usa','Destrezza + Lotta','','{profile}')
                ON DUPLICATE KEY UPDATE effects_json=VALUES(effects_json);
                INSERT INTO trainer_pokemon_moves(id,trainer_pokemon_id,move_id,slot_order,move_name,category,move_type,damage_formula,accuracy_formula,is_learned,is_prepared)
                SELECT 98011,98005,id,2,name_it,category,move_type,damage_formula,accuracy_formula,1,1 FROM moves WHERE slug='swords-dance';""")
            req(combat_path,'master',{'action':'next','requestId':'cam-combat-support-round'})
            support={'action':'submit','kind':'move','key':attacker,'moveId':98011,'targets':[attacker],'roll':{'mode':'successes','successes':2},'requestId':'cam-combat-support-submit'}
            req(combat_path,'pg',{**support,'targets':[defender],'requestId':'cam-combat-support-wrong-target'},status=409)
            req(combat_path,'pg',support)
            req(combat_path,'master',{'action':'roll_damage','pendingId':support['requestId'],'targetKey':attacker,'roll':{'mode':'successes','successes':1},'requestId':'cam-combat-support-no-damage'},status=409)
            req(combat_path,'pg',{'action':'submit','kind':'evade','key':attacker,'reactionTo':support['requestId'],'roll':{'mode':'successes','successes':2},'requestId':'cam-combat-support-no-defense'},status=409)
            support_done={'action':'resolve','pendingId':support['requestId'],'targetKey':attacker,'decision':'confirm','requestId':'cam-combat-support-confirm'}
            hp_before=sql("SELECT hp_current FROM trainer_pokemon WHERE id=98005")
            req(combat_path,'master',support_done)
            assert req(combat_path,'master',support_done).get('duplicate')
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=98005")==hp_before
            assert not req('/battle/me')['battle']['state']['pending']
            saved=json.loads(sql(f"SELECT state_json FROM battle_encounters WHERE id={combat_id}"))
            assert saved['statEffects'][attacker]['str']!=0,saved['statEffects']
            print('PASS CAM HTTP self support, stat profile, no damage or defense, replay',flush=True)
            req(combat_path,'master',{'action':'pause','requestId':'cam-combat-pause'})
            req(combat_path,'master',{'action':'resume','requestId':'cam-combat-resume'})
            req(combat_path,'master',{'action':'end','endScene':False,'requestId':'cam-combat-end'})
            req(combat_path,'master',{'action':'close_scene','requestId':'cam-combat-close'})
            assert req(combat_path,'master')['battle']['status']=='ended'
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=98007")=='7'
            # RES-01: trainer escape, failure/cancellation, Master confirmation,
            # simultaneous recall of two deployed Pokemon and idempotent physical exit.
            change({'type':'place','kind':'pokemon','ids':[98008],'pokemonMode':'follow','position':{'locationId':room,'mapId':mid,'x':.3,'y':.5}})
            flee_id=req('/battle','master',{'name':'HTTP collective escape'},status=201)['id']
            fp='/battle/'+str(flee_id)
            for pid,team in ((98005,'A'),(98008,'A'),(98006,'B')):
                req(fp,'master',{'action':'add','kind':'pokemon','sourceId':pid,'team':team,'requestId':'cam-flee-add-'+str(pid)})
                req(fp,'pg' if team=='A' else 'master',{'action':'select_ability','pokemonId':pid,'abilityId':pid,'requestId':'cam-flee-ability-'+str(pid)})
            req(fp,'master',{'action':'add','kind':'trainer','sourceId':98001,'team':'A','requestId':'cam-flee-add-trainer'})
            fr=req(fp,'master')['battle']['state']['participants']
            ft=next(p['key'] for p in fr if p['kind']=='trainer')
            fe=next(p['key'] for p in fr if p['pokemonId']==98006)
            for p in fr:
                if p['pokemonId'] is not None:
                    req(fp,'master',{'action':'participant','key':p['key'],'initiative':10 if p['pokemonId']==98005 else 1,'requestId':'cam-flee-init-'+str(p['pokemonId'])})
            req(fp,'master',{'action':'start','requestId':'cam-flee-start'})
            attempt={'action':'submit','key':ft,'kind':'flee','targets':[],'roll':{'mode':'successes','successes':1},'requestId':'cam-flee-cancel-attempt'}
            req(fp,'co',attempt,status=403)
            req(fp,'pg',attempt)
            req(fp,'master',{'action':'resolve','pendingId':attempt['requestId'],'decision':'cancel','requestId':'cam-flee-cancel-result'})
            assert modes()[98005]=='follow' and modes()[98008]=='follow'
            failed={**attempt,'roll':{'mode':'successes','successes':0},'requestId':'cam-flee-fail-attempt'}
            req(fp,'pg',failed)
            req(fp,'master',{'action':'resolve','pendingId':failed['requestId'],'decision':'confirm','requestId':'cam-flee-fail-result'})
            assert modes()[98005]=='follow' and modes()[98008]=='follow'
            req(fp,'master',{'action':'next','requestId':'cam-flee-new-round'})
            succeed={**attempt,'requestId':'cam-flee-success-attempt'}
            req(fp,'pg',succeed)
            assert modes()[98005]=='follow' and modes()[98008]=='follow'
            done={'action':'resolve','pendingId':succeed['requestId'],'decision':'confirm','opposition':{fe:'pass'},'requestId':'cam-flee-success-result'}
            req(fp,'pg',done,status=403)
            req(fp,'master',done)
            assert modes()[98005]=='ball' and modes()[98008]=='ball'
            assert req(fp,'master')['battle']['status']=='ended'
            ended_revision=req(fp,'master')['battle']['revision']
            assert req(fp,'master',done).get('duplicate')
            req(fp,'master',{**done,'decision':'fail'},status=409)
            req(fp,'master',{**done,'requestId':'cam-flee-after-end'},status=503)
            req(fp,'pg',done,status=403)
            assert req(fp,'master')['battle']['revision']==ended_revision
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=98007")=='7'
            print('PASS CAM HTTP collective escape and location recall',flush=True)
            # Ordinary battle capture: same canonical resolver, no synthetic
            # pending JSON. A placed wild must not move until Master confirms.
            sql("""SET NAMES utf8mb4;
              INSERT INTO pokemon_species(id,dex_number,name) VALUES(98009,'R03-CATCH','HTTP catch species');
              INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,species_id,name,hp_current,hp_base,will_current,rank_label,stats_json,loyalty,types)
                VALUES(98009,'master',NULL,98009,'HTTP capture wild',10,10,5,'Starter','{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}',5,'Normale');
              INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_id,ability_name)
                SELECT 98009,98009,id,name_it FROM abilities WHERE slug='pressure';
              INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace)
                VALUES(98009,'r03-http-ball','Poké Ball','Pokeballs',1,'master','campaign','C:master');
              INSERT INTO trainer_inventory(id,trainer_id,item_id,item_name,category,quantity,section,slot_index)
                VALUES(98009,98001,98009,'Poké Ball','Pokeballs',3,'TASCA',9876);
              UPDATE trainers SET dexterity=4,strength=4,hp_current=5 WHERE id=98001;""")
            assert sql("SELECT HEX(item_name) FROM trainer_inventory WHERE id=98009")=='506F6BC3A92042616C6C'
            assert sql("SELECT HEX(name) FROM items WHERE id=98009")=='506F6BC3A92042616C6C'
            change({'type':'place','kind':'pokemon','ids':[98005],'pokemonMode':'follow','position':{'locationId':room,'mapId':mid,'x':.3,'y':.5}})
            change({'type':'place','kind':'pokemon','ids':[98009],'pokemonMode':'stay','position':{'locationId':room,'mapId':mid,'x':.4,'y':.5}})
            cp='/battle/'+str(req('/battle','master',{'name':'HTTP capture'},status=201)['id'])
            for pid,team in ((98005,'A'),(98009,'B')):
                req(cp,'master',{'action':'add','kind':'pokemon','sourceId':pid,'team':team,'requestId':'cam-capture-add-'+str(pid)})
                req(cp,'pg' if team=='A' else 'master',{'action':'select_ability','pokemonId':pid,'abilityId':pid,'requestId':'cam-capture-ability-'+str(pid)})
            req(cp,'master',{'action':'add','kind':'trainer','sourceId':98001,'team':'A','requestId':'cam-capture-trainer'})
            cr=req(cp,'master')['battle']['state']['participants']
            ct=next(p['key'] for p in cr if p['kind']=='trainer')
            cw=next(p['key'] for p in cr if p['pokemonId']==98009)
            req(cp,'master',{'action':'start','requestId':'cam-capture-start'})
            def stock():return sql("SELECT quantity FROM trainer_inventory WHERE id=98009")
            toss={'action':'submit','kind':'capture','key':ct,'targets':[cw],'inventoryId':98009,'quantity':1,'roll':{'mode':'successes','successes':1},'requestId':'cam-capture-cancel-submit'}
            req(cp,'co',toss,status=403)
            req(cp,'pg',toss)
            assert stock()=='3' and modes()[98009]=='stay'
            req(cp,'master',{'action':'resolve','pendingId':toss['requestId'],'decision':'cancel','requestId':'cam-capture-cancel-result'})
            assert stock()=='3' and modes()[98009]=='stay'
            missed={**toss,'roll':{'mode':'successes','successes':0},'requestId':'cam-capture-missed-submit'}
            req(cp,'pg',missed)
            req(cp,'master',{'action':'resolve','pendingId':missed['requestId'],'decision':'confirm','requestId':'cam-capture-missed-result'})
            assert stock()=='3' and modes()[98009]=='stay'
            req(cp,'master',{'action':'next','requestId':'cam-capture-next-round'})
            # Failed seal with recoverable ball, no ownership or position change.
            failed_seal={**toss,'roll':{'mode':'successes','successes':3},'requestId':'cam-capture-seal-submit'}
            req(cp,'pg',failed_seal)
            preview=req(cp,'master')['battle']['state']['pending'][failed_seal['requestId']]['capture']
            assert preview['difficulty']==3 and preview['bonus']==0 and preview['pool']==4,preview
            seal_done={'action':'resolve','pendingId':failed_seal['requestId'],'decision':'confirm','captureRoll':{'mode':'successes','successes':2},'requestId':'cam-capture-seal-failed'}
            req(cp,'master',seal_done)
            assert stock()=='2' and modes()[98009]=='stay'
            assert sql("SELECT COUNT(*) FROM trainer_pokemon WHERE id=98009 AND trainer_id IS NULL")=='1'
            assert req(cp,'master',seal_done).get('duplicate') and stock()=='2'
            req(cp,'master',{'action':'next','requestId':'cam-capture-after-seal'})
            hit={**toss,'roll':{'mode':'successes','successes':3},'requestId':'cam-capture-hit-submit'}
            req(cp,'pg',hit)
            assert req(cp,'master')['battle']['state']['pending'][hit['requestId']]['capture']['pool']==4
            done={'action':'resolve','pendingId':hit['requestId'],'decision':'confirm','reserve':True,'captureRoll':{'mode':'successes','successes':4},'requestId':'cam-capture-hit-result'}
            req(cp,'pg',done,status=403)
            rev_before=req(cp,'master')['battle']['revision']
            req(cp,'master',{**done,'captureRoll':{'mode':'successes','successes':5}},status=409)
            assert stock()=='2' and modes()[98009]=='stay' and req(cp,'master')['battle']['revision']==rev_before
            req(cp,'master',done)
            assert stock()=='1' and modes()[98009]=='ball'
            assert sql("SELECT COUNT(*) FROM trainer_pokemon WHERE id=98009 AND trainer_id=98001 AND pokeball_item_id=98009 AND is_reserve=1")=='1'
            assert sql("SELECT COUNT(*) FROM trainer_pokedex WHERE trainer_id=98001 AND species_id=98009 AND caught=1")=='1'
            assert req(cp,'master',done).get('duplicate') and stock()=='1'
            req(cp,'master',{'action':'end','endScene':False,'requestId':'cam-capture-end'})
            assert stock()=='1'
            close={'action':'close_scene','requestId':'cam-capture-close'}
            req(cp,'master',close)
            assert stock()=='2' and modes()[98009]=='ball'
            assert req(cp,'master',close).get('duplicate') and stock()=='2'
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=98007")=='7'
            print('PASS CAM HTTP ordinary capture, inventory, Pokedex and location exit',flush=True)
            # All seven existing capture profiles: no bespoke dice engine.
            # The fixture uses scoped synthetic catalog rows, not live seeds.
            base_dice={'kind':'sealDice','amount':4}
            profiles=[
                ('Master Ball',[{'kind':'guaranteedSeal'}],0,{}),
                ('Antica Poké Ball',[{'kind':'sealDice','amount':3}],3,{}),
                ('Rapida Ball',[{'kind':'sealDiceFromTargetStat','stat':'dex','maxDice':9}],4,{}),
                ('Peso Ball',[base_dice,{'kind':'sealDiceByWeight','unit':'kg','per':25,'amount':1,'maxBonus':5}],6,{'captureWeightKg':50}),
                ('Scuro Ball',[base_dice,{'kind':'sealDiceIfContext','context':'cave','amount':4},{'kind':'sealDiceIfContext','context':'night','amount':5}],13,{'captureCave':True,'captureNight':True}),
                ('Velox Ball',[{'kind':'sealDiceByRound','firstRound':9,'step':-2}],7,{}),
                ('Chic Ball',[base_dice,{'kind':'captureHappiness','amount':1}],4,{})
            ]
            for index,(name,effects,pool,context) in enumerate(profiles):
                # Each ball is an independent test scene, not an endurance
                # challenge: restore vitals lost at preceding scene closeout.
                sql("UPDATE trainers SET hp_current=5,will_current=5 WHERE id=98001; UPDATE trainer_pokemon SET hp_current=10,will_current=5 WHERE id=98005;")
                pid=98100+index
                profile=json.dumps({'version':1,'trigger':'capture','effects':effects},separators=(',',':'))
                sql(f"""SET NAMES utf8mb4;
                  INSERT INTO trainer_pokemon(id,campaign_id,trainer_id,name,hp_current,hp_base,will_current,rank_label,stats_json,loyalty,types)
                    VALUES({pid},'master',NULL,'HTTP special wild {index}',10,10,5,'Starter','{{"str":4,"dex":4,"vit":4,"spe":4,"ins":4}}',5,'Normale');
                  INSERT INTO trainer_pokemon_abilities(id,trainer_pokemon_id,ability_id,ability_name)
                    SELECT {pid},{pid},id,name_it FROM abilities WHERE slug='pressure';
                  INSERT INTO items(id,slug,name,category,is_custom,campaign_id,scope_kind,scope_namespace,effect_definitions_json)
                    VALUES({pid},'r03-special-ball-{index}','{name}','Pokeballs',1,'master','campaign','C:master','{profile}');
                  INSERT INTO trainer_inventory(id,trainer_id,item_id,item_name,category,quantity,section,slot_index)
                    VALUES({pid},98001,{pid},'{name}','Pokeballs',2,'TASCA',{9877+index});""")
                change({'type':'place','kind':'pokemon','ids':[pid],'pokemonMode':'stay','position':{'locationId':room,'mapId':mid,'x':.4,'y':.5}})
                path='/battle/'+str(req('/battle','master',{'name':'HTTP '+name},status=201)['id'])
                token='cam-special-'+str(index)+'-'
                for member,team in ((98005,'A'),(pid,'B')):
                    req(path,'master',{'action':'add','kind':'pokemon','sourceId':member,'team':team,'requestId':token+'add-'+str(member)})
                    req(path,'pg' if team=='A' else 'master',{'action':'select_ability','pokemonId':member,'abilityId':member,'requestId':token+'ability-'+str(member)})
                req(path,'master',{'action':'add','kind':'trainer','sourceId':98001,'team':'A','requestId':token+'trainer'})
                roster=req(path,'master')['battle']['state']['participants']
                actor=next(p['key'] for p in roster if p['kind']=='trainer')
                victim=next(p['key'] for p in roster if p['pokemonId']==pid)
                req(path,'master',{'action':'start','requestId':token+'start'})
                if name=='Velox Ball':req(path,'master',{'action':'next','requestId':token+'round-two'})
                def special_stock():return sql(f"SELECT quantity FROM trainer_inventory WHERE id={pid}")
                submit={'action':'submit','kind':'capture','key':actor,'targets':[victim],'inventoryId':pid,'quantity':1,'roll':{'mode':'successes','successes':3},'requestId':token+'throw'}
                req(path,'pg',submit)
                preview=req(path,'master')['battle']['state']['pending'][submit['requestId']]['capture']
                assert preview['itemProfile']['effects']==effects and not preview['catalogChanged'],preview
                assert 'capture' not in req('/battle/me')['battle']['state']['pending'][submit['requestId']]
                confirm={'action':'resolve','pendingId':submit['requestId'],'decision':'confirm','reserve':True,'requestId':token+'capture',**context}
                if name=='Peso Ball':
                    req(path,'master',{**confirm,'captureWeightKg':-1},status=400)
                    assert special_stock()=='2' and modes()[pid]=='stay'
                if name=='Antica Poké Ball':
                    failed={**confirm,'captureRoll':{'mode':'successes','successes':2},'requestId':token+'failed-seal'}
                    req(path,'master',failed)
                    assert special_stock()=='1' and modes()[pid]=='stay'
                    req(path,'master',{'action':'next','requestId':token+'after-fail'})
                    submit={**submit,'requestId':token+'throw-again'}
                    req(path,'pg',submit)
                    confirm['pendingId']=submit['requestId']
                before=special_stock()
                if pool:
                    req(path,'master',{**confirm,'captureRoll':{'mode':'successes','successes':pool+1}},status=409)
                    assert special_stock()==before and modes()[pid]=='stay'
                    confirm['captureRoll']={'mode':'successes','successes':pool}
                req(path,'master',confirm)
                assert int(special_stock())==int(before)-1 and modes()[pid]=='ball'
                assert sql(f"SELECT COUNT(*) FROM trainer_pokemon WHERE id={pid} AND trainer_id=98001 AND pokeball_item_id={pid} AND is_reserve=1")=='1'
                assert req(path,'master',confirm).get('duplicate')
                if name=='Chic Ball':assert sql(f"SELECT happiness FROM trainer_pokemon WHERE id={pid}")=='3'
                req(path,'master',{'action':'end','requestId':token+'end'})
                assert special_stock()=='1'
            print('PASS CAM HTTP seven canonical special ball profiles and recovery',flush=True)
            print('PASS CAM HTTP Pokemon lifecycle, PG action, Master rolls and resolution, duplicate and foreign-root guards',flush=True)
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
        print('R03 HTTP '+db+': role/scope, real PNG pixels, MAP versus Luoghi, receipt replay and isolation PASS',flush=True)
        return fixture
    finally:stop()

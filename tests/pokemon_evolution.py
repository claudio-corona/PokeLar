"""Authenticated evolution workflow on socket-only MariaDB."""
import contextlib
import json
from pathlib import Path
import socket
import subprocess as sp
import tempfile
import time
import urllib.error
import urllib.request
import uuid

from move_items_v5 import PHP, run


def verify(sql, quote, sock, env, _):
    def insert(table, **fields):
        sql(f"INSERT INTO {table} ({','.join(fields)}) VALUES ({','.join(quote(field) for field in fields.values())})")

    def snapshot(query):
        return json.loads(sql(query))

    def species(id, dex, name, evolution, *, form=None, abilities=('Pressure',), base=None, caps=None, **data):
        insert('pokemon_species', id=id, dex_number=f'#{dex:03d}', name=name,
               catalog_form_key=name.lower() if form else '', form_name=form, catalog_name=name,
               base_hp=data.pop('hp', 5), types_json=json.dumps(data.pop('types', ['Normale'])),
               base_stats_json=json.dumps(base or dict(str=2, dex=2, vit=2, spe=2, ins=2)),
               attr_limits_json=json.dumps(caps or dict(str=7, dex=7, vit=7, spe=7, ins=7)),
               abilities_json=json.dumps(abilities), evolution_json=json.dumps(evolution), **data)

    species(601, 701, 'Example', {'description': """To: Growth, Speed: Fast
To: Stoneward (Alolan Form), Stone: Fire Stone, Region: Alola
To: Growth, Speed: Slow, Gender: Female
To: Tradeform, Special: Trade while holding a Metal Coat
To: Learningform, Move: Fixture Move, Stat: Happiness, Value: 4
To: Growth (Mega Form), Item: Fire Stone
To: Temporary, Speed: Fast
To: Rival, Stat: Strength, Value: -1
To: Unverified, Speed: Unknown"""}, abilities=('Pressure', 'Fixture Old'))
    species(602, 702, 'Growth', {'description': 'From: Example, Speed: Fast'},
            hp=7, types=['Erba'], base=dict(str=3,dex=2,vit=3,spe=2,ins=1),
            caps=dict(str=4,dex=5,vit=5,spe=6,ins=4), abilities=('Pressure','Fixture New'),
            learnset_json=json.dumps([dict(rank='Starter', moves=['Fixture New Move'])]))
    species(603, 703, 'Stoneward-Alolan', {'from': [dict(speciesId=601, conditions=dict(stone='Fire Stone'))]},
            form='Alolan Stoneward', types=['Fuoco','Folletto'])
    species(604, 704, 'Tradeform', {})
    species(605, 705, 'Learningform', {})
    species(606, 702, 'Growth-Mega', {'temporary': True}, form='Mega Growth')
    species(607, 707, 'Temporary', {'temporary': True})
    species(608, 708, 'Rival', {})
    species(609, 709, 'Unverified', {})
    species(610, 710, 'Structured', {'to': [dict(speciesId=611, conditions=dict(item='Metal Coat', itemMode='held', consumeItem=True))]})
    species(611, 711, 'Structured evolved', {})
    for id, slug, name in [(901,'pressure','Pressure'),(902,'fixture-old','Fixture Old'),(903,'fixture-new','Fixture New')]:
        insert('abilities', id=id, slug=slug, name_en=name, name_it=name)
    for id, slug, name in [(1001,'fixture-move','Fixture Move'),(1002,'fixture-new-move','Fixture New Move')]:
        insert('moves',id=id,slug=slug,name_en=name,name_it=name)
    for id,name in [(1,'Allenatore'),(2,'Altro')]:
        insert('trainers',id=id,trnr_code=f'EV{id}',name=name,trainer_type='PG',rank_label='Expert')
    for actor,role,trainer in [('player','trainer',1),('other','trainer',2),('master','master',None)]:
        insert('app_users',email=f'{actor}@example.test',role=role,status='active',trainer_id=trainer)
    prior_progression = dict(pending=dict(attributes=2,social=1,skills=3),allocated={'attributes': {'str': 2}},
                             freeMoveRank=2, training={'gameDay':8}, experience=31)
    for id in (11,12,13,14,15,16):
        insert('trainer_pokemon', id=id,trainer_id=1,species_id=610 if id==16 else 601,name='Nome scelto',nickname='Soprannome',
               species_name='Structured' if id==16 else 'Example', rank_label='Standard',level_label='Esperienza esistente',
               gender='Femmina',hp_current=0 if id==12 else 3,hp_base=5,hp_max=7,will_current=5,
               happiness=3,loyalty=4,hunger_percent=47,happiness_percent=52,training_points=60,status_condition='Sonno',
               stats_json=json.dumps(dict(str=4,dex=2,vit=2,spe=2,ins=2)),skills_json=json.dumps({'evasion':2}),
               social_stats_json=json.dumps({'beauty':5}),progression_json=json.dumps(prior_progression),notes='Storico e note')
    insert('trainer_pokemon_moves', id=32,trainer_pokemon_id=11,move_id=1001,move_name='Fixture Move',
           is_learned=1,is_prepared=1,learning_source='tutor')
    insert('trainer_pokemon_moves', id=33,trainer_pokemon_id=11,move_id=1002,move_name='Fixture New Move',
           is_learned=0,is_prepared=0,learning_source='learnset')
    insert('trainer_pokemon_abilities', id=33,trainer_pokemon_id=11,ability_id=901,ability_name='Pressure',
           description='Descrizione conservata',is_active=0)
    insert('trainer_pokemon_abilities', id=34,trainer_pokemon_id=11,ability_id=902,ability_name='Fixture Old',is_active=1)
    insert('pokemon_training_history', pokemon_id=11,request_id='original-history-11',
           actor_email='master@example.test',action='award',points_delta=9,points_after=60)
    for id,name,slug in [(811,'Pietrafocaia','pietrafocaia'),(812,'Metalcoperta','metalcoperta'),(813,'Esempio','esempio'),(814,'Pietrastante','pietrastante')]:
        insert('items',id=id,name=name,slug=slug,category='Evoluzione',effect='Monouso.' if id==811 else None,is_consumable=int(id==811))
    for id,item,owner,qty in [(911,811,1,1),(912,812,1,1),(913,813,1,2),(914,811,2,1),(915,812,1,2),(916,814,1,1)]:
        names={811:'Pietrafocaia',812:'Metalcoperta',813:'Esempio',814:'Pietrastante'}
        insert('trainer_inventory',id=id,item_id=item,trainer_id=owner,quantity=qty,item_name=names[item],slot_index=id)
    sql("UPDATE trainer_pokemon SET held_inventory_id=912,held_item_id=812,held_item_name='Metalcoperta' WHERE id=13")
    sql("UPDATE trainer_pokemon SET held_inventory_id=913,held_item_id=813,held_item_name='Esempio' WHERE id=11")
    sql("UPDATE trainer_pokemon SET held_inventory_id=915,held_item_id=812,held_item_name='Metalcoperta' WHERE id=16")
    assert sql("SELECT @@skip_networking")=="1"

    api = sock.parent/'web/public/api'
    php = [PHP,'-d','pdo_mysql.default_socket='+str(sock)]
    tokens = {actor:sp.check_output([*php,'-r',
              "require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['email'=>$argv[2]]);",
              str(api/'bootstrap.php'),actor+'@example.test'],env=env,text=True) for actor in ('player','master','other')}
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0))
        port=listener.getsockname()[1]
    with (sock.parent/'evolution-http.log').open('w+') as log:
        server=sp.Popen([*php,'-S',f'127.0.0.1:{port}',str(api/'index.php')],env=env,stdout=log,stderr=log)
        try:
            opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))

            def req(id, body=None, actor='player', status=200):
                path=f'/progression/pokemon/{id}' if id else '/health'
                headers={'Authorization':'Bearer '+tokens[actor],'Content-Type':'application/json'}
                data=None if body is None else json.dumps({'requestId':uuid.uuid4().hex,**body}).encode()
                request=urllib.request.Request(f'http://127.0.0.1:{port}/api'+path,data,headers)
                try:
                    response=opener.open(request,timeout=10)
                except urllib.error.HTTPError as error:
                    response=error
                with response:
                    output=json.load(response)
                    assert response.status==status,(status,response.status,output)
                    return output

            for _ in range(100):
                try:
                    req(None)
                    break
                except urllib.error.URLError:
                    time.sleep(.05)
            else:
                raise RuntimeError('API PHP non disponibile')

            def data(id, actor='player'):
                return req(id, actor=actor)['progression']

            def candidate(id, target, cost=None):
                return next(option for option in data(id)['evolutions'] if option['id']==target and (cost is None or option['cost']==cost))

            def choose(option, action, **more):
                return dict(action=action,branch=option['branch'],previewToken=option['previewToken'],**more)

            req(11,actor='other',status=403)
            choices=data(11)['evolutions']
            assert {option['id'] for option in choices}=={602,603,604,605,608,609}
            assert len({option['branch'] for option in choices if option['id']==602})==2
            assert candidate(11,609)['reason']
            assert candidate(11,608)['requiresMaster']
            assert 'Felicità' in candidate(11,605)['reason']
            sql("UPDATE trainer_pokemon SET happiness=4 WHERE id=11")
            assert candidate(11,605)['reason'] is None
            sql("UPDATE trainer_pokemon SET happiness=3 WHERE id=11")
            growth=candidate(11,602,10)
            preview=growth['preview']
            assert preview['attributes']['str']==dict(before=4,after=5,beforeLimit=7,afterLimit=4)
            assert preview['vitals']['hp']==dict(before=3,beforeMax=7,after=3,afterMax=10)
            assert preview['vitals']['will']['after']==4
            assert preview['abilities']==dict(retained=['Pressure'],added=['Fixture New'],removed=['Fixture Old'])
            assert preview['knownMoves']==['Fixture Move'] and preview['newLearnset']==['Fixture New Move']
            assert '_record' not in growth and '_abilities' not in growth
            request_body=choose(growth,'prepare_evolution',requestId='evolution-request-original')
            req(11,request_body)
            assert req(11,request_body)['alreadySaved']
            assert data(11)['points']==60 and candidate(11,602,10)['ready']
            req(11,choose(candidate(11,602,50),'evolve'),actor='master',status=409)
            req(11,choose(candidate(11,602,10),'evolve'),status=403)
            approval=choose(candidate(11,602,10),'evolve',requestId='evolution-approval-original')
            sql("UPDATE trainer_pokemon SET hp_current=2 WHERE id=11")
            req(11,approval,actor='master',status=409)
            approval=choose(candidate(11,602,10),'evolve',requestId='evolution-approval-original')
            assert req(11,approval,actor='master')['delta']==-10
            assert req(11,approval,actor='master')['alreadySaved']
            assert snapshot("""SELECT JSON_ARRAY(species_id,name,nickname,rank_label,level_label,happiness,loyalty,hunger_percent,
                happiness_percent,hp_current,hp_max,will_current,held_inventory_id,status_condition,training_points,notes)
                FROM trainer_pokemon WHERE id=11""")==[602,'Nome scelto','Soprannome','Standard','Esperienza esistente','3','4',47,52,2,10,4,913,'Sonno',50,'Storico e note']
            state=snapshot("SELECT progression_json FROM trainer_pokemon WHERE id=11")
            assert {key:state[key] for key in prior_progression}==prior_progression
            assert snapshot("SELECT JSON_ARRAYAGG(JSON_ARRAY(id,is_learned,is_prepared,learning_source) ORDER BY id) FROM trainer_pokemon_moves WHERE trainer_pokemon_id=11")==[
                [32,1,1,'tutor'],[33,0,0,'learnset']]
            assert snapshot("SELECT JSON_ARRAYAGG(JSON_ARRAY(ability_name,is_active) ORDER BY id) FROM trainer_pokemon_abilities WHERE trainer_pokemon_id=11")==[
                ['Pressure',0],['Fixture New',1]]
            assert sql("SELECT COUNT(*) FROM pokemon_training_history WHERE pokemon_id=11")=="3"

            stone=candidate(12,603)
            assert stone['items']==[dict(id=911,name='Pietrafocaia',consume=True)] and stone['requiresMaster']
            req(12,choose(stone,'prepare_evolution'))
            req(12,choose(candidate(12,603),'evolve',inventoryId=911),actor='master',status=409)
            req(12,choose(candidate(12,603),'evolve',inventoryId=914,conditionsConfirmed=True),actor='master',status=409)
            assert sql("SELECT quantity FROM trainer_inventory WHERE id=911")=="1"
            used=choose(candidate(12,603),'evolve',inventoryId=911,conditionsConfirmed=True,requestId='evolution-stone-approval')
            req(12,used,actor='master')
            assert req(12,used,actor='master')['alreadySaved']
            assert sql("SELECT quantity FROM trainer_inventory WHERE id=911")=="0"
            assert sql("SELECT quantity FROM trainer_inventory WHERE id=914")=="1"
            assert sql("SELECT hp_current FROM trainer_pokemon WHERE id=12")=="0"

            held=candidate(13,604)
            assert held['itemMode']=='held' and not held['consumeItem'] and held['requiresMaster']
            req(13,choose(held,'prepare_evolution'))
            req(13,choose(candidate(13,604),'evolve',inventoryId=912,conditionsConfirmed=True),actor='master')
            assert sql("SELECT held_inventory_id FROM trainer_pokemon WHERE id=13")=="912"
            assert sql("SELECT quantity FROM trainer_inventory WHERE id=912")=="1"
            fixed=candidate(16,611)
            assert fixed['itemMode']=='held' and fixed['consumeItem'] and not fixed['requiresMaster']
            req(16,choose(fixed,'prepare_evolution'))
            req(16,choose(candidate(16,611),'evolve',inventoryId=915),actor='master')
            assert sql("SELECT quantity FROM trainer_inventory WHERE id=915")=="1"
            assert sql("SELECT COALESCE(held_inventory_id,0) FROM trainer_pokemon WHERE id=16")=="0"

            req(14,choose(candidate(14,602,10),'prepare_evolution'))
            req(14,dict(action='cancel_evolution'),actor='master')
            assert data(14)['points']==60 and data(14)['readyEvolution'] is None
            sql("UPDATE trainer_pokemon SET progression_json=JSON_SET(progression_json,'$.readyEvolution',602),training_points=50 WHERE id=15")
            insert('pokemon_training_history',pokemon_id=15,request_id='old-ready-evolution',actor_email='player@example.test',
                   action='prepare_evolution',points_delta=-10,points_after=50,details_json=json.dumps(dict(speciesId=602)))
            assert req(15,dict(action='cancel_evolution'))['delta']==10 and data(15)['points']==60
            sql("UPDATE trainer_pokemon SET held_inventory_id=916,held_item_id=814 WHERE id=14")
            assert 'Pietrastante' in candidate(14,602,10)['reason']
            sql("UPDATE trainer_pokemon SET held_inventory_id=NULL,held_item_id=NULL WHERE id=14")
            insert('battle_encounters',id=8,name='Lotta di verifica',status='draft',
                   state_json=json.dumps(dict(participants={'p':dict(pokemonId=14)})))
            insert('battle_memberships',battle_id=8,trainer_id=1)
            assert 'lotta' in candidate(14,602,10)['reason']
        except Exception:
            log.seek(0)
            print(log.read()[-5000:])
            raise
        finally:
            server.terminate()
            server.wait(timeout=10)
    print("PASS evolution HTTP: preview, branches, permissions, stale state, history, progression, abilities, moves, items and replay")


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='pokelar-items-') as directory, contextlib.ExitStack() as stack:
        run(Path(directory),stack,'all',verify)

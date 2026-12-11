"""Mega Evolution acceptance cases on socket-only MariaDB."""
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

from move_items_v5 import ROOT, PHP, run


def verify(sql, quote, sock, env, _catalog):
    sql((ROOT / "packages/mosse-v2-v3/v6/01_schema_SOLO_DOPO_CODEX.sql").read_text())
    sp.run([PHP, str(ROOT / 'tests/pokemon_mega.php'), str(sock)], env=env, check=True)
    sql("""INSERT INTO app_users(email,role,status,trainer_id) VALUES
        ('player@example.test','trainer','active',21),('other@example.test','trainer','active',22),
        ('master@example.test','master','active',NULL)""")
    def member(key, pokemon, trainer, team):
        return dict(key=key,pokemonId=pokemon,trainerId=trainer,sourceId=pokemon,kind='pokemon',team=team,
                    active=True,name=key,isPokemon=True,isPlayer=True,visible=True,publicName=key,initiative=4,modifiers=[])
    state=dict(round=1,activeKey='b',participants={'b':member('b',42,21,'A'),'c':member('c',43,22,'B')},
               pending={},effects={},moduleRules={},abilitySelections={
                   str(id):dict(ability=dict(name='Pressione',nameEn='Pressure')) for id in (42,43)})
    sql("INSERT INTO battle_encounters(id,name,status,state_json) VALUES(95,'Mega HTTP','active',"+quote(json.dumps(state))+")")
    sql("INSERT INTO battle_memberships(battle_id,trainer_id) VALUES(95,21),(95,22)")
    api = sock.parent/'web/public/api'
    php = [PHP,'-d','pdo_mysql.default_socket='+str(sock)]
    tokens = {actor:sp.check_output([*php,'-r',
              "require $argv[1]; echo pokelar_sign_session(pokelar_load_config(),['email'=>$argv[2]]);",
              str(api/'bootstrap.php'),actor+'@example.test'],env=env,text=True) for actor in ('player','master','other')}
    with socket.socket() as listener:
        listener.bind(('127.0.0.1',0))
        port=listener.getsockname()[1]
    with (sock.parent/'mega-http.log').open('w+') as log:
        server=sp.Popen([*php,'-S',f'127.0.0.1:{port}',str(api/'index.php')],env=env,stdout=log,stderr=log)
        try:
            opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
            def req(path, body=None, actor='player', status=200, method=None):
                headers={'Authorization':'Bearer '+tokens[actor],'Content-Type':'application/json'}
                data=None if body is None else json.dumps({'requestId':uuid.uuid4().hex,**body}).encode()
                request=urllib.request.Request(f'http://127.0.0.1:{port}/api'+path,data,headers,method=method)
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
                    req('/health')
                    break
                except urllib.error.URLError:
                    time.sleep(.05)
            else:
                raise RuntimeError('API PHP non disponibile')

            p=req('/progression/pokemon/42')['progression']
            assert {form['id'] for form in p['megaForms']}=={751,752}
            assert p['megaDevice']==31
            saved = next(form for form in p['megaForms'] if form['id']==752)
            assert saved['preview']['types']=='Volante' and saved['preview']['hpMax']>0
            assert p['megaNormal']['species']=='Fixture'
            before = sql('SELECT progression_json FROM trainer_pokemon WHERE id=42')
            draft = dict(action='preview_mega',speciesId=752,**saved['saved'])
            preview = req('/progression/pokemon/42',draft)['preview']
            assert preview==saved['preview'] and sql('SELECT progression_json FROM trainer_pokemon WHERE id=42')==before
            req('/progression/pokemon/42',draft,actor='other',status=403)
            projected = req('/battle/me')['battle']['state']['participants']
            assert projected[0]['megaRequirements']==[]
            assert 'megaRequirements' not in projected[1] and 'pokemon' not in projected[1]
            master_view = req('/battle/95',actor='master')['battle']['state']['participants']
            assert master_view[1]['megaRequirements'] and master_view[1]['megaReady'] is None
            req('/progression/trainer/21',dict(action='equip_mega_device',inventoryId=31))
            req('/battle/95',dict(action='request_mega',key='b'),actor='other',status=403)
            req('/battle/95',dict(action='activate_mega',key='b',bondConfirmed=True),status=403)
            req('/battle/95',dict(action='request_mega',key='b'))
            participant=req('/battle/95',actor='master')['battle']['state']['participants'][0]
            assert participant['megaReady']=='Fixture-Mega-Y' and participant['megaRequested']
            req('/battle/95',dict(action='activate_mega',key='b',bondConfirmed=True),actor='master')
            battle=req('/battle/me')['battle']
            participant=battle['state']['participants'][0]
            assert participant['megaForm']=='Fixture-Mega-Y' and participant['pokemon']['types']=='Volante'
            assert 'battleForms' not in battle['state']
            assert not participant['megaRequested']
            req('/trainers/me/pokemon/42/vitals',dict(heldInventoryId=None),status=409,method='PATCH')
            req('/battle/95',dict(action='participant',key='b',hpDelta=-1),actor='master')
            assert sql('SELECT hp_current FROM trainer_pokemon WHERE id=42')=='2'
            req('/battle/95',dict(action='end'),actor='master')
            assert sql('SELECT CONCAT(species_id,":",hp_current,":",will_current,":",status_condition) FROM trainer_pokemon WHERE id=42')=='750:2:3:Sonno'
        except Exception:
            log.seek(0)
            print(log.read()[-5000:])
            raise
        finally:
            server.terminate()
            server.wait(timeout=10)
    print("PASS Mega HTTP: permissions, equipment, request, projection, combat vitals and restoration")


if __name__ == '__main__':
    with tempfile.TemporaryDirectory(prefix='pokelar-items-') as directory, contextlib.ExitStack() as stack:
        run(Path(directory), stack, 'all', verify)

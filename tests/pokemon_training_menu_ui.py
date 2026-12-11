"""Master and player use the original training component when AS is uninitialized."""
from pathlib import Path
import subprocess,tempfile
from playwright.sync_api import sync_playwright,expect
root=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    bundle=Path(tmp)/'ui.js'
    subprocess.run([str(root/'node_modules/.bin/esbuild'),str(root/'tests/pokemon_training_menu_ui.tsx'),'--bundle','--jsx=automatic','--format=iife','--define:import.meta.env={}','--outfile='+str(bundle)],check=True)
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for width in (1280,390):
        page=browser.new_page(viewport={'width':width,'height':900});errors=[];writes=[]
        page.on('pageerror',lambda error:errors.append(str(error)))
        data={'rank':{'name':'Rookie'},'pending':{'attributes':0,'social':0,'skills':0},'limits':{},'allocated':{},'baseBreakdown':{},'values':{'attributes':{},'social':{},'skills':{}},'derived':{},'knownMoves':[],'training':None,'trainingWill':{'pokemon':2,'trainer':2}}
        pokemon={'dbId':11,'name':'Fixture','species':'Pikachu','trainerId':1}
        other={'dbId':12,'name':'Fixture 2','species':'Bulbasaur','trainerId':1}
        def fixture(route):
            path=route.request.url.removeprefix('https://pokelar.test')
            if path in ('/','/?player','/?card'):return route.fulfill(content_type='text/html',body='<meta charset="utf-8"><link rel="stylesheet" href="/style.css"><main id="root"></main><script src="/ui.js"></script>')
            if path=='/ui.js':return route.fulfill(content_type='application/javascript',body=bundle.read_bytes())
            if path=='/style.css':return route.fulfill(content_type='text/css',path=str(next((root/'dist/assets').glob('*.css'))))
            if path.endswith('/activities/training'):return route.fulfill(json={'ok':True,'ready':False,'requests':[{'pokemonId':11,'name':'Fixture','activity':data['trainingRequest']['activity']}] if data.get('trainingRequest') else []})
            if path=='/api/admin/pokemon':return route.fulfill(json={'ok':True,'pokemon':[pokemon]})
            if path=='/api/trainers/me':return route.fulfill(json={'ok':True,'trainer':{'members':[pokemon,other]}})
            if path=='/api/progression/pokemon/11':
                if route.request.method=='POST':
                    body=route.request.post_data_json;writes.append(body)
                    if body['action']=='train_request':
                        data['trainingRequest']={'activity':body['activity']}
                        return route.fulfill(json={'ok':True})
                    if body['action']=='train_start':data['training']={'activity':body['activity'],'difficulty':body['difficulty'],'gameDay':body['gameDay'],'pokemonTest':body['pokemonTest'],'trainerTest':body['trainerTest'],'phase':'pokemon','rolls':[]}
                    else:
                        if body.get('pushFate'):data['trainingWill'][body['phase']]-=1
                        data['training']['rolls'].append({'dice':[6,5],'successes':2})
                        data['training']['phase']='trainer' if body['phase']=='pokemon' else 'complete'
                        data['training']['earned']=4
                    return route.fulfill(json={'ok':True})
                return route.fulfill(json={'ok':True,'progression':data})
            return route.fulfill(status=404,json={'ok':False})
        page.route('**/*',fixture);page.goto('https://pokelar.test/?player')
        group=page.get_by_role('group',name='Pokémon da allenare')
        first=group.get_by_role('checkbox',name='Fixture',exact=True)
        second=group.get_by_role('checkbox',name='Fixture 2',exact=True)
        first.check();second.check()
        expect(page.get_by_text('2 selezionati · 4 UT',exact=True)).to_be_visible()
        expect(first).to_be_checked();expect(second).to_be_checked()
        page.screenshot(path=f'/tmp/pokemon-training-selection-{width}.png')
        first.uncheck();second.uncheck()
        expect(page.get_by_text('0 selezionati · 0 UT',exact=True)).to_be_visible()
        page.get_by_role('button',name='Scheda allenamento Fixture',exact=True).click()
        page.get_by_label('Attività desiderata').fill('Agilità')
        page.get_by_role('button',name='Richiedi allenamento',exact=True).click()
        expect(page.get_by_text('Richiesta inviata',exact=False)).to_be_visible()
        page.goto('https://pokelar.test/')
        expect(page.get_by_role('button',name='Richiesta · Fixture · Agilità',exact=True)).to_be_visible()
        page.get_by_label('Pokémon da allenare').select_option('11')
        page.get_by_label('Attività',exact=True).fill('Agilità')
        page.get_by_label('trainer attributo',exact=True).select_option('ins')
        page.get_by_role('button',name='Avvia sessione',exact=True).click()
        expect(page.get_by_role('button',name='Tira la prova',exact=True)).to_be_visible()
        assert writes[1]['pokemonTest']==['dex','alert'] and writes[1]['trainerTest']==['ins','alert']
        page.goto('https://pokelar.test/?player')
        page.get_by_role('button',name='Scheda allenamento Fixture',exact=True).click()
        expect(page.get_by_label('Attributo di allenamento')).to_be_disabled()
        expect(page.get_by_role('button',name='Avvia sessione',exact=True)).to_have_count(0)
        page.screenshot(path=f'/tmp/pokemon-training-player-{width}.png')
        page.get_by_role('checkbox',name='Pushing Fate',exact=False).check()
        page.get_by_role('button',name='Tira la prova',exact=True).click()
        expect(page.get_by_role('checkbox',name='Pushing Fate',exact=False)).not_to_be_checked()
        expect(page.get_by_label('Attributo di allenamento')).to_have_value('ins')
        page.get_by_role('button',name='Tira la prova',exact=True).click()
        expect(page.get_by_text('Sessione conclusa · 4 TP',exact=True)).to_be_visible()
        assert writes[2]['pushFate'] is True and len(writes)==4 and writes[2]['phase']=='pokemon' and writes[3]['phase']=='trainer'
        page.goto('https://pokelar.test/?card')
        expect(page.get_by_role('button',name='Registra TP',exact=True)).to_be_visible()
        expect(page.get_by_role('heading',name='Allena Pokémon · 2 ore di gioco',exact=True)).to_have_count(0)
        expect(page.get_by_role('button',name='Avvia sessione',exact=True)).to_have_count(0)
        assert not errors,errors
        page.close()
    browser.close()
print('PASS training menu uses existing progression, Master tests and player rolls on desktop/mobile')

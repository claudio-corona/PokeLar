"""Exercise the indispensable V4 Master controls using the existing React/Playwright harness."""
import json, subprocess, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
fixture='''import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {ResolveForm} from './src/components/battle/BattleControl';
function Fixture(){const [result,setResult]=useState('');const action:any={id:'v4',key:'u',kind:'move',label:'Campo v4',targets:['u'],move:{category:'Supporto'},accuracyBase:8,roll:location.search ? undefined : {mode:'successes',successes:3,difficulty:1,automatic:0,faces:[],passed:true,formula:''},fieldChoices:{environment:'L’ambiente permette questo meteo',healing:'Attiva la cura del lato · 1 Volontà',seed:'Attiva Parassiseme · 1 Volontà',replaceDecoy:'Autorizza sostituzione esca o costo che causa KO',removeGlobalTerrain:'Conferma rimozione del terreno globale',placementOverridesRoom:'Conferma precedenza rispetto a Distortozona'},gravity:true};const battle:any={id:1,state:{round:1,participants:[{key:'u',pokemonId:11,team:'A',active:true,name:'Alpha'}],pending:[action],effects:[],moduleRules:{}}};return <><ResolveForm battle={battle} action={action} busy={false} run={async(kind,data)=>{setResult(JSON.stringify({kind,data}));return true;}}/><output>{result}</output></>};createRoot(document.getElementById('root')!).render(<Fixture/>);'''
# Expose the private form only in the test bundle, without changing production exports.
with tempfile.TemporaryDirectory(prefix='pokelar-v4-ui-') as tmp,sync_playwright() as pw:
    js=Path(tmp)/'ui.js'
    script='''import * as esbuild from 'esbuild';import fs from 'node:fs';await esbuild.build({stdin:{contents:FIXTURE,resolveDir:ROOT,sourcefile:'v4-test.tsx',loader:'tsx'},bundle:true,jsx:'automatic',format:'iife',define:{'import.meta.env':'{}'},outfile:OUTPUT,plugins:[{name:'test-form',setup(build){build.onLoad({filter:/BattleControl\\.tsx$/},args=>({contents:fs.readFileSync(args.path,'utf8')+'\\nexport {ResolveForm};',loader:'tsx'}));}}]});'''
    script=script.replace('FIXTURE',json.dumps(fixture)).replace('ROOT',json.dumps(str(ROOT))).replace('OUTPUT',json.dumps(str(js)))
    subprocess.run(['node','--input-type=module','-e',script],cwd=ROOT,check=True)
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-background-networking'])
    page=browser.new_page();errors=[];page.on('pageerror',lambda error:(errors.append(str(error)),print('PAGE ERROR:',error)))
    def route(r):
        if r.request.url in ['https://pokelar.test/','https://pokelar.test/?accuracy']:r.fulfill(content_type='text/html; charset=utf-8',body='<meta charset="utf-8"><main id="root"></main><script src="/ui.js"></script>')
        elif r.request.url.endswith('/ui.js'):r.fulfill(content_type='application/javascript; charset=utf-8',body=js.read_bytes())
        else:r.abort()
    page.route('**/*',route);page.goto('https://pokelar.test/')
    for title in ['L’ambiente permette questo meteo','Attiva la cura del lato · 1 Volontà','Attiva Parassiseme · 1 Volontà','Autorizza sostituzione esca o costo che causa KO','Conferma rimozione del terreno globale','Conferma precedenza rispetto a Distortozona']:
        expect(page.get_by_label(title,exact=True)).not_to_be_checked();page.get_by_label(title,exact=True).check()
    page.get_by_label('Gravità · richiede salto o volo (confermato dal Master)').select_option('yes')
    page.get_by_role('button',name='Conferma mossa',exact=True).click()
    expect(page.locator('output')).to_contain_text('"decision":"confirm"')
    result=json.loads(page.locator('output').inner_text())
    assert result['kind']=='resolve' and result['data']['fieldChoices']==dict.fromkeys(['environment','healing','seed','replaceDecoy','removeGlobalTerrain','placementOverridesRoom'],True)
    page.goto('https://pokelar.test/?accuracy')
    selector=page.get_by_label('Gravità · richiede salto o volo (confermato dal Master)')
    expect(selector).to_have_value('')
    selector.select_option('yes');page.get_by_role('button',name='Tira precisione',exact=True).click()
    expect(page.locator('output')).to_contain_text('"jumpFly":true')
    selector.select_option('no');page.get_by_role('button',name='Tira precisione',exact=True).click()
    expect(page.locator('output')).to_contain_text('"jumpFly":false')
    assert not errors,errors
    browser.close();print('PASS V4 UI: six explicit Master decisions, no default consent, submitted confirmation payload; gravity yes/no control')

import csv,json,re,pathlib
p=pathlib.Path(__file__).resolve().parent
r=json.loads((p/'02_profili_meccaniche_v4.json').read_text())['records']; idx=list(csv.DictReader(open(p/'01_indice_890_mosse.csv',encoding='utf-8-sig'),delimiter=';')); tests=json.loads((p/'04_test_accettazione.json').read_text()); summary=json.loads((p/'00_riepilogo.json').read_text());
assert len(idx)==890 and len({x['id'] for x in idx})==890
assert len(r)==summary['profiles']==55 and len({x['id'] for x in r})==55
assert len(tests)==summary['acceptance_cases'] and len({x['id'] for x in tests})==len(tests)
by={x['slug']:x for x in idx}; seed=(p/'03_seed_SOLO_DOPO_CODEX.sql').read_text(); assert 'SET @applica := 0;' in seed and 'SET @motore_compatibile := 0;' in seed
payload=seed.split('INSERT INTO tmp_mosse_v4 VALUES\n',1)[1].split(';\nSTART TRANSACTION;',1)[0].splitlines()
assert len(payload)==len(r)
fields=['slug','target','power','accuracy_formula','accuracy_penalty','damage_formula','properties_text','reaction','effect_description']
for x,line in zip(r,payload):
 a=by[x['slug']]; assert str(x['id'])==a['id'] and a['fase4_stato']=='proposto' and a['stato'] not in ['v1_presente','v2_proposto'] and a['fase3_stato'] not in ['proposto','decision_required'] and not a['fase5_stato'],a
 assert line.startswith('('+str(x['id'])+','); vals=[]
 for m in re.finditer(r"CONVERT\(0x([0-9a-f]+) USING utf8mb4\)|NULL|''",line):vals.append(bytes.fromhex(m[1]).decode() if m[1] else None if m[0]=='NULL' else '')
 assert vals[:9]==[x[f] for f in fields],x['slug'];assert json.loads(vals[9])==x['profile']; assert (json.loads(vals[10]) if vals[10] else None)==x['added_profile']
assert sum(bool(x['added_profile']) for x in r)==7
assert len([x for x in idx if x['fase4_stato']=='decision_required'])==0
assert len([x for x in idx if x['fase4_stato']=='legacy_da_regressione'])==7
assert {x['slug'] for x in json.loads((p/'05_decisioni_e_rinvii.json').read_text()) if x['status']=='approved'}=={'fire-pledge','leech-seed','spotlight'}
assert len(tests)==89
print(f'PASS: {len(idx)} mosse, {len(r)} profili, 7 gruppi, {len(tests)} vettori; identità, payload SQL e esclusioni coerenti. Nessun test motore/DB eseguito.')

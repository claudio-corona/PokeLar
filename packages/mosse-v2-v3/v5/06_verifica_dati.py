import json,csv,re,pathlib
p=pathlib.Path(__file__).parent
a=json.loads((p/'02_profili_v5.json').read_text()); b=[x for x in a if x['status']=='proposed']; idx=list(csv.DictReader((p/'01_indice_890_mosse.csv').open(encoding='utf-8-sig'),delimiter=';')); assert len(idx)==890 and len({x['id'] for x in idx})==890
assert len({x['id'] for x in a})==len(a)
q=(p/'04_seed_SOLO_DOPO_CODEX.sql').read_text(); matches=re.findall(r'\((\d+),CONVERT\(0x([0-9a-f]+) USING utf8mb4\),CONVERT\(0x([0-9a-f]+) USING utf8mb4\),CONVERT\(0x([0-9a-f]+) USING utf8mb4\)\)',q)
assert len(matches)==len(b)
for (i,s,e,j),x in zip(matches,b):
 assert int(i)==x['id'] and bytes.fromhex(s).decode()==x['slug'] and bytes.fromhex(e).decode()==x['effect_description'] and json.loads(bytes.fromhex(j))==x['profile']
assert len(b)==33 and all(x['status']=='proposed' for x in a)
assert {x['slug'] for x in json.loads((p/'03_decisioni_e_rinvii.json').read_text())}=={'healing-wish','lunar-dance'}
assert {x['slug'] for x in json.loads((p/'07_decisioni_approvate.json').read_text())}=={'bestow','belch','pursuit'}
assert len(json.loads((p/'05_test_accettazione.json').read_text()))==61
assert all(x['stato'] not in ['v1_presente','v2_proposto'] and not x['fase3_stato'] for x in idx if x['fase5_stato']=='proposed')
assert 'SET @applica=0;' in q and 'SET @motore_compatibile=0;' in q
print(f'OK: {len(idx)} mosse, {len(a)} profili, {len(b)} seed, {len(json.loads((p/"05_test_accettazione.json").read_text()))} casi.')

"""Controlli offline dei file: non test del Combat System."""
import pathlib,json,csv,re,collections
p=pathlib.Path(__file__).parent
r=json.loads((p/'02_profili_meccaniche_v2.json').read_text())['records']
idx=list(csv.DictReader((p/'01_indice_890_mosse.csv').open(encoding='utf-8-sig'),delimiter=';'))
assert len(idx)==len({x['id'] for x in idx})==890
assert len(r)==len({x['id'] for x in r})==54
assert sum(x['v1_presente']=='True' for x in idx)==211
assert sum(x['added_profile'] is not None for x in r)==4
assert all(x['stato']=='v2_proposto' and x['v1_presente']=='False' for x in idx if int(x['id']) in {y['id'] for y in r})
sql=(p/'04_seed_SOLO_DOPO_CODEX.sql').read_text().split('INSERT INTO tmp_mosse_v2 VALUES')[1].split(';')[0]
lines=sql.strip().splitlines();assert len(lines)==54
for line,x in zip(lines,r):
 assert int(re.match(r'\((\d+),',line)[1])==x['id']
 payloads=[]
 for h in re.findall(r'CONVERT\(0x([0-9a-f]+) USING utf8mb4\)',line):
  val=bytes.fromhex(h).decode();
  if val.startswith('{'):payloads.append(json.loads(val))
 assert payloads==[x['profile']]+([x['added_profile']] if x['added_profile'] else [])
 assert x['profile']['version']==1 and x['profile']['mechanics']
 for e in x['profile']['mechanics']:
  assert e['kind'] in {'heal','drain','groundVulnerability','requiresCondition','cureCondition','damageDice','damageDiceScaled','forcedCritical'}
  if e['kind']=='heal':assert e['amount'] in (1,3,5) and e['willCost']==1
  if e['kind']=='drain':assert e['numerator']==1 and e['denominator']==2 and e['willCost']==0
print('PASS: indice 890; 211 v1 preservate; 54 meccaniche + 4 gruppi v1; seed coerente con JSON.')

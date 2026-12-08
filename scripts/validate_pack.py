#!/usr/bin/env python3
"""Validate Kanto reference dataset offline. No DB or API."""
import argparse,json,math,hashlib
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]

def read(root,name): return json.loads((root/'data'/name).read_text(encoding='utf-8'))
def need(ok,why):
    if not ok: raise ValueError(why)
def unique(rows,key):
    out={x[key]:x for x in rows}; need(len(out)==len(rows),f'Duplicate {key}'); return out
def pos(p): return isinstance(p,dict) and set(p)=={'x','y'} and all(isinstance(v,(int,float)) and not isinstance(v,bool) and math.isfinite(v) and 0<=v<=1 for v in p.values())

def validate(root,require_images=False):
    manifest=read(root,'manifest.json'); loc=unique(read(root,'locations.json'),'id'); maps=unique(read(root,'maps.json'),'id'); names={m['sourceMap'] for m in maps.values()}
    need(len(loc)==295 and len(maps)==253 and names==set(manifest['sourceMaps']),'Scope or count mismatch')
    need([x['id'] for x in loc.values() if x['parentId'] is None]==['kanto'],'Root invalid')
    for l in loc.values():
        seen=set(); p=l['id']
        while p is not None:
            need(p in loc and p not in seen,'Hierarchy broken or cyclic: '+l['id']); seen.add(p);p=loc[p]['parentId']
        if l['mapId'] is not None: need(l['mapId'] in maps and maps[l['mapId']]['locationId']==l['id'],'Map ownership invalid')
        if 'coverMapId' in l: need(l['coverMapId'] in maps,'Cover reference missing')
    missing=[]; paths=set(); hashes={}
    for m in maps.values():
        need(m['locationId'] in loc and loc[m['locationId']]['mapId']==m['id'],'Location missing')
        need(m['imagePath']==f'private-assets/maps/{m["sourceMap"]}.png' and m['imagePath'] not in paths,'Image association invalid');paths.add(m['imagePath'])
        need(m['widthTiles']>0 and m['heightTiles']>0 and m['widthPx']==16*m['widthTiles'] and m['heightPx']==16*m['heightTiles'],'Image dimensions invalid')
        path=root/m['imagePath']
        if not path.is_file(): missing.append(m['id']); continue
        if require_images:
            from PIL import Image
            with Image.open(path) as img:
                need(img.format=='PNG' and img.size==(m['widthPx'],m['heightPx']),'Wrong image dimensions/format: '+m['id']);img.verify()
            hashes[m['id']]=hashlib.sha256(path.read_bytes()).hexdigest()
    if require_images: need(not missing,f'{len(missing)} images missing; generate local assets first')
    links=unique(read(root,'links.json'),'id'); rev=unique(read(root,'link_review.json'),'id');need(not (set(links)&set(rev)),'Duplicate link across resolved/review')
    for l in links.values():
        for end in ('from','to'):
            need(l[end+'LocationId'] in loc and l[end+'MapId'] in maps and maps[l[end+'MapId']]['locationId']==l[end+'LocationId'] and pos(l[end+'Position']),'Invalid link endpoint: '+l['id'])
        need(l['requiresMasterApproval'] is True and l['reviewRequired'] is True,'Unreviewed link activated')
    for l in rev.values(): need(l['fromMapId'] in maps and l['fromLocationId'] in loc and l['reviewRequired'] is True,'Invalid review link')
    details=[m for f in sorted((root/'data/details').glob('*.json')) for m in json.loads(f.read_text())];need(len(details)==253 and {m['name'] for m in details}==names,'Missing source details')
    need(sum(len(m['warps'])+len(m['connections']) for m in details)==len(links)+len(rev),'Lost source link')
    counts={}
    for name in ['pois','npc_candidates','entity_candidates','loot_candidates','narrative_triggers','distribution_candidates']:
        rows=unique(read(root,name+'.json'),'id');counts[name]=len(rows)
        for x in rows.values():
            need(x['locationId'] in loc and x['mapId'] in maps and maps[x['mapId']]['locationId']==x['locationId'],'Candidate location missing: '+x['id'])
            need(x.get('position') is None or pos(x['position']),'Candidate coordinate invalid')
            need(x.get('reviewRequired') is True,'Unreviewed candidate activated')
            if name=='loot_candidates': need(x['requiresMasterApproval'] is True,'E18 violation')
            if name=='distribution_candidates': need(x['available'] is False,'Distribution accidentally active')
            if name=='npc_candidates': need(x['active'] is False,'Presence accidentally active')
    appearances=unique(read(root,'npc_candidates.json'),'id'); characters=unique(read(root,'characters.json'),'id')
    for c in characters.values():
        need(c['active'] is False and c['reviewRequired'] is True and bool(c['appearances']),'Invalid character candidate')
        need(len(c['appearances'])==len(set(c['appearances'])),'Repeated appearance')
        for a in c['appearances']:
            need(a in appearances and appearances[a].get('identityCandidate')==c['id'],'Character reference missing')
    counts['characters']=len(characters)
    enc=read(root,'encounters.json')['tables'];need(all(x['locationId'] in loc and x['mapId'] in maps and x['automatic'] is False for x in enc),'Invalid encounter reference')
    need(all(sum(s['sourceWeight'] for s in x['slots'])==100 for x in enc),'Unexpected encounter weight total')
    return {'locations':len(loc),'physicalMaps':len(maps),'resolvedLinks':len(links),'unresolvedLinks':len(rev),'encounterTables':len(enc),'candidateCounts':counts,'missingImages':len(missing),'verifiedImageHashes':hashes}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,default=ROOT);p.add_argument('--require-images',action='store_true');a=p.parse_args();print(json.dumps(validate(a.root.resolve(),a.require_images),indent=2))

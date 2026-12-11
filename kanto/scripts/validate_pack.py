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
    full_names=set()
    for l in loc.values():
        seen=set(); labels=[]; p=l['id']
        while p is not None:
            need(p in loc and p not in seen,'Hierarchy broken or cyclic: '+l['id']); seen.add(p);labels.append(loc[p]['name']);p=loc[p]['parentId']
        name_path=tuple(reversed(labels));need(name_path not in full_names,'Duplicate location name path');full_names.add(name_path)
        if l['mapId'] is not None: need(l['mapId'] in maps and maps[l['mapId']]['locationId']==l['id'],'Map ownership invalid')
        if 'coverMapId' in l: need(l['coverMapId'] in maps,'Cover reference missing')
    catalog=read(root,'image_catalog.json'); image_rows=unique(catalog['rows'],'mapId')
    need(set(image_rows)==set(maps),'Image catalog coverage mismatch')
    for mid,row in image_rows.items():
        m=maps[mid]
        need(row['locationId']==m['locationId'] and row['expectedSize']==[m['widthPx'],m['heightPx']] and row['localPath']==m['imagePath'] and m.get('imageCatalogRef')==mid,'Image catalog association mismatch: '+mid)
        need(row['readyForImport'] is False and row['downloaded'] is False and row['geometryVerified'] is False and bool(row['candidates']),'Committed catalog must be a reference ledger only')
    groups=unique(catalog['layoutGroups'],'layoutId')
    seen_layout_maps=set()
    for lid,g in groups.items():
        need(bool(g['mapIds']),'Empty layout group')
        for mid in g['mapIds']:
            need(mid in maps and mid not in seen_layout_maps,'Invalid or repeated layout member')
            m=maps[mid]
            need(m['layoutId']==lid and m['layoutFile']==g['layoutFile'] and g['expectedSize']==[m['widthPx'],m['heightPx']],'Layout group mismatch: '+mid)
            seen_layout_maps.add(mid)
    need(len(groups)==180 and seen_layout_maps==set(maps),'Layout coverage mismatch')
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
            review_path=path.with_suffix('.review.json')
            need(review_path.is_file(),'Missing image review: '+m['id'])
            review=json.loads(review_path.read_text(encoding='utf-8'))
            need(review.get('mapId')==m['id'] and review.get('outputSha256')==hashes[m['id']] and review.get('geometryVerified') is True and review.get('visualReviewed') is True and review.get('rightsConfirmed') is True and bool(review.get('coordinateEvidence')) and bool(review.get('reviewer')),'Unverified image geometry or provenance: '+m['id'])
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
    for a in appearances.values():
        ref=a.get('identityCandidate')
        if ref is not None: need(ref in characters and a['id'] in characters[ref]['appearances'],'Dangling appearance identity: '+a['id'])
    counts['characters']=len(characters)
    poi=unique(read(root,'pois.json'),'id')
    need(all(x.get('interactionKind') and x.get('automatic') is False for x in poi.values()),'Unclassified or automatic POI')
    for e in read(root,'entity_candidates.json'):
        need(e.get('interactionKind') and e.get('active') is False and e.get('requiresMasterApproval') is True,'Entity accidentally active')
        if e.get('personCandidateId'): need(e['personCandidateId'] in appearances and e.get('importAsIndependentEntity') is False,'Person misclassified as entity')
        if e.get('interactionKind')=='healing_service': need(e.get('importAsIndependentEntity') is False,'Healing service must remain manual')
    topology=read(root,'topology_review.json')
    classified=[x['sourceLinkId'] for x in topology['excludedLinks']]+[i for e in topology['elevators'] for i in e['sourceExitIds']]
    need(len(classified)==len(set(classified)) and set(classified)==set(rev),'Incomplete topology classification')
    for e in topology['elevators']:
        need(e['active'] is False and e['reviewRequired'] is True and e['mapId'] in maps,'Elevator activated')
        for f in e['destinations']: need(f['mapId'] in maps and maps[f['mapId']]['locationId']==f['locationId'] and pos(f['position']) and all(i in links for i in f['inboundLinkIds']),'Elevator floor invalid')
    for a in topology['cloneAliases']: need(a['sourceCandidateId'] in poi and a['targetCandidateId'] in (set(poi)|set(appearances)) and a['createIndependentEntity'] is False,'Clone alias invalid')
    distributions=read(root,'distribution_candidates.json')
    offers=[o for d in distributions for o in d['offers']]
    need(len(offers)==97,'Offer count changed')
    for d in distributions:
        if d.get('clerkCandidateId'): need(d['clerkCandidateId'] in appearances,'Missing vendor candidate: '+d['id'])
    for o in offers:
        need(o.get('available') is False and o.get('catalogItemId') is None and o.get('reviewRequired') is True,'Offer activated before catalog match')
        if o['mappingStatus']=='manual_match_catalog_id_pending': need(o['buyPriceCandidate']==o['pokeroleReference']['price'],'Incorrect manual price')
        else: need(o['buyPriceCandidate'] is None,'Unreviewed price assigned')
        if o['itemRef']=='ITEM_REVIVE': need(o['stockModeCandidate']=='limited_review_required','Revive must have finite reviewed stock')
    enc=read(root,'encounters.json')['tables'];need(all(x['locationId'] in loc and x['mapId'] in maps and x['automatic'] is False for x in enc),'Invalid encounter reference')
    need(all(sum(s['sourceWeight'] for s in x['slots'])==100 for x in enc),'Unexpected encounter weight total')
    def encounter_key(t): return (t['locationId'],t['edition'],t['method'])
    raw={encounter_key(t):t for t in enc}
    adapted=read(root,'encounters_pokerole.json')['tables'];need(len(raw)==len(adapted)==360 and set(raw)=={encounter_key(t) for t in adapted},'Adapted encounter coverage mismatch')
    species=set()
    for t in adapted:
        need(t['automatic'] is False and t['reviewRequired'] is True and t['initialVisibility']=='hidden','Encounter activated')
        expected={}
        for s in raw[encounter_key(t)]['slots']: expected[s['speciesRef']]=expected.get(s['speciesRef'],0)+s['sourceWeight']
        actual={s['speciesRef']:s['sourceWeight'] for s in t['species']}
        need(len(actual)==len(t['species']) and expected==actual and t['mapId']==raw[encounter_key(t)]['mapId'],'Encounter composition changed')
        for s in t['species']:
            need(s['suggestedRank'] in {'Starter','Rookie','Standard','Advanced','Expert','Ace'} and isinstance(s['corebookPage'],int) and not any(k in s for k in ('minGameLevel','maxGameLevel')),'Invalid adapted species')
            species.add(s['speciesRef'])
    return {'adaptedEncounterTables':len(adapted),'encounterSpecies':len(species),'locations':len(loc),'physicalMaps':len(maps),'resolvedLinks':len(links),'unresolvedLinks':len(rev),'encounterTables':len(enc),'candidateCounts':counts,'missingImages':len(missing),'verifiedImageHashes':hashes}

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,default=ROOT);p.add_argument('--require-images',action='store_true');a=p.parse_args();print(json.dumps(validate(a.root.resolve(),a.require_images),indent=2))

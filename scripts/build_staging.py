#!/usr/bin/env python3
"""Build an inert, reviewed-import candidate. Does not connect to PokéLar or execute SQL."""
import argparse,json
from pathlib import Path
from validate_pack import validate,read,ROOT

def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--root',type=Path,default=ROOT);p.add_argument('--campaign-key',required=True,help='Target campaign identifier assigned by authorized Admin; not a new campaign command');p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    if not a.campaign_key.strip() or a.campaign_key.strip().lower() in {'master','monte argento'}: p.error('Choose an explicit NEW Kanto campaign key; legacy singleton not allowed')
    root=a.root.resolve(); report=validate(root,True)
    data={'format':'pokelar-kanto-staging-v1','campaignKey':a.campaign_key,'state':'review_required_not_imported','requiresAdminAndMasterAuthorization':True,'source':read(root,'manifest.json')['source'],'imageHashes':report['verifiedImageHashes']}
    for key in ['locations','maps','links','link_review','topology_review','pois','npc_candidates','characters','entity_candidates','loot_candidates','distribution_candidates','narrative_triggers','encounters']:
        data[key]=read(root,key+'.json')
    data['notes']=['External reference IDs, not DB IDs. Importer must allocate scoped IDs and verify permissions.','No automatic runtime activation, encounter generation, movement, or loot.','topology_review is inactive companion metadata: exclude multiplayer links, deduplicate cross-map clones and require Master-reviewed elevator and Saffron variant configuration.','Resolve item and Pokémon catalog refs and Master-reviewed entities/positions before activation.']
    out=a.out.resolve();out.parent.mkdir(parents=True,exist_ok=True)
    with out.open('x',encoding='utf-8') as f: json.dump(data,f,ensure_ascii=False,indent=2)
    print('Staging file created:',out)
if __name__=='__main__': main()

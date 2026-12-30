import {isDeepStrictEqual as same} from 'node:util';

// Only authoring data. Never copy sessions, grants, trainer positions or live audio state.
export async function syncContent(db,baseline,query,upload){
  const before=table=>baseline.filter(([name])=>name===table).map(([,row])=>row);
  const old=before('scene_master_state');
  if(old.length!==1)throw Error('Campagna sorgente ambigua');
  const [[campaign,raw]]=old;
  const args=[campaign];
  const base=JSON.parse(raw);
  const next=JSON.parse(db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').get(campaign).data);
  const [live]=await query('SELECT data FROM scene_master_state WHERE campaign=?',args);
  const scene=JSON.parse(live.data);
  const writes=[],files=new Set();
  const conflict=table=>{throw Error('Conflitto staging: '+table)};
  const changed=new Set();
  for(const poi of next.pois){
    const original=base.pois.find(p=>p.id===poi.id);
    if(same(original,poi))continue;
    const index=scene.pois.findIndex(p=>p.id===poi.id);
    if(same(scene.pois[index],poi))continue;
    if(!same(scene.pois[index],original))conflict('poi');
    if(poi.map_id!=null){
      const map=await query('SELECT 1 FROM scene_maps WHERE campaign=? AND location=? AND map=?',[campaign,poi.location_id,poi.map_id]);
      if(!map.length)conflict('mappa POI');
    }
    if(index<0)scene.pois.push(poi);
    else scene.pois[index]=poi;
    changed.add(poi.id);
  }
  if(changed.size){
    scene.revision++;
    writes.push(['scene_master_state','UPDATE scene_master_state SET data=? WHERE campaign=? AND data=? RETURNING 1',[JSON.stringify(scene),campaign,live.data]]);
  }
  const maps=db.prepare('SELECT * FROM scene_maps WHERE campaign=?').all(campaign)
    .filter(m=>!before('scene_maps').some(r=>Number(r[1])===m.map));
  const tables=['location_directory','audio_places','scene_map_assets','scene_maps','scene_player_maps',
    'scene_entity_models','scene_entity_instances','scene_terminal_profiles','scene_loot','crafting_stations','documents'];
  for(const table of tables){
    const columns=db.prepare('PRAGMA table_info('+table+')').all();
    const names=columns.map(c=>c.name);
    const pk=columns.filter(c=>c.pk).map(c=>c.name);
    if(!pk.length)conflict(table);
    const where=pk.map(k=>k+'=?').join(' AND ');
    for(const row of db.prepare('SELECT * FROM '+table+' WHERE campaign=?').all(campaign)){
      const prior=before(table).find(r=>pk.every(k=>String(r[names.indexOf(k)])===String(row[k])));
      if(table==='scene_map_assets'&&!maps.some(m=>m.asset===row.asset))continue;
      if(table==='scene_player_maps'&&!maps.some(m=>m.map===row.map))continue;
      if(prior&&names.every((k,i)=>row[k]===prior[i]))continue;
      const keys=pk.map(k=>row[k]);
      const [current]=await query('SELECT * FROM '+table+' WHERE '+where,keys);
      if(current&&current.campaign!==campaign)conflict(table);
      if(!prior){
        if(current){
          if(!names.every(k=>current[k]===row[k]))conflict(table);
          continue;
        }
        if(row.object_key)files.add(row.object_key);
        writes.push([table,'INSERT INTO '+table+' VALUES('+names.map(()=>'?')+') RETURNING 1',names.map(k=>row[k])]);
        continue;
      }
      if(!current)conflict(table);
      // Restrict edits to fields changed in the source since the original import.
      const fields=[];
      for(const field of ({documents:['metadata'],location_directory:['master_view'],scene_entity_instances:['record'],
        scene_entity_models:['record'],scene_terminal_profiles:['config','revision','secret_verifier']})[table]??[]){
        const previous=prior[names.indexOf(field)];
        if(previous===row[field]||current[field]===row[field])continue;
        if(field==='metadata'||field==='master_view'){
          const key=field==='metadata'?'title':'loot';
          const a=JSON.parse(previous),b=JSON.parse(row[field]),c=JSON.parse(current[field]);
          if(same(a[key],b[key])||same(c[key],b[key]))continue;
          if(!same(c[key],a[key]))conflict(table);
          c[key]=b[key];
          row[field]=JSON.stringify(c);
        }else if(previous!==current[field])conflict(table);
        fields.push(field);
      }
      if(fields.length){
        if(table==='documents'){fields.push('rev');row.rev=current.rev+1;}
        const guard=names.map(k=>k+' IS ?').join(' AND ');
        writes.push([table,'UPDATE '+table+' SET '+fields.map(k=>k+'=?').join(',')+' WHERE '+guard+' RETURNING 1',
          [...fields.map(k=>row[k]),...names.map(k=>current[k])]]);
      }
    }
  }
  console.log('Operazioni contenuti',writes.length,'POI',changed.size,'oggetti R2',files.size);
  for(const key of files)await upload(key);
  for(const [table,sql,params] of writes){
    if((await query(sql,params)).length!==1)conflict(table);
  }
}

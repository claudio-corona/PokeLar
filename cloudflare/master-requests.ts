import {fail,type Member} from './auth.ts';
import {blockedSessionSql,missingStepSql,sessionJoinsSql} from './activity-history.ts';

type Item={source:string;id:string;category:string;state:string;actor:string;title:string;detail:string;status:string;revision?:string};
type Review={id:string;kind:string;day:number;status:string;revision:string;trainerName:string;pokemonName?:string;
  summary:{label?:string;costUT?:number;pool?:number}};

// Read-only inbox. Decisions still go through their original, revision-checked endpoints.
export async function masterRequests(db:D1Database,member:Member,reviews:()=>Promise<{reviews:Review[]}>){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const campaign=member.campaignId;
  const detail=(...parts:unknown[])=>parts.filter(v=>v!=null&&v!=='').join(' · ');
  const queues:Record<string,()=>Promise<Item[]>>={
    Luoghi:async()=>{
      const select=`SELECT r.id,r.status,r.command,t.name actor,d.master_view->>'$.name' room,l.item_name,l.quantity,
        CASE WHEN r.loot_id IS NOT NULL THEN 'Raccolta oggetto' WHEN r.pokemon_id IS NOT NULL THEN 'Ordine Pokémon'
          WHEN r.link_id IS NOT NULL THEN 'Accesso' ELSE 'Movimento' END title
        FROM scene_move_receipts r LEFT JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
        LEFT JOIN location_directory d ON d.campaign=r.campaign AND d.location=r.target_location
        LEFT JOIN scene_loot l ON l.campaign=r.campaign AND l.id=r.loot_id WHERE r.campaign=?`;
      const {results}=await db.prepare(`WITH pending AS (${select} AND r.status='pending' ORDER BY r.id),
        closed AS (${select} AND r.status<>'pending' ORDER BY r.id DESC LIMIT 100)
        SELECT * FROM pending UNION ALL SELECT * FROM closed`).bind(campaign,campaign)
        .all<{id:number;actor:string|null;room:string|null;item_name:string|null;quantity:number;command:string|null;status:string;title:string}>();
      return results.map(r=>({source:'location',id:String(r.id),category:'Luoghi',actor:r.actor??'PG',title:r.title,
        state:r.status==='pending'?'pending':'closed',status:r.status,
        detail:detail(r.room,r.item_name&&r.item_name+' × '+r.quantity,r.command)}));
    },
    'Entità':async()=>{
      // A suspended REPAIR belongs only to the UT reconciliation queue.
      const {results}=await db.prepare(`SELECT a.id,a.status,a.interaction_type,t.name actor,a.entity_id,
        i.record->>'$.config.name' name,o.id repair,o.status sessionStatus,o.cost_ut,
        (a.result_json IS NULL AND (a.puzzle_json IS NOT NULL OR a.config_json->>'$.puzzleRun' IS NOT NULL)) running,
        (o.status='started' AND (${missingStepSql} OR ${blockedSessionSql} OR ?)) suspended
        FROM scene_entity_operations a LEFT JOIN trainers t ON t.campaign=a.campaign AND t.id=a.trainer_id
        LEFT JOIN scene_entity_instances i ON i.campaign=a.campaign AND i.entity=a.entity_id
        LEFT JOIN as_repair_links l ON l.campaign=a.campaign AND l.entity_operation_id=a.id
        LEFT JOIN as_operations o ON o.campaign=l.campaign AND o.id=l.operation_id
        ${sessionJoinsSql}
        WHERE a.campaign=? AND a.interaction_type<>'DECRYPT'
        ORDER BY (a.status='pending' OR o.status='started') DESC,a.id DESC LIMIT 300`)
        .bind(Number(member.status!=='active'),campaign).all<{id:number;actor:string|null;entity_id:number;interaction_type:string;
          name:string|null;status:string;repair:string|null;sessionStatus:string;cost_ut:number;running:number;suspended:number}>();
      return results.map(r=>{
        const actor=r.actor??'PG',name=r.name??'Entità #'+r.entity_id;
        if(r.repair&&r.suspended)return {source:'repair',id:r.repair,category:'Riparazioni',actor,title:name,
          detail:r.cost_ut+' UT · Da riconciliare',status:r.sessionStatus,state:'pending'};
        return {source:'entity',id:String(r.id),category:r.repair?'Riparazioni':'Entità',actor,
          title:r.interaction_type.toUpperCase(),detail:name,status:r.status,
          state:r.status!=='pending'?'closed':r.running?'running':'pending'};
      });
    },
    'Crafting / Foraging':async()=>(await reviews()).reviews.map(r=>({
      source:'cf',id:r.id,category:r.kind==='foraging'?'Foraging':'Crafting e cucina',actor:r.trainerName,
      state:r.status==='pending'?'pending':'closed',status:r.status,revision:r.revision,title:r.summary.label??r.kind,
      detail:detail(r.pokemonName,r.summary.costUT!=null?r.summary.costUT+' UT':null,
        r.summary.pool!=null?r.summary.pool+' D6':null,'Giorno '+r.day)
    })),
    Allenamento:async()=>{
      const {results}=await db.prepare(`SELECT e.id,e.revision,batch.description,t.name actor,
        coalesce(h.name,pf.profile->>'$.name','Pokémon') pokemon,coalesce(o.status,e.status) status,
        (o.status='started' AND (${missingStepSql} OR ${blockedSessionSql} OR ?)) suspended
        FROM as_training_entries e JOIN as_training_batches batch ON batch.campaign=e.campaign AND batch.id=e.batch
        JOIN trainers t ON t.campaign=batch.campaign AND t.id=batch.trainer
        LEFT JOIN holders h ON h.campaign=e.campaign AND h.pokemon=e.pokemon
        LEFT JOIN profiles pf ON pf.campaign=e.campaign AND pf.pokemon=e.pokemon
        LEFT JOIN as_operations o ON o.campaign=e.campaign AND o.id=e.operation
        ${sessionJoinsSql}
        WHERE e.campaign=? AND (o.status='started' OR e.canonical_day=(
          SELECT CAST(hour/24 AS INTEGER) FROM campaign_clock WHERE campaign=e.campaign))
        ORDER BY (e.status='requested' OR o.status='started') DESC,batch.rowid DESC,e.rowid DESC`)
        .bind(Number(member.status!=='active'),campaign)
        .all<{id:string;revision:number;actor:string;pokemon:string;description:string;status:string;suspended:number}>();
      let closed=0;
      return results.filter(r=>r.status==='requested'||r.status==='started'||++closed<=100).map(r=>({
        source:'training',id:r.id,category:'Allenamento',actor:r.actor,title:r.pokemon+' · Allenamento',
        detail:r.description,status:r.status,revision:String(r.revision),
        state:r.status==='requested'||r.suspended?'pending':r.status==='started'?'running':'closed'
      }));
    }
  };
  const names=Object.keys(queues),unavailable:string[]=[],rows:(Item&{key:string})[]=[];
  const results=await Promise.allSettled(names.map(name=>queues[name]()));
  results.forEach((result,index)=>{
    if(result.status==='rejected')unavailable.push(names[index]);
    else for(const row of result.value)rows.push({...row,key:row.source+':'+row.id});
  });
  return {rows,unavailable};
}

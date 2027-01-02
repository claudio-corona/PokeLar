import {Hono} from 'hono';
import {ok,type ApiEnv} from './http.ts';
import {projection} from './devices.ts';
import {readTarget} from './target.ts';
import {itemMedicine,slugText} from './battle-medicine-rules.ts';

const text=(value:unknown):string=>typeof value==='string'?value:'';

// Live D1 assembly of the master bootstrap: shared catalogs are global, module
// responses, DEX target and campaign identity follow the authenticated member context.
export const masterBootstrapRouter=new Hono<ApiEnv>();

masterBootstrapRouter.get('/master/bootstrap',async c=>{
  const db=c.env.DB,m=c.get('member'),campaign=m.campaignId;
  const [campaignRow,natures,moves,abilities,items,notes,species]=await Promise.all([
    db.prepare(`SELECT c.name campaign_name,coalesce(l.data_mode,'db_only') data_mode
      FROM campaigns c LEFT JOIN legacy_campaign_summary l ON l.campaign=c.id WHERE c.id=?`)
      .bind(campaign).first<{campaign_name:string;data_mode:string}>(),
    db.prepare(`SELECT id,record FROM catalog_metadata WHERE kind='natures' ORDER BY id`).all<{id:number;record:string}>(),
    db.prepare(`SELECT id,record FROM battle_move_catalog ORDER BY record->>'$.name_it' COLLATE NOCASE,id`).all<{id:number;record:string}>(),
    db.prepare(`SELECT id,record FROM battle_ability_catalog ORDER BY record->>'$.name_it' COLLATE NOCASE,id`).all<{id:number;record:string}>(),
    db.prepare(`SELECT record FROM catalog_metadata WHERE kind='items' ORDER BY record->>'$.name' COLLATE NOCASE,id`).all<{record:string}>(),
    db.prepare(`SELECT id,record FROM catalog_metadata WHERE kind='move-properties' ORDER BY id`).all<{id:number;record:string}>(),
    db.prepare(`SELECT profile FROM dex_species ORDER BY json_extract(profile,'$.id')`).all<{profile:string}>()
  ]);
  const encyclopedias={
    species:species.results.map(({profile})=>JSON.parse(profile)),
    natures:natures.results.map(({id,record})=>{
      const r=JSON.parse(record);
      return {id,name:text(r.name),nameEn:text(r.name_en),temperament:text(r.temperament),description:text(r.description)};
    }),
    items:items.results.map(({record})=>{
      const {modelRevision,...item}=JSON.parse(record);
      const category=slugText(text(item.category));
      const isPokeball=['pokeballs','poke-balls','poke-ball','pokeball','sfere-poke'].includes(category)||
        (category==='customized'&&/(?:^|-)ball$/.test(text(item.id)));
      const medicine=item.useProfile?.effects?.some?.((e:{requiresRest?:boolean})=>e?.requiresRest)?null:itemMedicine(text(item.name));
      return {...item,imageUrl:item.imageUrl??null,isFromCatalog:true,isPokeball,medicine,
        description:text(item.description),effect:text(item.effect)};
    }),
    warehouse:[],
    mensa:[],
    moves:moves.results.map(({id,record})=>{
      const r=JSON.parse(record);
      return {
        dbId:id,id:text(r.slug),name:text(r.name_it),nameEn:text(r.name_en),
        type:text(r.move_type)||'Normale',category:text(r.category)||'Fisico',
        power:r.power??'--',accuracy:r.accuracy??'--',
        pp:typeof r.pp==='number'?r.pp:0,priority:typeof r.priority==='number'?r.priority:0,
        effect:text(r.effect_description),description:text(r.short_description),
        accuracyStat:text(r.accuracy_stat),accuracySkill:text(r.accuracy_skill),accuracyFormula:text(r.accuracy_formula),
        accuracyPenalty:typeof r.accuracy_penalty==='string'?r.accuracy_penalty:null,
        damageStat:text(r.damage_stat),damageFormula:text(r.damage_formula),target:text(r.target),
        reaction:typeof r.reaction==='string'?r.reaction:null,
        moveGroup:typeof r.move_group==='string'?r.move_group:null,
        sourcePage:typeof r.source_page==='string'?r.source_page:null,
        properties:text(r.properties_text),comments:text(r.comments),
        ...(r.effectsJson===undefined?{}:{effectsJson:r.effectsJson}),
        ...(r.mechanicsJson===undefined?{}:{mechanicsJson:r.mechanicsJson}),
        ...(r.fixedDamage===undefined?{}:{fixedDamage:r.fixedDamage})
      };
    }),
    movePropertyNotes:notes.results.map(({id,record})=>{
      const r=JSON.parse(record);
      return {id,key:text(r.property_key),label:text(r.name),comment:text(r.description),notes:typeof r.notes==='string'?r.notes:null};
    }),
    abilities:abilities.results.map(({id,record})=>{
      const r=JSON.parse(record);
      return {
        dbId:id,id:text(r.slug),name:text(r.name_it),nameEn:text(r.name_en),
        type:text(r.ability_type)||'Passiva',trigger:text(r.trigger_text),description:text(r.description),
        mechanicalEffects:typeof r.mechanical_effects==='string'?r.mechanical_effects:null,
        sourcePage:typeof r.source_page==='string'?r.source_page:null,
        isCustom:Boolean(r.is_custom),
        ...(r.effectsJson===undefined?{}:{effectsJson:r.effectsJson}),
        ...(r.mechanicsJson===undefined?{}:{mechanicsJson:r.mechanicsJson}),
        ...(r.fixedDamage===undefined?{}:{fixedDamage:r.fixedDamage})
      };
    })
  };
  let campaignConfig:Record<string,unknown>|null=null;
  if(campaignRow)campaignConfig={
    campaignName:campaignRow.campaign_name,
    dataMode:campaignRow.data_mode==='hybrid'?'hybrid':'db_only',
    migrationCompletedAt:null,settings:{},updatedByEmail:null,updatedAt:null
  };
  if(campaignConfig&&m.role!=='master')campaignConfig={...campaignConfig,updatedByEmail:null};
  let live:{moduleDefinitions:unknown[];moduleResponses:Record<string,unknown>;dexTarget:unknown};
  try{
    const [proj,target]=await Promise.all([projection(db,m),readTarget(db,m)]);
    live={...proj,dexTarget:target.dexTarget};
  }catch(error){
    const code=error instanceof Response&&error.status===403
      ?(await error.clone().json().catch(()=>null) as {code?:string}|null)?.code
      :null;
    if(m.role==='trainer'&&code==='DEVICE_OFF')live={moduleDefinitions:[],moduleResponses:{},dexTarget:null};
    else throw error;
  }
  return ok({campaignConfig,...live,encyclopedias});
});
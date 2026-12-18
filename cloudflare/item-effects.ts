import {itemProgressionKeys,socialKeys,spendItemPoints,type ItemProgression} from './item-progression.ts';
import {defenseModeJoin,isDefensiveTrait,type DefensiveTraits} from './defensive-traits.ts';
import {removeCondition} from './item-conditions.ts';
import type {State} from './roster.ts';
import {fail,type Member} from './auth.ts';

export type ItemEffect={
  type:string; stat?:string; respectAttributeLimit?:boolean; amount?:number; flag?:string; durationHours?:number; delayHours?:number; note?:string;
  mode?:string; condition?:string; requireConscious?:boolean; requiresRest?:boolean; normalDamageOnly?:boolean; outsideBattleOnly?:boolean;
};
type ActiveEffect=Record<string,unknown>;
type Target={progression?:ItemProgression;hpCurrent:number;hpMax:number;hpPercent?:number;statusCondition?:string;happiness?:number;potionStabilized?:boolean;willCurrent:number;willMax:number;hungerPercent?:number|null};
type VitalTraits={hp:number;will:number;hp_base:number|null;hp_limit:number|null;will_limit:number|null};
type Context={progression:ItemProgression|null;vitals:VitalTraits|null;hour:number|null;trainer:number;pokemon:number|null;name:string;item:string;lockedWounds:number;healingBlocked:boolean;manualWounds:boolean;defenses:DefensiveTraits|null};

export function applyItemProfile(
  effects:ItemEffect[], target:Target, records:ActiveEffect[], context:Context
){
  const changes:string[]=[];
  const manual:string[]=[];
  let scheduleChanged=false;
  let nextId=records.reduce((max,record)=>Math.max(max,Number(record.id)||0),0)+1;
  for(const effect of effects){
    const delay=effect.delayHours??0;
    if(effect.type==='permanentTrait'&&delay===0&&effect.stat&&itemProgressionKeys.includes(effect.stat)){
      if(!context.progression||typeof effect.amount!=='number')fail(409,'ITEM_USE_UNAVAILABLE');
      spendItemPoints(context.progression,effect.stat,effect.amount);
      target.progression=context.progression;
      changes.push('Incremento permanente validato dalla progressione');
      continue;
    }
    const rest=effect.type==='healing'&&effect.requiresRest===true&&!context.manualWounds;
    const rareCandy=effect.type==='rareCandy';
    const progressionTrait=(effect.type==='campaignTrait'||rareCandy)&&!!effect.stat&&itemProgressionKeys.includes(effect.stat);
    if(progressionTrait){
      const stat=effect.stat!;
      const bucket=socialKeys.includes(stat)?'social':'attributes';
      const base=context.progression?.[bucket][stat],limit=context.progression?.limits[stat];
      if(typeof base!=='number'||typeof effect.amount!=='number'||!Number.isSafeInteger(effect.amount)||!effect.amount)
        fail(409,'TRAIT_UNAVAILABLE','Parametro non disponibile per questo destinatario.');
      if(delay===0&&context.pokemon!==null&&effect.respectAttributeLimit&&
        (typeof limit!=='number'||base+effect.amount>limit))fail(409,'TRAIT_LIMIT','Controlla il limite del parametro.');
    }
    const defense=isDefensiveTrait(effect);
    if(defense){
      const base=effect.stat==='defense'?context.defenses?.defense:context.defenses?.special_defense;
      const limit=effect.stat==='defense'?context.defenses?.defense_limit:context.defenses?.special_defense_limit;
      if(context.pokemon===null||typeof base!=='number'||typeof effect.amount!=='number'||
        !Number.isSafeInteger(effect.amount)||effect.amount===0)fail(409,'ITEM_USE_UNAVAILABLE','Modificatore difensivo non disponibile.');
      if(delay===0&&effect.respectAttributeLimit&&(typeof limit!=='number'||base+effect.amount>limit))
        fail(409,'TRAIT_LIMIT','Controlla il limite del parametro prima di usare la vitamina.');
    }
    const vital=effect.type==='campaignTrait'&&(effect.stat==='baseHp'||effect.stat==='willMax');
    if(vital){
      const base=effect.stat==='baseHp'?context.vitals?.hp_base:context.vitals?.will;
      const limit=effect.stat==='baseHp'?context.vitals?.hp_limit:context.vitals?.will_limit;
      if(context.pokemon===null||typeof base!=='number'||typeof effect.amount!=='number'||
        !Number.isSafeInteger(effect.amount)||effect.amount===0)fail(409,'ITEM_USE_UNAVAILABLE','Bonus ai vitali non disponibile.');
      if(delay===0&&effect.respectAttributeLimit&&(typeof limit!=='number'||base+effect.amount>limit))
        fail(409,'TRAIT_LIMIT','Controlla il limite del parametro prima di usare la vitamina.');
    }
    if(effect.type==='satiety'||effect.type==='campaignFlag'||rest||defense||vital||progressionTrait){
      const {hour,trainer,pokemon,name,item}=context;
      if(hour===null)fail(409,'CLOCK_REQUIRED','Il Master deve prima impostare il tempo della campagna.');
      const duration=rest||rareCandy?1:effect.durationHours;
      if(rest&&(delay!==1||!effect.requireConscious||!effect.normalDamageOnly||!effect.outsideBattleOnly))fail(409,'INVALID_ITEM_EFFECT');
      if(!Number.isSafeInteger(delay)||delay<0||typeof duration!=='number'||!Number.isSafeInteger(duration)||duration<1||
        !Number.isSafeInteger(hour+delay+duration))fail(409,'INVALID_ITEM_EFFECT');
      if(effect.type==='campaignFlag'&&(effect.flag!=='repelWildPokemon'||delay!==0||duration!==8))
        fail(409,'ITEM_USE_UNAVAILABLE');
      const activate=hour+delay, expires=activate+duration;
      if(rareCandy){
        if(pokemon===null||delay!==0||effect.amount!==1)fail(409,'INVALID_ITEM_EFFECT');
        for(const record of records){
          if(Number(record.pokemon_id)===pokemon&&record.state==='active'&&
            JSON.parse(String(record.effect_json)).type==='rareCandy'){
            record.state='cancelled';
            record.ended_hour=hour;
          }
        }
      }
      const active=effect.type==='satiety'&&delay===0?records.find(record=>
        record.state==='active'&&Number(record.expire_hour)>hour&&
        (pokemon===null?record.pokemon_id==null&&Number(record.trainer_id)===trainer:Number(record.pokemon_id)===pokemon)&&
        JSON.parse(String(record.effect_json)).type==='satiety'
      ):undefined;
      if(active)active.expire_hour=Math.max(Number(active.expire_hour),expires);
      else records.push({
        id:nextId++,trainer_id:trainer,pokemon_id:pokemon,target_name:name,item_name:item,
        state:delay?'pending':'active',activate_hour:activate,expire_hour:rest||rareCandy?null:expires,processed_hour:delay?null:hour,
        effect_json:JSON.stringify(rest?{...effect,type:'restHealing'}:effect)
      });
      scheduleChanged=true;
      changes.push(rest?'Cura in attesa di un’ora di riposo confermata dal Master':effect.type==='campaignFlag'?'Repellente attivo per 8 ore · promemoria del Master':'Effetto registrato: '+(defense||vital||progressionTrait?effect.stat:'satiety'));
      continue;
    }
    if(delay!==0&&!(context.manualWounds&&effect.type==='healing'))fail(409,'ITEM_USE_UNAVAILABLE','Gli effetti differiti di questo tipo non sono ancora disponibili.');
    if(effect.type==='manual'&&typeof effect.note==='string'){
      manual.push('Consumo registrato. Risoluzione del Master: '+effect.note);
      continue;
    }
    if(effect.type==='healing'||effect.type==='revive'){
      if(context.manualWounds){
        manual.push('Il Master risolve le ferite letali e la cura manualmente.');
        continue;
      }
      const {hpCurrent,hpMax}=target;
      if(!Number.isSafeInteger(hpCurrent)||!Number.isSafeInteger(hpMax)||hpMax<1)fail(409,'INVALID_ITEM_TARGET');
      if(effect.type==='revive'&&hpCurrent!==0)fail(409,'TARGET_CONSCIOUS','Il destinatario deve essere svenuto.');
      if(effect.type==='healing'&&effect.requireConscious&&hpCurrent<=0)
        fail(409,'TARGET_FAINTED','Lo strumento non risveglia un bersaglio svenuto.');
      if(effect.type==='revive'&&effect.mode!=='fullHp'&&effect.mode!=='oneHp')fail(409,'INVALID_ITEM_EFFECT');
      const amount=effect.type==='revive'?(effect.mode==='fullHp'?hpMax:1):effect.amount;
      if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<=0)fail(409,'INVALID_ITEM_EFFECT');
      const room=context.healingBlocked?0:Math.max(0,hpMax-hpCurrent-context.lockedWounds);
      if(!room&&hpCurrent<hpMax&&context.pokemon!==null){
        manual.push('Recupero PS impedito dalle ferite o da Anticura.');
        continue;
      }
      if(!room&&effect.requireConscious){
        manual.push('Consumo come premio · nessuna cura necessaria');
        continue;
      }
      const next=hpCurrent+Math.min(room,amount);
      if(next!==hpCurrent){
        target.hpCurrent=next;
        if(context.pokemon!==null){
          target.hpPercent=Math.round(100*next/hpMax);
          if(hpCurrent===0)target.potionStabilized=false;
        }
        changes.push(effect.type==='revive'?'Risveglio · HP 0 → '+next:'HP: '+hpCurrent+' → '+next);
      }
      continue;
    }
    if(effect.type==='cure'&&context.pokemon!==null&&typeof effect.condition==='string'){
      const change=removeCondition(target.statusCondition??'Sano',effect.condition);
      if(change){
        target.statusCondition=change.status;
        changes.push('Rimossa: '+change.label);
      }
      continue;
    }
    if(effect.type!=='hunger'&&effect.type!=='will'&&effect.type!=='happinessScore')fail(409,'ITEM_USE_UNAVAILABLE','Il profilo contiene effetti non ancora disponibili.');
    const field=effect.type==='hunger'?'hungerPercent':effect.type==='happinessScore'?'happiness':'willCurrent';
    const max=effect.type==='hunger'?100:effect.type==='happinessScore'?5:target.willMax;
    const label=effect.type==='hunger'?'Sazietà (%)':effect.type==='happinessScore'?'Felicità':'Volontà';
    const saved=target[field],amount=effect.amount;
    if(typeof saved!=='number'||!Number.isSafeInteger(saved)||!Number.isSafeInteger(max)||max<0)
      fail(409,'UNSET_ITEM_TARGET',label+' non impostata sulla scheda.');
    if(typeof amount!=='number'||!Number.isSafeInteger(amount))fail(409,'INVALID_ITEM_EFFECT');
    const before=Math.max(0,Math.min(max,saved));
    const after=Math.max(0,Math.min(max,before+amount));
    if(after!==before){
      target[field]=after;
      changes.push(label+': '+before+' → '+after);
    }
  }
  if(!changes.length&&!manual.length)fail(409,'NO_ITEM_EFFECT','Nessun effetto applicabile alla scheda.');
  return {changes:[...changes,...manual],scheduleChanged};
}


export async function loadItemTarget(db:D1Database,c:string,t:string,pokemon:number|null,item:string,manualWounds=false){
  const stateRow=await db.prepare(`SELECT r.state,r.revision,k.hour,k.effects,k.revision clockRevision,
    h.hunger baseline,p.name pokemonName,t.name trainerName,j.score happiness,ip.profile progression,
    (SELECT coalesce(sum(w.amount),0) FROM locked_wounds w WHERE w.campaign=r.campaign AND w.pokemon=p.pokemon
      AND (k.hour IS NULL OR w.expires>k.hour)) lockedWounds FROM roster r JOIN campaign_clock k USING(campaign)
    JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
    LEFT JOIN trainer_hunger_baseline h USING(campaign,trainer)
    LEFT JOIN holders p ON p.campaign=r.campaign AND p.trainer=r.trainer AND p.pokemon=?
    LEFT JOIN pokemon_happiness_baseline j ON j.campaign=p.campaign AND j.pokemon=p.pokemon
    LEFT JOIN item_progression ip ON ip.campaign=r.campaign
      AND ((p.pokemon IS NULL AND ip.kind='trainer' AND ip.subject=r.trainer)
        OR (p.pokemon IS NOT NULL AND ip.kind='pokemon' AND ip.subject=p.pokemon))
    WHERE r.campaign=? AND r.trainer=?`).bind(pokemon,c,t)
    .first<{state:string;revision:number;hour:number|null;effects:string;clockRevision:number;baseline:number|null;pokemonName:string|null;trainerName:string;lockedWounds:number;happiness:number|null;progression:string|null}>();
  if(!stateRow)fail(409,'ITEM_TARGET_UNAVAILABLE');
  const state:State=JSON.parse(stateRow.state);
  const target=pokemon===null?state.trainer:state.pokemon.find(entry=>entry.values.dbId===pokemon)?.values;
  if(!target||pokemon!==null&&!stateRow.pokemonName)fail(409,'ITEM_TARGET_UNAVAILABLE');
  if(pokemon!==null&&stateRow.happiness!==null&&!('happiness' in target))Object.assign(target,{happiness:stateRow.happiness});
  const records:ActiveEffect[]=JSON.parse(stateRow.effects);
  const defenses=pokemon===null?null:await db.prepare(
    `SELECT d.* FROM defensive_traits d ${defenseModeJoin} WHERE d.campaign=? AND d.pokemon=?`
  ).bind(c,pokemon).first<DefensiveTraits>();
  const vitals=pokemon===null?null:await db.prepare(`SELECT v.hp,v.will,v.hp_base,v.hp_limit,v.will_limit
    FROM vital_traits v JOIN rules r ON r.campaign=v.campaign AND v.mode=json_extract(r.settings,'$.defenseMode')
    WHERE v.campaign=? AND v.pokemon=?`).bind(c,pokemon).first<VitalTraits>();
  const context:Context={
    progression:'progression' in target?(target.progression as ItemProgression):stateRow.progression?JSON.parse(stateRow.progression):null,
    defenses,vitals,
    hour:stateRow.hour,trainer:Number(t),pokemon,name:stateRow.pokemonName??stateRow.trainerName,item,
    lockedWounds:stateRow.lockedWounds,manualWounds,
    healingBlocked:pokemon!==null&&records.some((record:Record<string,unknown>)=>
      Number(record.pokemon_id)===pokemon&&record.state==='active'&&
      (stateRow.hour===null||Number(record.expire_hour)>stateRow.hour)&&
      JSON.parse(String(record.effect_json)).type==='healingBlock')
  };
  return {stateRow,state,target,records,context};
}

export async function confirmRest(db:D1Database,m:Member,req:Request,id:number,notify:(tags:string[])=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(req.method!=='PUT')fail(405,'METHOD');
  const c=m.campaignId;
  const found=await db.prepare(`SELECT e.value record FROM campaign_clock k,json_each(k.effects) e
    WHERE k.campaign=? AND CAST(e.value->>'$.id' AS INTEGER)=?`).bind(c,id).first<{record:string}>();
  if(!found)fail(404,'EFFECT_NOT_AVAILABLE');
  const original:ActiveEffect=JSON.parse(found.record);
  const trainer=Number(original.trainer_id),pokemon=original.pokemon_id==null?null:Number(original.pokemon_id);
  const {stateRow,state,target,records,context}=await loadItemTarget(db,c,String(trainer),pokemon,String(original.item_name));
  const effect=records.find(entry=>Number(entry.id)===id);
  if(!effect)fail(404,'EFFECT_NOT_AVAILABLE');
  const profile:ItemEffect=JSON.parse(String(effect.effect_json));
  if(profile.type!=='restHealing')fail(409,'REST_NOT_REQUIRED');
  if(effect.state==='resolved')return {changes:JSON.parse(String(effect.result_json))};
  if(!['active','pending'].includes(String(effect.state))||context.hour===null)fail(409,'REST_UNAVAILABLE');
  const {changes}=applyItemProfile([{...profile,type:'healing',requiresRest:false,delayHours:0}],target,records,context);
  Object.assign(effect,{state:'resolved',processed_hour:Math.max(context.hour,Number(effect.activate_hour)),result_json:JSON.stringify(changes)});
  const [clock]=await db.batch([
    db.prepare(`UPDATE campaign_clock SET revision=revision+1,effects=? WHERE campaign=? AND revision=?
      AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
      AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants p
        ON p.campaign=b.campaign AND p.battle=b.id
        WHERE b.campaign=? AND p.trainer=? AND b.status IN ('active','paused'))`)
      .bind(JSON.stringify(records),c,stateRow.clockRevision,c,trainer,stateRow.revision,c,trainer),
    db.prepare('UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(JSON.stringify(state),c,trainer)
  ]);
  if(!clock.meta.changes)fail(409,'REST_CHANGED','La scheda è cambiata o il destinatario è in lotta. Aggiorna la regia.');
  notify(['master',String(trainer)]);
  return {changes};
}

import {fail,type Member} from './auth.ts';
import {defenseModeJoin} from './defensive-traits.ts';
import {projectRoster,rosterEffectsSQL,type RosterDefense,type RosterEffect,type RosterProgression} from './roster.ts';

type Card=Record<string,unknown>&{dbId:number;trainerName:string|null;slotNumber:number;isReserve:boolean};
type AdminRow={
  card:string;trainer:number|null;trainerName:string|null;trnrCode:string|null;currentValues:string|null;
};

export async function adminPokemon(db:D1Database,m:Member,id:number|null){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(id!==null&&!Number.isSafeInteger(id))fail(404,'POKEMON_NOT_AVAILABLE');
  const scope=m.campaignId;
  // Read owner, live values and modifiers at a single transaction boundary, even during gifts.
  const [ready,cards,clock,effects,defenses,progressions]=await db.batch([
    db.prepare("SELECT 1 FROM imports WHERE name='adminPokemon'"),
    db.prepare(`SELECT a.card,h.trainer,t.name trainerName,t.trnrCode,
        (SELECT json_extract(j.value,'$.values') FROM json_each(r.state,'$.pokemon') j
         WHERE j.value->>'$.values.dbId'=a.pokemon) currentValues
      FROM admin_pokemon a LEFT JOIN holders h ON h.campaign=a.campaign AND h.pokemon=a.pokemon
      LEFT JOIN trainers t ON t.campaign=h.campaign AND t.id=h.trainer
      LEFT JOIN roster r ON r.campaign=h.campaign AND r.trainer=h.trainer
      WHERE a.campaign=? AND (? IS NULL OR a.pokemon=?)`).bind(scope,id,id),
    db.prepare('SELECT hour FROM campaign_clock WHERE campaign=?').bind(scope),
    db.prepare(`${rosterEffectsSQL} AND j.value->>'$.pokemon_id' IS NOT NULL
      AND (? IS NULL OR CAST(j.value->>'$.pokemon_id' AS INTEGER)=?)`).bind(scope,id,id),
    db.prepare(`SELECT d.* FROM defensive_traits d ${defenseModeJoin}
      WHERE d.campaign=? AND (? IS NULL OR d.pokemon=?)`).bind(scope,id,id),
    db.prepare(`SELECT kind,subject,profile FROM item_progression
      WHERE campaign=? AND kind='pokemon' AND (? IS NULL OR subject=?)`).bind(scope,id,id)
  ]);
  if(!ready.results.length)fail(503,'ADMIN_POKEMON_IMPORT_REQUIRED','Importa le schede Pokémon della campagna.');
  const pokemon=(cards.results as AdminRow[]).map(row=>{
    const card=JSON.parse(row.card) as Card;
    if(row.trainer!==null){
      if(!row.currentValues||row.trainerName===null)fail(409,'ROSTER_STALE');
      Object.assign(card,JSON.parse(row.currentValues),{trainerId:row.trainer,trainerName:row.trainerName,trnrCode:row.trnrCode});
    }
    return card;
  });
  projectRoster(null,pokemon,(clock.results[0]??null) as {hour:number|null}|null,effects.results as RosterEffect[],
    defenses.results as RosterDefense[],progressions.results as RosterProgression[]);
  if(id!==null){
    if(!pokemon.length)fail(404,'POKEMON_NOT_AVAILABLE');
    return {pokemon:pokemon[0]};
  }
  pokemon.sort((a,b)=>(a.trainerName??'').localeCompare(b.trainerName??'','it',{sensitivity:'base'})||
    Number(a.isReserve)-Number(b.isReserve)||a.slotNumber-b.slotNumber||a.dbId-b.dbId);
  return {pokemon};
}

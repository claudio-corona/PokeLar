// /api/progression/{me,pokemon/:id,trainer/:id} (3.01) — PHP contract:
// public/api/progression.php:793-833 (pokelar_handle_progression + ownership).
// GET returns the full progression payload (progression-payload.ts); POST runs the
// action pipeline of progression-actions.ts (PHP progression.php:806-1156).

import {Hono,type Context} from 'hono';
import {fail,type Member} from './auth.ts';
import {ok,type ApiEnv} from './http.ts';
import {pokemonProgressionPayload,trainerProgressionPayload} from './progression-payload.ts';
import {runProgressionAction} from './progression-actions.ts';

export const progressionRouter=new Hono<ApiEnv>();

const FOREIGN_SHEET='Questa scheda appartiene a un altro allenatore.';

async function hasTrainer(db:D1Database,campaign:string,trainer:number){
  const row=await db.prepare('SELECT 1 FROM trainers WHERE campaign=? AND id=?')
    .bind(campaign,trainer).first();
  return row!==null;
}

/** Actor's own trainer id, or null when the membership carries no trainer. */
function ownTrainer(member:Member):number|null{
  const id=member.role==='master'?null:Number(member.trainerId);
  return id!==null&&Number.isSafeInteger(id)&&id>0?id:null;
}

async function trainerSheet(db:D1Database,member:Member,requested:number|null){
  const campaign=member.campaignId;
  const own=ownTrainer(member);
  const target=member.role==='master'?(requested??own):own;
  if(target===null)fail(403,'PROGRESSION_FORBIDDEN',FOREIGN_SHEET);
  if(member.role!=='master'&&requested!==null&&requested!==own)
    fail(403,'PROGRESSION_FORBIDDEN',FOREIGN_SHEET);
  if(!await hasTrainer(db,campaign,target))fail(404,'TRAINER_NOT_AVAILABLE','Allenatore collegato non disponibile.');
  return target;
}

async function heldPokemon(db:D1Database,member:Member,pokemonId:number){
  const campaign=member.campaignId;
  const holder=await db.prepare('SELECT trainer FROM holders WHERE campaign=? AND pokemon=?')
    .bind(campaign,pokemonId).first<{trainer:number|null}>();
  if(!holder||holder.trainer===null)fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
  const own=ownTrainer(member);
  if(member.role!=='master'&&own!==holder.trainer)fail(403,'PROGRESSION_FORBIDDEN',FOREIGN_SHEET);
  return holder.trainer;
}

progressionRouter.get('/progression/me',async c=>{
  const member=c.get('member');
  const trainer=await trainerSheet(c.env.DB,member,null);
  return ok({progression:await trainerProgressionPayload(c.env.DB,member.campaignId,trainer)});
});

progressionRouter.get('/progression/trainer/:id',async c=>{
  const member=c.get('member');
  const raw=c.req.param('id');
  if(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw)))fail(404,'TRAINER_NOT_AVAILABLE','Allenatore collegato non disponibile.');
  const trainer=await trainerSheet(c.env.DB,member,Number(raw));
  return ok({progression:await trainerProgressionPayload(c.env.DB,member.campaignId,trainer)});
});

progressionRouter.get('/progression/pokemon/:id',async c=>{
  const member=c.get('member');
  const raw=c.req.param('id');
  if(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw)))fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
  const pokemonId=Number(raw);
  const owner=await heldPokemon(c.env.DB,member,pokemonId);
  const card=await c.env.DB.prepare('SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=?')
    .bind(member.campaignId,pokemonId).first();
  if(!card)fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
  const payload=await pokemonProgressionPayload(c.env.DB,member.campaignId,pokemonId);
  if(payload===null)fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
  return ok({progression:payload,owner});
});

async function runProgression(c:Context<ApiEnv>,subject:'pokemon'|'trainer',targetId:number,owner:number|null){
  const member=c.get('member');
  const session=c.get('session');
  const body=await c.req.json<unknown>().catch(()=>null);
  return ok(await runProgressionAction(c.env.DB,{
    campaign:member.campaignId,
    actor:String(session.account.id),
    isMaster:member.role==='master',
    subject,
    targetId,
    owner,
    body,
  }));
}

progressionRouter.post('/progression/me',async c=>{
  const member=c.get('member');
  const trainer=await trainerSheet(c.env.DB,member,null);
  return runProgression(c,'trainer',trainer,trainer);
});

progressionRouter.post('/progression/trainer/:id',async c=>{
  const member=c.get('member');
  const raw=c.req.param('id');
  if(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw)))fail(404,'TRAINER_NOT_AVAILABLE','Allenatore collegato non disponibile.');
  const trainer=await trainerSheet(c.env.DB,member,Number(raw));
  return runProgression(c,'trainer',trainer,trainer);
});

progressionRouter.post('/progression/pokemon/:id',async c=>{
  const member=c.get('member');
  const raw=c.req.param('id');
  if(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw)))fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
  const pokemonId=Number(raw);
  const owner=await heldPokemon(c.env.DB,member,pokemonId);
  const card=await c.env.DB.prepare('SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=?')
    .bind(member.campaignId,pokemonId).first();
  if(!card)fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
  return runProgression(c,'pokemon',pokemonId,owner);
});
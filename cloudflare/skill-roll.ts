import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {countActivitySuccesses} from './battle-craft-rules.ts';
import {finalizeSkillRoll,validateSkillRollRequest} from './progression-planner.ts';

type ReceiptRow={id:string;fingerprint:string;response:string};
type RosterRow={revision:number;state:string};
type BattleRow={id:number;revision:number;state_json:string};
type VitalsHolder={hpCurrent?:number;willCurrent?:number;willMax?:number};
type BattleParticipant=VitalsHolder&{trainerId?:number|null;pokemonId?:number|null};
type RosterState={
  trainer?:VitalsHolder;
  pokemon?:{values?:VitalsHolder&{dbId?:number}}[];
};

const activeTrainer=`EXISTS(SELECT 1 FROM (${membershipSQL})
  WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer' AND status='active' AND revision=?)`;

function rollDie():number{
  const limit=4294967292;
  const buffer=new Uint32Array(1);
  do{crypto.getRandomValues(buffer);}while(buffer[0]>=limit);
  return buffer[0]%6+1;
}

function replay(row:ReceiptRow,fingerprint:string){
  if(row.fingerprint!==fingerprint)fail(409,'SKILL_ROLL_REQUEST_CONFLICT','Identificativo già utilizzato.');
  return JSON.parse(row.response) as {id:number;roll:Record<string,unknown>};
}

async function savedReceipt(db:D1Database,campaign:string,account:string,requestId:string){
  return db.prepare('SELECT id,fingerprint,response FROM activity_skill_rolls WHERE campaign=? AND account=? AND request_id=?')
    .bind(campaign,account,requestId).first<ReceiptRow>();
}

export async function performSkillRoll(
  db:D1Database,
  member:Member,
  account:{id:string;email:string},
  body:unknown,
){
  if(member.role!=='trainer'||!member.trainerId||member.status!=='active')
    fail(403,'TRAINER_REQUIRED','Allenatore non disponibile.');
  const validated=validateSkillRollRequest(body);
  if(!validated.ok)fail(validated.status,'INVALID_SKILL_ROLL',validated.error);

  const c=member.campaignId,t=member.trainerId,tid=Number(t);
  const {requestId,pool,kind,pokemonId,pushFate}=validated;
  const fingerprint=await hash(JSON.stringify({trainer:t,requestId,pool,kind,pokemonId,pushFate}));

  const existing=await savedReceipt(db,c,account.id,requestId);
  if(existing)return replay(existing,fingerprint);

  const roster=await db.prepare('SELECT revision,state FROM roster WHERE campaign=? AND trainer=?')
    .bind(c,t).first<RosterRow>();
  if(!roster)fail(403,'TRAINER_REQUIRED','Allenatore non disponibile.');
  const state=JSON.parse(roster.state) as RosterState;

  let subject:VitalsHolder|undefined;
  if(pokemonId===null){
    subject=state.trainer;
  }else{
    const entry=(state.pokemon??[]).find(row=>row?.values?.dbId===pokemonId);
    if(!entry?.values)fail(403,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
    subject=entry.values;
  }
  if(!subject)fail(409,'INSUFFICIENT_WILL','Volontà insufficiente.');

  // Mirror PHP activity_will.php: if the subject is in an active/paused battle,
  // synchronize Pushing Fate WP spend against that encounter atomically too.
  const battles=(await db.prepare(`SELECT b.id,b.revision,b.state_json FROM battle_encounters b
    JOIN battle_memberships m ON m.campaign=b.campaign AND m.battle=b.id
    WHERE m.campaign=? AND m.trainer=? AND b.status IN ('active','paused') ORDER BY b.id DESC`)
    .bind(c,t).all<BattleRow>()).results;

  let battleMatch:{id:number;revision:number;state:Record<string,unknown>;participant:BattleParticipant}|null=null;
  for(const row of battles){
    const parsed=JSON.parse(row.state_json) as {participants?:Record<string,BattleParticipant>};
    for(const participant of Object.values(parsed.participants??{})){
      const matches=pokemonId!==null
        ?participant.pokemonId===pokemonId
        :!participant.pokemonId&&participant.trainerId===tid;
      if(matches){
        battleMatch={id:row.id,revision:row.revision,state:parsed,participant};
        break;
      }
    }
    if(battleMatch)break;
  }

  const hpCurrent=battleMatch&&typeof battleMatch.participant.hpCurrent==='number'
    ?battleMatch.participant.hpCurrent
    :subject.hpCurrent;
  const willCurrent=battleMatch&&typeof battleMatch.participant.willCurrent==='number'
    ?battleMatch.participant.willCurrent
    :subject.willCurrent;
  if(typeof hpCurrent!=='number'||typeof willCurrent!=='number'||hpCurrent<1||willCurrent<1)
    fail(409,'INSUFFICIENT_WILL','Volontà insufficiente.');

  const willAfter=willCurrent-1;
  subject.willCurrent=willAfter;
  if(battleMatch)battleMatch.participant.willCurrent=willAfter;

  const dice=Array.from({length:pool},rollDie);
  const rawSuccesses=countActivitySuccesses(dice);
  const will={
    before:willCurrent,
    after:willAfter,
    spent:1,
    automatic:1,
    protected:true,
    pokemonId,
    trainerId:tid,
  };
  const finalized=finalizeSkillRoll({pool,dice,successes:rawSuccesses},will);
  const response={id:0,roll:finalized.roll};
  const receiptId=crypto.randomUUID();
  const written=`EXISTS(SELECT 1 FROM activity_skill_rolls WHERE id=?)`;
  const battleGuard=battleMatch
    ?`AND EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND revision=? AND status IN ('active','paused'))`
    :'';
  const battleGuardArgs=battleMatch?[c,battleMatch.id,battleMatch.revision]:[];

  const writes=[
    db.prepare(`INSERT INTO activity_skill_rolls(id,campaign,trainer,account,request_id,fingerprint,response)
      SELECT ?,?,?,?,?,?,? WHERE ${activeTrainer}
        AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
        ${battleGuard}
      ON CONFLICT(campaign,account,request_id) DO NOTHING`)
      .bind(receiptId,c,t,account.id,requestId,fingerprint,JSON.stringify(response),
        c,account.id,t,member.revision,c,t,roster.revision,...battleGuardArgs),
    db.prepare(`UPDATE roster SET state=?,revision=revision+1 WHERE campaign=? AND trainer=? AND ${written}`)
      .bind(JSON.stringify(state),c,t,receiptId),
    db.prepare(`INSERT INTO dice_rolls(campaign_id,trainer_id,user_email,module_id,action_name,dice_count,results_json,successes,outcome)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${written}`)
      .bind(c,tid,account.email,'ACTIVITY',finalized.actionName,pool,JSON.stringify(dice),finalized.roll.successes,finalized.outcome,receiptId),
    db.prepare(`UPDATE activity_skill_rolls SET response=json_set(response,'$.id',
      (SELECT id FROM dice_rolls WHERE campaign_id=? AND trainer_id=? ORDER BY id DESC LIMIT 1)) WHERE id=?`)
      .bind(c,tid,receiptId),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${written}`)
      .bind(c,account.id,'activity.skill_roll/'+receiptId,receiptId),
  ];
  if(battleMatch){
    writes.push(
      db.prepare(`UPDATE battle_encounters SET state_json=?,revision=revision+1 WHERE campaign=? AND id=? AND ${written}`)
        .bind(JSON.stringify(battleMatch.state),c,battleMatch.id,receiptId),
    );
  }
  const results=await db.batch(writes);
  if(!results[0].meta.changes){
    const raced=await savedReceipt(db,c,account.id,requestId);
    if(raced)return replay(raced,fingerprint);
    fail(409,'SKILL_ROLL_CONFLICT','Stato modificato. Riprova la prova.');
  }
  response.id=Number(results[2].meta.last_row_id);
  return response;
}

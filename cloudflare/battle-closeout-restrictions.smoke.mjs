import assert from 'node:assert/strict';
import {
  checkCloseoutUsage,
  recordCloseoutAttempt,
  recordCloseoutSuccess
} from './battle-closeout-restrictions.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

// 1. Provocazione (Taunt)
{
  const state=deepFreeze({round:3,closeout:{'10':{supportUntil:3}}});
  const blocked=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'swords-dance'}),
    move:deepFreeze({id:1,category:'support'})
  });
  assert.equal(blocked.status,'blocked');
  assert.equal(blocked.restriction,'taunt');
  assert.equal(blocked.reason,'Provocazione impedisce di usare mosse di supporto.');

  // Allowed for attacking move
  const allowed=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'tackle'}),
    move:deepFreeze({id:2,category:'physical'})
  });
  assert.equal(allowed.status,'allowed');

  // Expired after supportUntil
  const expired=checkCloseoutUsage({
    state:deepFreeze({round:4,closeout:{'10':{supportUntil:3}}}),
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'swords-dance'}),
    move:deepFreeze({id:1,category:'support'})
  });
  assert.equal(expired.status,'allowed');
}

// 2. Attaccalite (Torment)
{
  const state=deepFreeze({
    round:5,
    closeout:{'10':{previousRoundUntil:5,attempted:{'flamethrower':4,'thunderbolt':3}}}
  });
  const blocked=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'flamethrower'}),
    move:deepFreeze({id:53,category:'special'})
  });
  assert.equal(blocked.status,'blocked');
  assert.equal(blocked.restriction,'torment');

  // Different move (used 2 rounds ago) is allowed
  const allowed=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'thunderbolt'}),
    move:deepFreeze({id:85,category:'special'})
  });
  assert.equal(allowed.status,'allowed');

  // Struggle bypasses restrictions
  const struggle=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'flamethrower'}),
    move:deepFreeze({id:53,category:'special'}),
    struggle:true
  });
  assert.equal(struggle.status,'allowed');
}

// 3. Esclusiva (Imprison) - opponentCardsByPokemonId & KO/inactive bypass
{
  const state=deepFreeze({
    round:2,
    participants:{
      'p:1':{key:'p:1',team:'blu',active:true,pokemonId:10},
      'p:2':{key:'p:2',team:'rossi',active:true,pokemonId:20},
      'p:3':{key:'p:3',team:'blu',active:true,pokemonId:30}
    },
    closeout:{'20':{imprison:true},'30':{imprison:true}}
  });
  const oppCards=deepFreeze({
    '20':{hpCurrent:8,moves:[{id:99,moveId:500,isLearned:true},{id:98,moveId:501,isLearned:false}]},
    '30':{hpCurrent:8,moves:[{id:77,moveId:600,isLearned:true}]}
  });
  const blocked=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'shadow-ball'}),
    move:deepFreeze({id:12,moveId:500,category:'special'}),
    opponentCardsByPokemonId:oppCards
  });
  assert.equal(blocked.status,'blocked');
  assert.equal(blocked.restriction,'imprison');
  assert.equal(blocked.blockerKey,'p:2');
  assert.equal(blocked.blockerPokemonId,20);

  // Unlearned move on opponent is NOT blocked
  const unlearned=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'psychic'}),
    move:deepFreeze({id:13,moveId:501,category:'special'}),
    opponentCardsByPokemonId:oppCards
  });
  assert.equal(unlearned.status,'allowed');

  // KO opponent does NOT block
  const koOpp=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'shadow-ball'}),
    move:deepFreeze({id:12,moveId:500,category:'special'}),
    opponentCardsByPokemonId:deepFreeze({'20':{hpCurrent:0,moves:[{id:99,moveId:500,isLearned:true}]}})
  });
  assert.equal(koOpp.status,'allowed');

  // Same-team imprison does NOT block
  const ally=checkCloseoutUsage({
    state,
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card:deepFreeze({hpCurrent:10,moves:[]}),
    rules:deepFreeze({slug:'ally-move'}),
    move:deepFreeze({id:14,moveId:600,category:'special'}),
    opponentCardsByPokemonId:oppCards
  });
  assert.equal(ally.status,'allowed');
}

// 4. Ultimascelta (Last Resort) + recordCloseoutSuccess
{
  const card=deepFreeze({
    hpCurrent:10,
    moves:[
      {id:1,isLearned:true},
      {id:2,isLearned:true},
      {id:3,isLearned:false},
      {id:4,isLearned:true}
    ]
  });
  const rules=deepFreeze({
    slug:'last-resort',
    mechanicsProfile:{mechanics:[{kind:'moveRestriction',mode:'allOtherMoves'}]}
  });
  const blocked=checkCloseoutUsage({
    state:deepFreeze({round:2,closeout:{'10':{successful:{'1':true}}}}),
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card,rules,move:deepFreeze({id:4,category:'physical'})
  });
  assert.equal(blocked.status,'blocked');
  assert.equal(blocked.restriction,'lastResort');
  assert.equal(blocked.missingMoveId,2);

  // Record move 2 success (stagedDamage effect !== null)
  const recImm=recordCloseoutSuccess({
    closeout:deepFreeze({'10':{successful:{'1':true}}}),
    source:deepFreeze({pokemonId:10}),
    hasVictim:true,
    move:deepFreeze({id:2}),
    stagedDamage:{details:{effect:null}}
  });
  assert.equal(recImm.applied,false);

  const recOk=recordCloseoutSuccess({
    closeout:deepFreeze({'10':{successful:{'1':true}}}),
    source:deepFreeze({pokemonId:10}),
    hasVictim:true,
    move:deepFreeze({id:2}),
    stagedDamage:{details:{effect:1}}
  });
  assert.equal(recOk.applied,true);
  assert.deepEqual(recOk.nextCloseout['10'].successful,{'1':true,'2':true});

  const allowed=checkCloseoutUsage({
    state:deepFreeze({round:2,closeout:recOk.nextCloseout}),
    member:deepFreeze({key:'p:1',team:'blu',pokemonId:10}),
    card,rules,move:deepFreeze({id:4,category:'physical'})
  });
  assert.equal(allowed.status,'allowed');
}

// 5. recordCloseoutAttempt: history, lastMiss, Echo stacking & reset, consumption
{
  const initial=deepFreeze({
    round:2,
    closeout:{
      '10':{
        echo:1,
        laserFocus:true,
        electrify:true,
        electricCharge:true,
        attempted:{'tackle':1}
      }
    }
  });

  // Echoed Voice stacks echo, clears laserFocus/electrify, keeps electricCharge (Normal type, no flag)
  const echo1=recordCloseoutAttempt({
    state:initial,
    source:deepFreeze({pokemonId:10}),
    pending:deepFreeze({move:{category:'special',type:'Normale'},roll:{passed:false}}),
    rules:deepFreeze({slug:'echoed-voice'})
  });
  assert.equal(echo1.applied,true);
  assert.equal(echo1.echoBefore,1);
  assert.equal(echo1.echoAfter,2);
  assert.equal(echo1.lastMiss,true);
  assert.equal(echo1.actionRound,2);
  assert.equal(echo1.nextRecord?.attempted?.['echoed-voice'],2);
  assert.equal(echo1.nextRecord?.attempted?.tackle,1);
  assert.equal(echo1.nextRecord?.laserFocus,undefined);
  assert.equal(echo1.nextRecord?.electrify,undefined);
  assert.equal(echo1.nextRecord?.electricCharge,true);
  assert.deepEqual(echo1.consumed,['laserFocus','electrify']);

  // Support move does NOT consume laserFocus, electrify or electricCharge, and resets Echo
  const support=recordCloseoutAttempt({
    state:initial,
    source:deepFreeze({pokemonId:10}),
    pending:deepFreeze({move:{category:'support',type:'Elettro'}}),
    rules:deepFreeze({slug:'thunder-wave'})
  });
  assert.equal(support.lastMiss,false);
  assert.equal(support.nextRecord?.echo,undefined);
  assert.equal(support.nextRecord?.laserFocus,true);
  assert.equal(support.nextRecord?.electrify,true);
  assert.equal(support.nextRecord?.electricCharge,true);
  assert.deepEqual(support.consumed,['echo']);

  // Electric damaging move consumes electricCharge + laserFocus + electrify + resets Echo
  const elec=recordCloseoutAttempt({
    state:deepFreeze({round:3,closeout:echo1.nextCloseout}),
    source:deepFreeze({pokemonId:10}),
    pending:deepFreeze({move:{category:'special',type:'Elettro'},roll:{passed:true}}),
    rules:deepFreeze({slug:'thunderbolt'})
  });
  assert.equal(elec.lastMiss,false);
  assert.equal(elec.nextRecord?.echo,undefined);
  assert.equal(elec.nextRecord?.electricCharge,undefined);
  assert.deepEqual(elec.consumed,['echo','electricCharge']);

  // closeoutElectricCharge flag consumes electricCharge even on non-Electric move
  const flag=recordCloseoutAttempt({
    state:initial,
    source:deepFreeze({pokemonId:10}),
    pending:deepFreeze({move:{category:'physical',type:'Normale',closeoutElectricCharge:true},roll:{passed:true}}),
    rules:deepFreeze({slug:'tera-blast'})
  });
  assert.equal(flag.nextRecord?.electricCharge,undefined);
  assert.ok(flag.consumed.includes('electricCharge'));

  // Already counted & missing pokemonId skip cleanly
  const counted=recordCloseoutAttempt({
    state:initial,
    source:deepFreeze({pokemonId:10}),
    pending:deepFreeze({counted:true,move:{category:'physical'}}),
    rules:deepFreeze({slug:'tackle'})
  });
  assert.equal(counted.applied,false);
  assert.equal(counted.skippedReason,'already_counted');

  const noPid=recordCloseoutAttempt({
    state:initial,
    source:deepFreeze({pokemonId:0}),
    pending:deepFreeze({move:{category:'physical'}}),
    rules:deepFreeze({slug:'tackle'})
  });
  assert.equal(noPid.applied,false);
  assert.equal(noPid.skippedReason,'no_pokemon_id');
}

console.log('battle-closeout-restrictions smoke OK');

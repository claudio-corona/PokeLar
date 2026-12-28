import assert from 'node:assert/strict';
import {
  hasMegaForm,
  planEndMega,
  planMegaCheck,
  planMegaTransition
} from './battle-mega-state.ts';

function deepFreeze(value){
  if(value&&typeof value==='object'&&!Object.isFrozen(value)){
    Object.freeze(value);
    for(const v of Object.values(value))deepFreeze(v);
  }
  return value;
}

const member=deepFreeze({key:'p:1',name:'Charizard',team:'blu',active:true,pokemonId:10,trainerId:7});
const profile=deepFreeze({speciesId:10034,name:'Mega Charizard X',abilityId:181});
const baseState=deepFreeze({
  round:2,turnSequence:1,activeKey:'p:1',
  pending:{},megaUsed:{},megaRequests:{},battleForms:{},transformations:{},
  heldOverrides:{},conditions:{'p:1':{burn:{grade:1}}},
  will:{'p:1':{spentLast:false}},flinchRound:{'p:1':2},
  illusions:{'p:1':{name:'Pidgey'}},
  combatEffects:{'p:1':{lethalHp:2,stabilized:true}},
  participants:{'p:1':member}
});

// 1. planMegaCheck rejects missing device/stone/will, approves complete input
const badCheck=planMegaCheck({
  state:deepFreeze({...baseState,megaUsed:{'7':99}}),
  member,
  card:deepFreeze({hpCurrent:10,willCurrent:0,speciesId:6}),
  hasCatalogLinks:true,deviceEquipped:false,deviceValid:false,
  stoneId:0,stoneMatchesLink:false,equipmentLinked:false,
  formProfile:null,formReasons:['Configura la scheda Mega.']
});
assert.equal(badCheck.profile,null);
assert.ok(badCheck.reasons.length>=5);

const okCheck=planMegaCheck({
  state:baseState,member,
  card:deepFreeze({hpCurrent:10,willCurrent:2,speciesId:6}),
  hasCatalogLinks:true,deviceEquipped:true,deviceValid:true,
  stoneId:50,stoneMatchesLink:true,equipmentLinked:true,
  formProfile:profile
});
assert.deepEqual(okCheck.reasons,[]);
assert.equal(okCheck.profile?.name,'Mega Charizard X');

// 2. Request transition
const req=planMegaTransition({
  battleStatus:'active',master:false,request:true,check:okCheck,
  state:baseState,member,
  originalCard:deepFreeze({hpCurrent:10,willCurrent:2,hpMax:10,willMax:5})
});
assert.equal(req.status,'requested');
assert.deepEqual(req.nextMegaRequests['p:1'],[2,1]);

// 3. Bond confirmation gate
const unconfirmed=planMegaTransition({
  battleStatus:'active',master:true,request:false,bondConfirmed:false,check:okCheck,
  state:baseState,member,
  originalCard:deepFreeze({hpCurrent:10,willCurrent:2,hpMax:10,willMax:5}),
  megaAbility:deepFreeze({abilityId:181,slug:'tough-claws'})
});
assert.equal(unconfirmed.status,'error');

// 4. Activation saves originals, clears wounds/conditions, deducts 1 Will
const act=planMegaTransition({
  battleStatus:'active',master:true,request:false,bondConfirmed:true,check:okCheck,
  state:baseState,member,
  originalCard:deepFreeze({hpCurrent:10,willCurrent:1,hpMax:10,willMax:5}),
  megaAbility:deepFreeze({abilityId:181,slug:'tough-claws',name:'Unghiedure'}),
  megaCardVitals:deepFreeze({hpMax:12,willMax:6})
});
assert.equal(act.status,'activated');
assert.equal(act.willChange.before,1);
assert.equal(act.willChange.after,0);
assert.equal(hasMegaForm(act.nextState,10),true);
assert.deepEqual(act.nextState.conditions['p:1'],{});
assert.equal(act.nextState.combatEffects['p:1'].lethalHp,undefined);
assert.equal(act.nextState.megaUsed['7'],10);
assert.equal(act.nextState.battleForms['10'].mega.originalWill.spentLast,true);

// 5. End Mega restores originals and flags exhaustion when hp or will <= 0
const exhaustedState=deepFreeze({
  ...act.nextState,
  battleForms:{
    '10':{
      ...act.nextState.battleForms['10'],
      mega:{
        ...act.nextState.battleForms['10'].mega,
        vitals:{status:'Sano',hp:0,will:2}
      }
    }
  }
});
const ended=planEndMega(exhaustedState);
assert.equal(hasMegaForm(ended.nextState,10),false);
assert.equal(ended.nextState.megaRestored['10'],true);
assert.deepEqual(ended.nextState.conditions['p:1'],{burn:{grade:1}});
assert.equal(ended.nextState.combatEffects['p:1'].lethalHp,2);
assert.deepEqual(ended.exhausted,['Charizard']);
assert.deepEqual(ended.zeroHpPokemonIds,[10]);

console.log('battle-mega-state smoke OK');

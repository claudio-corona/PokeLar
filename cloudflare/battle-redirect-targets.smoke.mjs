import assert from 'node:assert/strict';
import {resolveRedirectTargets} from './battle-redirect-targets.ts';

const source={key:'p1',team:'A',active:true,pokemonId:1};
const baseParticipants=[
  {member:{key:'p2',team:'B',active:true,pokemonId:2},card:{hpCurrent:10,types:'Normale'}},
  {member:{key:'p3',team:'B',active:true,pokemonId:3},card:{hpCurrent:10,types:'Elettro',abilities:['lightning-rod']}},
];

// Lightning Rod redirects single-target Electric move
assert.deepEqual(
  resolveRedirectTargets({
    round:1,
    source,
    attacker:{types:'Elettro'},
    move:{type:'Elettro',category:'Speciale'},
    ruleTarget:'Un bersaglio',
    targets:['p2'],
    participants:baseParticipants,
  }),
  {ok:true,targets:['p3'],redirected:true}
);

// Snipe Shot ignores redirection
assert.deepEqual(
  resolveRedirectTargets({
    round:1,
    source,
    attacker:{types:'Acqua'},
    move:{type:'Elettro',category:'Speciale'},
    ruleSlug:'snipe-shot',
    ruleTarget:'Un bersaglio',
    targets:['p2'],
    participants:baseParticipants,
  }),
  {ok:true,targets:['p2'],redirected:false}
);

// Grass attacker ignores Rage Powder
assert.deepEqual(
  resolveRedirectTargets({
    round:1,
    source,
    attacker:{types:'Erba'},
    move:{type:'Normale',category:'Fisica'},
    ruleTarget:'single-target',
    targets:['p2'],
    participants:baseParticipants,
    redirectEffects:{p3:{round:1,slug:'rage-powder'}},
  }),
  {ok:true,targets:['p2'],redirected:false}
);

// Multiple interceptors require Master choice
const multi=resolveRedirectTargets({
  round:1,
  source,
  attacker:{types:'Normale'},
  move:{type:'Elettro',category:'Speciale'},
  ruleTarget:'single-target',
  targets:['p2'],
  participants:[
    {member:{key:'p2',team:'B',active:true,pokemonId:2},card:{hpCurrent:10}},
    {member:{key:'p3',team:'B',active:true,pokemonId:3},card:{hpCurrent:10,abilities:['lightning-rod']}},
    {member:{key:'p4',team:'B',active:true,pokemonId:4},card:{hpCurrent:10}},
  ],
  redirectEffects:{p4:{round:1,slug:'follow-me'}},
});
assert.equal(multi.ok,false);
assert.deepEqual(multi.candidates,['p3','p4']);

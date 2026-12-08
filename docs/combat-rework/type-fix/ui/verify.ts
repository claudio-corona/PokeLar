import { pokemonTypes,typeModifier,type PokemonType } from './src/data/typeEffectiveness';
import { matchupGroups,selectPrimary,selectSecondary } from './src/components/typeMatchupView';
import { damagePoolLines,conditionPenaltyText,effectivenessLines } from './src/components/battle/combatLogView';
let n=0;
function eq(a:unknown,b:unknown,label:string){n++;if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(label+': '+JSON.stringify([a,b]));}
for(const primary of pokemonTypes)for(const secondary of ['',...pokemonTypes.filter(t=>t!==primary)] as (PokemonType|'')[]){
  const groups=matchupGroups({primary,secondary});const defense=secondary?[primary,secondary]:[primary];
  eq(groups.flatMap(g=>g.types).length,18,'all types');
  eq(new Set(groups.flatMap(g=>g.types.map(t=>t.key))).size,18,'no duplicate');
  for(const a of pokemonTypes)eq(groups.find(g=>g.types.some(t=>t.key===a))?.modifier,typeModifier(a,defense),'matrix parity '+a);
  eq(selectSecondary({primary,secondary},primary).secondary,'','no duplicate secondary');
  if(secondary)eq(selectPrimary({primary,secondary},secondary).secondary,'','clear conflicting secondary');
}
const sc=matchupGroups({primary:'bug',secondary:'flying'});
eq(sc.find(g=>g.modifier===-2)?.types.map(t=>t.key),['grass','fighting'],'Scyther');
eq(sc.find(g=>g.modifier===2)?.types.map(t=>t.key),['rock'],'Scyther rock');
eq(sc.find(g=>g.modifier===null)?.types.map(t=>t.key),['ground'],'Scyther immunity');
const steel=matchupGroups({primary:'steel',secondary:''});
for(const t of ['psychic','flying'])eq(steel.find(g=>g.modifier===-1)?.types.some(x=>x.key===t),true,'corrected steel');
eq(conditionPenaltyText({conditionPenalty:1,conditionPenaltyLabel:'Confusione'}),'Confusione −1 successo','named');
eq(conditionPenaltyText({conditionPenalty:2}),'Condizioni −2 successi','legacy');
eq(conditionPenaltyText({conditionPenalty:0}),null,'no penalty');
eq(damagePoolLines({}),[],'legacy missing');
eq(damagePoolLines({fixedDamage:2,defense:9}),[{label:'Danno fisso',value:'2'}],'fixed');
eq(damagePoolLines({beforeDefense:5,poolModifiers:{stab:1,critical:0,Peso:1},defense:3,damageRoll:{pool:4}}).map(l=>l.value),['5','+1','+1','−3','4'],'pool recorded');
eq(damagePoolLines({beforeDefense:5,baseBreakdown:[{label:'Forza',value:4},{label:'Potenza',value:1}]}).map(l=>l.value),['5','4','1'],'server base breakdown');
eq(effectivenessLines({effect:-2}),[{label:'Efficacia finale',value:'−2'}],'legacy no invented types');
eq(effectivenessLines({effect:null}),[{label:'Efficacia finale',value:'Immunità'}],'immune');
eq(effectivenessLines({effect:0,typeBreakdown:{attackLabel:'Lotta',contributions:[{label:'Coleottero',modifier:-1},{label:'Roccia',modifier:1}]}}).map(x=>x.value),['0','Lotta','−1','+1'],'mixed type');
eq(effectivenessLines({effect:1,typeBreakdown:{note:'Override Master'}}).length,2,'override no fabricated chart');
console.log(`TS: ${n} assertions PASS`);

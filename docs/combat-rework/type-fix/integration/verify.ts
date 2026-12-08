import {damagePoolLines,effectivenessLines,conditionPenaltyText} from './combatLogView';
let n=0;function eq(a:unknown,b:unknown){n++;if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify([a,b]));}
const d={beforeDefense:5,baseBreakdown:[{label:'Forza',value:4},{label:'Potenza effettiva',value:1}],baseNote:'Riserva indicata coincidente con la formula calcolata.',poolModifiers:{stab:1,'Meccanica mossa':1},mechanicBreakdown:[{label:'Peso del bersaglio',value:1}],defense:3,fullPool:4,damageRoll:{pool:4},effect:-2,typeBreakdown:{attackLabel:'Lotta',contributions:[{label:'Coleottero',modifier:-1},{label:'Volante',modifier:-1}],note:'Contributi della tabella prima di eventuali eccezioni.'}};
eq(damagePoolLines(d).map(l=>l.value),['5',d.baseNote,'4','1','+1','+1','+1','−3','4','4']);
eq(effectivenessLines(d).map(l=>l.value),['−2','Lotta','−1','−1',d.typeBreakdown.note]);
eq(conditionPenaltyText({conditionPenalty:1,conditionPenaltyLabel:'Confusione'}),'Confusione −1 successo');
eq(conditionPenaltyText({conditionPenalty:1}),'Condizioni −1 successo');
eq(damagePoolLines({fixedDamage:2,fullPool:9}),[{label:'Danno fisso',value:'2'}]);
eq(damagePoolLines({}),[]);eq(effectivenessLines({}),[]);eq(effectivenessLines({effect:0}),[{label:'Efficacia finale',value:'0'}]);
console.log(`TS: ${n} assertions PASS`);

// Presentation only: use resolved, authorized event snapshots. Never recalculate damage.
export type Line = {label:string; value:string};
export type TypeContribution = {label:string; modifier:number|null};
export type TypeSnapshot = {attackLabel?:string; contributions?:TypeContribution[]; note?:string};
export type DamageDetails = {luckyPower?:number; beforeDefense?:number; baseBreakdown?:{label:string; value:number}[]; defense?:number; poolModifiers?:Record<string,number>; fixedDamage?:number; damageRoll?:{pool?:number}; additionalDice?:number; fullPool?:number; baseNote?:string; mechanicBreakdown?:{label:string;value:number}[]; effect?:number|null; typeBreakdown?:TypeSnapshot; abilityImmunity?:string|null};
const labels:Record<string,string> = {stab:'STAB',critical:'Critico',situational:'Circostanze',meteo:'Meteo',tecnico:'Tecnico',Peso:'Peso', 'Meccanica mossa':'Meccanica della mossa'};
const signed=(n:number)=>n>0?`+${n}`:n<0?`−${Math.abs(n)}`:'0';
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
export function damagePoolLines(d:DamageDetails):Line[] {
  if(finite(d.fixedDamage))return [{label:'Danno fisso',value:String(d.fixedDamage)}];
  const lines:Line[]=[];
  if(finite(d.luckyPower))lines.push({label:'Danno Lucky · Potenza fissa',value:'+'+d.luckyPower+' PS'});
  if(finite(d.beforeDefense)) lines.push({label:'Riserva base',value:String(d.beforeDefense)});
  for(const entry of d.baseBreakdown??[])if(finite(entry.value))lines.push({label:`Base · ${entry.label}`,value:String(entry.value)});
  for(const [key,n] of Object.entries(d.poolModifiers??{}))if(finite(n)&&n!==0)lines.push({label:labels[key]??key,value:signed(n)});
  for(const entry of d.mechanicBreakdown??[])if(finite(entry.value))lines.push({label:`Dettaglio già incluso · ${entry.label}`,value:signed(entry.value)});
  if(d.baseNote)lines.push({label:'Nota riserva',value:d.baseNote});
  if(finite(d.defense))lines.push({label:finite(d.luckyPower)?'Difesa sui PS':'Difesa applicata',value:signed(-d.defense)});
  if(finite(d.fullPool))lines.push({label:'Riserva effettiva',value:String(d.fullPool)});
  if(finite(d.additionalDice))lines.push({label:'Dadi aggiuntivi per questo bersaglio',value:String(d.additionalDice)});
  if(finite(d.damageRoll?.pool))lines.push({label:'Dadi registrati',value:String(d.damageRoll!.pool)});
  return lines;
}
export function conditionPenaltyText(roll:{conditionPenalty?:number;conditionPenaltyLabel?:string}):string|null {
  if(!finite(roll.conditionPenalty)||roll.conditionPenalty<=0)return null;
  return `${roll.conditionPenaltyLabel?.trim()||'Condizioni'} −${roll.conditionPenalty} ${roll.conditionPenalty===1?'successo':'successi'}`;
}
export function effectivenessLines(d:DamageDetails):Line[] {
  if(d.effect===undefined)return [];
  const lines:Line[]=[{label:'Efficacia finale',value:d.effect===null?'Immunità':signed(d.effect)}];
  const snapshot=d.typeBreakdown;
  if(snapshot?.attackLabel)lines.push({label:'Tipo effettivo della mossa',value:snapshot.attackLabel});
  for(const c of snapshot?.contributions??[])lines.push({label:c.label,value:c.modifier===null?'Immunità':signed(c.modifier)});
  if(snapshot?.note)lines.push({label:'Precisazione',value:snapshot.note});
  if(d.abilityImmunity)lines.push({label:'Immunità da abilità',value:d.abilityImmunity});
  return lines;
}

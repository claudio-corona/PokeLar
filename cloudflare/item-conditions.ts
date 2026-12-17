const slug=(name:string)=>name.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const aliases:Record<string,string[]>={
  poison:['avvelenato','avvelenata','avvelenamento','poisoned'],
  toxic:['intossicato','intossicata','intossicazione','badly-poisoned','avvelenamento-grave','iperavvelenamento'],
  paralysis:['paralisi','paralizzato','paralizzata'],
  sleep:['sonno','addormentato','addormentata'],
  freeze:['congelato','congelata','congelamento','frozen'],
  burn:['bruciatura-di-1-grado','bruciatura-di-primo-grado','ustione','ustionato','ustionata','bruciatura','bruciato','bruciata','scottatura-i','scottatura-di-primo-grado'],
  majorBurn:['bruciatura-di-2-grado','bruciatura-di-secondo-grado','second-degree-burn','scottatura-ii','scottatura-di-secondo-grado'],
  severeBurn:['bruciatura-di-3-grado','bruciatura-di-terzo-grado','third-degree-burn','scottatura-iii','scottatura-di-terzo-grado'],
  confusion:['confusione','confuso','confusa'],
  flinch:['tentennamento'],
  attraction:['innamoramento','infatuazione'],
  disable:['inibizione']
};
const labels:Record<string,string>={poison:'Avvelenamento',toxic:'Avvelenamento grave',paralysis:'Paralisi',
  sleep:'Sonno',freeze:'Congelamento',burn:'Scottatura I',majorBurn:'Scottatura II',severeBurn:'Scottatura III',
  confusion:'Confusione',flinch:'Tentennamento',attraction:'Innamoramento',disable:'Inibizione'};
const conditionByLabel=new Map(Object.entries(aliases).flatMap(([key,names])=>[key,...names].map(name=>[slug(name),key])));
export function removeCondition(status:string,condition:string){
  const before=status.split(/\s*[,;|/]\s*/u).filter(Boolean);
  const remaining=before.filter(value=>conditionByLabel.get(slug(value))!==condition);
  return before.length===remaining.length?null:{status:remaining.join(', ')||'Sano',label:labels[condition]};
}
const ailments=['burn','majorBurn','severeBurn','freeze','paralysis','poison','toxic','sleep'];
const berryConditions=new Map([
  ['baccafrangia',['freeze']],['baccaliegia',['paralysis']],['baccacastagna',['sleep']],
  ['baccapesca',['poison']],['baccakaki',['confusion']],['baccapera',['burn','majorBurn']],
  ['baccalum',ailments]
]);
export function berryEffects(name:string){
  const key=slug(name);
  return {hp:key==='baccarancia'?1:key==='baccacedro'?3:0,conditions:berryConditions.get(key)??[]};
}

const medicineConditions=new Map([
  ['antidoto',['poison','toxic']],['antigelo',['freeze']],['antiparalisi',['paralysis']],
  ['sveglia',['sleep']],['antisoporifero',['sleep']],['risveglio',['sleep']],
  ['antiscottatura',['burn','majorBurn','severeBurn']],['antiscottature',['burn','majorBurn','severeBurn']],
  ['cura-totale',ailments],['polvocura',ailments],['ricarica-totale',ailments],['pozione-max',[]]
]);
export function medicineCures(name:string){
  return medicineConditions.get(slug(name));
}

import { ArrowDown, ArrowUp, BookOpen, Clock, Crosshair, Dices, Heart, ShieldAlert, Tag, Zap } from 'lucide-react';
import { canonicalMoveProperty, movePropertyMeaning, normalizeMoveProperty, splitMoveProperties, type ItalianMoveEntry } from '../data/encyclopediaData';

const attributes: Record<string,string> = {
  str:'Forza', dex:'Destrezza', vit:'Vitalità', spe:'Speciale', ins:'Intuito', defense:'Difesa', specialDefense:'Difesa speciale',
};
const conditions: Record<string,string> = {
  burn:'Scottatura I', majorBurn:'Scottatura II', severeBurn:'Scottatura III', paralysis:'Paralisi',
  poison:'Avvelenamento', toxic:'Avvelenamento grave', freeze:'Congelamento', confusion:'Confusione', flinch:'Tentennamento', sleep:'Sonno',
};
const weatherNames: Record<string,string> = {sun:'sole cocente',rain:'pioggia',sandstorm:'tempesta di sabbia',hail:'grandine',snow:'neve'};
const terrains: Record<string,string> = {electric:'Campo Elettrico',grass:'Campo Erboso',fairy:'Campo Nebbioso',psychic:'Campo Psichico'};
const healNames: Record<string,string> = {minor:'Cura minore',basic:'Cura base',complete:'Cura completa'};

function conditionsOf(when: unknown): string {
  if (!when || typeof when !== 'object') return '';
  return Object.entries(when).map(([key,value]) => {
    switch (key) {
      case 'weather': return weatherNames[String(value)] ?? 'meteo previsto dalla mossa';
      case 'weatherIn': return Array.isArray(value) ? value.map(name=>weatherNames[name] ?? name).join(' oppure ') : '';
      case 'terrain': return terrains[String(value)] ?? 'terreno previsto dalla mossa';
      case 'userHasHeldItem': return value ? 'utilizzatore con strumento tenuto' : 'utilizzatore senza strumento tenuto';
      case 'targetHasStatusCondition': return value ? 'bersaglio con una condizione di stato' : 'bersaglio senza condizioni di stato';
      case 'userHasStatusAilment': return value ? 'utilizzatore con un’alterazione di stato' : 'utilizzatore senza alterazioni di stato';
      case 'userWillEquals': return `utilizzatore a ${value} Volontà`;
      case 'userWillAtMostFraction': return Array.isArray(value) ? `Volontà dell’utilizzatore al massimo a ${value.join('/')} del totale` : '';
      case 'targetHpAtMostFraction': return Array.isArray(value) ? `PS del bersaglio al massimo a ${value.join('/')} del totale` : '';
      case 'targetConditionIn': return Array.isArray(value) ? `bersaglio con ${value.map(name=>conditions[name] ?? 'la condizione indicata').join(' oppure ')}` : '';
      default: return 'requisito indicato nel testo della mossa';
    }
  }).filter(Boolean).join(' e ');
}

const signed = (amount: number) => amount < 0 ? `−${-amount}` : `+${amount}`;
type Badge = { label: string; definition?: string; detail?: string; icon: typeof Tag };

export function MoveLegend({move, definitions, category, targetLimit, effectivePenalty}: {
  move?: ItalianMoveEntry; definitions: Map<string,string>; category?: string; targetLimit?: number | null; effectivePenalty?: number;
}) {
  const badges = new Map<string,Badge>();
  const add = (label: string, icon = Tag, detail?: string, definition = label) => {
    const key = canonicalMoveProperty(definition);
    const previous = badges.get(key);
    if (!previous) badges.set(key,{label,icon,detail,definition});
    else if (detail && !previous.detail?.includes(detail)) previous.detail = [previous.detail,detail].filter(Boolean).join(' · ');
  };
  if (category || move?.category) {
    const value = category || move?.category || '';
    add(/^(fisico|physical)$/i.test(value) ? 'Fisica' : /^(stato|status)$/i.test(value) ? 'Supporto' : value, Zap);
  }
  if (move?.target && normalizeMoveProperty(move.target)) add(move.target,Crosshair,targetLimit != null ? `Limite per rango · ${targetLimit}` : undefined);
  const penaltyText = String(move?.accuracyPenalty ?? '').trim();
  const basePenalty = /^[−-]?\d+$/.test(penaltyText) ? Math.abs(Number(penaltyText.replace('−','-'))) : null;
  if (basePenalty || effectivePenalty || basePenalty === null && penaltyText && !/^[-—]+$/.test(penaltyText)) {
    const catalog = basePenalty !== null ? `−${basePenalty} successi` : penaltyText;
    const label = `Bassa precisione ${catalog || '0 successi'}`;
    const detail = effectivePenalty != null && effectivePenalty !== basePenalty
      ? `Catalogo · ${catalog || '0 successi'}. Penalità della mossa nelle condizioni attuali · ${effectivePenalty ? `−${effectivePenalty}` : '0'} successi`
      : undefined;
    add(label,ShieldAlert,detail,'Bassa precisione');
  }
  const reaction = normalizeMoveProperty(move?.reaction ?? '');
  if (reaction) {
    const label = /tardiva|late/.test(reaction) ? 'Reazione tardiva' : 'Reazione';
    const number = reaction.match(/\d+$/)?.[0];
    add(number ? `${label} ${number}` : label,Clock,number ? undefined : move?.reaction ?? undefined,label);
  }
  if (move?.fixedDamage != null) add('Danno fisso',ShieldAlert,`Valore del catalogo · ${move.fixedDamage} PS`);
  for (const rule of move?.mechanicsJson?.mechanics ?? []) {
    const rounds = rule.durationRounds ?? rule.rounds;
    const cost = rule.kind === 'actionWillCost' ? rule.amount ?? rule.willCost : rule.willCost;
    if (typeof rounds === 'number' && rounds > 0) add('Durata in round',Clock,`${rounds} round · verifica la condizione nell’effetto della mossa`);
    if (typeof cost === 'number' && cost > 0) add('Costo in Volontà',Zap,`${cost} ${cost === 1 ? 'punto' : 'punti'} Volontà${rule.kind === 'actionWillCost' ? ' per le azioni del bersaglio' : ''}`);
    if (rule.duration === 'scene' || rule.scope === 'scene') add('Durata della scena',Clock);
    if (rule.duration === 'permanent' || rule.scope === 'permanent') add('Durata permanente',Clock);
    if (rule.kind === 'drain') add('Drenaggio',Heart,typeof rule.numerator === 'number' && typeof rule.denominator === 'number' ? `${rule.numerator}/${rule.denominator} dei PS sottratti · utilizzatore` : undefined);
    if (rule.kind === 'heal') {
      const label = healNames[String(rule.healClass)] ?? 'Cura';
      const alternatives = Array.isArray(rule.overrides) ? rule.overrides.flatMap(override =>
        override && typeof override.amount === 'number' ? [`oppure ${override.amount} PS se ${conditionsOf(override.when) || 'si applica la variante'}`] : []) : [];
      add(label,Heart,typeof rule.amount === 'number' && rule.amount > 0
        ? [`${rule.amount} PS · bersaglio`,...alternatives].join(' · ') : undefined);
      if (typeof rule.onActivationCondition === 'string' && conditions[rule.onActivationCondition]) {
        add('Condizioni di stato',ShieldAlert,`All’attivazione · utilizzatore · ${conditions[rule.onActivationCondition]}`);
      }
    }
    if (['damageDice','damageDiceScaled','repeatModifiers'].includes(rule.kind)) {
      const when = conditionsOf(rule.when);
      const alternatives = Array.isArray(rule.overrides) ? rule.overrides.flatMap(override =>
        override && typeof override.amount === 'number' ? [`oppure ${signed(override.amount)} dadi se ${conditionsOf(override.when) || 'si applica la variante'}`] : []) : [];
      add('Modificatori ai dadi di danno',Dices, rule.kind === 'damageDice' && typeof rule.amount === 'number'
        ? [`${signed(rule.amount)} dadi${when ? ` se ${when}` : ''}`,...alternatives].join(' · ') : undefined);
    }
    if (rule.kind === 'groundVulnerability' || (rule.outOfRange as {vulnerable?:boolean}|undefined)?.vulnerable) add('Vulnerabile',ShieldAlert);
    if (rule.kind === 'charge' && rule.outOfRange) add('Fuori portata durante la carica',Crosshair);
    if (rule.kind === 'weatherAccuracy' || rule.kind === 'fieldEffect' && rule.effect === 'weather') add('Meteo',Zap);
    if (typeof rule.condition === 'string' && ['requiresCondition','cureCondition'].includes(rule.kind)) {
      const condition = conditions[rule.condition];
      if (condition) add('Condizioni di stato',ShieldAlert,rule.kind === 'requiresCondition' ? `Richiede ${condition} sul bersaglio` : `Rimuove ${condition} dall’utilizzatore dopo la riuscita`);
    }
    if (rule.kind === 'masterMove') add('Risoluzione del Master',BookOpen);
  }
  const groups = move?.effectsJson?.groups ?? [];
  if (groups.some(group => group.chanceDice > 0)) add('Dadi probabilità',Dices);
  if (groups.some(group => group.chanceDice === 0)) add('Effetto automatico',Zap);
  if (groups.some(group => group.effects.some(effect => effect.kind === 'condition'))) add('Condizioni di stato',ShieldAlert);
  if (groups.some(group => group.effects.some(effect => typeof effect.amount === 'number'))) add('Bonus e malus agli attributi',Zap);
  for (const property of splitMoveProperties(move?.properties)) {
    const normalized = normalizeMoveProperty(property);
    if (badges.has('bassa precisione') && /^bassa precisione(?: |$)/.test(normalized)) continue;
    if (reaction && /^(reazione|late reaction|reaction)(?: |$)/.test(normalized)) continue;
    if (move?.fixedDamage != null && /^(danno fisso|fixed damage)(?: |$)/.test(normalized)) continue;
    add(property);
  }
  if (!badges.size && !groups.length && !move?.sourcePage) return null;
  return <div className="space-y-2 text-xs">
    <div className="flex flex-wrap gap-1">
      {[...badges].map(([key,badge]) => <details key={key} className="max-w-full">
        <summary className="cursor-pointer rounded border border-amber-500/40 bg-amber-950/40 px-1.5 py-0.5 text-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300">
          <badge.icon size={12} aria-hidden="true" className="mr-1 inline" />{badge.label}
        </summary>
        <div className="max-w-sm rounded border border-slate-700 bg-slate-950 p-2 text-slate-200">
          <p>{movePropertyMeaning(badge.definition ?? badge.label,definitions)}</p>{badge.detail && <p className="mt-1 text-cyan-200">{badge.detail}</p>}
        </div>
      </details>)}
      {move?.sourcePage && <span className="self-center text-slate-400"><BookOpen size={12} className="mr-1 inline" />Corebook p. {move.sourcePage}</span>}
    </div>
    {groups.map(group => <section key={group.id} className={`rounded border p-2 ${group.recipient==='user' ? 'border-blue-700/60 text-blue-200' : 'border-rose-700/60 text-rose-200'}`}>
      <p className="font-semibold">{group.recipient==='user' ? 'Utilizzatore' : 'Bersaglio risolto'} · {group.rollScope==='per_action' ? 'per azione' : 'per destinatario'}</p>
      <p>{group.chanceDice > 0 ? `${group.chanceDice}d6 probabilità · almeno un 6` : 'Effetto automatico'} dopo la riuscita e secondo le condizioni della mossa</p>
      <ul>{group.effects.map((effect,index) => <li key={index}>
        {effect.kind==='condition' ? conditions[effect.condition ?? ''] ?? 'Condizione di stato' :
          typeof effect.amount === 'number' && <>{effect.amount > 0 ? <ArrowUp className="inline" size={12} /> : <ArrowDown className="inline" size={12} />}
            {' '}{effect.amount > 0 ? 'Bonus' : 'Malus'} · {attributes[effect.stat ?? ''] ?? (effect.kind==='accuracy_dice' ? 'Dadi di precisione' : 'Successi di precisione')} {signed(effect.amount)}</>}
      </li>)}</ul>
    </section>)}
  </div>;
}

import type {BoundCampaignClient} from '../../services/campaignSession';
import type {CloudTrainerBundle} from '../../types/pokelar';
import type {ReactNode} from 'react';
import {BattleDialog} from './BattleBoard';
import { MoveLegend } from '../MoveLegend';
import { getPokemonSpriteUrl } from '../../utils/pokemonHelpers';
import { PokeballIcon } from '../PokeballIcon';
import { useEffect, useState } from 'react';
import { Backpack, Dices, Ellipsis, Footprints, Send, Shield, SkipForward, Swords, UserRound } from 'lucide-react';
import { explainPokeroleMoveDicePool, findMatchingMoveInEncyclopedia, normalizeMoveProperty } from '../../data/encyclopediaData';
import { masterField } from '../MasterRecordFields';
import { effectiveBattleSuccesses, emptyRoll, isSupportMove, nextBattleActionDifficulty, type Battle, type Combatant, type Roll } from './battleModel';
import { RollLine, tacticalButton, tacticTitle, TypeBadge } from './BattleView';
import { fetchAdminTrainerDetail, fetchMasterBootstrapFromCloudDb, type CloudMasterBootstrap } from '../../services/cloudDbClient';
import type { BorsaItem } from '../../types/pokelar';
import { HeldEquipmentDetails } from '../ItemEffects';
import { BattleWillControls, WillFateButton } from './BattleWill';
import { CombatActionInfo } from './CombatActionInfo';
import { moveReachLabel } from './actionPreview';

export function RollEditor({ roll, onChange, title = 'Lancio', fixedPool = false, fixedMode = false, fixedDifficulty, minimumDifficulty, damage = false, requireSuccesses = false, willReroll = false, allowWill = false, luckyChant = false }: {
  roll: Roll; onChange: (roll: Roll) => void; title?: string; fixedPool?: boolean; fixedMode?: boolean; fixedDifficulty?: number; minimumDifficulty?: number;
  damage?: boolean; requireSuccesses?: boolean; willReroll?: boolean; allowWill?: boolean; luckyChant?:boolean;
}) {
  return <fieldset className="space-y-2 rounded-xl border border-slate-800 bg-slate-950 p-2">
    <legend className="px-1 font-mono text-xs text-cyan-300"><Dices size={14} className="inline" /> {title}</legend>
    <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
      <label>Metodo<select className={masterField} value={roll.mode} disabled={fixedMode} onChange={(e) => onChange({ ...roll, mode: e.target.value as Roll['mode'] })}>
        <option value="digital">Digitale</option><option value="physical">Dadi fisici</option><option value="successes">Successi manuali</option></select></label>
      {([['pool','Riserva'],['difficulty','Soglia'],['automatic','Automatici']] as const).filter(([key]) => !damage || key === 'pool').map(([key,label]) =>
        <label key={key}>{label}<input type="number" min={key === 'difficulty' ? minimumDifficulty ?? 0 : 0} max={100} className={masterField}
          readOnly={key === 'pool' && fixedPool || key === 'difficulty' && fixedDifficulty != null}
          value={key === 'difficulty' ? fixedDifficulty ?? Math.max(roll.difficulty, minimumDifficulty ?? 0) : roll[key]}
          onChange={(e) => onChange({ ...roll, [key]:Number(e.target.value) })} /></label>)}
    </div>
    {roll.mode === 'physical' && <div>
      <div className="flex flex-wrap gap-1">{[1,2,3,4,5,6].map((face) => <button key={face} type="button" className={tacticalButton}
        disabled={roll.faces.length >= roll.pool} onClick={() => onChange({...roll,faces:[...roll.faces,face]})}>{face}</button>)}
        <button type="button" className={tacticalButton} onClick={() => onChange({...roll,faces:roll.faces.slice(0,-1)})}>⌫</button>
      </div>
      <input className={masterField} aria-label="Facce dei dadi" value={roll.faces.join(' ')} inputMode="numeric"
        onChange={(e) => onChange({...roll,faces:(e.target.value.match(/[1-6]/g) ?? []).map(Number)})} />
      {luckyChant && roll.faces.some(face=>face<4) && <label className="block text-xs">Fortuncanto · risultato di un dado ritirato
        <select className={masterField} value={roll.luckyRerollFace ?? ''} onChange={event=>onChange({...roll,luckyRerollFace:Number(event.target.value)||undefined})}>
          <option value="">Rinuncia al ritiro</option>{[1,2,3,4,5,6].map(face=><option key={face}>{face}</option>)}
        </select>
      </label>}
      {willReroll && roll.faces.some((face) => face < 4) && <label className="mt-1 block text-xs text-cyan-200">Nuovo risultato del dado fallito
        <select className={masterField} value={roll.willRerollFace ?? ''} onChange={(e) => onChange({ ...roll, willRerollFace: Number(e.target.value) || undefined })}>
          <option value="">Registra il dado ritirato</option>{[1,2,3,4,5,6].map((face) => <option key={face}>{face}</option>)}
        </select>
      </label>}
    </div>}
    {roll.mode === 'successes' && <>
      <label className="block text-xs">Successi effettivi
        <input className={masterField} type="number" min={0} max={100} value={roll.successes ?? ''} required={requireSuccesses} onChange={(e) => onChange({...roll,successes:e.target.value === '' && requireSuccesses ? undefined : Number(e.target.value)})} />
      </label>
      {allowWill && <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" checked={Boolean(roll.chanceDie)}
        onChange={(e) => onChange({ ...roll, chanceDie: e.target.checked })} /> Risultato di un Chance Die</label>}
      {willReroll && !roll.chanceDie && <p className="text-xs text-slate-400">Includi il risultato del dado ritirato al tavolo.</p>}
    </>}
    <input className={masterField} aria-label="Formula del lancio" placeholder="Formula del lancio" value={roll.formula} onChange={(e) => onChange({...roll,formula:e.target.value})} />
  </fieldset>;
}

const defenses = [['evade','Schivata'],['clash','Contrasto fisico'],['specialClash','Contrasto speciale']] as const;

const v6EvolutionMoves = new Set([150,776,151,127,889,319,590,307,346,593,724,703,793]);
export const v6Environments = {city:'Città · Elettro','city-steel':'Città · Acciaio',plain:'Pianura · Erba',forest:'Foresta · Coleottero','forest-poison':'Foresta · Veleno',water:'Acqua',mountain:'Montagna · Lotta','mountain-rock':'Montagna · Roccia',desert:'Deserto · Fuoco','desert-ground':'Deserto · Terra',snow:'Ghiaccio o neve',electric:'Campo Elettrico',grass:'Campo Erboso',fairy:'Campo Nebbioso',psychic:'Campo Psichico'};
export const v6TerrainIds = ['electric','grass','fairy','psychic'];
const environmentTypes: Record<string,string> = {electric:'Elettro',steel:'Acciaio',grass:'Erba',bug:'Coleottero',poison:'Veleno',water:'Acqua',fighting:'Lotta',rock:'Roccia',fire:'Fuoco',ground:'Terra',ice:'Ghiaccio',fairy:'Folletto',psychic:'Psico'};
const environmentEffects: Record<string,string> = {str:'Forza −2','burn-choice':'Scottatura (grado da scegliere)',attraction:'Innamoramento'};
export function environmentPreview(variant?:[string,string]):string {
  if (!variant) return '';
  const [type,effect]=variant;
  return 'Naturforza: '+(environmentTypes[type]??type)+' · Forzasegreta (Normale): possibile '+(environmentEffects[effect]??effect)+' (3 dadi probabilità, prima dei modificatori).';
}
const maneuvers = [
  ['ambush','Imboscata','Destrezza + Furtività'],['cover-an-ally','Proteggere un alleato','Volontà'],
  ['grapple','Lotta in presa','Forza + Atletica/Lotta'],['help-another','Aiutare un alleato',''],
  ['stabilize-an-ally','Stabilizzare un alleato','Acume + Medicina'],['struggle','Scontro','Destrezza + Lotta'],
  ['flee','Fuggire','Destrezza + Atletica'],
];

export function isRollReady(roll: Roll, willReroll = false) {
  if (roll.mode === 'successes') return roll.successes != null;
  if (roll.mode === 'physical') return roll.pool > 0 && roll.faces.length === roll.pool &&
    (!willReroll || roll.willRerollFace != null || roll.faces.every((face) => face >= 4));
  return roll.pool > 0;
}

export function BattleActions({ campaignClient, battle, combatant, execute, busy, initialKind, initialTarget, initialReaction, defenseOptions, master, priorityOnly, onModules, dockMode, onExpand, onTargetsChange, playerDialog, deferResources=false }: {
  battle: Battle; combatant: Combatant; initialKind?: string; initialTarget?: string; initialReaction?: string; defenseOptions?: string[]; master?: boolean; priorityOnly?: boolean; onModules?: () => void; dockMode?:'ridotto'|'normale'|'espanso'; onExpand?:()=>void; onTargetsChange?:(keys:string[])=>void;
  campaignClient?:BoundCampaignClient;deferResources?:boolean;
  playerDialog?:{open:boolean;onClose:()=>void;notice?:ReactNode;header?:ReactNode};
  execute: (action: string, body: Record<string, unknown>) => Promise<boolean>; busy: boolean }) {
  const limit=combatant.finishedRound?0:(battle.state.combatRules?.actionLimit??5);
  const autoRoll=!!battle.state.combatRules?.autoRoll;
  const scoped=battle.state.unavailableDomains?.includes('advancedCombat')??false;
  const defenseSettings = (kind: string) => {
    const card = combatant.pokemon;
    const defense = kind === 'evade' ? {pool:card?.derived?.evasion,formula:'Destrezza + Evasione'}
      : kind === 'clash' ? {pool:card?.derived?.physicalClash,formula:'Forza + Contrasto'}
      : kind === 'specialClash' ? {pool:card?.derived?.specialClash,formula:'Speciale + Contrasto'} : null;
    if (!defense || defense.pool != null || !card) return defense;
    const estimate = explainPokeroleMoveDicePool({formula:defense.formula,stats:card.stats,skills:card.skills});
    return {...defense,pool:estimate?.total};
  };
  const initialDefense = defenseSettings(initialKind ?? '');
  const [kind,setKind] = useState(initialKind ?? (battle.status === 'draft' ? 'ambush' : combatant.pokemon ? 'move' : scoped?'switch':'command'));
  const [category,setCategory] = useState(initialReaction || defenses.some(([value]) => value === initialKind) || initialKind === 'react' ? 'defense' : battle.status === 'draft' ? 'maneuvers' :
    initialKind === 'skill' || !combatant.pokemon ? 'trainer' : 'attack');
  const [maneuverAction,setManeuverAction] = useState('');
  const [struggleCategory,setStruggleCategory] = useState('Fisica');
  const [struggleSkill,setStruggleSkill] = useState('Lotta');
  const [deferAccuracy,setDeferAccuracy] = useState(false);
  const [evolutionStage,setEvolutionStage] = useState('');
  const [environment,setEnvironment] = useState('');
  const [carryAllowed,setCarryAllowed] = useState(false);
  const maneuver = maneuvers.find(([id])=>id===kind);
  const [jumpFly,setJumpFly] = useState('');
  const gravity = Object.values(battle.state.effects).some(effect => effect.name === 'Gravità');
  const [berryClass,setBerryClass] = useState('');
  const [flavor,setFlavor] = useState('');
  const [moveSearch,setMoveSearch] = useState('');
  const [skillId,setSkill] = useState('');
  const [masterInventory,setMasterInventory] = useState<BorsaItem[]>([]);
  const [inventoryError,setInventoryError] = useState('');
  const [moveId,setMove] = useState(0);
  const [tableTarget,setTableTarget] = useState('');
  const [targets,setTargets] = useState<string[]>(initialTarget ? [initialTarget] : []);
  const [manualRangeGrant,setManualRangeGrant]=useState('');
  const [recallKey,setRecallKey]=useState('');
  const [deployPokemonId,setDeployPokemonId]=useState(0);
  const [targetReset,setTargetReset] = useState(0);
  const [inventory,setInventory] = useState(0);
  const [heldBerry,setHeldBerry] = useState(0);
  const [qty,setQty] = useState(1);
  const [note,setNote] = useState('');
  const [reactionTag,setReactionTag] = useState('');
  const [reaction,setReaction] = useState(initialReaction ?? '');
  const [withRoll,setWithRoll] = useState(Boolean(initialDefense) || initialKind === 'skill');
  const [roll,setRoll] = useState<Roll>(initialDefense
    ? {...emptyRoll,mode:'digital',successes:undefined,pool:initialDefense.pool ?? 0,formula:initialDefense.formula}
    : emptyRoll);
  const [accuracy,setAccuracy] = useState<Roll>({...emptyRoll,mode:'digital',successes:undefined});
  const [catalog,setCatalog] = useState<CloudMasterBootstrap['encyclopedias']>();
  useEffect(() => {
    if(scoped)return;
    let current=true;
    const request=campaignClient?campaignClient.scoped<CloudMasterBootstrap>('/api/master/bootstrap'):fetchMasterBootstrapFromCloudDb();
    void request.then(response=>{if(current)setCatalog(response?.encyclopedias);}).catch(()=>{if(current)setCatalog(undefined);});
    return ()=>{current=false;};
  }, [scoped,campaignClient]);
  const moves = combatant.pokemon?.moves?.filter((move) => move.isLearned !== false) ?? [];
  const move = moves.find((item) => item.id === moveId);
  const book = move ? findMatchingMoveInEncyclopedia(move.name,catalog?.moves ?? []) : undefined;
  const movePick = ['move','clash','specialClash'].includes(kind);
  const itemPick = kind === 'item' || kind === 'capture';
  useEffect(() => {
    const trainerId = combatant.trainerId;
    if (scoped || !master || !itemPick || !trainerId) return;
    let current = true;
    setInventoryError('');
    const request=campaignClient?campaignClient.scoped<{trainer:CloudTrainerBundle}>(`/api/admin/trainers/${trainerId}`).then(r=>r.trainer):fetchAdminTrainerDetail(trainerId);
    void request.then((bundle) => { if (current) setMasterInventory(bundle.borsaItems); })
      .catch((error) => { if (current) setInventoryError(String(error)); });
    return () => { current = false; };
  }, [master,itemPick,combatant.trainerId,scoped,campaignClient]);
  const isTrainerSkill = kind === 'skill' && Boolean(combatant.trainerSkills);
  const trainerSkill = combatant.trainerSkills?.[skillId];
  const itemRows = (master ? masterInventory : battle.state.inventory ?? []).filter((item) => item.dbId && (item.availableQuantity ?? item.quantity) > 0 &&
    !['trainerMega','megaStone'].includes(item.equipmentKind ?? '') &&
    (kind !== 'item' || item.section === 'TASCA') && (kind !== 'capture' || /ball|sfera/i.test(item.name)));
  const selectedItem = itemRows.find(item => item.dbId === inventory);
  const usesMedicine = kind === 'item' && ['potion','full'].includes(selectedItem?.medicine?.kind ?? '');
  const medicineSkill = combatant.trainerSkills?.medicine;
  const medicineRoll = usesMedicine && medicineSkill ? {...roll,pool:medicineSkill.pool,formula:medicineSkill.formula} : null;
  const willReroll = combatant.will?.roundMode === 'reroll';
  const targetsAvailable = battle.state.participants.filter((target) => kind === 'switch'
    ? !target.active && target.own && Boolean(target.pokemon) : target.active && (kind !== 'move' || target.isPokemon || Boolean(target.pokemon) || Boolean(target.inArena)));
  const formation=kind==='switch'||kind==='withdraw';
  const recallOptions=battle.state.participants.filter(p=>p.active&&p.pokemonId&&p.trainerId===combatant.trainerId&&p.team===combatant.team);
  const selectedRecall=combatant.pokemonId?combatant.key:recallKey;
  const incomingOptions=new Map<number,string>();
  for(const p of battle.state.participants)if(!p.active&&p.pokemonId&&p.trainerId===combatant.trainerId&&p.team===combatant.team&&(p.pokemon?.hpCurrent??1)>0)incomingOptions.set(p.pokemonId,p.name??p.publicName);
  if(!master)for(const p of battle.state.roster??[])if(p.hpCurrent>0&&!battle.state.participants.some(x=>x.active&&x.pokemonId===p.dbId))incomingOptions.set(p.dbId,p.name);
  const targetMode = kind === 'move' ? (scoped?'singleEnemy':move?.targetMode) : undefined;
  const targetLimit = combatant.pokemon?.derived?.targetLimit ?? 1;
  const candidateKeys = [...(scoped ? targetsAvailable.filter(target=>target.isPokemon&&target.team!==combatant.team).map(target=>target.key) : move?.targetCandidates ?? []),...(master&&manualRangeGrant&&move?.manualRangeOverrideCandidates?.includes(manualRangeGrant)?[manualRangeGrant]:[])];
  const sortedArea = [...candidateKeys].sort((a,b) =>
    Number(targetsAvailable.find(target => target.key === a)?.team === combatant.team) -
    Number(targetsAvailable.find(target => target.key === b)?.team === combatant.team)).slice(0,targetLimit);
  const automaticTargets = move?.chargeTargets ?? (targetMode === 'self' || targetMode === 'field' || targetMode === 'alliedSide'
    ? [combatant.key] : targetMode === 'area' ? sortedArea : targetMode === 'enemies' ? candidateKeys.slice(0,targetLimit) :
      targetMode === 'selfAndAllies' ? [combatant.key,...candidateKeys.filter(key=>key!==combatant.key)].slice(0,targetLimit) : null);
  const selectionSignature = automaticTargets?.join(',') ?? '';
  useEffect(() => {
    if (kind !== 'move') return;
    if (automaticTargets) setTargets(automaticTargets);
    setTableTarget('');
  }, [kind,moveId,targetMode,selectionSignature,targetReset]);
  const singleTarget = ['single','singleEnemy','ally','selfOrAlly','enemySide','randomEnemy'].includes(targetMode ?? '');
  const canChooseTarget = (target: Combatant) => {
    if(kind==='grapple')return target.key!==combatant.key&&target.team!==combatant.team&&!target.manualOutOfRange&&!(combatant.outOfRange??[]).includes(target.key);
    if (kind !== 'move' || !targetMode) return true;
    if (move?.chargeTargets || ['self','field','alliedSide'].includes(targetMode)) return false;
    if (targetMode === 'randomEnemy' && !master) return false;
    if (targetMode === 'selfAndAllies' && target.key === combatant.key) return false;
    if (targetMode === 'area' && target.team === combatant.team &&
      sortedArea.every(key => targetsAvailable.find(member=>member.key===key)?.team !== combatant.team)) return false;
    if (targetMode === 'enemies' && targets.length >= targetLimit && !targets.includes(target.key)) return false;
    return candidateKeys.includes(target.key);
  };
  const toggleTarget = (target: Combatant) => {
    if (targetMode === 'randomEnemy') { setTableTarget(tableTarget === target.key ? '' : target.key); return; }
    if (singleTarget||kind==='grapple'||kind==='capture') { if(target.key!==manualRangeGrant)setManualRangeGrant('');setTargets([target.key]); return; }
    if (targetMode === 'area' && !targets.includes(target.key) && targets.length === sortedArea.length) {
      const replacement = targets.find(key => (targetsAvailable.find(member=>member.key===key)?.team === combatant.team) === (target.team === combatant.team));
      if (replacement) setTargets(targets.map(key=>key===replacement ? target.key : key));
      return;
    }
    setTargets(targets.includes(target.key) ? targets.filter(key => key !== target.key) :
      kind === 'move' && targets.length >= targetLimit ? targets : [...targets,target.key]);
  };
  useEffect(()=>{onTargetsChange?.(targets);},[targets,onTargetsChange]);
  const targetCount = targetMode === 'randomEnemy' ? Number(candidateKeys.length > 0) : targets.length;
  const allowedCount = kind==='grapple'||kind==='capture'||singleTarget || ['self','field','alliedSide'].includes(targetMode ?? '') ? 1 :
    kind === 'move' ? targetLimit : targetsAvailable.length;
  const changeKind = (next: string) => {
    const defense = defenseSettings(next);
    setKind(next); setTargets([]); setManualRangeGrant('');setNote(''); setManeuverAction(''); setDeferAccuracy(false); setWithRoll(Boolean(defense) || next === 'skill'); setSkill('');
    setMove(0); setMoveSearch(''); setInventory(0); setHeldBerry(0);
    setReaction(initialReaction ?? '');
    const manualRoll = maneuvers.some(([id]) => id === next);
    setRoll(defense || manualRoll ? {...emptyRoll, mode:'digital', pool:defense?.pool ?? (manualRoll ? 1 : 0), formula:defense?.formula ?? '', successes:undefined} : emptyRoll);
  };
  const pools = move && combatant.pokemon ? [
    explainPokeroleMoveDicePool({formula: move.accuracyFormula ?? book?.accuracyFormula, stats:combatant.pokemon.stats, skills:combatant.pokemon.skills}),
    explainPokeroleMoveDicePool({formula: move.damageFormula ?? book?.damageFormula, stats:combatant.pokemon.stats, skills:combatant.pokemon.skills,
      powerHint: book?.power}),
  ] : [];
  const defensive = ['evade','clash','specialClash'].includes(kind);
  const fateKey = 'pokelar.fate.' + (master ? 'master' : 'player');
  const [reservationOnly,setReservationOnly] = useState(() => {
    try { return localStorage.getItem(fateKey)==='reserved'; } catch { return false; }
  });
  const [reservedRoll,setReservedRoll] = useState('');
  const rollKey = JSON.stringify([battle.id,battle.state.round,combatant.key,kind,moveId,reaction]);
  const showFate = autoRoll && !scoped && (kind==='move'||defensive) && combatant.will?.able &&
    combatant.will.current>0 && !willReroll && !(master && combatant.isPlayer);

  const minimumAccuracy = nextBattleActionDifficulty(combatant);
  const reactionOptions = battle.state.reactable?.filter((action) => !action.targetKey || action.targetKey === combatant.key) ??
    Object.values(battle.state.pending).filter((action) => action.key !== combatant.key && (action.targets.includes(combatant.key) || (master && kind==='react' && !!action.reactionTo)))
      .map((action) => ({ id: action.id, label: action.label, accuracy: action.roll ? effectiveBattleSuccesses(action.roll) : undefined }));
  const incomingAccuracy = reactionOptions.find((action) => action.id === reaction)?.accuracy;
  const defenseDifficulty = defensive && incomingAccuracy != null ? Math.max(1, incomingAccuracy) : undefined;
  const eligibleMoves = moves.filter((entry) => {
    const category = entry.category?.toLowerCase() ?? '';
    if (priorityOnly || kind === 'move' && reaction) {
      const catalogMove = findMatchingMoveInEncyclopedia(entry.name,catalog?.moves ?? []);
      if (initialReaction) return 'battleReaction' in entry ? Boolean(entry.battleReaction) : Boolean(catalogMove?.reaction);
      const abilityNames = (combatant.pokemon?.abilities ?? []).filter((ability) => ability.isActive)
        .flatMap((ability) => [ability.name, ability.nameEn, ability.catalogName])
        .map((name) => name?.toLowerCase());
      const has = (...names: string[]) => names.some((name) => abilityNames.includes(name));
      const support = ['support','supporto','status','stato'].includes(category);
      const flying = ['flying','volante'].includes((entry.type ?? '').toLowerCase());
      if ((support && has('prankster','burla','mycelium might','micoforza')) || (flying && has('gale wings','aliraffica')) ||
        (support && has('triage','primacura') && /cura base|guarigione degli stati|guarisce stato|basic heal|status heal/i.test(catalogMove?.properties ?? ''))) return true;
      return ('battleReaction' in entry ? Boolean(entry.battleReaction) : Boolean(catalogMove?.reaction)) || (catalogMove?.priority ?? 0) > 0 || /priorit[àa]|priority/i.test(catalogMove?.properties ?? '');
    }
    return kind === 'clash' ? ['physical','fisica','fisico'].includes(category)
      : kind === 'specialClash' ? ['special','speciale'].includes(category) : true;
  });
  const selectedTurn = battle.state.participants.find(member => member.key === battle.state.activeKey);
  const ownsTurn = selectedTurn?.key === combatant.key;
  const itemTurn = combatant.inArena ? ownsTurn : Boolean(selectedTurn?.pokemonId && selectedTurn.trainerId === combatant.trainerId);
  const itemPayer = combatant.inArena ? combatant : selectedTurn;
  const medicineTarget=battle.state.participants.find(member=>member.key===targets[0]);
  const pokemonMedicine=usesMedicine&&Boolean(medicineTarget?.pokemonId);
  const itemDifficulty=nextBattleActionDifficulty(pokemonMedicine?combatant:itemPayer);
  const medicineOpportunity=!pokemonMedicine||Boolean(medicineTarget?.active&&medicineTarget.team===combatant.team&&
    (combatant.inArena?ownsTurn:selectedTurn?.key===medicineTarget.key&&medicineTarget.trainerId===combatant.trainerId));
  const medicineBudget=!pokemonMedicine||(itemDifficulty<=limit&&Boolean(combatant.inArena||nextBattleActionDifficulty(itemPayer)<=limit));

  const held = combatant.heldEquipment;
  const extraBerries = Object.entries(held?.extraBerries ?? {});
  const canActivateHeld = held?.manualAvailable || extraBerries.length > 0;
  const hasReactionMoves = moves.some(entry => Boolean(entry.battleReaction)) ||
    Boolean(moves.some(entry => findMatchingMoveInEncyclopedia(entry.name,catalog?.moves ?? [])?.reaction));
  type Choice = [value: string, label: string, disabledReason?: string];
  const defenseChoices: Choice[] = defenses.filter(([value]) => !initialReaction || (defenseOptions ?? []).includes(value))
    .filter(([value]) => value === 'evade' || Boolean(combatant.pokemon)).map(([value,label]) =>
      [value,label,!initialReaction && !reactionOptions.length ? 'Seleziona un attacco in arrivo.' : undefined]);
  if (combatant.pokemon) {
    if (initialReaction) {
      if (hasReactionMoves&&(!autoRoll||defenseOptions?.includes('move'))) defenseChoices.push(['move','Reazione con mossa']);
      defenseChoices.push(['react','Reazione al tavolo']);
    } else {
      defenseChoices.push(['react','Reazione',!reactionOptions.length ? 'Nessun attacco in arrivo.' : undefined]);
    }
  }
  const categories: {id:string; label:string; icon:typeof Swords; actions:Choice[]}[] = [
    {id:'attack',label:'Attacco',icon:Swords,actions:combatant.pokemon ? [['move','Mossa'],['struggle','Scontro']] : [['struggle','Scontro']]},
    {id:'defense',label:'Difesa',icon:Shield,actions:defenseChoices},
    {id:'items',label:'Strumenti',icon:Backpack,actions:combatant.pokemon ?
      [['held','Attiva strumento tenuto',canActivateHeld ? undefined : held?.manualReason ?? 'Nessuno strumento da attivare.']] :
      [['item','Usa dalla Borsa',itemTurn ? (itemDifficulty > limit ? 'Azioni del round esaurite.' : undefined) : combatant.inArena ? 'Attendi il turno dell’Allenatore.' : 'Attendi il turno di un tuo Pokémon.']]},
    {id:'maneuvers',label:'Manovre',icon:Footprints,actions:maneuvers.filter(([id]) => battle.status === 'draft' ?
      ['ambush','stabilize-an-ally'].includes(id) : !['ambush','struggle'].includes(id)).map(([id,label]) => [id,label])},
    {id:'trainer',label:'Allenatore',icon:UserRound,actions:combatant.pokemon ? [['switch','Cambio Pokémon'],['withdraw','Ritiro']] :
      [['command',combatant.inArena?'Comando · 1 azione':'Comando gratuito',combatant.inArena?(!ownsTurn?'Attendi il turno dell’Allenatore.':minimumAccuracy>limit?'Azioni del round esaurite.':undefined):undefined],['capture','Cattura'],['switch','Cambio Pokémon'],['withdraw','Ritiro'],['skill','Skill'],
        ['search_cover','Cerca copertura',!combatant.inArena||combatant.coverTurnDeferred||!ownsTurn?'Solo nel proprio turno in mischia.':minimumAccuracy>limit?'Azioni del round esaurite.':undefined],
        ['reach_cover','Raggiungi copertura',!combatant.coverLocated?'Individua prima un riparo.':!combatant.inArena||!ownsTurn||combatant.coverTurnDeferred?'Solo nel proprio turno in mischia.':minimumAccuracy>limit?'Azioni del round esaurite.':undefined]]},
    {id:'other',label:'Altro',icon:Ellipsis,actions:[['other','Altra azione'],...(onModules ? [['modules','Moduli Silph'] as Choice] : [])]},
  ];
  const scopedKinds=['move','evade','clash','specialClash','switch','withdraw'];
  const actionCategories=scoped
    ? categories.map(group=>({...group,actions:group.actions.filter(([value])=>scopedKinds.includes(value))}))
    : categories;
  const visibleCategories = actionCategories.filter(group => initialReaction ? group.id === 'defense' : battle.status === 'draft' ? group.id === 'maneuvers' : group.actions.length > 0);
  const activeCategory = visibleCategories.find(group => group.id === category);
  const actionDisabledReason = activeCategory?.actions.find(([value]) => value === kind)?.[2];
  const heldReady = kind !== 'held' || (heldBerry ? extraBerries.some(([id]) => Number(id) === heldBerry) : held?.manualAvailable);
  const launch = kind === 'capture'  ? combatant.trainerSkills?.throw : undefined;
  const launchRoll = launch ? {...roll,pool:launch.pool,formula:'Forza o Destrezza + Lancio'} : null;
  const waitingForRound = (combatant.readyRound ?? 0) > battle.state.round;
  const maneuverOptions = master ? Object.values(battle.state.pending).filter(action=>action.kind==='move' || action.deferredSkill).map(action=>({
    id:action.id,label:action.label,formula:action.move?.accuracyFormula ?? action.deferredSkill?.formula,help:!action.roll,targets:action.targets,
  })) : battle.state.maneuverActions ?? [];
  const needsManeuverParent = kind==='help-another' || kind==='cover-an-ally';
  const maneuverParent = needsManeuverParent ? maneuverOptions.find(action=>action.id===maneuverAction) : undefined;
  const maneuverFormula = kind==='struggle' ? 'Destrezza + '+struggleSkill :
    kind==='help-another' ? maneuverParent?.formula ?? '' : maneuver?.[2] ?? '';
  const maneuverPool = maneuverFormula==='Volontà' ? combatant.will?.current : explainPokeroleMoveDicePool({
    formula:maneuverFormula,stats:combatant.pokemon?.stats ?? combatant.maneuverStats,
    skills:combatant.pokemon?.skills ?? combatant.maneuverSkills,
  })?.total;
  const maneuverDifficulty = kind === 'ambush' || kind === 'help-another' ? 1 : minimumAccuracy;
  const maneuverRoll = {...roll,formula:maneuverFormula,pool:maneuverPool ?? roll.pool,difficulty:maneuverDifficulty};
  const quoteOwner=combatant.pokemonId&&formation?battle.state.participants.find(p=>p.active&&!p.pokemonId&&!p.isPokemon&&p.trainerId===combatant.trainerId&&p.team===combatant.team):combatant;
  const quoteKind=pokemonMedicine?'medicine':kind;
  const quote=quoteOwner?.actionPreviews?.[quoteKind];
  const currentQuote=quote?.revision===battle.revision?quote:undefined;
  const labelFor=(key:string)=>{const p=battle.state.participants.find(m=>m.key===key);return p?(master||p.own?p.name??p.publicName:p.publicName)||'Partecipante':'Partecipante';};
  const actionFormula=kind==='move'?move?.accuracyFormula??book?.accuracyFormula:kind==='skill'?trainerSkill?.formula:usesMedicine?medicineSkill?.formula:kind==='capture'?launchRoll?.formula:maneuver?maneuverFormula:initialDefense?.formula;
  const liveTargets=master||targets.every(key=>targetsAvailable.some(target=>target.key===key&&(kind!=='move'||candidateKeys.includes(key)||automaticTargets?.includes(key))));
  const needsLoyalty = combatant.obedience==='low'&&combatant.obeying==null&&!['noDefense','pass','withdraw','recharge'].includes(kind);
  const autoCheck=autoRoll&&(kind==='move'||defensive||kind==='capture'||isTrainerSkill||maneuver);
  const canSend = (!needsLoyalty||master) && liveTargets && (!initialReaction||reactionOptions.some(action=>action.id===initialReaction)) && (!currentQuote||currentQuote.available) && (!formation||(recallOptions.some(p=>p.key===selectedRecall)&&(kind!=='switch'||incomingOptions.has(deployPokemonId)))) && !actionDisabledReason && heldReady && (priorityOnly || Boolean(activeCategory?.actions.some(([value]) => value === kind))) && (!maneuver || ((kind==='flee' || kind==='help-another' || targets.length===1) &&
    (!needsManeuverParent || Boolean(maneuverParent)) &&
    (autoCheck || (kind!=='help-another' || roll.mode!=='successes') && isRollReady(maneuverRoll,willReroll)))) && (!usesMedicine || targets.length === 1 && medicineOpportunity && medicineBudget && medicineRoll && isRollReady(medicineRoll,willReroll)) && (!priorityOnly || combatant.key === battle.state.activeKey || Boolean(reaction)) && (!isTrainerSkill || Boolean(trainerSkill)) && (!defensive || Boolean(reaction) && withRoll) && (!movePick || Boolean(move)) && (!itemPick || inventory > 0) && (kind !== 'capture' || targets.length === 1 && launchRoll != null && (autoCheck||isRollReady(launchRoll,willReroll)))
    && (kind !== 'move' || (targetMode === 'randomEnemy' ? candidateKeys.length > 0 :
      targetMode === 'area' && !move?.chargeTargets ? targets.length === sortedArea.length && targets.length > 0 &&
        targets.filter(key => targetsAvailable.find(target => target.key === key)?.team !== combatant.team).length ===
        sortedArea.filter(key => targetsAvailable.find(target => target.key === key)?.team !== combatant.team).length :
        targets.some((key) => targetsAvailable.some((target) => target.key === key))) && (autoCheck || deferAccuracy || isRollReady(accuracy, willReroll)))
    && (autoCheck || kind === 'move' || !withRoll || isTrainerSkill && deferAccuracy || isRollReady(roll, willReroll));
  const notes = new Map((catalog?.movePropertyNotes ?? []).map((item) => [normalizeMoveProperty(item.label),item.comment]));
  const categoryNavigation = (<nav className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2" aria-label="Categorie azioni">
        {visibleCategories.map(({id,label,icon:Icon,actions}) => <button key={id} type="button" aria-pressed={category === id}
          className={`${tacticalButton} aria-pressed:border-cyan-400 aria-pressed:bg-cyan-950 aria-pressed:font-bold aria-pressed:text-cyan-100`}
          onClick={() => {
            onExpand?.();
            if (category !== id) { setCategory(id); changeKind(actions.find(([, ,reason]) => !reason)?.[0] ?? actions[0]?.[0] ?? ''); }
          }}><Icon size={15} /> {label}</button>)}
      </nav>);
  const form = <form className="space-y-2" onSubmit={async (e) => {
    e.preventDefault();
    if (!canSend || busy) return;
    const scopedBody=formation
      ? {kind,key:combatant.key,recallKey:selectedRecall,...(kind==='switch'?{deployPokemonId}:{}),targets:[]}
      : {kind,key:combatant.key,moveId:movePick?moveId:undefined,note,targets,reactionTo:reaction||undefined,
          deferAccuracy:kind==='move'?deferAccuracy:undefined,
          roll:kind==='move'?accuracy:withRoll?roll:undefined};
    const ok = await execute('submit',scoped?scopedBody:{fatePrompt:showFate && reservationOnly ? reservedRoll===rollKey : undefined,maneuverAction:maneuverParent?.id,struggleCategory,struggleSkill,deferAccuracy:(kind==='move' || isTrainerSkill) && deferAccuracy,evolutionStage,environment,carryAllowed:carryAllowed || undefined,moveItemChoices:{berryClass,flavor},kind,key:combatant.key,moveId,note,targets:formation?[]:targets,manualRangeGrant:master&&kind==='move'&&targets.length===1&&targets[0]===manualRangeGrant?manualRangeGrant:undefined,recallKey:formation?selectedRecall:undefined,deployPokemonId:kind==='switch'?deployPokemonId:undefined,tableTarget:master && targetMode === 'randomEnemy' ? tableTarget || undefined : undefined,inventoryId:inventory,heldBerry:kind === 'held' && heldBerry > 0 ? heldBerry : undefined,quantity:kind === 'capture' ? 1 : qty,
      reactionTo:reaction || undefined,reactionTag:master && kind==='react' && reactionTag || undefined,skill:isTrainerSkill ? skillId : undefined,roll:maneuver ? {...maneuverRoll,jumpFly:false} : kind === 'move' ? {...accuracy,jumpFly:jumpFly === '' ? undefined : jumpFly === 'yes'} : (medicineRoll ? {...medicineRoll,difficulty:Math.max(medicineRoll.difficulty,itemDifficulty)} : launchRoll ?? (withRoll ? roll : undefined))});
    if (ok) {
      setReservedRoll('');
      setNote(''); setTargets([]); setTableTarget('');setManualRangeGrant(''); setJumpFly('');
      setTargetReset(reset => reset + 1);
      setWithRoll(defensive || isTrainerSkill);
      setRoll((current) => ({ ...current, faces: [], willRerollFace: undefined, chanceDie: undefined }));
      setAccuracy((current) => ({ ...current, faces: [], successes: undefined, willRerollFace: undefined, chanceDie: undefined }));
    }
  }}>
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h4 className={tacticTitle}><Swords size={16} /> Azioni · {combatant.name}</h4>
        {!priorityOnly && <p className="mt-0.5 font-mono text-[10px] text-slate-400">
          {combatant.pokemon ? 'Pokémon' : combatant.inArena ? 'Allenatore · in mischia' : 'Allenatore · Area Allenatori'}
          {ownsTurn && ' · In turno'}{!ownsTurn && itemTurn && !combatant.pokemon && ' · Turno del Pokémon'}
        </p>}
      </div>
      {!scoped && !priorityOnly && !initialReaction && battle.status === 'active' && combatant.pokemon && <button type="button"
        className={`${tacticalButton} ml-auto shrink-0`} disabled={busy || waitingForRound || (!master&&!ownsTurn)}
        onClick={() => void execute('submit',{kind:'pass',key:combatant.key,targets:[]})}>
        <SkipForward size={15} /> {combatant.rechargeActions?'Ricarica · '+combatant.rechargeActions:'Passa / Attendi'}
      </button>}
    </div>
    {needsLoyalty&&<section className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3 space-y-2">
      <p role="status" className="text-xs text-amber-200">Prova di Lealtà richiesta · il Pokémon è un rango sopra il suo allenatore. Servono 3 successi; l’esito vale per questo round.</p>
      {master?<button type="button" className={tacticalButton} disabled={busy||battle.status!=='active'||!combatant.active} onClick={()=>void execute('obedience',{key:combatant.key})}><Dices size={14}/>Tira Lealtà · 3 successi</button>:<p className="text-xs text-amber-200">Il Master può tirare Lealtà dal pannello Azioni del Pokémon. Se la prova fallisce, il tuo ordine resta in attesa della sua decisione.</p>}
    </section>}
    {!master&&(combatant.obedience==='high'||combatant.obedience==='low'&&combatant.obeying===false)&&<p className="text-xs text-amber-200">Il Pokémon rifiuta l’ordine. La richiesta sarà inviata al Master per la decisione.</p>}
    <div hidden={dockMode==='ridotto'||deferResources}><BattleWillControls combatant={combatant} execute={execute} busy={busy} active={battle.status === 'active'} /></div>
    {!priorityOnly && <div className="space-y-2.5">
      {categoryNavigation}
      {activeCategory && <section hidden={dockMode==='ridotto'} className="space-y-1.5 rounded-xl border border-cyan-900/70 bg-slate-900 p-2" aria-label={`Azioni · ${activeCategory.label}`}>
        <h5 className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-cyan-300">
          <activeCategory.icon size={14} /> {activeCategory.label}
        </h5>
        <div className="flex flex-wrap gap-1.5">
          {activeCategory.actions.map(([value,label,reason]) => <button key={value} type="button"
            className={`${tacticalButton} aria-pressed:border-cyan-300 aria-pressed:bg-cyan-900 aria-pressed:font-bold aria-pressed:text-cyan-50`}
            aria-pressed={value === kind} disabled={Boolean(reason)} title={reason}
            onClick={() => value === 'modules' ? onModules?.() : changeKind(value)}>{label}</button>)}
          {category === 'maneuvers' && combatant.grappling && <button type="button" className={tacticalButton}
            onClick={() => void execute('release_grapple',{key:combatant.key})}>Libera la presa</button>}
        </div>
        {activeCategory.actions.filter(([, ,reason]) => reason).map(([value,label,reason]) => <p key={value} className="text-xs text-slate-400">{label}: {reason}</p>)}
        {initialReaction && !defenseChoices.length && <p className="text-xs text-amber-200">Nessuna risposta disponibile per questo attacco.</p>}
      </section>}
    </div>}
    <section hidden={dockMode==='ridotto'} className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/40 p-2.5" aria-label="Parametri dell’azione">
      <CombatActionInfo kind={kind} quote={currentQuote} labelFor={labelFor} formula={actionFormula??undefined} reason={actionDisabledReason} />
      {kind==='reach_cover'&&combatant.coverLocated&&<p className="text-xs text-cyan-200">Riparo individuato: {combatant.coverLocated}</p>}
      {formation&&<div className="space-y-2">

        <label className="block text-xs">Pokémon da richiamare<select className={masterField} value={selectedRecall} disabled={Boolean(combatant.pokemonId)} onChange={event=>setRecallKey(event.target.value)}><option value="">Seleziona</option>{recallOptions.map(p=><option key={p.key} value={p.key}>{p.name??p.publicName}</option>)}</select></label>
        {kind==='switch'&&<label className="block text-xs">Pokémon da schierare<select className={masterField} value={deployPokemonId} onChange={event=>setDeployPokemonId(Number(event.target.value))}><option value={0}>Seleziona</option>{Array.from(incomingOptions,([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>}
      </div>}
      {category === 'attack' && !ownsTurn && <p className="text-xs text-slate-300">Le mosse ordinarie si dichiarano nel proprio turno. Le eccezioni sono verificate dal motore.</p>}
      {category === 'items' && !combatant.pokemon && <p className="text-xs text-slate-300">Usa la Tasca rapida. L’azione è registrata a nome dell’Allenatore.</p>}
      {category === 'items' && combatant.pokemon && <HeldEquipmentDetails equipment={held} />}
      {gravity && movePick && <label className="flex items-center gap-2 text-xs"><span>Gravità · richiede salto o volo (confermato dal Master)</span><select className={masterField} value={jumpFly} onChange={event => setJumpFly(event.target.value)}><option value="">Da classificare</option><option value="yes">Sì</option><option value="no">No</option></select></label>}
      {master && kind==='move' && /^(lancio|fling)$/i.test(move?.name ?? '') && <label className="block text-xs">Rarità della Bacca lanciata
        <select className={masterField} value={berryClass} onChange={event=>setBerryClass(event.target.value)}>
          <option value="">Scegli per una Bacca</option><option value="commonBerry">Comune</option>
          <option value="uncommonBerry">Non comune</option><option value="rareBerry">Rara</option>
        </select>
      </label>}
      {master && kind==='move' && /^(dononaturale|natural gift)$/i.test(move?.name ?? '') && <label className="block text-xs">Sapore della Bacca
        <select className={masterField} value={flavor} onChange={event=>setFlavor(event.target.value)}>
          <option value="">Scegli il sapore verificato</option>
          {Object.entries({bitter:'Amaro',dry:'Secco',effervescent:'Effervescente',fresh:'Fresco',frozen:'Congelato','half-eaten':'Mangiato a metà',juicy:'Succoso',numbing:'Intorpidente',oily:'Oleoso',rotten:'Marcio',salty:'Salato',spicy:'Piccante',sour:'Aspro',sugary:'Zuccherino',tough:'Duro',uneatable:'Immangiabile',withered:'Appassito'}).map(([id,name])=><option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      {maneuver && kind==='struggle' && <div className="grid gap-2 sm:grid-cols-2">
        <label>Categoria dello Scontro<select className={masterField} value={struggleCategory} onChange={event=>setStruggleCategory(event.target.value)}><option>Fisica</option><option>Speciale</option></select></label>
        <label>Abilità<select className={masterField} value={struggleSkill} onChange={event=>setStruggleSkill(event.target.value)}><option>Lotta</option><option>Canalizzare</option><option>Lancio</option></select></label>
      </div>}
      {maneuver && needsManeuverParent && <label>Azione
        <select className={masterField} value={maneuverAction} onChange={event=>setManeuverAction(event.target.value)}>
          <option value="">Scegli un’azione</option>{maneuverOptions.filter(action=>kind==='help-another' ? action.help : action.targets.length>0).map(action=>
            <option key={action.id} value={action.id}>{action.label}</option>)}
        </select>
      </label>}
      {movePick && <div className="space-y-2">
        <input type="search" aria-label="Cerca mossa appresa" placeholder="Cerca mossa appresa…" className={masterField} value={moveSearch}
          onChange={(event) => setMoveSearch(event.target.value)} />
        <div className="flex max-h-32 flex-wrap gap-1 overflow-auto" aria-label="Mosse apprese">
          {eligibleMoves.filter((choice) => choice.name.toLowerCase().includes(moveSearch.trim().toLowerCase())).map((choice) =>
            <button key={choice.id} type="button" aria-pressed={choice.id === moveId} className={`${tacticalButton} aria-pressed:border-cyan-400 aria-pressed:bg-cyan-900`} onClick={() => {
              setTargets([]); setManualRangeGrant('');setTargetReset(reset => reset + 1);
              setTableTarget(''); setMove(choice.id ?? 0); setEvolutionStage(''); setEnvironment(''); setCarryAllowed(false); setBerryClass(''); setFlavor(''); setJumpFly('');
              const catalogMove = findMatchingMoveInEncyclopedia(choice.name,catalog?.moves ?? []);
              const formula = choice.accuracyFormula || catalogMove?.accuracyFormula || '';
              const result = explainPokeroleMoveDicePool({formula,stats:combatant.pokemon?.stats,skills:combatant.pokemon?.skills});
              setAccuracy({...emptyRoll,mode:'digital',successes:undefined,
                pool:choice.previewAccuracyPool ?? result?.total ?? choice.accuracyDice ?? 0,formula});
            }}>{choice.name} {choice.type && <TypeBadge type={choice.type} />}</button>)}
        </div>
        {!eligibleMoves.length && <p className="text-xs text-slate-400">{priorityOnly ? 'Nessuna mossa prioritaria nel catalogo per questo Pokémon.' : 'Nessuna mossa utilizzabile.'}</p>}
      </div>}
      {isTrainerSkill && <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {Object.entries(combatant.trainerSkills ?? {}).map(([id, skill]) => <button key={id} type="button" aria-pressed={id === skillId}
          className={`${tacticalButton} flex-col items-start aria-pressed:border-cyan-400`} onClick={() => {
            setSkill(id); setWithRoll(true);
            setRoll({...emptyRoll,mode:'digital',successes:undefined,pool:skill.pool + (combatant.helpAccuracy ? 2 : 0),formula:skill.formula});
          }}><span>{skill.name} · {skill.pool}d6</span><span className="text-xs text-slate-400">{skill.formula}</span></button>)}
      </div>}
      {movePick && move && <div className="space-y-1 rounded-xl border border-slate-700 bg-slate-900 p-3 text-xs">
        <p className="flex flex-wrap items-center gap-2"><strong>{move.name}</strong>{book?.nameEn} <TypeBadge type={move.type || 'Senza tipo'} /> {move.category} · <span className="text-cyan-200">{moveReachLabel({category:move.category??'',effectiveContact:move.effectiveContact})}</span></p>
        <div className="grid gap-2 border-b border-slate-800 py-2 sm:grid-cols-2">
          <div className="rounded-lg border border-cyan-800 bg-slate-950 p-2 font-mono text-cyan-200">
            <strong className="block uppercase text-cyan-400">1 · Precisione</strong>
            Formula · {move.accuracyFormula || book?.accuracyFormula || '—'}
            {(move.previewAccuracyPool != null || pools[0]) &&
              <p>Riserva di precisione · {move.previewAccuracyPool ?? pools[0]?.total}d6</p>}
            {Boolean(move.previewAccuracyDice) && <p>Modificatori alla riserva · {move.previewAccuracyDice! > 0 ? '+' : ''}{move.previewAccuracyDice}d6{move.previewAccuracyItem && ' · ' + move.previewAccuracyItem}</p>}
          </div>
          <div className="rounded-lg border border-rose-900 bg-slate-950 p-2 font-mono text-rose-200">
            <strong className="block uppercase text-rose-400">2 · Danno</strong>
            {isSupportMove(move.category) ? 'Mossa di supporto' : <>Formula · {move.damageFormula || book?.damageFormula || '—'}
              {book?.fixedDamage == null && (move.previewDamagePool != null || pools[1]) && <p>Riserva prima delle difese · {move.previewDamagePool ?? pools[1]?.total}d6</p>}</>}
          </div>
        </div>
        {book?.power != null && <p>Potenza · {book.power}</p>}
        <MoveLegend move={book} category={move.category} definitions={notes} targetLimit={combatant.pokemon?.derived?.targetLimit}
          effectivePenalty={move.previewAccuracyPenalty} />
        <p>{move.effects || book?.effect}</p>{book?.description && <p className="text-slate-400">{book.description}</p>}
      </div>}
      {itemPick && <div className="grid grid-cols-2 gap-2 text-xs">
        <label>Strumento<select className={masterField} value={inventory} onChange={(e) => setInventory(Number(e.target.value))}>
          <option value={0}>Tasca Rapida</option>{itemRows.map((item) => <option key={item.id} value={item.dbId}>{item.name} ×{item.availableQuantity ?? item.quantity}</option>)}
        </select></label>{kind !== 'capture' && <label>Quantità<input className={masterField} type="number" min={1} max={usesMedicine || selectedItem?.maxUses || selectedItem?.units?.length ? 99 : Math.min(99,selectedItem?.availableQuantity ?? selectedItem?.quantity ?? 99)} value={qty} onChange={(e) => setQty(Number(e.target.value))} /></label>}
      </div>}
      {inventoryError && <p role="alert" className="text-sm text-rose-200">{inventoryError}</p>}
      {master&&kind==='move'&&Boolean(move?.manualRangeOverrideCandidates?.length)&&<label className="block text-xs">Eccezione Master per questo attacco
        <select className={masterField} value={manualRangeGrant} onChange={event=>{
          const key=event.target.value;setManualRangeGrant(key);setTargets(key?[key]:[]);
        }}><option value="">Nessuna eccezione</option>{move?.manualRangeOverrideCandidates?.map(key=><option key={key} value={key}>{battle.state.participants.find(p=>p.key===key)?.name??key}</option>)}</select>
        <span className="block text-slate-400">Non modifica la portata generale né le eccezioni delle mosse in carica.</span>
      </label>}
      {(movePick || itemPick || (maneuver && !['flee','help-another'].includes(kind)) || ['skill','react','other'].includes(kind)) && <fieldset className="space-y-1">
        <legend className="font-mono text-xs text-cyan-200">Bersagli · {targetCount}/{allowedCount}</legend>
        {targetMode === 'field' ? <p className="text-xs text-cyan-200">Intero campo</p> :
          targetMode === 'alliedSide' ? <p className="text-xs text-emerald-200">Lato alleato selezionato</p> :
          targetMode === 'enemySide' ? <div className="flex flex-wrap gap-1">{[...new Set(targetsAvailable.filter(canChooseTarget).map(target=>target.team))].map(team => {
            const member = targetsAvailable.find(target=>target.team===team && canChooseTarget(target))!;
            return <button type="button" className={tacticalButton} key={team} aria-pressed={targets.some(key=>targetsAvailable.find(target=>target.key===key)?.team===team)}
              onClick={()=>setTargets([member.key])}>Lato {team}</button>;
          })}</div> :
          targetMode === 'randomEnemy' && !master ? <p className="text-xs text-slate-300">{candidateKeys.length} nemici a portata</p> :
          ([['UTILIZZATORE','text-amber-300 border-amber-600'],['ALLEATI','text-emerald-300 border-emerald-600'],['NEMICI','text-rose-300 border-rose-600']] as const).map(([label,color],index) => {
            const group = targetsAvailable.filter(target => index === 0 ? target.key === combatant.key : target.key !== combatant.key && (index === 1) === (target.team === combatant.team));
            if (!group.length) return null;
            return <div key={label} className="space-y-1">
              <h5 className={`font-mono text-[10px] ${color}`}>{label}</h5>
              <div className="flex max-h-32 flex-wrap gap-1 overflow-auto">{group.map(target => {
                const pokemon = master || target.own ? target.pokemon : undefined;
                const photo = pokemon ? getPokemonSpriteUrl(pokemon.dexNumber,pokemon.species,pokemon.spriteUrl) : target.photo || (target.spriteSpecies ? getPokemonSpriteUrl(undefined,target.spriteSpecies) : undefined);
                const name = (master || target.own ? target.name : target.publicName) || 'Soggetto non identificato';
                const selected = targetMode === 'randomEnemy' ? tableTarget === target.key : targets.includes(target.key);
                return <button key={target.key} type="button" aria-pressed={selected} disabled={!canChooseTarget(target)} onClick={()=>toggleTarget(target)}
                  className={`flex min-w-24 items-center gap-1 rounded-lg border bg-slate-900 px-2 py-1 text-left text-xs disabled:opacity-50 ${selected ? color : 'border-slate-700'}`}>
                  {photo && <img src={photo} alt="" className="size-8 object-contain" />}
                  <span>{name}<PokeballIcon pokemon={pokemon} />{pokemon?.hpCurrent != null && <small className="block text-slate-400">PS {pokemon.hpCurrent}/{pokemon.hpMax}</small>}
                    {!target.isPokemon&&!target.pokemon&&<small className="block text-slate-400">Allenatore{target.inArena?' esposto':''}</small>}
                    {target.manualOutOfRange&&target.key!==combatant.key&&<small className="block text-amber-200">Fuori portata{target.key===manualRangeGrant?' · eccezione Master':''}</small>}
                    {!canChooseTarget(target)&&!selected&&!target.manualOutOfRange&&<small className="block text-slate-400">{kind==='move'&&!target.isPokemon&&!target.inArena?'Allenatore protetto':(combatant.outOfRange??[]).includes(target.key)?'Fuori portata per questo utilizzatore':'Non selezionabile per questa azione'}</small>}
                    {kind === 'item' && target.healingRoom != null && <small className="block">{target.healingRoom} PS curabili</small>}</span>
                  {selected && <span aria-hidden="true">✓</span>}
                </button>;
              })}</div>
            </div>;
          })}
        {targetMode === 'randomEnemy' && master && <p className="text-xs text-slate-300">Seleziona il risultato del sorteggio al tavolo oppure usa il sorteggio digitale.</p>}
      </fieldset>}
      {master && kind==='react' && <label className="block text-xs">Priorità della reazione
        <select className={masterField} value={reactionTag} onChange={e=>setReactionTag(e.target.value)}>
          <option value="">Al tavolo</option>
          {['Reazione','Reazione tardiva'].flatMap(label=>[1,2,3,4,5,6].map(n=><option key={label+n}>{label} {n}</option>))}
        </select>
      </label>}
      {!initialReaction && (priorityOnly || ['evade','clash','specialClash','react'].includes(kind)) && <label className="block text-xs">Azione a cui rispondere
        <select className={masterField} value={reaction} onChange={(e) => { setReaction(e.target.value); setMove(0); }}><option value="">{priorityOnly ? 'Mossa nel proprio turno' : 'Seleziona l’azione in arrivo'}</option>
          {reactionOptions.map((action) => <option key={action.id} value={action.id}>{action.label}</option>)}
        </select></label>}
      {kind === 'held' && extraBerries.length > 0 && <label className="block text-xs">Bacca tenuta
        <select className={masterField} value={heldBerry} onChange={(e) => setHeldBerry(Number(e.target.value))}>
          <option value={0} disabled={!held?.manualAvailable}>{held?.manualAvailable ? held.name : 'Scegli una Bacca'}</option>
          {extraBerries.map(([id,name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>}
      <label className="block text-xs">Nota per il Master<input className={masterField} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></label>
      {master && move && v6EvolutionMoves.has(move.moveId ?? 0) && <label>Stadio evolutivo, se manca il dato verificato
        <select className={masterField} value={evolutionStage} onChange={event=>setEvolutionStage(event.target.value)}>
          <option value="">Usa i dati verificati</option><option value="not-final">Non finale</option><option value="final">Finale o senza evoluzione</option>
        </select>
      </label>}
      {move && [371,542].includes(move.moveId ?? 0) && <label>Ambiente confermato
        <select className={masterField} value={environment} onChange={event=>setEnvironment(event.target.value)}>
          <option value="">Scegli un ambiente o un tipo</option>{Object.entries(v6Environments).filter(([id])=>master || battle.state.environment?.allowedV6?.includes(id)).map(([id,label])=><option key={id} value={id}>{label}{master&&!battle.state.environment?.allowedV6?.includes(id)?' · override Master':''}</option>)}
        </select>
        {environment && <p className="text-xs text-cyan-200">{environmentPreview(battle.state.environment?.variantsV6?.[environment])}</p>}
      </label>}
      {master && move?.moveId===166 && <label className="flex gap-2 text-xs"><input type="checkbox" checked={carryAllowed} onChange={event=>setCarryAllowed(event.target.checked)} /> Conferma la capacità di trasporto se i dati richiedono una decisione</label>}
      {((kind==='move' && move && !reaction) || isTrainerSkill && trainerSkill) && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={deferAccuracy} onChange={event=>setDeferAccuracy(event.target.checked)} /> Registra l’azione prima del tiro per consentire Aiuto</label>}
      {autoCheck ? <p className="text-xs text-cyan-200">Tiro automatico alla conferma</p> : maneuver ? <RollEditor roll={maneuverRoll} onChange={setRoll} fixedDifficulty={maneuverDifficulty} fixedPool={maneuverPool!=null} requireSuccesses willReroll={willReroll} /> : usesMedicine ? medicineRoll && <><p className="text-xs text-cyan-200">{pokemonMedicine?(combatant.inArena?'Costo: 1 azione Allenatore':'Costo: 1 azione Allenatore + 1 azione Pokémon'):'Costo secondo il turno corrente'}</p>{!medicineOpportunity&&<p className="text-xs text-amber-200">Attendi il turno del Pokémon da curare o dell’Allenatore in mischia.</p>}{!medicineBudget&&<p className="text-xs text-amber-200">Budget azioni esaurito.</p>}<RollEditor title="Acume + Medicina" roll={medicineRoll} onChange={setRoll} fixedPool minimumDifficulty={itemDifficulty} requireSuccesses willReroll={willReroll} /></> : kind === 'capture' ? launchRoll && <RollEditor title="1 · Lancio della Poké Ball" roll={launchRoll} onChange={setRoll} fixedPool
        minimumDifficulty={minimumAccuracy} requireSuccesses luckyChant={combatant.luckyChant} willReroll={willReroll} allowWill={Boolean(combatant.will)} /> :
        kind === 'move' ? !deferAccuracy && move && targetCount > 0 && <RollEditor title="1 · Tiro di precisione obbligatorio" roll={accuracy} onChange={setAccuracy}
        minimumDifficulty={minimumAccuracy} requireSuccesses luckyChant={combatant.luckyChant} willReroll={willReroll} allowWill={Boolean(combatant.will)} /> :
        <>{!defensive && !isTrainerSkill && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={withRoll}
          onChange={(e) => setWithRoll(e.target.checked)} /> Aggiungi un lancio</label>}
        {withRoll && (!isTrainerSkill || trainerSkill && !deferAccuracy) && <RollEditor roll={roll} onChange={setRoll} fixedPool={defensive || isTrainerSkill}
          fixedDifficulty={defenseDifficulty} requireSuccesses={defensive || isTrainerSkill} willReroll={willReroll} allowWill={Boolean(combatant.will)} />}</>}
      {showFate && <fieldset className="flex flex-wrap items-center gap-2 text-xs">
        <legend className="mb-1 font-mono text-cyan-200">Forza il destino · 1 PV</legend>
        {([false,true] as const).map(reserved => <button key={String(reserved)} type="button" disabled={busy}
          className={`silph-tasto-menu ${reservationOnly===reserved?'silph-tasto-menu-attivo':''}`}
          aria-pressed={reservationOnly===reserved} onClick={()=>{
            setReservationOnly(reserved);
            setReservedRoll('');
            try { localStorage.setItem(fateKey,reserved?'reserved':'decisive'); } catch { /* Preferenza temporanea */ }
          }}>{reserved?'Su prenotazione':'Solo se determinante'}</button>)}
        {reservationOnly && <label className="flex items-center gap-2 text-cyan-100">
          <input type="checkbox" disabled={busy} checked={reservedRoll===rollKey}
            onChange={e=>setReservedRoll(e.target.checked?rollKey:'')} /> Prenota questo tiro
        </label>}
        <p className="w-full text-slate-400">{reservationOnly?'Solo per i tiri prenotati. ':''}Confermi la spesa solo se il +1 cambia l’esito o dà un critico.</p>
      </fieldset>}
      {waitingForRound && <p className="text-xs text-amber-200">Il Pokémon potrà agire dal prossimo round.</p>}
      <button type="submit" className={tacticalButton} disabled={!canSend || busy || waitingForRound || (battle.status !== 'active' && !(battle.status==='draft' && ['ambush','stabilize-an-ally'].includes(kind)))}>
        {kind === 'move' ? <Dices size={15} /> : <Send size={15} />}
        {targetMode === 'randomEnemy' ? tableTarget ? 'Registra sorteggio al tavolo e mossa' : 'Sorteggia e registra mossa' : kind === 'move' ? accuracy.mode === 'digital' ? 'Tira precisione e registra mossa' : 'Registra precisione e mossa' : 'Invia al Master'}
      </button>
    </section>
    {Object.values(battle.state.pending).filter((action) => action.key === combatant.key).map((action) => <div key={action.id} className="rounded-lg border border-amber-500/30 bg-amber-950/30 p-2 text-xs">
      {action.label} · {action.kind === 'move' && action.roll
        ? action.roll.passed ? 'Precisione riuscita · in attesa del Master' : 'Precisione fallita · in attesa del Master'
        : 'in attesa'}
      {action.roll && <RollLine roll={action.roll} />}
      {!autoRoll && <WillFateButton action={action} combatant={combatant} execute={execute} busy={busy} />}
    </div>)}
  </form>;
  return playerDialog ? <>
    {!playerDialog.open&&categoryNavigation}
    <BattleDialog title={`Azioni · ${combatant.name}`} open={playerDialog.open} onClose={playerDialog.onClose} player>
      {playerDialog.header}{form}{playerDialog.notice}
    </BattleDialog>
  </> : form;
}

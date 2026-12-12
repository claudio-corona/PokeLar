import {useEffect,useState} from 'react';
import {ArrowDown,ArrowUp,Copy,Pencil,Plus,Trash2,Puzzle,Brain,KeyRound,Blocks,FileText,Radio,Activity,Timer,Wrench,GitBranch,Dna,Zap,Info,type LucideIcon} from 'lucide-react';
import {masterField as field,FieldGroup,NumberStepper} from '../../MasterRecordFields';
import {SilphDialog} from '../../SilphTransferDialog';
import {EntitySegments} from '../EntityMasterFields';
import {silphMasterAction,silphSecondary} from '../../silphTheme';
import {DIFFICULTY_LABELS,PUZZLE_TYPE_LABELS} from './labels';
export type PuzzleSpec={type:string;difficulty:string;timeLimitSeconds:number;maxErrors:number;hints:string[];accessibleMode:boolean;phrase?:string;fragments?:string[]};
const games:Record<string,{icon:LucideIcon;description:string}>={
 rotating_circuits:{icon:GitBranch,description:'Ruota i conduttori per collegare le coppie di terminali e completare i percorsi.'},
 memory_sequence:{icon:Brain,description:'Osserva la sequenza luminosa e ripetila nello stesso ordine.'},
 cipher_decode:{icon:KeyRound,description:'Decifra il messaggio cifrato e inserisci la frase corretta.'},
 mastermind:{icon:Blocks,description:'Scopri la combinazione segreta usando gli indizi dei tentativi precedenti.'},
 data_reconstruction:{icon:FileText,description:'Riordina i frammenti di dati per ricostruire il contenuto originale.'},
 frequency_sync:{icon:Radio,description:'Regola la frequenza per sincronizzare il segnale con l’onda di riferimento.'},
 energy_stabilization:{icon:Activity,description:'Mantieni i parametri energetici negli intervalli sicuri per il tempo richiesto.'},
 timing_precision:{icon:Timer,description:'Ferma l’indicatore nella zona utile con il giusto tempismo.'},
 system_repair:{icon:Wrench,description:'Leggi la diagnostica e scegli i componenti adatti a riparare il sistema.'},
 flow_balancing:{icon:GitBranch,description:'Distribuisci l’energia tra i circuiti rispettando i limiti di ciascuno.'},
 genetic_recomposition:{icon:Dna,description:'Combina i frammenti genetici per ricostruire la sequenza richiesta.'},
 energy_circuit:{icon:Zap,description:'Collega sorgenti e destinazioni della matrice energetica orientando i componenti del circuito.'},
};
const difficultyColors=['border-emerald-500/60 text-emerald-300','border-lime-500/60 text-lime-300','border-cyan-500/60 text-cyan-300','border-amber-500/60 text-amber-300','border-rose-500/60 text-rose-300'];
const copy=(p:PuzzleSpec):PuzzleSpec=>({...p,hints:[...p.hints],...(p.fragments?{fragments:[...p.fragments]}:{})});
const name=(type:string)=>PUZZLE_TYPE_LABELS[type]??type;
type Editing={index:number|null;initial:PuzzleSpec;draft:PuzzleSpec};
export function PuzzleEditor({value,onChange,disabled=false,onDirty,excludedTypes=[]}:{value:PuzzleSpec[];onChange:(v:PuzzleSpec[])=>void;disabled?:boolean;onDirty?:(dirty:boolean)=>void;excludedTypes?:readonly string[]}){
 const [catalog,setCatalog]=useState(false),[editing,setEditing]=useState<Editing|null>(null),[description,setDescription]=useState<PuzzleSpec|null>(null);
 const dirty=!!editing&&(editing.index===null||JSON.stringify(editing.draft)!==JSON.stringify(editing.initial));
 useEffect(()=>{onDirty?.(dirty);},[dirty,onDirty]);
 useEffect(()=>()=>onDirty?.(false),[onDirty]);
 useEffect(()=>{if(!dirty)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty]);
 const close=()=>{if(!dirty||window.confirm('Scartare le modifiche non confermate del minigioco?'))setEditing(null);};
 const change=(next:PuzzleSpec[])=>{if(!disabled)onChange(next);};
 const move=(i:number,delta:number)=>{const j=i+delta;if(j<0||j>=value.length)return;const next=[...value];[next[i],next[j]]=[next[j],next[i]];change(next);};
 const patch=(p:Partial<PuzzleSpec>)=>{if(!disabled)setEditing(e=>e?{...e,draft:{...e.draft,...p}}:e);};
 const p=editing?.draft;
 const validation=p?(p.phrase!==undefined&&!/^[A-Za-z0-9 ,.!?-]{1,120}$/.test(p.phrase)?'La frase deve contenere al massimo 120 caratteri: lettere latine, numeri, spazi e , . ! ? -.'
 :p.fragments&&(p.fragments.length<3||p.fragments.length>16||p.fragments.some(f=>!f.trim()||f.length>200))?'Inserisci da 3 a 16 frammenti non vuoti, di massimo 200 caratteri ciascuno.'
 :p.hints.length>20||p.hints.some(h=>h.length>500)?'Sono consentiti fino a 20 suggerimenti di massimo 500 caratteri.'
 :''):'';
 const timedIndex=value.findIndex(game=>['energy_stabilization','timing_precision'].includes(game.type));
 const sequenceInvalid=timedIndex!==-1&&timedIndex!==value.length-1;

 return <div className="min-w-0 sm:col-span-2 lg:col-span-3"><FieldGroup title="Sequenza minigiochi · ordine di esecuzione">
 <div className="flex items-center justify-between gap-2"><span className="font-mono text-xs text-slate-400">{value.length} / 8 minigiochi</span><button type="button" className={silphSecondary} disabled={disabled||value.length>=8} onClick={()=>setCatalog(true)}><Plus className="size-4"/> Aggiungi minigioco</button></div>
 {sequenceInvalid&&<p role="alert" className="text-xs text-amber-300">La stabilizzazione energetica o la precisione temporale deve essere l’ultima prova della sequenza.</p>}
 {!value.length&&<p className="text-xs text-slate-400">Scegli il primo minigioco dal catalogo.</p>}
 {value.map((game,i)=>{const Icon=games[game.type]?.icon??Puzzle;return <article key={i} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/70 p-3"><span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-cyan-500/40 font-mono text-cyan-300">{i+1}</span><Icon className="size-5 shrink-0 text-cyan-300"/><div className="min-w-0 flex-1"><strong className="block text-sm text-cyan-100">{name(game.type)}</strong><p className="text-xs text-slate-400">{DIFFICULTY_LABELS[game.difficulty]??game.difficulty} · {game.timeLimitSeconds?`${game.timeLimitSeconds} s`:'Tempo illimitato'} · {game.maxErrors?`${game.maxErrors} errori consentiti`:'Errori illimitati'}</p></div><div className="flex flex-wrap gap-1">
 <button type="button" className={silphMasterAction} disabled={disabled} title="Modifica" aria-label={`Modifica minigioco ${i+1}`} onClick={()=>setEditing({index:i,initial:copy(game),draft:copy(game)})}><Pencil className="size-4"/></button>
 <button type="button" className={silphMasterAction} disabled={disabled||value.length>=8} title="Duplica" aria-label={`Duplica minigioco ${i+1}`} onClick={()=>change([...value.slice(0,i+1),copy(game),...value.slice(i+1)])}><Copy className="size-4"/></button>
 <button type="button" className={silphMasterAction} disabled={disabled||i===0} title="Anticipa" aria-label={`Anticipa minigioco ${i+1}`} onClick={()=>move(i,-1)}><ArrowUp className="size-4"/></button>
 <button type="button" className={silphMasterAction} disabled={disabled||i===value.length-1} title="Posticipa" aria-label={`Posticipa minigioco ${i+1}`} onClick={()=>move(i,1)}><ArrowDown className="size-4"/></button>
 <button type="button" className={silphMasterAction} disabled={disabled} title="Elimina" aria-label={`Elimina minigioco ${i+1}`} onClick={()=>{if(window.confirm(`Rimuovere ${name(game.type)} dalla sequenza?`))change(value.filter((_,j)=>i!==j));}}><Trash2 className="size-4"/></button>
 <button type="button" className={silphMasterAction} title="Descrizione del gioco" aria-label={`Descrizione minigioco ${i+1}`} onClick={()=>setDescription(game)}><Info className="size-4"/></button>
 </div></article>;})}
 </FieldGroup>
 {catalog&&<SilphDialog icon={Puzzle} title="Catalogo minigiochi" subtitle="Scegli il gioco da aggiungere alla sequenza" wide onClose={()=>setCatalog(false)}><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(PUZZLE_TYPE_LABELS).filter(([type])=>!excludedTypes.includes(type)).map(([type,label])=>{const game=games[type];const Icon=game?.icon??Puzzle;return <button key={type} type="button" disabled={disabled||value.length>=8} className="rounded-xl border border-slate-700 bg-slate-950/70 p-3 text-left hover:border-cyan-500 disabled:opacity-50" onClick={()=>{if(disabled||value.length>=8)return;const draft:PuzzleSpec={type,difficulty:'normale',timeLimitSeconds:0,maxErrors:3,hints:[],accessibleMode:false};setCatalog(false);setEditing({index:null,initial:copy(draft),draft});}}><span className="flex items-center gap-2 text-sm font-bold text-cyan-200"><Icon className="size-5 shrink-0"/>{label}</span><p className="mt-2 text-xs text-slate-300">{game?.description}</p></button>;})}</div></SilphDialog>}
 {editing&&p&&<SilphDialog icon={games[p.type]?.icon??Puzzle} title={name(p.type)} subtitle="Configurazione · le modifiche restano nella bozza dell’entità" wide onClose={close} confirmation={{confirmLabel:'Salva nella bozza',busyLabel:'Salva nella bozza',busy:false,canConfirm:!disabled&&!validation&&(editing.index!==null||value.length<8),onConfirm:()=>{if(disabled||validation||editing.index===null&&value.length>=8)return;change(editing.index===null?[...value,copy(p)]:value.map((game,i)=>i===editing.index?copy(p):game));setEditing(null);}}}>
 {validation&&<p role="alert" className="text-xs text-amber-300">{validation}</p>}
 <fieldset disabled={disabled} className="space-y-4">
 <p className="text-sm text-slate-300">{games[p.type]?.description}</p>
 <fieldset className="space-y-1"><legend className="font-mono text-xs text-slate-400">Difficoltà</legend><div className="grid grid-cols-2 gap-1 sm:grid-cols-5">{Object.entries(DIFFICULTY_LABELS).map(([id,label],i)=><button key={id} type="button" aria-pressed={p.difficulty===id} className={`rounded-lg border px-2 py-2 font-mono text-xs ${difficultyColors[i]} ${p.difficulty===id?'bg-slate-700 ring-1 ring-current':'bg-slate-950 hover:bg-slate-800'}`} onClick={()=>patch({difficulty:id})}>{label}</button>)}</div></fieldset>
 <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{([{key:'timeLimitSeconds',label:'Tempo limite',numberLabel:'Secondi',max:86400,initial:60},{key:'maxErrors',label:'Errori consentiti',numberLabel:'Numero di errori',max:100,initial:3}] as const).map(control=><div key={control.key} className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/70 p-3"><EntitySegments label={control.label} value={p[control.key]===0?'unlimited':'limited'} options={[["unlimited","Illimitato"],["limited","Con limite"]]} disabled={disabled} onChange={v=>patch({[control.key]:v==='unlimited'?0:control.initial})}/>{p[control.key]>0&&<NumberStepper label={control.numberLabel} value={p[control.key]} min={1} max={control.max} disabled={disabled} onChange={n=>patch({[control.key]:Number.isFinite(n)&&n!==null?Math.round(n):1})}/>}</div>)}</div>
 {p.type==='cipher_decode'&&<label className="block text-sm">Frase privata (facoltativa)<input className={field} maxLength={120} value={p.phrase??''} onChange={e=>patch({phrase:e.target.value||undefined})}/></label>}
 {p.type==='data_reconstruction'&&<label className="block text-sm">Frammenti ordinati · uno per riga (facoltativi)<textarea className={field} rows={5} value={p.fragments?.join('\n')??''} onChange={e=>patch({fragments:e.target.value?e.target.value.split('\n'):undefined})}/></label>}
 {p.type==='system_repair'&&<p className="text-xs text-amber-300">Configura due unità dello stesso componente nell’interazione.</p>}
 <details className="rounded-xl border border-slate-700 p-3"><summary className="cursor-pointer font-mono text-xs text-cyan-200">Suggerimenti e accessibilità</summary><div className="mt-3 space-y-3"><label className="block text-sm">Suggerimenti · uno per riga<textarea className={field} value={p.hints.join('\n')} onChange={e=>patch({hints:e.target.value?e.target.value.split('\n'):[]})}/></label><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={p.accessibleMode} onChange={e=>patch({accessibleMode:e.target.checked})}/> Modalità accessibile</label></div></details>
 <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-3 text-xs text-slate-300"><strong className="text-cyan-200">Descrizione del gioco</strong><p className="mt-1">{games[p.type]?.description}</p><p className="mt-2 text-slate-400">Anteprima giocabile isolata non disponibile: la generazione delle sfide e la verifica degli esiti richiedono il server di campagna.</p></div>
 </fieldset></SilphDialog>}
 {description&&<SilphDialog icon={games[description.type]?.icon??Puzzle} title={name(description.type)} subtitle="Descrizione del gioco" onClose={()=>setDescription(null)}><p className="text-sm text-slate-300">{games[description.type]?.description??'Descrizione non disponibile.'}</p><p className="text-xs text-cyan-200">Difficoltà: {DIFFICULTY_LABELS[description.difficulty]??description.difficulty}</p><p className="text-xs text-slate-400">Anteprima giocabile isolata non disponibile. Nessuna interazione con la campagna viene avviata.</p></SilphDialog>}
 </div>;
}

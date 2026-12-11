import {useEffect,useRef,useState} from 'react';
import {Cog,Eye,Pencil} from 'lucide-react';
import {SilphDialog} from '../SilphTransferDialog';
import {silphSecondary} from '../silphTheme';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {MachineryEditor} from './machinery/MachineryEditor';
import {MachineryView} from './machinery/MachineryView';
import {initialMachine,normalizeMachine,type MachineryConfig,type MachineInput,type MachineComponent} from './machinery/types';
import type {EntityCatalogItem} from './EntityMasterFields';
export type {MachineryConfig,MachineInput} from './machinery/types';
export function MasterMachinery({value,onChange,items=[],disabled=false,client,onDirty}:{value?:MachineryConfig;onChange:(v:MachineryConfig|undefined)=>void;items?:EntityCatalogItem[];disabled?:boolean;client?:BoundCampaignClient;onDirty?:(v:boolean)=>void}){
 const [draft,setDraft]=useState<MachineryConfig|null>(null),[baseline,setBaseline]=useState(''),[preview,setPreview]=useState(false),[uploading,setUploading]=useState(false),[error,setError]=useState(''),[previewNotice,setPreviewNotice]=useState(''),[previewInventory,setPreviewInventory]=useState<number|null>(null);
 const alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 const dirty=draft!==null&&(!value||JSON.stringify(draft)!==baseline);
 useEffect(()=>{onDirty?.(dirty||uploading);},[dirty,uploading,onDirty]);useEffect(()=>()=>onDirty?.(false),[onDirty]);
 useEffect(()=>{if(!dirty&&!uploading)return;const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn);},[dirty,uploading]);
 const open=()=>{const next=normalizeMachine(value??initialMachine());setBaseline(JSON.stringify(next));setDraft(structuredClone(next));setPreview(false);setError('');};
 const close=()=>{if(uploading)return;if(!dirty||window.confirm('Scartare le modifiche al macchinario non confermate?')){setDraft(null);setPreview(false);}};
 const invalid=draft&&(draft.requiredStabilityMin>draft.requiredStabilityMax||draft.elements.some(e=>e.type==='item_slot'&&!e.itemId))?'Verifica l’intervallo di stabilità e assegna un componente a ogni slot.':'';
 return <div className="space-y-2"><div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-cyan-200">{value?`${value.elements.length} controlli · ${value.circuitGrid?`${value.circuitGrid.rows}×${value.circuitGrid.cols}`:'nessun circuito'}`:'Pannello non configurato'}</span><button type="button" className={silphSecondary} disabled={disabled} onClick={open}><Pencil className="size-4"/>{value?'Apri editor visuale':'Configura macchinario'}</button>{value&&<button type="button" className={silphSecondary} disabled={disabled} onClick={()=>{if(window.confirm('Rimuovere il pannello dalla bozza dell’entità?'))onChange(undefined);}}>Rimuovi pannello</button>}</div>
 {draft&&<SilphDialog icon={preview?Eye:Cog} title={preview?'Anteprima giocatore · isolata':'Editor visuale macchinario'} wide subtitle="La configurazione sarà salvata sul database soltanto salvando l’entità" onClose={close} confirmation={preview?undefined:{confirmLabel:'Salva nella bozza',busyLabel:'Caricamento…',busy:uploading,canConfirm:!disabled&&!invalid,onConfirm:()=>{if(disabled||uploading||invalid)return;onChange(draft);setDraft(null);}}}>
 {error&&<p role="alert" className="text-xs text-rose-300">{error}</p>}{invalid&&<p role="alert" className="text-xs text-amber-300">{invalid}</p>}
 {preview?<><button type="button" className={silphSecondary} onClick={()=>setPreview(false)}>Torna all’editor</button><MachineryView config={draft} disabled={false} preview inventoryId={previewInventory} onSelectInventory={setPreviewInventory} components={[...new Set(draft.elements.filter(e=>e.type==='item_slot'&&e.itemId).map(e=>e.itemId!))].map(id=>({id,name:(items.find(item=>item.dbId===id)?.name??'Componente')+' · campione anteprima',free:draft.elements.filter(e=>e.type==='item_slot'&&e.itemId===id).length}))} onSubmit={()=>setPreviewNotice('Invio provato solo localmente. Nessuna richiesta creata e nessuna risorsa consumata.')}/>{previewNotice&&<p role="status" className="text-xs text-cyan-200">{previewNotice}</p>}</>:<MachineryEditor value={draft} items={items} disabled={disabled||uploading} onChange={setDraft} onOpenPreview={()=>{setPreviewNotice('');setPreview(true);}} onUploadMedia={async file=>{if(disabled||uploading||!client)return null;setUploading(true);setError('');try{const asset=await client.upload('/api/admin/upload',file,'machinery_image');return alive.current?`/api/media/asset/${Number(asset.id)}`:null;}catch(e){if(alive.current)setError(String(e));return null;}finally{if(alive.current)setUploading(false);}}}/>}
 </SilphDialog>}</div>;
}
export function PlayerMachinery({config,disabled,onSubmit,components=[],inventoryId,onSelectInventory}:{config:MachineryConfig;disabled:boolean;onSubmit:(v:MachineInput)=>void|Promise<void>;components?:MachineComponent[];inventoryId?:number|null;onSelectInventory?:(id:number)=>void}){
 const [open,setOpen]=useState(false);
 return <><button type="button" className={silphSecondary} disabled={disabled} onClick={()=>setOpen(true)}><Cog className="size-4"/>Apri macchinario</button>{open&&<SilphDialog icon={Cog} title="Macchinario · controlli" wide onClose={()=>setOpen(false)}><MachineryView config={config} disabled={disabled} components={components} inventoryId={inventoryId} onSelectInventory={onSelectInventory} onSubmit={onSubmit}/></SilphDialog>}</>;
}

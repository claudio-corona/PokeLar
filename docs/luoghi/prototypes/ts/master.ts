import type {Id,MovementMode,Point,Visibility,AnonymousKind,RequestStatus,Position,PokemonMode,PokemonCommand,PlayerScene} from './contracts';
/** Only Master-projected DTOs. None of these types are returned to players. */
export type Subject={kind:'trainer'|'pokemon';id:Id};
export interface LivePresence {positionId:Id;subject:Subject;label:string;position:Position|null;pokemonMode?:PokemonMode|null;movementOverride?:MovementMode|null;inBattle:boolean}
export interface LiveRequest {id:Id;status:RequestStatus;label:string;origin:string;destination:string;revision:number}
export interface LiveContext {locationId:Id;mapId:Id|null}
export type VisibilityTarget={kind:'location'|'map'|'area'|'poi'|'link'|'position';id:Id};
export type Audience={kind:'party'}|{kind:'trainer';id:Id};
export interface LiveMap {id:Id;name:string;width:number;height:number}
export interface MasterScene {revision:string;context:LiveContext;map:LiveMap|null;party:LivePresence[];presences:LivePresence[];requests:LiveRequest[];partyMode:MovementMode;areas:{id:Id;label:string;polygon:Point[]}[];pois:{id:Id;label:string;point:Point|null}[];links:{id:Id;label:string;point:Point|null}[];locations:{id:Id;label:string;maps:{id:Id;name:string}[]}[];candidates:{subject:Subject;label:string}[]}
export type LiveChange =
 | {type:'place';subjects:Subject[];target:LiveContext & {point:Point|null};baseRevision:string}
 | {type:'remove';positionIds:Id[];baseRevision:string}
 | {type:'movement';audience:Audience;mode:MovementMode|null;baseRevision:string}
 | {type:'visibility';target:VisibilityTarget;audience:Audience;visibility:Visibility;anonymousKind?:AnonymousKind;baseRevision:string}
 | {type:'identity_mask';positionId:Id;viewerTrainerId:Id;masked:boolean;baseRevision:string}
 | {type:'resolve';requestId:Id;decision:'approve'|'reject'|'cancel';baseRevision:string}
 | {type:'pokemon_command';pokemonId:Id;command:Exclude<PokemonCommand,'goto'>;baseRevision:string}
 | {type:'pokemon_command';pokemonId:Id;command:'goto';target:LiveContext & {point:Point};baseRevision:string}
 | {type:'start_battle';positionIds:Id[];baseRevision:string};
export interface PreviewScene {viewerTrainerId:Id;scene:PlayerScene}
const validId=(x:number)=>Number.isSafeInteger(x)&&x>0;
export const subjectKey=(s:Subject)=>`${s.kind}:${s.id}`;
export function reconcileSelection(selected:Subject[],scene:MasterScene):Subject[]{
 const available=new Map([...scene.party,...scene.presences,...scene.candidates].map(p=>[subjectKey(p.subject),p.subject]));
 return [...new Set(selected.map(subjectKey))].flatMap(k=>{const s=available.get(k);return s?[s]:[];});
}
export function onObservedMap(p:LivePresence,context:LiveContext):boolean{
 return p.position!==null&&(context.mapId!==null?p.position.mapId===context.mapId:p.position.mapId===null&&p.position.locationId===context.locationId);
}
export function placeChange(scene:MasterScene,subjects:Subject[],point:Point|null):LiveChange {
 const keys=new Set([...scene.party,...scene.presences,...scene.candidates].map(p=>subjectKey(p.subject)));
 if(subjects.length===0||new Set(subjects.map(subjectKey)).size!==subjects.length||subjects.some(s=>!validId(s.id)||!keys.has(subjectKey(s))))throw new Error('INVALID_SUBJECTS');
 if(!validId(scene.context.locationId)||scene.context.mapId!==null&&!validId(scene.context.mapId)||point!==null&&(scene.context.mapId===null||!Number.isFinite(point.x)||!Number.isFinite(point.y)||point.x<0||point.x>1||point.y<0||point.y>1))throw new Error('INVALID_TARGET');
 return {type:'place',subjects:subjects.map(s=>({...s})),target:{...scene.context,point:point&&{...point}},baseRevision:scene.revision};
}
/** D13: participants selected from physically present subjects, not distant party
 * members; battle domain owns actual teams/rules and performs final validation. */
export function battleSelection(scene:MasterScene,subjects:Subject[]):Id[]{
 const set=new Set(subjects.map(subjectKey));if(set.size===0)throw new Error('EMPTY_SELECTION');
 const candidates=new Map(scene.presences.filter(p=>onObservedMap(p,scene.context)&&!p.inBattle&&p.pokemonMode!=='ball').map(p=>[subjectKey(p.subject),p.positionId]));
 const ids=[...set].map(k=>candidates.get(k));if(ids.some(id=>id===undefined||!validId(id)))throw new Error('SUBJECT_NOT_AVAILABLE');
 return ids as Id[];
}
export function movementChange(scene:MasterScene,audience:Audience,mode:MovementMode|null):LiveChange{
 if(audience.kind==='party'&&mode===null||audience.kind==='trainer'&&!scene.party.some(p=>p.subject.kind==='trainer'&&p.subject.id===audience.id))throw new Error('INVALID_SCOPE');
 return {type:'movement',audience,mode,baseRevision:scene.revision};
}

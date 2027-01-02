/** Candidate DTOs for docs/luoghi/API.md, not wired to runtime. IDs/revisions
 * must be safe JS integers; coordinate values are normalized [0,1]. */
export type Id = number;
export type MovementMode = 'free' | 'request' | 'locked';
export type PokemonMode = 'ball' | 'follow' | 'stay';
export type AnonymousKind = 'person' | 'pokemon' | 'presence';
export type Visibility = 'hidden' | 'unknown' | 'identified';
export type RequestStatus = 'pending' | 'applied' | 'rejected' | 'cancelled';
export interface Point { x: number; y: number }
export interface Position { locationId: Id; mapId: Id | null; x: number | null; y: number | null; positionRevision: number }
export interface MapTarget extends Point { mapId: Id }
interface ActionBase { requestKey: string; expectedPositionRevision: number }
export type PokemonCommand = 'release' | 'recall' | 'follow' | 'stay' | 'goto';
export type LocationAction = ActionBase & (
  | { type: 'move'; target: MapTarget }
  | { type: 'transfer'; linkId: Id }
  | { type: 'collect_loot'; lootId: Id }
  | { type: 'pokemon_command'; pokemonId: Id; command: Exclude<PokemonCommand, 'goto'>; target?: never }
  | { type: 'pokemon_command'; pokemonId: Id; command: 'goto'; target: MapTarget }
);
export type ActionReceipt = { ok: true; status: RequestStatus; requestId: Id };
export interface PublicRequest { id: Id; type: LocationAction['type']; status: RequestStatus; publicMessage?: string }
interface MarkerBase { publicKey: string; x: number | null; y: number | null; label: string }
export type PresenceKind = 'pg' | 'png' | 'pokemon';
export type PublicPresence = MarkerBase & (
  | { visibility: 'unknown'; anonymousKind: AnonymousKind; avatarUrl?: never; subjectKind?: never }
  | { visibility: 'identified'; avatarUrl?: string; subjectKind?: PresenceKind; anonymousKind?: never }
);
export interface PublicLocation { id: Id; name: string; description?: string | null }
export interface PublicMap { obscured?: boolean; id: Id; name: string; width: number; height: number; imageUrl: string }
import type {PokemonRollOption} from '../../entities/EntityRollInput';
import type {MachineryConfig} from '../../entities/MachineryPanel';
export interface EntityInteraction {type:string;label:string;mode:'simple'|'test'|'minigame';pool?:number;formula?:string;pokemonOptions?:PokemonRollOption[];subject:'trainer'|'physical';quantity:number;components?:{id:number;name:string;free:number}[];machinery?:MachineryConfig}
export interface PublicPoi { entity?:{id:Id;category:string;stateLabel:string;containerAccessible?:boolean;interactions?:EntityInteraction[];machineAvailability?:{panelReason?:string;repairReason?:string}}; id: Id; name: string; description?: string|null; stateLabel?: string|null; x: number | null; y: number | null; actions: ('examine'|'interact'|'use_module')[] }
export interface PublicLink { doorPoiId?:Id; id: Id; name: string; accessState: 'available'|'blocked'; minAccessLevel?:number; accessDenied?:boolean; x: number | null; y: number | null; destination?: PublicLocation }
export interface SquadPresence { pokemonId: Id; name?: string; species?:string; publicKey?:string|null; avatarUrl?:string|null; mode: PokemonMode | null; positionRevision: number | null }
export interface PlayerScene {
  studio?: boolean;
  ok: true; version: string; current: Position | null; movementMode: MovementMode; dexLevel?: number; dexMed?: boolean;
  location: PublicLocation | null; physicalLocation?:string; map: PublicMap | null; presences: PublicPresence[]; selfAvatarUrl?: string;
  pois: PublicPoi[]; links: PublicLink[]; squad: SquadPresence[]; requests: PublicRequest[]; loot?: {id:Id;name:string;quantity:number;poiId:Id|null;inContainer?:boolean}[]; suspended?:boolean;
}
export type SceneRead = PlayerScene | { ok: true; unchanged: true };
export interface KnownMapRead { ok: true; map: PublicMap; location: PublicLocation; /* no live markers */ }
export interface ApiFailure { ok: false; code: string; error: string }
// Types do not validate or sanitize HTTP data; server projections remain authoritative.

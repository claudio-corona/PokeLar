import { BiomeType, PropType, TerrainType, WallType } from './schema';

export type Drive3dCategory = 'props' | 'doors' | 'surfaces' | 'environments';

export interface Drive3dArchiveMeta {
  id: string;
  zipName: string;
  label: string;
  sizeLabel: string;
  category: Drive3dCategory;
}

export interface Drive3dItem {
  id: string;
  archiveId: string;
  entryPath: string;
  name: string;
  subtitle: string;
  category: Drive3dCategory;
  targetHeightMeters: number;
  /** Per ambienti 3D con piani interrati/scale sotto y=0 (es. Silph 11F, Torre Pokémon) */
  envVerticalShiftMeters?: number;
  recommendedBiome?: BiomeType;
  suggestedPropType?: PropType;
  /** Etichetta sintetica della collezione di origine */
  packLabel?: string;
  /** Pattern regex (case-insensitive) per estrarre un singolo oggetto da una scena .dae/.obj completa */
  matchPatterns?: string[];
  /** Pattern regex da escludere in fase di estrazione */
  excludePatterns?: string[];
  /** Se true (default quando ci sono matchPatterns), estrae una sola istanza compatta invece dell'intera mappa */
  isolateSingleCluster?: boolean;
}

export interface Drive3dSurfaceItem {
  id: string;
  archiveId: string;
  texturePath: string;
  name: string;
  subtitle: string;
  surfaceKind: 'floor' | 'wall';
  suggestedTerrain?: TerrainType;
  suggestedWall?: WallType;
}


export const DRIVE_3D_ARCHIVES:Record<string,Drive3dArchiveMeta>={};
export const DRIVE_3D_ITEMS:Drive3dItem[]=[];
export const DRIVE_3D_SURFACES:Drive3dSurfaceItem[]=[];
export const DRIVE_3D_MAP:Record<string,Drive3dItem>={};
export const DRIVE_3D_SURFACE_MAP:Record<string,Drive3dSurfaceItem>={};
export function setLibrary(data:{archives:typeof DRIVE_3D_ARCHIVES;items:Drive3dItem[];surfaces:Drive3dSurfaceItem[]}){
  for(const lookup of [DRIVE_3D_ARCHIVES,DRIVE_3D_MAP,DRIVE_3D_SURFACE_MAP])for(const k of Object.keys(lookup))delete lookup[k];
  DRIVE_3D_ITEMS.splice(0,Infinity,...data.items);
  DRIVE_3D_SURFACES.splice(0,Infinity,...data.surfaces);
  Object.assign(DRIVE_3D_ARCHIVES,data.archives);
  for(const item of data.items) DRIVE_3D_MAP[item.id]=item;
  for(const item of data.surfaces) DRIVE_3D_SURFACE_MAP[item.id]=item;
}

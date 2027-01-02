import {assetUrl} from '../library';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { POKEMON_MAP } from './pokemonData';
export interface PokemonFormOption {
  /** Chiave forma canonica (es. 'regular', 'alolan', 'galarian', 'mega', 'gmax') */
  formKey: string;
  /** Etichetta leggibile in UI */
  label: string;
  /** URL GLB risolto tramite POKEMON_ASSET_CONFIG.glbBaseUrl (pronto per R2) */
  modelUrl: string;
  /** True se la forma possiede anche un asset Shiny dedicato nel manifesto */
  hasShinyVariant?: boolean;
  /** URL GLB Shiny diretto se presente nel manifesto */
  shinyModelUrl?: string;
}

export interface PokemonCatalogEntry {
  dexId: number;
  name: string;
  /** Altezza ufficiale Pokédex in metri (null finché non caricata da PokéAPI se > #050) */
  heightMeters: number | null;
  types: string[];
  primaryColor: string;
  /** Forme 3D disponibili dal manifesto Pokemon-3D-api */
  forms: PokemonFormOption[];
  /** True se il modello shiny dedicato è confermato nel manifesto */
  hasShinyModel: boolean;
  /** ID numerico PokéAPI per sprite/verso (uguale a dexId per le forme base) */
  apiId: number;
  /** True se appartiene ai primi 50 con fallback 3D procedurale locale */
  hasLocalFallback: boolean;
}

export interface CachedGlbAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
  sourceUrl: string;
}

interface StoredDetailsMap {
  [dexId: number]: {
    heightMeters: number;
    types: string[];
    formApiIds?: Record<string, number>;
  };
}

const TYPE_IT_MAP: Record<string, string> = {
  normal: 'Normale',
  fire: 'Fuoco',
  water: 'Acqua',
  electric: 'Elettro',
  grass: 'Erba',
  ice: 'Ghiaccio',
  fighting: 'Lotta',
  poison: 'Veleno',
  ground: 'Terra',
  flying: 'Volante',
  psychic: 'Psico',
  bug: 'Coleottero',
  rock: 'Roccia',
  ghost: 'Spettro',
  dragon: 'Drago',
  dark: 'Buio',
  steel: 'Acciaio',
  fairy: 'Folletto',
};

const FORM_LABEL_MAP: Record<string, string> = {
  regular: 'Normale',
  alolan: 'Alola',
  galarian: 'Galar',
  hisuian: 'Hisui',
  paldean: 'Paldea',
  mega: 'Mega',
  megax: 'Mega X',
  megay: 'Mega Y',
  'mega-x': 'Mega X',
  'mega-y': 'Mega Y',
  gmax: 'Gigamax',
  gigantamax: 'Gigamax',
  primal: 'Archeo',
  origin: 'Originale',
  therian: 'Totem',
  black: 'Nero',
  white: 'Bianco',
  female: 'Femmina',
  male: 'Maschio',
};

const TYPE_FALLBACK_COLORS: Record<string, string> = {
  Erba: '#58b86a',
  Fuoco: '#f07b3c',
  Acqua: '#4aa3e8',
  Elettro: '#f2cb3c',
  Veleno: '#9a5eb0',
  Volante: '#7aa7e0',
  Coleottero: '#8cb842',
  Normale: '#a8a898',
  Terra: '#cfa65c',
  Roccia: '#9c8c64',
  Folletto: '#eb8db8',
  Psico: '#e66c96',
  Lotta: '#c45242',
  Ghiaccio: '#74d2e8',
  Spettro: '#6c5a9c',
  Drago: '#6c68e0',
  Buio: '#595061',
  Acciaio: '#8ea2b8',
};
function formatTitleCase(slug: string): string {
  return slug
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

export function formatFormLabel(formKey: string): string {
  const k = formKey.toLowerCase();
  if (FORM_LABEL_MAP[k]) return FORM_LABEL_MAP[k];
  return formatTitleCase(formKey);
}
function getDefaultModelUrl(id:number,form='regular',shiny=false){return assetUrl('models/'+id+(shiny?'-shiny':'')+'.glb')}
export type StudioSpecies={dexId:number;name:string;cryAudioUrl?:string;spriteUrl?:string;heightM?:number};
export function getSpriteUrl(id:number,shiny=false){
  const code=String(id).padStart(3,'0');
  return (id===0?assetUrl('sprites/characters/player_m_walk.png'):assetUrl('overworld/'+code+'_0.png'))||
    assetUrl('icons/'+code+'.png')||pokemonAssets.sprites.get(id)||assetUrl('sprites/characters/fx-pokeball.png');
}
function getCryUrls(id:number){return [assetUrl('cries/'+id+'.ogg')].filter(Boolean)}
class PokemonAssetService {
  private catalog = new Map<number, PokemonCatalogEntry>();
  private catalogSorted: PokemonCatalogEntry[] = [];
  private detailsCache: StoredDetailsMap = {};
  private formApiIds = new Map<string, number>(); // key `${dexId}:${form}` -> apiId

  private catalogListeners = new Set<() => void>();
  private spriteListeners = new Set<() => void>();
  private catalogLoadState: 'idle' | 'loading' | 'ready' | 'error' = 'idle';
  private catalogPromise: Promise<void> | null = null;
  private detailsInFlight = new Map<number, Promise<PokemonCatalogEntry | null>>();

  // Cache sprite 2D (HTMLImageElement + Three.js Texture)
  private spriteImages = new Map<string, HTMLImageElement>();
  private spriteFailed = new Set<string>();
  private spriteInFlight = new Set<string>();
  private billboardTextures = new Map<string, THREE.Texture>();

  // Cache modelli GLB Draco
  private gltfLoader: GLTFLoader | null = null;
  private dracoLoader: DRACOLoader | null = null;
  private glbCache = new Map<string, CachedGlbAsset>();
  private glbFailed = new Set<string>();
  private glbInFlight = new Map<string, Promise<CachedGlbAsset | null>>();

  // Cache audio versi
  private cryFailed = new Set<string>();
  private activeCryAudio: HTMLAudioElement | null = null;

  readonly sprites=new Map<number,string>();
  private cries=new Map<number,string>();
  setSpecies(rows:StudioSpecies[]){
    this.sprites.clear();this.cries.clear();this.catalog.clear();
    for(const row of rows){
      if(!row.dexId)continue;
      this.upsertBaseSpecies(row.dexId,row.name);
      if(row.heightM&&row.heightM>0)this.catalog.get(row.dexId)!.heightMeters=row.heightM;
      if(row.spriteUrl&&/^https:\/\//.test(row.spriteUrl))this.sprites.set(row.dexId,row.spriteUrl);
      if(row.cryAudioUrl&&/^https:\/\//.test(row.cryAudioUrl))this.cries.set(row.dexId,row.cryAudioUrl);
    }
    this.catalogLoadState='ready';this.notifyCatalog();
  }
  async ensureFullCatalogLoaded(){}
  async fetchSpeciesDetails(id:number){return this.getEntry(id)??null}
  private upsertBaseSpecies(dexId: number, name: string): void {
    const existing = this.catalog.get(dexId);
    if (existing) return;
    const det = this.detailsCache[dexId];
    const types = det?.types ?? [];
    this.catalog.set(dexId, {
      dexId,
      name,
      heightMeters: det?.heightMeters ?? null,
      types,
      primaryColor: TYPE_FALLBACK_COLORS[types[0]] ?? '#7b8fa8',
      forms: [
        {
          formKey: 'regular',
          label: 'Normale',
          modelUrl: getDefaultModelUrl(dexId, 'regular', false),
          hasShinyVariant: true,
          shinyModelUrl: getDefaultModelUrl(dexId, 'regular', true),
        },
      ],
      hasShinyModel: true,
      apiId: dexId,
      hasLocalFallback: Boolean(POKEMON_MAP[dexId]),
    });
  }

  private rebuildSorted(): void {
    this.catalogSorted = Array.from(this.catalog.values()).sort((a, b) => a.dexId - b.dexId);
  }

  private notifyCatalog(): void {
    this.rebuildSorted();
    this.catalogListeners.forEach((cb) => cb());
  }

  private notifySprites(): void {
    this.spriteListeners.forEach((cb) => cb());
  }

  public onCatalogChange(cb: () => void): () => void {
    this.catalogListeners.add(cb);
    return () => this.catalogListeners.delete(cb);
  }

  public onSpriteLoad(cb: () => void): () => void {
    this.spriteListeners.add(cb);
    return () => this.spriteListeners.delete(cb);
  }

  public getCatalogState(): 'idle' | 'loading' | 'ready' | 'error' {
    return this.catalogLoadState;
  }

  public getAllEntries(): PokemonCatalogEntry[] {
    return this.catalogSorted;
  }

  public getEntry(dexId: number): PokemonCatalogEntry | undefined {
    return this.catalog.get(dexId);
  }

  public getEffectiveHeightMeters(dexId: number): number {
    const entry = this.catalog.get(dexId);
    if (entry?.heightMeters && entry.heightMeters > 0) return entry.heightMeters;
    const local = POKEMON_MAP[dexId];
    if (local) return local.heightMeters;
    return 1.0;
  }

  public getEffectiveModelHeightMeters(dexId: number): number {
    const local = POKEMON_MAP[dexId];
    if (local) return local.modelHeightMeters;
    return this.getEffectiveHeightMeters(dexId);
  }

  public getFormsForDexId(dexId: number): PokemonFormOption[] {
    const entry = this.catalog.get(dexId);
    if (entry && entry.forms.length > 0) return entry.forms;
    return [
      {
        formKey: 'regular',
        label: 'Normale',
        modelUrl: getDefaultModelUrl(dexId, 'regular', false),
        hasShinyVariant: true,
        shinyModelUrl: getDefaultModelUrl(dexId, 'regular', true),
      },
    ];
  }

  public resolveModelUrl(dexId: number, form = 'regular', shiny = false): string {
    const normForm = (form || 'regular').toLowerCase();
    const forms = this.getFormsForDexId(dexId);
    const match = forms.find((f) => f.formKey.toLowerCase() === normForm);

    if (match) {
      if (shiny && match.shinyModelUrl) return match.shinyModelUrl;
      if (shiny && normForm === 'regular') {
        return getDefaultModelUrl(dexId, 'regular', true);
      }
      if (!shiny) return match.modelUrl;
      return getDefaultModelUrl(dexId, normForm, true);
    }

    return getDefaultModelUrl(dexId, normForm, shiny);
  }

  public resolveApiIdForForm(dexId: number, form = 'regular'): number {
    const normForm = (form || 'regular').toLowerCase();
    if (normForm === 'regular') return dexId;
    return this.formApiIds.get(`${dexId}:${normForm}`) ?? dexId;
  }


  public getSpriteImage(dexId: number, form = 'regular', shiny = false): HTMLImageElement | null {
    const apiId = this.resolveApiIdForForm(dexId, form);
    const key = `${apiId}:${shiny ? 's' : 'r'}`;
    const cached = this.spriteImages.get(key);
    if (cached) return cached;

    if (this.spriteFailed.has(key)) {
      // Se forma/shiny fallisce, prova sprite base regolare
      if (apiId !== dexId || shiny) {
        return this.getSpriteImage(dexId, 'regular', false);
      }
      return null;
    }

    if (!this.spriteInFlight.has(key) && typeof Image !== 'undefined') {
      this.spriteInFlight.add(key);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.spriteInFlight.delete(key);
        this.spriteImages.set(key, img);
        this.notifySprites();
      };
      img.onerror = () => {
        this.spriteInFlight.delete(key);
        this.spriteFailed.add(key);
        // Riprova con fallback base regolare
        if (apiId !== dexId || shiny) {
          this.getSpriteImage(dexId, 'regular', false);
        }
      };
      const src=getSpriteUrl(apiId,shiny);
      if(src)img.src=src;else this.spriteInFlight.delete(key);
    }

    // Finché non carica la variante richiesta, restituisce eventuale sprite base già pronto
    if (apiId !== dexId || shiny) {
      return this.spriteImages.get(`${dexId}:r`) ?? null;
    }
    return null;
  }

  public getBillboardTexture(dexId: number, form = 'regular', shiny = false): THREE.Texture | null {
    const apiId = this.resolveApiIdForForm(dexId, form);
    const key = `${apiId}:${shiny ? 's' : 'r'}`;
    const existing = this.billboardTextures.get(key);
    if (existing) return existing;

    const img = this.getSpriteImage(dexId, form, shiny);
    if (!img) return null;

    const tex = new THREE.Texture(img);
    if(img.src===assetUrl('sprites/characters/player_m_walk.png')||img.src===assetUrl('overworld/'+String(dexId).padStart(3,'0')+'_0.png')){
      tex.repeat.set(0.25,0.25);tex.offset.set(0,0.75);
    }
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.needsUpdate = true;
    this.billboardTextures.set(key, tex);
    return tex;
  }

  // -------------------------------------------------------------------------
  // Audio Verso (Cry) manuale con fallback silenzioso
  // -------------------------------------------------------------------------

  public async playCry(dexId: number, form = 'regular'): Promise<{ ok: boolean; reason?: 'missing' | 'blocked' }> {
    const apiId = this.resolveApiIdForForm(dexId, form);
    const candidates = getCryUrls(apiId);
    const cry=this.cries.get(dexId);
    if(cry)candidates.push(cry);
    if (apiId !== dexId) {
      candidates.push(...getCryUrls(dexId));
    }

    if (this.activeCryAudio) {
      this.activeCryAudio.pause();
      this.activeCryAudio = null;
    }

    for (const url of candidates) {
      if (this.cryFailed.has(url)) continue;
      try {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.volume = 0.55;
        audio.src = url;
        this.activeCryAudio = audio;
        await audio.play();
        return { ok: true };
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (name === 'NotAllowedError') {
          return { ok: false, reason: 'blocked' };
        }
        this.cryFailed.add(url);
      }
    }

    return { ok: false, reason: 'missing' };
  }

  // -------------------------------------------------------------------------
  // Caricamento & Cache GLB Draco (RAM + Cache API browser)
  // -------------------------------------------------------------------------

  private ensureGltfLoader(): GLTFLoader {
    if (!this.gltfLoader) {
      const draco = new DRACOLoader();
      draco.setDecoderPath('/studio-draco/');
      draco.preload();
      const loader = new GLTFLoader(new THREE.LoadingManager().setURLModifier(url=>/^(blob:|data:)/.test(url)?url:'data:,'));
      loader.setDRACOLoader(draco);
      this.dracoLoader = draco;
      this.gltfLoader = loader;
    }
    return this.gltfLoader;
  }

  public getCachedGlb(url: string): CachedGlbAsset | null {
    return this.glbCache.get(url) ?? null;
  }

  public hasGlbFailed(url: string): boolean {
    return this.glbFailed.has(url);
  }

  public clearGlbCacheForUrl(url: string): void {
    this.glbCache.delete(url);
    this.glbFailed.delete(url);
  }

  public async loadGlb(url: string): Promise<CachedGlbAsset | null> {
    if (!url) return null;
    const mem = this.glbCache.get(url);
    if (mem) return mem;
    if (this.glbFailed.has(url)) return null;

    const inflight = this.glbInFlight.get(url);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const loader = this.ensureGltfLoader();
        let buffer: ArrayBuffer | null = null;

        // 1. Blob URL locale: carica direttamente senza Cache API
        if (url.startsWith('blob:')) {
          const gltf = await loader.loadAsync(url);
          const asset: CachedGlbAsset = {
            scene: gltf.scene,
            animations: gltf.animations ?? [],
            sourceUrl: url,
          };
          this.glbCache.set(url, asset);
          return asset;
        }

        return null;
      } catch {
        this.glbFailed.add(url);
        return null;
      } finally {
        this.glbInFlight.delete(url);
      }
    })();

    this.glbInFlight.set(url, promise);
    return promise;
  }

  public disposeBillboards(): void {
    this.billboardTextures.forEach((t) => t.dispose());
    this.billboardTextures.clear();
  }

  public disposeLoaders(): void {
    this.activeCryAudio?.pause();
    this.dracoLoader?.dispose();
    this.dracoLoader = null;
    this.gltfLoader = null;
  }
}

export function resetPokemon(){pokemonAssets.disposeBillboards();pokemonAssets.disposeLoaders();pokemonAssets=new PokemonAssetService()}
export let pokemonAssets = new PokemonAssetService();

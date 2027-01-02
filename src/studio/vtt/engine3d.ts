import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import {
  BIOME_META,
  BiomeType,
  cellToWorld,
  PlacedPokemon,
  PropType,
  sampleElevation,
  TERRAIN_MAP,
  TerrainType,
  TimeOfDay,
  ViewMode,
  ViewRole,
  VttMapDocument,
  WallType,
  worldToCell,
} from './schema';
import { getEnvironment, isCellBlockedForMovement, isLightEffectivelyOn } from './livingWorld';
import { POKEMON_MAP } from './pokemonData';
import { CachedGlbAsset, pokemonAssets } from './pokemonAssets';
import { DRIVE_3D_SURFACES } from './drive3dCatalog';
import { customMapAssets } from './customMapAssets';
import { buildHumanPlayerReference, buildPokemonModel3D } from './pokemonModels3d';
import { buildCompositeProp, createPropMaterials, PropMaterialLibrary } from './props3d';
import { createProceduralTextures, ProceduralTextureSet } from './textures';

export interface Engine3DStateSnapshot {
  cellX: number;
  cellY: number;
  yaw: number;
  elevation: number;
}

export interface PokemonLoadStatus {
  loading: number;
  total: number;
}

export interface Engine3DCallbacks {
  onInsideMove?: (state: Engine3DStateSnapshot) => void;
  onWebGLContextLost?: () => void;
  onPokemonLoadStatus?: (status: PokemonLoadStatus) => void;
}

interface PokemonInstance3D {
  id: string;
  root: THREE.Group;
  visualGroup: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  walkAction: THREE.AnimationAction | null;
  animMode: 'idle' | 'walk';
  phase: number;
  baseVisualY: number;
  sourceKind: 'glb' | 'billboard' | 'local';
  hasClips: boolean;
  assetUrl: string;
}

function findClipByPatterns(clips: THREE.AnimationClip[], patterns: RegExp[]): THREE.AnimationClip | null {
  for (const pat of patterns) {
    const found = clips.find((c) => pat.test(c.name));
    if (found) return found;
  }
  return null;
}

// Scratch objects pre-allocati per evitare GC nel loop di rendering
const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _vec3Forward = new THREE.Vector3();
const _vec3Right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface AtmospherePreset {
  bg: number;
  fogColor: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  keyColor: number;
  keyIntensity: number;
  keyPos: [number, number, number];
  rimColor: number;
  rimIntensity: number;
  exposure: number;
}

const ATMOSPHERE_PRESETS: Record<TimeOfDay, AtmospherePreset> = {
  [TimeOfDay.DAY]: {
    bg: 0x76c7f5,
    fogColor: 0x9cd8fa,
    hemiSky: 0xdff4ff,
    hemiGround: 0x7ec850,
    hemiIntensity: 1.15,
    keyColor: 0xfff8e1,
    keyIntensity: 2.05,
    keyPos: [30, 48, 28],
    rimColor: 0xa6e1ff,
    rimIntensity: 0.65,
    exposure: 1.04,
  },
  [TimeOfDay.DUSK]: {
    bg: 0xf09c6e,
    fogColor: 0xf5b890,
    hemiSky: 0xffe0b2,
    hemiGround: 0x6b5b7b,
    hemiIntensity: 0.92,
    keyColor: 0xffc680,
    keyIntensity: 1.85,
    keyPos: [-36, 20, -18],
    rimColor: 0xa5b4fc,
    rimIntensity: 0.6,
    exposure: 1.02,
  },
  [TimeOfDay.NIGHT]: {
    bg: 0x223659,
    fogColor: 0x2c4570,
    hemiSky: 0x7fa6d9,
    hemiGround: 0x26354d,
    hemiIntensity: 0.82,
    keyColor: 0xcbe0ff,
    keyIntensity: 1.15,
    keyPos: [22, 34, -24],
    rimColor: 0x60a5fa,
    rimIntensity: 0.55,
    exposure: 1.08,
  },
  [TimeOfDay.UNDERGROUND]: {
    bg: 0x2e314f,
    fogColor: 0x35395c,
    hemiSky: 0x9ea8d6,
    hemiGround: 0x5c4738,
    hemiIntensity: 0.88,
    keyColor: 0xfff0d4,
    keyIntensity: 0.95,
    keyPos: [12, 36, 14],
    rimColor: 0x5cc8ff,
    rimIntensity: 0.55,
    exposure: 1.08,
  },
};

export class MapEngine3D {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private isSoftwareGl: boolean;
  private textures: ProceduralTextureSet;
  private propMats: PropMaterialLibrary;
  private callbacks: Engine3DCallbacks;

  private hemiLight: THREE.HemisphereLight;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private headlamp: THREE.SpotLight;
  private headlampTarget: THREE.Object3D;

  private mapGroup: THREE.Group;
  private pokemonGroup: THREE.Group;
  private ceilingGroup: THREE.Group;
  private flickerLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  private flameMeshes: Array<{ mesh: THREE.Object3D; baseScaleY: number; phase: number }> = [];
  private waterMesh: THREE.Mesh | null = null;
  private spawnMarker: THREE.Group;

  private currentMap: VttMapDocument | null = null;
  private viewMode: ViewMode = ViewMode.ORBIT_3D;
  private viewRole: ViewRole = 'master';
  private headlampOn = true;
  private showGridOverlay = true;
  private orbitShowCeiling = false;
  private gridLines: THREE.LineSegments | null = null;
  private customGlbUrls = new Map<string, string>();
  private pokemonInstances = new Map<string, PokemonInstance3D>();
  private pokemonGeneration = 0;
  private unsubSprites: (() => void) | null = null;
  private unsubCustomAssets: (() => void) | null = null;

  // Stato prima persona (Visuale interna VTT)
  private fpPos = new THREE.Vector3(0, 1.65, 0);
  private fpYaw = 0; // 0 guarda verso -Z
  private fpPitch = -0.05;
  private keysPressed = new Set<string>();
  private isLooking = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private lastMoveReport = 0;

  // Loop e pacing
  private frameId = 0;
  private timeoutId = 0;
  private disposed = false;
  private renderBusy = false;
  private renderDirty = false;
  private lastTickTime = performance.now();
  private clockElapsed = 0;

  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: Engine3DCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x11161d);
    this.scene.fog = new THREE.FogExp2(0x11161d, 0.012);

    // Environment riflessioni studio (RoomEnvironment)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(56, w / h, 0.15, 320);
    this.camera.position.set(0, 32, 34);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 180;
    this.controls.target.set(0, 0, 0);
    this.controls.addEventListener('change', () => {
      if (this.viewMode === ViewMode.ORBIT_3D) {
        this.requestRender();
      }
    });

    // Rig illuminazione 3-point + torcia prima persona
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3b352c, 0.85);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1d6, 2.0);
    this.keyLight.position.set(28, 42, 22);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.width = 2048;
    this.keyLight.shadow.mapSize.height = 2048;
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 140;
    const d = 38;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.45);
    this.rimLight.position.set(-28, 22, -26);
    this.scene.add(this.rimLight);

    this.headlamp = new THREE.SpotLight(0xfff1d0, 0, 32, Math.PI / 4.2, 0.52, 1.35);
    this.headlampTarget = new THREE.Object3D();
    this.scene.add(this.headlamp);
    this.scene.add(this.headlampTarget);
    this.headlamp.target = this.headlampTarget;

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.propMats = createPropMaterials(this.textures);

    this.mapGroup = new THREE.Group();
    this.pokemonGroup = new THREE.Group();
    this.ceilingGroup = new THREE.Group();
    this.spawnMarker = this.buildSpawnMarker();
    this.scene.add(this.mapGroup);
    this.scene.add(this.pokemonGroup);
    this.scene.add(this.ceilingGroup);
    this.scene.add(this.spawnMarker);

    this.unsubSprites = pokemonAssets.onSpriteLoad(() => {
      if (!this.disposed && this.currentMap) {
        this.refreshBillboardSprites();
      }
    });

    this.unsubCustomAssets = customMapAssets.onChange(() => {
      if (!this.disposed && this.currentMap) {
        this.rebuildScene(this.currentMap);
        this.requestRender();
      }
    });

    this.bindEvents();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Pre-compile su GPU reali
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.startLoop();
  }

  private buildSpawnMarker(): THREE.Group {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.62, 24),
      new THREE.MeshBasicMaterial({ color: 0xe53935, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    const arrow = new THREE.Mesh(
      new THREE.ConeGeometry(0.2, 0.45, 4),
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    arrow.rotation.x = -Math.PI / 2;
    arrow.position.set(0, 0.14, -0.78);
    // Modello giocatore umano medio (1.70 m reali) per confrontare subito le altezze dei Pokémon
    const human = buildHumanPlayerReference(this.textures.toonRamp);
    g.add(ring, arrow, human);
    return g;
  }

  public async loadCustomPokemonGlb(keyOrDexId: number | string, url: string): Promise<boolean> {
    const key = String(keyOrDexId);
    const prevUrl = this.customGlbUrls.get(key);
    if (prevUrl && prevUrl !== url) {
      pokemonAssets.clearGlbCacheForUrl(prevUrl);
    }
    this.customGlbUrls.set(key, url);
    const loaded = await pokemonAssets.loadGlb(url);
    if (!loaded) return false;
    if (this.currentMap && !this.disposed) {
      this.syncPokemonEntities(this.currentMap);
      this.requestRender();
    }
    return true;
  }

  public removeCustomPokemonGlb(keyOrDexId: number | string): void {
    const key = String(keyOrDexId);
    const oldUrl = this.customGlbUrls.get(key);
    if (oldUrl) pokemonAssets.clearGlbCacheForUrl(oldUrl);
    this.customGlbUrls.delete(key);
    if (this.currentMap && !this.disposed) {
      this.syncPokemonEntities(this.currentMap);
      this.requestRender();
    }
  }

  private resolveCustomGlbUrl(dexId: number, form: string): string | null {
    return (
      this.customGlbUrls.get(`${dexId}:${form}`) ??
      this.customGlbUrls.get(String(dexId)) ??
      null
    );
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('webglcontextlost', this.handleContextLost, false);
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost?.();
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.viewMode !== ViewMode.INSIDE_3D) return;
    if (e.button !== 0 && e.button !== 2) return;
    this.isLooking = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.isLooking || this.viewMode !== ViewMode.INSIDE_3D) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    const sensitivity = 0.0045;
    this.fpYaw -= dx * sensitivity;
    this.fpPitch = THREE.MathUtils.clamp(this.fpPitch - dy * sensitivity, -Math.PI * 0.42, Math.PI * 0.42);
    this.applyFirstPersonCamera();
    this.requestRender();
  };

  private handlePointerUp = (): void => {
    if (!this.isLooking) return;
    this.isLooking = false;
    if (this.viewMode === ViewMode.INSIDE_3D) {
      this.renderer.domElement.style.cursor = 'grab';
    }
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
      return;
    }
    this.keysPressed.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysPressed.delete(e.code);
  };

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.requestRender();
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj.userData.isCustomGlbClone) return;
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && !mesh.userData.sharedGeometry) mesh.geometry.dispose();
        // Solo i materiali non condivisi vengono eliminati
        if (mesh.material && mesh.userData.disposeMaterial) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => m.dispose());
        }
      });
    }
  }

  public setMap(map: VttMapDocument): void {
    this.currentMap = map;
    this.rebuildScene(map);
    this.applyAtmosphere(map);
    if (this.viewMode === ViewMode.INSIDE_3D) {
      this.placeCameraAtSpawn(map);
    }
    this.requestRender();
  }

  public setViewMode(mode: ViewMode): void {
    const prev = this.viewMode;
    this.viewMode = mode;
    this.keysPressed.clear();
    this.isLooking = false;

    if (mode === ViewMode.INSIDE_3D) {
      this.controls.enabled = false;
      this.spawnMarker.visible = false;
      this.renderer.domElement.style.cursor = 'grab';
      if (this.currentMap) {
        this.ceilingGroup.visible = this.currentMap.atmosphere.ceilingVisible;
        if (prev !== ViewMode.INSIDE_3D) {
          this.placeCameraAtSpawn(this.currentMap);
        }
        this.applyAtmosphere(this.currentMap);
      }
    } else {
      this.controls.enabled = true;
      this.spawnMarker.visible = true;
      this.renderer.domElement.style.cursor = 'default';
      this.headlamp.intensity = 0;
      if (this.currentMap) {
        this.ceilingGroup.visible = this.orbitShowCeiling;
        this.applyAtmosphere(this.currentMap);
        if (prev === ViewMode.INSIDE_3D) {
          this.resetOrbitCamera();
        }
      }
    }
    this.requestRender();
  }

  public setHeadlamp(enabled: boolean): void {
    this.headlampOn = enabled;
    if (this.viewMode === ViewMode.INSIDE_3D && this.currentMap) {
      this.headlamp.intensity = enabled ? this.getHeadlampIntensity(this.currentMap) : 0;
    }
    this.requestRender();
  }

  public setShowGrid(show: boolean): void {
    this.showGridOverlay = show;
    if (this.gridLines) {
      this.gridLines.visible = show;
    }
    this.requestRender();
  }

  public setViewRole(role: ViewRole): void {
    if (this.viewRole === role) return;
    this.viewRole = role;
    if (this.currentMap) {
      this.rebuildScene(this.currentMap);
      this.applyAtmosphere(this.currentMap);
      this.requestRender();
    }
  }

  public setCeilingVisible(visible: boolean): void {
    if (this.viewMode === ViewMode.ORBIT_3D) {
      this.orbitShowCeiling = visible;
    }
    this.ceilingGroup.visible = visible;
    this.requestRender();
  }

  public resetOrbitCamera(): void {
    if (!this.currentMap) return;
    const span = Math.max(
      this.currentMap.grid.cols * this.currentMap.grid.cellSizeMeters,
      this.currentMap.grid.rows * this.currentMap.grid.cellSizeMeters
    );
    this.controls.target.set(0, 0.5, 0);
    this.camera.position.set(span * 0.52, span * 0.58, span * 0.72);
    this.controls.update();
    this.requestRender();
  }

  public jumpToSpawn(): void {
    if (!this.currentMap) return;
    this.placeCameraAtSpawn(this.currentMap);
    this.requestRender();
  }

  public getCurrentInsidePose(): Engine3DStateSnapshot | null {
    if (!this.currentMap) return null;
    const cell = worldToCell(this.currentMap, this.fpPos.x, this.fpPos.z);
    const elev = sampleElevation(this.currentMap, cell.x, cell.y);
    return {
      cellX: Number(cell.x.toFixed(2)),
      cellY: Number(cell.y.toFixed(2)),
      yaw: Number(this.fpYaw.toFixed(3)),
      elevation: Number(elev.toFixed(2)),
    };
  }

  public captureSnapshotDataUrl(): string {
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL('image/png');
  }

  private getHeadlampIntensity(map: VttMapDocument): number {
    if (map.atmosphere.timeOfDay === TimeOfDay.UNDERGROUND) return 68;
    if (map.atmosphere.timeOfDay === TimeOfDay.NIGHT) return 52;
    return 18;
  }

  private placeCameraAtSpawn(map: VttMapDocument): void {
    const pos = cellToWorld(map, map.spawn.x, map.spawn.y);
    const ground = Math.max(map.atmosphere.waterLevel + 0.05, sampleElevation(map, map.spawn.x, map.spawn.y));
    this.fpPos.set(pos.x, ground + 1.68, pos.z);
    this.fpYaw = map.spawn.yaw;
    this.fpPitch = -0.04;
    this.applyFirstPersonCamera();
    if (this.viewMode === ViewMode.INSIDE_3D && this.headlampOn) {
      this.headlamp.intensity = this.getHeadlampIntensity(map);
    }
  }

  private applyFirstPersonCamera(): void {
    this.camera.position.copy(this.fpPos);
    const sinY = Math.sin(this.fpYaw);
    const cosY = Math.cos(this.fpYaw);
    const cosP = Math.cos(this.fpPitch);
    const sinP = Math.sin(this.fpPitch);

    _vec3A.set(this.fpPos.x - sinY * cosP, this.fpPos.y + sinP, this.fpPos.z - cosY * cosP);
    this.camera.lookAt(_vec3A);

    this.headlamp.position.set(this.fpPos.x, this.fpPos.y - 0.08, this.fpPos.z);
    this.headlampTarget.position.set(
      this.fpPos.x - sinY * cosP * 8,
      this.fpPos.y + sinP * 8,
      this.fpPos.z - cosY * cosP * 8
    );
  }

  private applyAtmosphere(map: VttMapDocument): void {
    const env = getEnvironment(map);
    const preset = ATMOSPHERE_PRESETS[map.atmosphere.timeOfDay] ?? ATMOSPHERE_PRESETS[TimeOfDay.DAY];
    const blackoutFactor = env.blackout ? 0.14 : 1.0;

    if (env.blackout) {
      (this.scene.background as THREE.Color).setHex(env.emergencyLights ? 0x1a090c : 0x05070b);
    } else {
      (this.scene.background as THREE.Color).setHex(preset.bg);
    }
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.setHex(env.blackout ? (env.emergencyLights ? 0x240b10 : 0x06080d) : preset.fogColor);
    // In modalità interna si mantiene una nebbia morbida per leggibilità
    fog.density = this.viewMode === ViewMode.INSIDE_3D
      ? Math.max(env.blackout ? 0.032 : 0.006, map.atmosphere.fogDensity * (env.blackout ? 2.2 : 1.15))
      : map.atmosphere.fogDensity * (env.blackout ? 1.5 : 1.0);

    this.hemiLight.color.setHex(env.blackout && env.emergencyLights ? 0xff7a7a : preset.hemiSky);
    this.hemiLight.groundColor.setHex(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity * blackoutFactor;

    this.keyLight.color.setHex(preset.keyColor);
    this.keyLight.intensity = preset.keyIntensity * blackoutFactor;
    this.keyLight.position.set(preset.keyPos[0], preset.keyPos[1], preset.keyPos[2]);

    this.rimLight.color.setHex(env.blackout && env.emergencyLights ? 0xef4444 : preset.rimColor);
    this.rimLight.intensity = preset.rimIntensity * (env.blackout ? 0.28 : 1.0);

    this.renderer.toneMappingExposure = env.blackout ? 0.92 : preset.exposure;
    if (this.viewMode === ViewMode.INSIDE_3D && this.headlampOn) {
      this.headlamp.intensity = env.blackout ? 95 : this.getHeadlampIntensity(map);
    } else {
      this.headlamp.intensity = 0;
    }
  }

  private rebuildScene(map: VttMapDocument): void {
    this.clearGroup(this.mapGroup);
    this.clearGroup(this.ceilingGroup);
    this.flickerLights = [];
    this.flameMeshes = [];
    this.waterMesh = null;
    this.gridLines = null;

    const { cols, rows, cellSizeMeters } = map.grid;
    const widthM = cols * cellSizeMeters;
    const depthM = rows * cellSizeMeters;
    const biomeMeta = BIOME_META[map.biome];
    const env3d = map.environment3d;
    const hideProc = Boolean(env3d?.hideProceduralTerrain);

    // 0. Scenario completo 3D Let's Go / Custom Environment
    if (env3d) {
      const envMeta = customMapAssets.getAssetMeta(env3d.assetId);
      const envHeight = (envMeta?.targetHeightMeters ?? 4.2) * (env3d.scale || 1);
      const envModel = customMapAssets.cloneAssetForScene(env3d.assetId, envHeight);
      if (envModel) {
        const verticalShift = (envMeta?.envVerticalShiftMeters ?? 0) * (env3d.scale || 1);
        envModel.position.set(
          env3d.offsetX || 0,
          verticalShift + (env3d.offsetY || 0),
          env3d.offsetZ || 0
        );
        envModel.rotation.y = env3d.rotationY || 0;
        this.mapGroup.add(envModel);
      }
      const shadowBound = 58;
      this.keyLight.shadow.camera.left = -shadowBound;
      this.keyLight.shadow.camera.right = shadowBound;
      this.keyLight.shadow.camera.top = shadowBound;
      this.keyLight.shadow.camera.bottom = -shadowBound;
      this.keyLight.shadow.camera.updateProjectionMatrix();
    } else {
      const shadowBound = 38;
      this.keyLight.shadow.camera.left = -shadowBound;
      this.keyLight.shadow.camera.right = shadowBound;
      this.keyLight.shadow.camera.top = shadowBound;
      this.keyLight.shadow.camera.bottom = -shadowBound;
      this.keyLight.shadow.camera.updateProjectionMatrix();
    }

    // 1. Estensione naturale orizzonte per biomi esterni (evita scatole galleggianti nel vuoto)
    if (!biomeMeta.isIndoor && !hideProc) {
      const horizonColor = map.biome === BiomeType.MOUNTAIN ? 0x8ea0b2 : 0x5ab84a;
      const skirtGeo = new THREE.PlaneGeometry(340, 340, 1, 1);
      skirtGeo.rotateX(-Math.PI / 2);
      const skirtMat = new THREE.MeshToonMaterial({
        color: horizonColor,
        gradientMap: this.textures.toonRamp,
      });
      const skirt = new THREE.Mesh(skirtGeo, skirtMat);
      skirt.position.y = -0.75;
      skirt.receiveShadow = true;
      skirt.userData.disposeMaterial = true;
      this.mapGroup.add(skirt);
    }

    // 2. Mesh del terreno con heightmap e vertex colors
    if (!hideProc) {
      const segX = cols;
      const segZ = rows;
      const terrainGeo = new THREE.PlaneGeometry(widthM, depthM, segX, segZ);
      terrainGeo.rotateX(-Math.PI / 2);
      const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
      const colorArray = new Float32Array(posAttr.count * 3);

    for (let rz = 0; rz <= segZ; rz++) {
      for (let cx = 0; cx <= segX; cx++) {
        const vi = rz * (segX + 1) + cx;
        const cellX = Math.min(cols - 1, cx);
        const cellY = Math.min(rows - 1, rz);
        const cellX0 = Math.max(0, cx - 1);
        const cellY0 = Math.max(0, rz - 1);

        // Media morbida sui 4 angoli attorno al vertice
        const h =
          (map.elevation[cellY * cols + cellX] +
            map.elevation[cellY * cols + cellX0] +
            map.elevation[cellY0 * cols + cellX] +
            map.elevation[cellY0 * cols + cellX0]) *
          0.25;
        posAttr.setY(vi, h);

        const tType = map.terrain[cellY * cols + cellX];
        const meta = TERRAIN_MAP[tType];
        _color.set(meta.color3D);
        // Leggera variazione tonale per naturalezza
        const tint = 0.94 + (((cx * 17 + rz * 31) % 13) / 13) * 0.12;
        _color.multiplyScalar(tint);
        colorArray[vi * 3] = _color.r;
        colorArray[vi * 3 + 1] = _color.g;
        colorArray[vi * 3 + 2] = _color.b;
      }
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colorArray, 3));
    terrainGeo.computeVertexNormals();

    const terrainMat = new THREE.MeshToonMaterial({
      vertexColors: true,
      map: map.biome === BiomeType.STATION ? this.textures.labFloorMap : this.textures.terrainDetailMap,
      gradientMap: this.textures.toonRamp,
    });
      const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
      terrainMesh.receiveShadow = true;
      terrainMesh.userData.disposeMaterial = true;
      this.mapGroup.add(terrainMesh);

      // 2b. Pavimenti sostituiti (Switch / Drive / Custom PNG associati ai singoli TerrainType)
      const floors=new Map(Object.values(TerrainType).map(t=>[t,
        map.surfaceOverrides?.terrain?.[t] ?? customMapAssets.getTerrainOverride(t) ??
        (t===TerrainType.DIRT?undefined:DRIVE_3D_SURFACES.find(s=>s.suggestedTerrain===t)?.id)]));
      {
        const bucketCells=new Map<string,Array<{cx:number;rz:number}>>();
        for(let rz=0;rz<rows;rz++)for(let cx=0;cx<cols;cx++){
          const i=rz*cols+cx,base=map.terrain[i];
          const id=map.floorTiles?.[i]??floors.get(base);
          if(!id||base===TerrainType.VOID)continue;
          const key=base+'|'+id;
          if(!bucketCells.has(key))bucketCells.set(key,[]);
          bucketCells.get(key)!.push({cx,rz});
        }
        bucketCells.forEach((cells,key)=>{
          const [tType,sid]=key.split('|');
          const tex=customMapAssets.getSurfaceTexture(sid);
          if (!tex || cells.length === 0) return;
          const posArr = new Float32Array(cells.length * 18);
          const normArr = new Float32Array(cells.length * 18);
          const uvArr = new Float32Array(cells.length * 12);
          const pA = new THREE.Vector3();
          const pB = new THREE.Vector3();
          const pC = new THREE.Vector3();
          const e1 = new THREE.Vector3();
          const e2 = new THREE.Vector3();
          const fn = new THREE.Vector3();

          cells.forEach(({ cx, rz }, idx) => {
            const x0 = cx * cellSizeMeters - widthM / 2;
            const x1 = (cx + 1) * cellSizeMeters - widthM / 2;
            const z0 = rz * cellSizeMeters - depthM / 2;
            const z1 = (rz + 1) * cellSizeMeters - depthM / 2;
            const h00 = posAttr.getY(rz * (segX + 1) + cx) + 0.008;
            const h10 = posAttr.getY(rz * (segX + 1) + (cx + 1)) + 0.008;
            const h01 = posAttr.getY((rz + 1) * (segX + 1) + cx) + 0.008;
            const h11 = posAttr.getY((rz + 1) * (segX + 1) + (cx + 1)) + 0.008;

            const pOff = idx * 18;
            // Triangolo 1: (x0,z0) -> (x0,z1) -> (x1,z0)
            posArr[pOff] = x0; posArr[pOff + 1] = h00; posArr[pOff + 2] = z0;
            posArr[pOff + 3] = x0; posArr[pOff + 4] = h01; posArr[pOff + 5] = z1;
            posArr[pOff + 6] = x1; posArr[pOff + 7] = h10; posArr[pOff + 8] = z0;
            // Triangolo 2: (x1,z0) -> (x0,z1) -> (x1,z1)
            posArr[pOff + 9] = x1; posArr[pOff + 10] = h10; posArr[pOff + 11] = z0;
            posArr[pOff + 12] = x0; posArr[pOff + 13] = h01; posArr[pOff + 14] = z1;
            posArr[pOff + 15] = x1; posArr[pOff + 16] = h11; posArr[pOff + 17] = z1;

            pA.set(x0, h00, z0);
            pB.set(x0, h01, z1);
            pC.set(x1, h10, z0);
            e1.subVectors(pB, pA);
            e2.subVectors(pC, pA);
            fn.crossVectors(e1, e2).normalize();
            for (let k = 0; k < 6; k++) {
              normArr[pOff + k * 3] = fn.x;
              normArr[pOff + k * 3 + 1] = fn.y;
              normArr[pOff + k * 3 + 2] = fn.z;
            }

            const uOff = idx * 12;
            uvArr[uOff] = 0; uvArr[uOff + 1] = 1;
            uvArr[uOff + 2] = 0; uvArr[uOff + 3] = 0;
            uvArr[uOff + 4] = 1; uvArr[uOff + 5] = 1;
            uvArr[uOff + 6] = 1; uvArr[uOff + 7] = 1;
            uvArr[uOff + 8] = 0; uvArr[uOff + 9] = 0;
            uvArr[uOff + 10] = 1; uvArr[uOff + 11] = 0;
          });

          const customFloorGeo = new THREE.BufferGeometry();
          customFloorGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
          customFloorGeo.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
          customFloorGeo.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
          const customFloorMat = new THREE.MeshStandardMaterial({
            map: tex,
            roughness: tType === TerrainType.LAB_FLOOR || tType === TerrainType.ICE ? 0.42 : 0.78,
            metalness: tType === TerrainType.LAB_GRATE ? 0.25 : 0.04,
            polygonOffset: true,
            polygonOffsetFactor: -2,
            polygonOffsetUnits: -2,
          });
          const customFloorMesh = new THREE.Mesh(customFloorGeo, customFloorMat);
          customFloorMesh.receiveShadow = true;
          customFloorMesh.userData.disposeMaterial = true;
          this.mapGroup.add(customFloorMesh);
        });
      }

      // 3. Superficie acqua (se presente nella mappa)
      const hasWater = map.terrain.some((t) => t === 'water');
      if (hasWater) {
        const waterGeo = new THREE.PlaneGeometry(widthM, depthM);
        waterGeo.rotateX(-Math.PI / 2);
        const waterMat = new THREE.MeshToonMaterial({
          color: map.biome === BiomeType.CAVE ? 0x2ec4e8 : 0x38a8f5,
          gradientMap: this.textures.toonRamp,
          transparent: true,
          opacity: 0.86,
          bumpMap: this.textures.waterNormalLikeMap,
          bumpScale: 0.05,
        });
        const water = new THREE.Mesh(waterGeo, waterMat);
        water.position.y = map.atmosphere.waterLevel;
        water.receiveShadow = true;
        water.userData.disposeMaterial = true;
        this.waterMesh = water;
        this.mapGroup.add(water);
      }
    }

    // 4. Reticolo tattico VTT opzionale leggermente sollevato (senza z-fighting)
    const gridPos: number[] = [];
    for (let x = 0; x <= cols; x++) {
      const wx = x * cellSizeMeters - widthM / 2;
      for (let y = 0; y < rows; y++) {
        const wz0 = y * cellSizeMeters - depthM / 2;
        const wz1 = (y + 1) * cellSizeMeters - depthM / 2;
        const h0 = sampleElevation(map, Math.min(cols - 0.1, x + 0.01), y + 0.01) + 0.04;
        const h1 = sampleElevation(map, Math.min(cols - 0.1, x + 0.01), y + 0.99) + 0.04;
        gridPos.push(wx, h0, wz0, wx, h1, wz1);
      }
    }
    for (let y = 0; y <= rows; y++) {
      const wz = y * cellSizeMeters - depthM / 2;
      for (let x = 0; x < cols; x++) {
        const wx0 = x * cellSizeMeters - widthM / 2;
        const wx1 = (x + 1) * cellSizeMeters - widthM / 2;
        const h0 = sampleElevation(map, x + 0.01, Math.min(rows - 0.1, y + 0.01)) + 0.04;
        const h1 = sampleElevation(map, x + 0.99, Math.min(rows - 0.1, y + 0.01)) + 0.04;
        gridPos.push(wx0, h0, wz, wx1, h1, wz);
      }
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridPos, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: map.biome === BiomeType.STATION ? 0x7dd3fc : 0xffffff,
      transparent: true,
      opacity: map.biome === BiomeType.STATION ? 0.14 : 0.09,
    });
    const grid = new THREE.LineSegments(gridGeo, gridMat);
    grid.visible = this.showGridOverlay;
    grid.userData.disposeMaterial = true;
    this.gridLines = grid;
    this.mapGroup.add(grid);

    // 5. Muri / pareti con InstancedMesh raggruppati per WallType (supporta override Switch/Drive PNG)
    if (!hideProc) {
      const wallBuckets = new Map<string, Array<{ x: number; y: number }>>();
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const wt = map.walls[y * cols + x];
          if (wt === WallType.NONE) continue;
          const sid=map.wallTiles?.[y*cols+x]??map.surfaceOverrides?.wall?.[wt]??customMapAssets.getWallOverride(wt)
            ??DRIVE_3D_SURFACES.find(s=>s.suggestedWall===wt)?.id;
          const key=wt+'|'+(sid??'');
          if (!wallBuckets.has(key)) wallBuckets.set(key, []);
          wallBuckets.get(key)!.push({ x, y });
        }
      }

      const wallH = map.atmosphere.wallHeight;
      wallBuckets.forEach((cells, key) => {
        const [type,wallSurfaceId]=key.split('|');
        const wt=Number(type) as WallType;
        const geo = new THREE.BoxGeometry(cellSizeMeters * 1.01, wallH, cellSizeMeters * 1.01);
        const isBulkhead = wt === WallType.BULKHEAD || wt === WallType.REINFORCED;

        const customWallTex = wallSurfaceId ? customMapAssets.getSurfaceTexture(wallSurfaceId) : null;
        const mat = customWallTex
          ? new THREE.MeshStandardMaterial({
              map: customWallTex,
              roughness: 0.72,
              metalness: isBulkhead ? 0.14 : 0.04,
            })
          : new THREE.MeshToonMaterial({
              map: isBulkhead
                ? this.textures.bulkheadMap
                : wt === WallType.CLIFF
                  ? this.textures.cliffMap
                  : this.textures.rockWallMap,
              gradientMap: this.textures.toonRamp,
            });

        const inst = new THREE.InstancedMesh(geo, mat, cells.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.userData.disposeMaterial = true;

        cells.forEach((c, i) => {
          const wp = cellToWorld(map, c.x + 0.5, c.y + 0.5);
          const baseY = map.elevation[c.y * cols + c.x];
          const hScale = wt === WallType.CAVE_ROCK || wt === WallType.CLIFF
            ? 0.96 + (((c.x * 13 + c.y * 7) % 10) / 10) * 0.14
            : 1.0;
          _vec3A.set(wp.x, baseY + (wallH * hScale) / 2 - 0.15, wp.z);
          _quat.identity();
          _scale.set(1, hScale, 1);
          _mat4.compose(_vec3A, _quat, _scale);
          inst.setMatrixAt(i, _mat4);
          _color.setScalar(customWallTex ? 1.0 : 0.92 + (((c.x * 23 + c.y * 19) % 7) / 7) * 0.14);
          inst.setColorAt(i, _color);
        });
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        this.mapGroup.add(inst);

        const capGeo = new THREE.BoxGeometry(
          cellSizeMeters * (isBulkhead ? 1.07 : 1.09),
          isBulkhead ? 0.16 : 0.22,
          cellSizeMeters * (isBulkhead ? 1.07 : 1.09)
        );
        const capMat = new THREE.MeshStandardMaterial({
          map: customWallTex ?? this.textures.stoneTrimMap,
          color: customWallTex ? 0xdbe3ec : isBulkhead ? 0xdbeafe : wt === WallType.CLIFF ? 0xb4c0ce : 0xb8926e,
          roughness: isBulkhead ? 0.28 : 0.78,
          metalness: isBulkhead ? 0.25 : 0.04,
        });
        const capInst = new THREE.InstancedMesh(capGeo, capMat, cells.length);
        capInst.castShadow = !this.isSoftwareGl;
        capInst.receiveShadow = true;
        capInst.userData.disposeMaterial = true;
        cells.forEach((c, i) => {
          const wp = cellToWorld(map, c.x + 0.5, c.y + 0.5);
          const baseY = map.elevation[c.y * cols + c.x];
          const hScale = wt === WallType.CAVE_ROCK || wt === WallType.CLIFF
            ? 0.96 + (((c.x * 13 + c.y * 7) % 10) / 10) * 0.14
            : 1.0;
          _vec3A.set(wp.x, baseY + wallH * hScale - 0.11, wp.z);
          _quat.identity();
          _scale.set(1, 1, 1);
          _mat4.compose(_vec3A, _quat, _scale);
          capInst.setMatrixAt(i, _mat4);
        });
        capInst.instanceMatrix.needsUpdate = true;
        capInst.computeBoundingSphere();
        this.mapGroup.add(capInst);
      });

      // 6. Soffitto per interni (Grotta e Stazione)
      if (biomeMeta.isIndoor) {
        const ceilGeo = new THREE.PlaneGeometry(widthM, depthM);
        ceilGeo.rotateX(Math.PI / 2);
        const ceilMat = new THREE.MeshToonMaterial({
          map: map.biome === BiomeType.CAVE ? this.textures.ceilingRockMap : this.textures.ceilingLabMap,
          gradientMap: this.textures.toonRamp,
          side: THREE.DoubleSide,
        });
        const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
        ceilMesh.position.y = wallH - 0.15;
        ceilMesh.receiveShadow = true;
        ceilMesh.userData.disposeMaterial = true;
        this.ceilingGroup.add(ceilMesh);
      }
      this.ceilingGroup.visible =
        this.viewMode === ViewMode.INSIDE_3D
          ? map.atmosphere.ceilingVisible
          : this.orbitShowCeiling;
    } else {
      this.ceilingGroup.visible = false;
    }

    // 7. Props compositi Switch + eventuali asset 3D custom importati da Models Resource
    const env = getEnvironment(map);
    for (const p of map.props) {
      const customId = p.customAssetId || customMapAssets.getOverrideForPropType(p.type);
      const customModel = customId ? customMapAssets.cloneAssetForScene(customId) : null;
      const obj = customModel ?? buildCompositeProp(p.type, this.propMats, p.id);
      const wp = cellToWorld(map, p.x, p.y);
      const baseH = sampleElevation(map, p.x, p.y);
      obj.position.set(wp.x, baseH - 0.04, wp.z);
      const doorOpenOffset = p.type === PropType.DOOR_BULKHEAD && p.state === 'open' ? Math.PI * 0.42 : 0;
      obj.rotation.y = p.rotation + doorOpenOffset;
      obj.scale.setScalar(p.scale);
      if (p.type === PropType.DOOR_BULKHEAD && p.state === 'locked') {
        const lockLamp = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.18, 0.18),
          new THREE.MeshBasicMaterial({ color: 0xef4444 })
        );
        lockLamp.position.set(0, 2.3, 0.25);
        lockLamp.userData.disposeMaterial = true;
        obj.add(lockLamp);
      }
      obj.traverse((child) => {
        if (child.name === 'animated_flame' || child.name === 'animated_flame_core') {
          this.flameMeshes.push({ mesh: child, baseScaleY: child.scale.y, phase: Math.random() * Math.PI * 2 });
        }
      });
      this.mapGroup.add(obj);
    }

    // 7b. Modelli Pokémon (GLB Draco PBR di Pokemon-3D-api/assets + fallback sprite billboard/locale)
    this.syncPokemonEntities(map);

    // 8. Luci dinamiche VTT (PointLight — rispettano blackout, emergenza ed enabled)
    map.lights.forEach((l, idx) => {
      if (!isLightEffectivelyOn(l, env)) return;
      const wp = cellToWorld(map, l.x, l.y);
      const baseH = sampleElevation(map, l.x, l.y);
      const boost = l.role === 'emergency' ? 10.5 : 6.5;
      const pt = new THREE.PointLight(new THREE.Color(l.color), l.intensity * boost, l.radius * 1.55, 1.35);
      pt.position.set(wp.x, baseH + l.height, wp.z);
      pt.castShadow = false;
      this.mapGroup.add(pt);
      if (l.flicker || l.role === 'emergency') {
        this.flickerLights.push({ light: pt, baseIntensity: pt.intensity, phase: idx * 1.7 });
      }
    });

    // 9. Posizionamento marker punto vista (spawn) con modello umano 1.70 m
    const sp = cellToWorld(map, map.spawn.x, map.spawn.y);
    const spH = sampleElevation(map, map.spawn.x, map.spawn.y);
    this.spawnMarker.position.set(sp.x, spH, sp.z);
    this.spawnMarker.rotation.y = map.spawn.yaw;
    this.spawnMarker.visible = this.viewMode !== ViewMode.INSIDE_3D;
  }

  private clearPokemonInstances(): void {
    this.pokemonInstances.forEach((inst) => {
      if (inst.mixer) {
        inst.mixer.stopAllAction();
        inst.mixer.uncacheRoot(inst.visualGroup);
      }
    });
    this.pokemonInstances.clear();
    this.clearGroup(this.pokemonGroup);
  }

  private buildBillboardVisual(pk: PlacedPokemon, targetHeightM: number): THREE.Group {
    const group = new THREE.Group();
    const form = pk.form || 'regular';
    // Ulteriore fallback offline: modello procedurale locale per i primi 50 Pokémon
    const localSpecies = POKEMON_MAP[pk.dexId];
    if (localSpecies) {
      const localObj = buildPokemonModel3D(localSpecies, this.textures.toonRamp, Boolean(pk.shiny));
      const userScale = pk.scale ?? 1.0;
      localObj.scale.setScalar(userScale);
      group.add(localObj);
      return group;
    }

    const tex = pokemonAssets.getBillboardTexture(pk.dexId, form, Boolean(pk.shiny));
    if (tex || pk.dexId===0 || pk.dexId>0) {
      const spriteMat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.1,
        depthWrite: true,
      });
      const sprite = new THREE.Sprite(spriteMat);
      const size = Math.max(0.5, targetHeightM * 1.35);
      sprite.scale.set(size, size, 1);
      sprite.position.y = size * 0.44;
      sprite.userData.disposeMaterial = true;
      sprite.userData.isBillboardSprite = true;
      sprite.userData.dexId = pk.dexId;
      sprite.userData.form = form;
      sprite.userData.shiny = Boolean(pk.shiny);
      group.add(sprite);
      return group;
    }

    // Placeholder sobrio per specie > #050 in attesa dello sprite/modello
    const marker = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.34, Math.max(0.4, targetHeightM), 12),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.65, metalness: 0.1 })
    );
    marker.position.y = Math.max(0.4, targetHeightM) * 0.5;
    marker.castShadow = true;
    marker.receiveShadow = true;
    marker.userData.disposeMaterial = true;
    group.add(marker);
    return group;
  }

  private buildGlbVisual(
    asset: CachedGlbAsset,
    pk: PlacedPokemon,
    targetHeightM: number
  ): { visual: THREE.Group; mixer: THREE.AnimationMixer | null; idleAction: THREE.AnimationAction | null; walkAction: THREE.AnimationAction | null; hasClips: boolean } {
    const cloned = cloneSkinned(asset.scene) as THREE.Group;
    cloned.updateMatrixWorld(true);

    // Calcolo bounding box della posa base per normalizzare l'altezza in metri reali
    const box = new THREE.Box3().setFromObject(cloned);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const safeHeight = Number.isFinite(size.y) && size.y > 0.001 ? size.y : 1.0;
    const normScale = targetHeightM / safeHeight;
    const localSpecies = POKEMON_MAP[pk.dexId];
    const flyingOffset = localSpecies?.flyingOffsetMeters ? localSpecies.flyingOffsetMeters * (pk.scale ?? 1.0) : 0;

    cloned.scale.setScalar(normScale);
    cloned.position.set(
      -center.x * normScale,
      -box.min.y * normScale + flyingOffset,
      -center.z * normScale
    );

    // Conserva i materiali PBR originali abilitando ombre reali e marcando geometrie/materiali condivisi
    cloned.traverse((child) => {
      child.userData.isCustomGlbClone = true;
      child.userData.sharedGeometry = true;
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = !this.isSoftwareGl;
        mesh.receiveShadow = true;
        if (mesh.material) {
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          mats.forEach((m) => {
            if ('envMapIntensity' in m) {
              (m as THREE.MeshStandardMaterial).envMapIntensity = 1.05;
            }
          });
        }
      }
    });

    const wrapper = new THREE.Group();
    wrapper.add(cloned);

    let mixer: THREE.AnimationMixer | null = null;
    let idleAction: THREE.AnimationAction | null = null;
    let walkAction: THREE.AnimationAction | null = null;
    const clips = asset.animations ?? [];

    if (clips.length > 0) {
      mixer = new THREE.AnimationMixer(cloned);
      const idleClip =
        findClipByPatterns(clips, [/idle/i, /wait/i, /stand/i, /breath/i, /default/i, /base/i]) ??
        clips[0];
      const walkClip =
        findClipByPatterns(clips, [/walk/i, /run/i, /move/i, /trot/i, /jog/i, /swim/i, /fly/i]);

      if (idleClip) {
        idleAction = mixer.clipAction(idleClip);
        idleAction.setLoop(THREE.LoopRepeat, Infinity);
      }
      if (walkClip && walkClip !== idleClip) {
        walkAction = mixer.clipAction(walkClip);
        walkAction.setLoop(THREE.LoopRepeat, Infinity);
      }

      const mode = pk.animMode === 'walk' ? 'walk' : 'idle';
      if (mode === 'walk' && walkAction) {
        walkAction.play();
      } else if (idleAction) {
        idleAction.play();
      }
    }

    return { visual: wrapper, mixer, idleAction, walkAction, hasClips: clips.length > 0 };
  }

  private refreshBillboardSprites(): void {
    this.pokemonInstances.forEach((inst) => {
      if (inst.sourceKind !== 'billboard') return;
      inst.visualGroup.traverse((child) => {
        if ((child as THREE.Sprite).isSprite && child.userData.isBillboardSprite) {
          const sp = child as THREE.Sprite;
          const tex = pokemonAssets.getBillboardTexture(
            sp.userData.dexId,
            sp.userData.form,
            sp.userData.shiny
          );
          if (tex && (sp.material as THREE.SpriteMaterial).map !== tex) {
            (sp.material as THREE.SpriteMaterial).map = tex;
            (sp.material as THREE.SpriteMaterial).needsUpdate = true;
          }
        }
      });
    });
    this.requestRender();
  }

  private syncPokemonEntities(map: VttMapDocument): void {
    const gen = ++this.pokemonGeneration;
    this.clearPokemonInstances();

    const pkList = map.pokemon ?? [];
    if (pkList.length === 0) {
      this.callbacks.onPokemonLoadStatus?.({ loading: 0, total: 0 });
      return;
    }

    const pendingLoads = new Map<string, Promise<CachedGlbAsset | null>>();
    let totalToFetch = 0;
    let completedFetches = 0;

    for (let i = 0; i < pkList.length; i++) {
      const pk = pkList[i];
      if (this.viewRole === 'player' && pk.visible === false) continue;
      const form = pk.form || 'regular';
      const customUrl = this.resolveCustomGlbUrl(pk.dexId, form);
      const primaryUrl = customUrl ?? pokemonAssets.resolveModelUrl(pk.dexId, form, Boolean(pk.shiny));
      const baseHeightM = pokemonAssets.getEffectiveModelHeightMeters(pk.dexId);
      const targetHeightM = Math.max(0.18, baseHeightM * (pk.scale ?? 1.0));

      const wp = cellToWorld(map, pk.x, pk.y);
      const baseH = sampleElevation(map, pk.x, pk.y);
      const root = new THREE.Group();
      root.position.set(wp.x, baseH - 0.01, wp.z);
      root.rotation.y = pk.rotation;

      const cached = pokemonAssets.getCachedGlb(primaryUrl);
      let inst: PokemonInstance3D;

      if (cached) {
        const built = this.buildGlbVisual(cached, pk, targetHeightM);
        root.add(built.visual);
        inst = {
          id: pk.id,
          root,
          visualGroup: built.visual,
          mixer: built.mixer,
          idleAction: built.idleAction,
          walkAction: built.walkAction,
          animMode: pk.animMode === 'walk' ? 'walk' : 'idle',
          phase: i * 1.13,
          baseVisualY: built.visual.position.y,
          sourceKind: 'glb',
          hasClips: built.hasClips,
          assetUrl: primaryUrl,
        };
      } else {
        // Mostra subito sprite 2D billboard (o modello procedurale locale) mentre il GLB carica
        const placeholder = this.buildBillboardVisual(pk, targetHeightM);
        root.add(placeholder);
        inst = {
          id: pk.id,
          root,
          visualGroup: placeholder,
          mixer: null,
          idleAction: null,
          walkAction: null,
          animMode: pk.animMode === 'walk' ? 'walk' : 'idle',
          phase: i * 1.13,
          baseVisualY: placeholder.position.y,
          sourceKind: POKEMON_MAP[pk.dexId] && !pokemonAssets.getBillboardTexture(pk.dexId, form, Boolean(pk.shiny)) ? 'local' : 'billboard',
          hasClips: false,
          assetUrl: primaryUrl,
        };

        if (primaryUrl && !pokemonAssets.hasGlbFailed(primaryUrl) && !pendingLoads.has(primaryUrl)) {
          totalToFetch++;
          const loadPromise = pokemonAssets.loadGlb(primaryUrl);
          pendingLoads.set(primaryUrl, loadPromise);
        }
      }

      this.pokemonGroup.add(root);
      this.pokemonInstances.set(pk.id, inst);
    }

    if (totalToFetch === 0) {
      this.callbacks.onPokemonLoadStatus?.({ loading: 0, total: 0 });
      return;
    }

    this.callbacks.onPokemonLoadStatus?.({ loading: totalToFetch, total: totalToFetch });

    pendingLoads.forEach((promise, url) => {
      void promise.then((asset) => {
        completedFetches++;
        if (this.disposed || gen !== this.pokemonGeneration || !this.currentMap) return;

        const remaining = Math.max(0, totalToFetch - completedFetches);
        this.callbacks.onPokemonLoadStatus?.({ loading: remaining, total: totalToFetch });

        if (!asset) return;

        // Sostituisci solo le istanze in attesa di questo URL (nessuna ricostruzione scena)
        const currentList = this.currentMap.pokemon ?? [];
        for (const pk of currentList) {
          const inst = this.pokemonInstances.get(pk.id);
          if (!inst || inst.assetUrl !== url || inst.sourceKind === 'glb') continue;

          const baseHeightM = pokemonAssets.getEffectiveModelHeightMeters(pk.dexId);
          const targetHeightM = Math.max(0.18, baseHeightM * (pk.scale ?? 1.0));
          const built = this.buildGlbVisual(asset, pk, targetHeightM);

          inst.root.remove(inst.visualGroup);
          inst.visualGroup.traverse((obj) => {
            if (obj.userData.isCustomGlbClone) return;
            const mesh = obj as THREE.Mesh;
            if (mesh.geometry && !mesh.userData.sharedGeometry) mesh.geometry.dispose();
            if (mesh.material && mesh.userData.disposeMaterial) {
              const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
              mats.forEach((m) => m.dispose());
            }
          });

          inst.root.add(built.visual);
          inst.visualGroup = built.visual;
          inst.mixer = built.mixer;
          inst.idleAction = built.idleAction;
          inst.walkAction = built.walkAction;
          inst.baseVisualY = built.visual.position.y;
          inst.sourceKind = 'glb';
          inst.hasClips = built.hasClips;
        }
        this.requestRender();
      });
    });
  }

  private hasActiveMovement(): boolean {
    if (this.viewMode !== ViewMode.INSIDE_3D) return false;
    return (
      this.keysPressed.has('KeyW') ||
      this.keysPressed.has('KeyS') ||
      this.keysPressed.has('KeyA') ||
      this.keysPressed.has('KeyD') ||
      this.keysPressed.has('ArrowUp') ||
      this.keysPressed.has('ArrowDown') ||
      this.keysPressed.has('ArrowLeft') ||
      this.keysPressed.has('ArrowRight') ||
      this.keysPressed.has('KeyQ') ||
      this.keysPressed.has('KeyE')
    );
  }

  private updateFirstPerson(dt: number): void {
    if (this.viewMode !== ViewMode.INSIDE_3D || !this.currentMap) return;
    const map = this.currentMap;

    // Rotazione tastiera Q/E o frecce laterali
    const turnSpeed = 1.9;
    if (this.keysPressed.has('KeyQ') || this.keysPressed.has('ArrowLeft')) {
      this.fpYaw += turnSpeed * dt;
    }
    if (this.keysPressed.has('KeyE') || this.keysPressed.has('ArrowRight')) {
      this.fpYaw -= turnSpeed * dt;
    }

    let forwardInput = 0;
    let strafeInput = 0;
    if (this.keysPressed.has('KeyW') || this.keysPressed.has('ArrowUp')) forwardInput += 1;
    if (this.keysPressed.has('KeyS') || this.keysPressed.has('ArrowDown')) forwardInput -= 1;
    if (this.keysPressed.has('KeyD')) strafeInput += 1;
    if (this.keysPressed.has('KeyA')) strafeInput -= 1;

    const env = getEnvironment(map);
    const movementBlocked = this.viewRole === 'player' && env.movementMode === 'locked';
    if (!movementBlocked && (forwardInput !== 0 || strafeInput !== 0)) {
      const sprint = this.keysPressed.has('ShiftLeft') || this.keysPressed.has('ShiftRight') ? 1.85 : 1.0;
      const moveSpeed = 5.4 * sprint;

      _vec3Forward.set(-Math.sin(this.fpYaw), 0, -Math.cos(this.fpYaw)).normalize();
      _vec3Right.crossVectors(_vec3Forward, _up).normalize();
      _vec3B
        .set(0, 0, 0)
        .addScaledVector(_vec3Forward, forwardInput)
        .addScaledVector(_vec3Right, strafeInput);
      if (_vec3B.lengthSq() > 0) _vec3B.normalize();

      const nextX = this.fpPos.x + _vec3B.x * moveSpeed * dt;
      const nextZ = this.fpPos.z + _vec3B.z * moveSpeed * dt;

      // Collisione morbida separata su X e Z (pareti, porte chiuse/bloccate, macerie)
      if (this.canWalkTo(map, nextX, this.fpPos.z)) {
        this.fpPos.x = nextX;
      }
      if (this.canWalkTo(map, this.fpPos.x, nextZ)) {
        this.fpPos.z = nextZ;
      }
    }

    const curCell = worldToCell(map, this.fpPos.x, this.fpPos.z);

    const groundY = map.environment3d?.hideProceduralTerrain
      ? map.environment3d.offsetY || 0
      : Math.max(map.atmosphere.waterLevel + 0.05, sampleElevation(map, curCell.x, curCell.y));
    const targetEyeY = groundY + 1.68;
    this.fpPos.y = THREE.MathUtils.damp(this.fpPos.y, targetEyeY, 10, dt);

    this.applyFirstPersonCamera();

    const now = performance.now();
    if (this.callbacks.onInsideMove && now - this.lastMoveReport > 140) {
      this.lastMoveReport = now;
      this.callbacks.onInsideMove({
        cellX: Number(curCell.x.toFixed(1)),
        cellY: Number(curCell.y.toFixed(1)),
        yaw: Number(this.fpYaw.toFixed(2)),
        elevation: Number(groundY.toFixed(1)),
      });
    }
  }

  private canWalkTo(map: VttMapDocument, wx: number, wz: number): boolean {
    if (map.environment3d?.hideProceduralTerrain) {
      return Math.hypot(wx, wz) < 88;
    }
    const cell = worldToCell(map, wx, wz);
    const pad = 0.28;
    const minX = pad;
    const maxX = map.grid.cols - pad;
    const minY = pad;
    const maxY = map.grid.rows - pad;
    if (cell.x < minX || cell.x > maxX || cell.y < minY || cell.y > maxY) {
      return false;
    }
    const radius = 0.24;
    const checks: Array<[number, number]> = [
      [cell.x - radius, cell.y - radius],
      [cell.x + radius, cell.y - radius],
      [cell.x - radius, cell.y + radius],
      [cell.x + radius, cell.y + radius],
    ];
    for (const [cx, cy] of checks) {
      const ix = Math.floor(cx);
      const iy = Math.floor(cy);
      if (isCellBlockedForMovement(map, ix, iy)) return false;
    }
    return true;
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (state === gl.UNSIGNALED) {
          this.timeoutId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.timeoutId = window.setTimeout(cb, 80);
        }
      };
      this.timeoutId = window.setTimeout(poll, 5);
    } else {
      this.timeoutId = window.setTimeout(cb, 80);
    }
  }

  public requestRender(): void {
    if (this.disposed) return;
    if (this.renderBusy) {
      this.renderDirty = true;
      return;
    }
    this.renderBusy = true;
    this.frameId = requestAnimationFrame(() => {
      this.frameId = 0;
      if (this.disposed) return;
      this.renderDirty = false;
      if (this.viewMode === ViewMode.ORBIT_3D) {
        this.controls.update();
      }
      this.renderer.render(this.scene, this.camera);
      const done = () => {
        this.renderBusy = false;
        if (this.renderDirty && !this.disposed) {
          this.requestRender();
        }
      };
      if (this.isSoftwareGl) {
        this.afterDraw(done);
      } else {
        done();
      }
    });
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTickTime) / 1000));
      this.lastTickTime = now;
      this.clockElapsed += dt;

      const moving = this.hasActiveMovement();
      if (this.viewMode === ViewMode.INSIDE_3D && (moving || this.isLooking)) {
        this.updateFirstPerson(dt);
      }

      // Animazione morbida di fiamme e acqua
      let animated = false;
      if (this.flickerLights.length > 0 && !this.isSoftwareGl) {
        for (const fl of this.flickerLights) {
          fl.light.intensity = fl.baseIntensity * (0.9 + Math.sin(this.clockElapsed * 6.5 + fl.phase) * 0.1 + Math.cos(this.clockElapsed * 11.2 + fl.phase) * 0.05);
        }
        animated = true;
      }
      if (this.flameMeshes.length > 0 && !this.isSoftwareGl) {
        for (const fm of this.flameMeshes) {
          fm.mesh.scale.y = fm.baseScaleY * (0.88 + Math.sin(this.clockElapsed * 9 + fm.phase) * 0.18);
        }
        animated = true;
      }
      if (this.waterMesh && !this.isSoftwareGl) {
        this.textures.waterNormalLikeMap.offset.x += dt * 0.03;
        this.textures.waterNormalLikeMap.offset.y += dt * 0.015;
        animated = true;
      }

      // Aggiorna animazioni Pokémon (Riposo / Camminata via AnimationMixer o moto leggero di riserva)
      if (this.pokemonInstances.size > 0 && !this.isSoftwareGl) {
        this.pokemonInstances.forEach((inst) => {
          if (inst.mixer && inst.hasClips) {
            inst.mixer.update(dt);
          } else {
            // Moto dolce procedurale quando il modello non contiene clip animate
            const speed = inst.animMode === 'walk' ? 7.5 : 2.1;
            const amp = inst.animMode === 'walk' ? 0.045 : 0.014;
            inst.visualGroup.position.y =
              inst.baseVisualY + Math.abs(Math.sin(this.clockElapsed * speed + inst.phase)) * amp;
            if (inst.animMode === 'walk') {
              inst.visualGroup.rotation.z = Math.sin(this.clockElapsed * speed + inst.phase) * 0.045;
            } else {
              inst.visualGroup.rotation.z = 0;
            }
          }
        });
        animated = true;
      }

      if (moving || animated) {
        if (this.viewMode === ViewMode.ORBIT_3D) {
          this.controls.update();
        }
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };
    this.frameId = requestAnimationFrame(tick);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.timeoutId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    this.unsubSprites?.();
    this.unsubSprites = null;
    this.unsubCustomAssets?.();
    this.unsubCustomAssets = null;
    this.clearPokemonInstances();
    this.clearGroup(this.mapGroup);
    this.clearGroup(this.ceilingGroup);
    this.textures.dispose();
    this.propMats.dispose();
    this.controls.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}

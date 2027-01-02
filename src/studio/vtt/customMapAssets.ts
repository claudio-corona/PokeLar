import {assetUrl,readAsset,readMetadata,stageAsset,stageMetadata} from '../library';
import * as THREE from 'three';
import { strFromU8, unzipSync } from 'three/addons/libs/fflate.module.js';
import { ColladaLoader } from 'three/addons/loaders/ColladaLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import {

  DRIVE_3D_ARCHIVES,
  DRIVE_3D_MAP,
  DRIVE_3D_SURFACE_MAP,
  Drive3dCategory,
  Drive3dItem,
} from './drive3dCatalog';
import { PropType, TerrainType, WallType } from './schema';

export type SwitchSourceGame = 'letsgo' | 'swsh' | 'sv' | 'custom';
export type SupportedModelExt = 'glb' | 'gltf' | 'dae' | 'fbx' | 'obj';

export interface CustomMapAssetMeta {
  id: string;
  name: string;
  fileName: string;
  ext: SupportedModelExt;
  sourceGame: SwitchSourceGame;
  targetHeightMeters: number;
  byteSize: number;
  textureCount: number;
  addedAt: string;
  driveArchiveId?: string;
  driveEntryPath?: string;
  category?: Drive3dCategory;
  envVerticalShiftMeters?: number;
}

export interface CustomSurfaceMeta {
  id: string;
  name: string;
  surfaceKind: 'floor' | 'wall';
  archiveId?: string;
  addedAt: string;
}

interface StoredCustomAsset extends CustomMapAssetMeta {
  buffer?: ArrayBuffer;
}

interface StoredCustomSurface extends CustomSurfaceMeta {
  dataUrl: string;
}

interface ParsedAssetEntry {
  meta: CustomMapAssetMeta;
  /** Radice normalizzata con altezza = 1.0 m e base ancorata a y = 0 */
  unitScene: THREE.Group;
  aspectXZ: number;
}

interface CachedRawScene {
  rawObject: THREE.Object3D;
  ext: SupportedModelExt;
  primaryModelPath: string;
  textureCount: number;
}

const DRACO_DECODER_URL = '/studio-draco/';

const MODEL_PRIORITY: SupportedModelExt[] = ['glb', 'gltf', 'dae', 'fbx', 'obj'];

function getExt(path: string): string {
  const clean = path.split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1).toLowerCase() : '';
}

function normalizePath(p: string): string {
  return p
    .replace(/\\/g, '/')
    .replace(/^(\.\/)+/, '')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
}

function dirName(p: string): string {
  const norm = normalizePath(p);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(0, idx) : '';
}

function baseName(p: string): string {
  const norm = normalizePath(p);
  const idx = norm.lastIndexOf('/');
  return idx >= 0 ? norm.slice(idx + 1) : norm;
}

function stripExt(p: string): string {
  const idx = p.lastIndexOf('.');
  return idx >= 0 ? p.slice(0, idx) : p;
}

function cleanDisplayName(fileName: string): string {
  const raw = stripExt(baseName(fileName))
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return raw ? raw.slice(0, 42) : 'Asset 3D';
}

function createId(prefix = 'asset'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function guessMime(ext: string): string {
  switch (ext) {
    case 'png':
      return 'image/png';
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'webp':
      return 'image/webp';
    case 'svg':
      return 'image/svg+xml';
    case 'gltf':
      return 'model/gltf+json';
    case 'glb':
      return 'model/gltf-binary';
    case 'dae':
      return 'model/vnd.collada+xml';
    default:
      return 'application/octet-stream';
  }
}

function isTextureExt(ext: string): boolean {
  return ext === 'png' || ext === 'jpg' || ext === 'jpeg' || ext === 'webp' || ext === 'tga' || ext === 'bmp';
}

type AlphaKind = 'opaque' | 'cutout' | 'translucent';

let alphaProbeCanvas: HTMLCanvasElement | null = null;
let alphaProbeCtx: CanvasRenderingContext2D | null = null;

function inspectImageAlpha(img: unknown): AlphaKind {
  if (typeof document === 'undefined' || !img) return 'opaque';
  const candidate = img as { width?: number; height?: number };
  const w = candidate.width ?? 0;
  const h = candidate.height ?? 0;
  if (!w || !h) return 'opaque';

  try {
    if (!alphaProbeCanvas) {
      alphaProbeCanvas = document.createElement('canvas');
      alphaProbeCanvas.width = 32;
      alphaProbeCanvas.height = 32;
      alphaProbeCtx = alphaProbeCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!alphaProbeCtx) return 'opaque';
    alphaProbeCtx.clearRect(0, 0, 32, 32);
    alphaProbeCtx.drawImage(img as CanvasImageSource, 0, 0, 32, 32);
    const data = alphaProbeCtx.getImageData(0, 0, 32, 32).data;
    let transparentPx = 0;
    let semiPx = 0;
    const total = 32 * 32;
    for (let i = 3; i < data.length; i += 4) {
      const a = data[i];
      if (a < 245) {
        transparentPx++;
        if (a > 18) semiPx++;
      }
    }
    if (transparentPx === 0) return 'opaque';
    if (semiPx / total > 0.14) return 'translucent';
    return 'cutout';
  } catch {
    return 'opaque';
  }
}

function sanitizeSwitchMaterials(root: THREE.Object3D): void {
  const alphaCache = new Map<string, AlphaKind>();
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    mats.forEach((m) => {
      const anyMat = m as THREE.MeshPhongMaterial &
        THREE.MeshStandardMaterial & {
          map?: THREE.Texture | null;
          emissiveMap?: THREE.Texture | null;
        };

      if (anyMat.map) {
        anyMat.map.colorSpace = THREE.SRGBColorSpace;
        anyMat.map.needsUpdate = true;

        const imgSrc = (anyMat.map.image as { src?: string } | undefined)?.src ?? anyMat.map.uuid;
        let alphaKind = alphaCache.get(imgSrc);
        if (!alphaKind) {
          alphaKind = inspectImageAlpha(anyMat.map.image);
          alphaCache.set(imgSrc, alphaKind);
        }

        const looksGlassOrWindow = /glass|window|water|lens|visor|shadow|transp/i.test(
          `${anyMat.name} ${mesh.name}`
        );

        if (looksGlassOrWindow && alphaKind !== 'opaque') {
          anyMat.transparent = true;
          anyMat.alphaTest = 0;
          anyMat.depthWrite = false;
          if (anyMat.opacity === 0 || anyMat.opacity > 0.92) {
            anyMat.opacity = 0.65;
          }
        } else if (alphaKind === 'translucent') {
          anyMat.transparent = true;
          anyMat.alphaTest = 0;
          anyMat.depthWrite = false;
          if (anyMat.opacity === 0) anyMat.opacity = 0.85;
        } else if (alphaKind === 'cutout') {
          anyMat.transparent = false;
          anyMat.alphaTest = 0.42;
          anyMat.opacity = 1;
          anyMat.depthWrite = true;
          anyMat.side = THREE.DoubleSide;
        } else {
          anyMat.transparent = false;
          anyMat.alphaTest = 0;
          anyMat.opacity = 1;
          anyMat.depthWrite = true;
        }
      } else {
        if (anyMat.opacity === 0) {
          anyMat.opacity = 1;
          anyMat.transparent = false;
        }
      }

      if (anyMat.emissiveMap) {
        anyMat.emissiveMap.colorSpace = THREE.SRGBColorSpace;
        anyMat.emissiveMap.needsUpdate = true;
      }
      if ('envMapIntensity' in anyMat) {
        anyMat.envMapIntensity = 0.85;
      }
      if (anyMat instanceof THREE.MeshPhongMaterial && !anyMat.specularMap) {
        const isGlossy = /ball|glass|metal|screen|monitor|crystal|lens/i.test(
          `${anyMat.name} ${mesh.name}`
        );
        if (!isGlossy) {
          anyMat.shininess = Math.min(anyMat.shininess || 30, 18);
          anyMat.specular.multiplyScalar(0.35);
        }
      }
      anyMat.needsUpdate = true;
    });
  });
}

function uint8ToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function disposeObjectResources(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    if (mesh.material) {
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const std = m as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.emissiveMap?.dispose();
        m.dispose();
      });
    }
  });
}

interface ExtractedTriangle {
  matIdx: number;
  v: [number, number, number, number, number, number, number, number, number];
  n: [number, number, number, number, number, number, number, number, number];
  uv: [number, number, number, number, number, number];
}

function extractSubObjectFromRaw(
  rawObject: THREE.Object3D,
  matchPatterns: string[],
  excludePatterns: string[] = [],
  isolateSingleCluster = true
): THREE.Group | null {
  const matchRegexes = matchPatterns.map((p) => new RegExp(p, 'i'));
  const excludeRegexes = excludePatterns.map((p) => new RegExp(p, 'i'));

  const isMatch = (name: string) =>
    Boolean(name) &&
    matchRegexes.some((rx) => rx.test(name)) &&
    !excludeRegexes.some((rx) => rx.test(name));
  const isExcluded = (name: string) =>
    Boolean(name) && excludeRegexes.some((rx) => rx.test(name));

  rawObject.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(rawObject);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);
  const rawHeight = Math.max(0.05, rawSize.y);
  const rawMaxSpan = Math.max(rawSize.x, rawSize.z, rawHeight);

  const uniqueMaterials: THREE.Material[] = [];
  const matIndexMap = new Map<THREE.Material, number>();
  const getMatIdx = (mat: THREE.Material): number => {
    const existing = matIndexMap.get(mat);
    if (existing !== undefined) return existing;
    const idx = uniqueMaterials.length;
    uniqueMaterials.push(mat);
    matIndexMap.set(mat, idx);
    return idx;
  };

  const triangles: ExtractedTriangle[] = [];
  const _v0 = new THREE.Vector3();
  const _v1 = new THREE.Vector3();
  const _v2 = new THREE.Vector3();
  const _n0 = new THREE.Vector3();
  const _n1 = new THREE.Vector3();
  const _n2 = new THREE.Vector3();
  const _e1 = new THREE.Vector3();
  const _e2 = new THREE.Vector3();
  const _normMat = new THREE.Matrix3();

  rawObject.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const posAttr = mesh.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!posAttr || posAttr.count < 3) return;

    const normAttr = mesh.geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
    const uvAttr = mesh.geometry.getAttribute('uv') as THREE.BufferAttribute | undefined;
    const indexAttr = mesh.geometry.index;
    const totalCount = indexAttr ? indexAttr.count : posAttr.count;
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    const groups =
      mesh.geometry.groups.length > 0
        ? mesh.geometry.groups
        : [{ start: 0, count: totalCount, materialIndex: 0 }];

    const meshNameMatched = isMatch(mesh.name);
    const anyGroupMatched = groups.some((g) => {
      const m = mats[g.materialIndex ?? 0];
      return Boolean(m && isMatch(m.name));
    });
    if (!meshNameMatched && !anyGroupMatched) return;

    const isSkinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
    if (isSkinned) {
      (mesh as THREE.SkinnedMesh).skeleton?.update();
    }
    _normMat.getNormalMatrix(mesh.matrixWorld);

    const readVertex = (vi: number, targetPos: THREE.Vector3, targetNorm: THREE.Vector3) => {
      if (isSkinned) {
        try {
          (mesh as THREE.SkinnedMesh).getVertexPosition(vi, targetPos);
        } catch {
          targetPos.fromBufferAttribute(posAttr, vi);
        }
      } else {
        targetPos.fromBufferAttribute(posAttr, vi);
      }
      targetPos.applyMatrix4(mesh.matrixWorld);

      if (normAttr) {
        targetNorm.fromBufferAttribute(normAttr, vi).applyMatrix3(_normMat).normalize();
      } else {
        targetNorm.set(0, 1, 0);
      }
    };

    for (const grp of groups) {
      const m = mats[grp.materialIndex ?? 0];
      if (!m) continue;
      if (isExcluded(m.name)) continue;
      if (!meshNameMatched && !isMatch(m.name)) continue;

      const matIdx = getMatIdx(m);
      const end = Math.min(totalCount, grp.start + grp.count);
      for (let i = grp.start; i + 2 < end; i += 3) {
        const i0 = indexAttr ? indexAttr.getX(i) : i;
        const i1 = indexAttr ? indexAttr.getX(i + 1) : i + 1;
        const i2 = indexAttr ? indexAttr.getX(i + 2) : i + 2;

        readVertex(i0, _v0, _n0);
        readVertex(i1, _v1, _n1);
        readVertex(i2, _v2, _n2);

        if (!normAttr) {
          _e1.subVectors(_v1, _v0);
          _e2.subVectors(_v2, _v0);
          _n0.crossVectors(_e1, _e2).normalize();
          _n1.copy(_n0);
          _n2.copy(_n0);
        }

        triangles.push({
          matIdx,
          v: [_v0.x, _v0.y, _v0.z, _v1.x, _v1.y, _v1.z, _v2.x, _v2.y, _v2.z],
          n: [_n0.x, _n0.y, _n0.z, _n1.x, _n1.y, _n1.z, _n2.x, _n2.y, _n2.z],
          uv: [
            uvAttr ? uvAttr.getX(i0) : 0,
            uvAttr ? uvAttr.getY(i0) : 0,
            uvAttr ? uvAttr.getX(i1) : 0,
            uvAttr ? uvAttr.getY(i1) : 0,
            uvAttr ? uvAttr.getX(i2) : 0,
            uvAttr ? uvAttr.getY(i2) : 0,
          ],
        });
      }
    }
  });

  if (triangles.length === 0) return null;

  let chosenTriangles = triangles;

  if (isolateSingleCluster && triangles.length > 6) {
    const nTris = triangles.length;
    const parent = new Int32Array(nTris);
    for (let i = 0; i < nTris; i++) parent[i] = i;
    const find = (a: number): number => {
      while (parent[a] !== a) {
        parent[a] = parent[parent[a]];
        a = parent[a];
      }
      return a;
    };
    const unite = (a: number, b: number) => {
      const ra = find(a);
      const rb = find(b);
      if (ra !== rb) parent[rb] = ra;
    };

    const quantStep = Math.max(rawHeight * 0.004, 0.002);
    const vtxToTri = new Map<string, number>();
    for (let i = 0; i < nTris; i++) {
      const v = triangles[i].v;
      for (let k = 0; k < 3; k++) {
        const key = `${Math.round(v[k * 3] / quantStep)}_${Math.round(
          v[k * 3 + 1] / quantStep
        )}_${Math.round(v[k * 3 + 2] / quantStep)}`;
        const first = vtxToTri.get(key);
        if (first === undefined) {
          vtxToTri.set(key, i);
        } else {
          unite(first, i);
        }
      }
    }

    interface ClusterBox {
      id: number;
      minX: number;
      minY: number;
      minZ: number;
      maxX: number;
      maxY: number;
      maxZ: number;
      triCount: number;
      rootIds: Set<number>;
    }
    const compMap = new Map<number, ClusterBox>();
    for (let i = 0; i < nTris; i++) {
      const r = find(i);
      const v = triangles[i].v;
      let box = compMap.get(r);
      if (!box) {
        box = {
          id: r,
          minX: Infinity,
          minY: Infinity,
          minZ: Infinity,
          maxX: -Infinity,
          maxY: -Infinity,
          maxZ: -Infinity,
          triCount: 0,
          rootIds: new Set([r]),
        };
        compMap.set(r, box);
      }
      box.triCount++;
      for (let k = 0; k < 3; k++) {
        const x = v[k * 3];
        const y = v[k * 3 + 1];
        const z = v[k * 3 + 2];
        if (x < box.minX) box.minX = x;
        if (y < box.minY) box.minY = y;
        if (z < box.minZ) box.minZ = z;
        if (x > box.maxX) box.maxX = x;
        if (y > box.maxY) box.maxY = y;
        if (z > box.maxZ) box.maxZ = z;
      }
    }

    const clusters = Array.from(compMap.values());
    // Unisce sotto-parti contigue dello stesso mobile/macchinario (es. vaso + foglie, schermo + scocca)
    const mergeMargin = Math.max(rawHeight * 0.025, 0.012);
    let merged = true;
    while (merged && clusters.length > 1) {
      merged = false;
      for (let i = 0; i < clusters.length; i++) {
        const a = clusters[i];
        if (a.triCount === 0) continue;
        for (let j = i + 1; j < clusters.length; j++) {
          const b = clusters[j];
          if (b.triCount === 0) continue;
          const overlap =
            a.maxX + mergeMargin >= b.minX &&
            b.maxX + mergeMargin >= a.minX &&
            a.maxY + mergeMargin >= b.minY &&
            b.maxY + mergeMargin >= a.minY &&
            a.maxZ + mergeMargin >= b.minZ &&
            b.maxZ + mergeMargin >= a.minZ;
          if (overlap) {
            a.minX = Math.min(a.minX, b.minX);
            a.minY = Math.min(a.minY, b.minY);
            a.minZ = Math.min(a.minZ, b.minZ);
            a.maxX = Math.max(a.maxX, b.maxX);
            a.maxY = Math.max(a.maxY, b.maxY);
            a.maxZ = Math.max(a.maxZ, b.maxZ);
            a.triCount += b.triCount;
            b.rootIds.forEach((rid) => a.rootIds.add(rid));
            b.triCount = 0;
            merged = true;
          }
        }
      }
    }

    const activeClusters = clusters.filter((c) => c.triCount > 0);
    if (activeClusters.length > 1) {
      // Sceglie una singola istanza compatta e completa (evita sia microparticelle che gruppi fusi)
      const compactClusters = activeClusters.filter((c) => {
        const dx = c.maxX - c.minX;
        const dz = c.maxZ - c.minZ;
        return Math.max(dx, dz) <= rawMaxSpan * 0.45;
      });
      const pool = compactClusters.length > 0 ? compactClusters : activeClusters;
      pool.sort((a, b) => b.triCount - a.triCount);
      const selected = pool[0];
      chosenTriangles = triangles.filter((_, i) => selected.rootIds.has(find(i)));
    }
  }

  // Costruisce una Group pulita raggruppata per materiale (clonati per non alterare la scena sorgente in cache)
  const byMat = new Map<number, ExtractedTriangle[]>();
  for (const t of chosenTriangles) {
    let arr = byMat.get(t.matIdx);
    if (!arr) {
      arr = [];
      byMat.set(t.matIdx, arr);
    }
    arr.push(t);
  }

  const result = new THREE.Group();
  byMat.forEach((tris, matIdx) => {
    const pos = new Float32Array(tris.length * 9);
    const norm = new Float32Array(tris.length * 9);
    const uv = new Float32Array(tris.length * 6);
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      pos.set(t.v, i * 9);
      norm.set(t.n, i * 9);
      uv.set(t.uv, i * 6);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.computeBoundingSphere();

    const mat = uniqueMaterials[matIdx].clone();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = uniqueMaterials[matIdx].name || `part_${matIdx}`;
    result.add(mesh);
  });

  return result;
}

class CustomMapAssetService {
  private metas = new Map<string, CustomMapAssetMeta>();
  private parsed = new Map<string, ParsedAssetEntry>();
  private inflight = new Map<string, Promise<ParsedAssetEntry | null>>();
  private rawSceneCache = new Map<string, CachedRawScene>();
  private archiveCache = new Map<string, Record<string, Uint8Array>>();
  private archiveBufferCache = new Map<string, ArrayBuffer>();
  private archiveInflight = new Map<string, Promise<ArrayBuffer>>();
  private cachedArchiveIds = new Set<string>();
  private activeDownloads = new Set<string>();

  // Pavimenti & Pareti (Drive Switch PNG + upload locali)
  private surfaceMetas = new Map<string, CustomSurfaceMeta>();
  private surfaceDataUrls = new Map<string, string>();
  private surfaceTextures = new Map<string, THREE.Texture>();
  private surfaceImages = new Map<string, HTMLImageElement>();
  private surfaceInflight = new Map<string, Promise<void>>();

  private listeners = new Set<() => void>();
  private propOverrides: Partial<Record<PropType, string>> = {};
  private terrainOverrides: Partial<Record<TerrainType, string>> = {};
  private wallOverrides: Partial<Record<WallType, string>> = {};
  private dracoLoader: DRACOLoader | null = null;
  private initStarted = false;
  private initDone = false;

  constructor() {

    void this.ensureInitialized();
  }



  private saveOverridesToStorage(): void {
    stageMetadata('overrides.json',[this.propOverrides,this.terrainOverrides,this.wallOverrides]);
  }

  private persistModels(){
    stageMetadata('imports.json',[...this.metas.values()].filter(m=>!m.driveArchiveId));
  }

  private getDraco(): DRACOLoader {
    if (!this.dracoLoader) {
      this.dracoLoader = new DRACOLoader();
      this.dracoLoader.setDecoderPath(DRACO_DECODER_URL);
      this.dracoLoader.setCrossOrigin('anonymous');
    }
    return this.dracoLoader;
  }

  private notify(): void {
    this.listeners.forEach((cb) => cb());
  }

  public onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  public async ensureInitialized(): Promise<void> {
    if (this.initDone || this.initStarted) return;
    this.initStarted = true;
    const [props,terrain,walls]=readMetadata<object>('overrides.json');
    Object.assign(this.propOverrides,props);
    Object.assign(this.terrainOverrides,terrain);
    Object.assign(this.wallOverrides,walls);
    for(const meta of readMetadata<CustomMapAssetMeta>('imports.json'))this.metas.set(meta.id,meta);
    const surfaceRows=readMetadata<StoredCustomSurface>('surfaces.json');
    for (const s of surfaceRows) {
      const { dataUrl, ...meta } = s;
      this.surfaceMetas.set(meta.id, meta);
      this.hydrateSurfaceFromDataUrl(meta.id, dataUrl);
    }

    let cleaned = false;
    (Object.keys(this.propOverrides) as PropType[]).forEach((pt) => {
      const assetId = this.propOverrides[pt];
      if (assetId && !this.metas.has(assetId) && !DRIVE_3D_MAP[assetId]) {
        delete this.propOverrides[pt];
        cleaned = true;
      }
    });
    (Object.keys(this.terrainOverrides) as TerrainType[]).forEach((tt) => {
      const sid = this.terrainOverrides[tt];
      if (sid && !this.surfaceMetas.has(sid) && !DRIVE_3D_SURFACE_MAP[sid]) {
        delete this.terrainOverrides[tt];
        cleaned = true;
      }
    });
    (Object.keys(this.wallOverrides) as Array<string>).forEach((wtKey) => {
      const wt = Number(wtKey) as WallType;
      const sid = this.wallOverrides[wt];
      if (sid && !this.surfaceMetas.has(sid) && !DRIVE_3D_SURFACE_MAP[sid]) {
        delete this.wallOverrides[wt];
        cleaned = true;
      }
    });
    if (cleaned) this.saveOverridesToStorage();

    this.initDone = true;
    this.notify();
  }

  private hydrateSurfaceFromDataUrl(surfaceId: string, dataUrl: string): void {
    this.surfaceDataUrls.set(surfaceId, dataUrl);
    if (typeof Image === 'undefined') return;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      this.surfaceImages.set(surfaceId, img);
      const tex = new THREE.Texture(img);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      this.surfaceTextures.set(surfaceId, tex);
      this.notify();
    };
    img.src = dataUrl;
  }

  public getAllAssets(): CustomMapAssetMeta[] {
    return Array.from(this.metas.values()).sort((a, b) =>
      b.addedAt.localeCompare(a.addedAt)
    );
  }

  public getAllCustomSurfaces(): CustomSurfaceMeta[] {
    return Array.from(this.surfaceMetas.values())
      .filter((s) => !s.archiveId)
      .sort((a, b) => b.addedAt.localeCompare(a.addedAt));
  }

  public getSurfaceName(surfaceId: string | undefined | null): string | null {
    if (!surfaceId) return null;
    return DRIVE_3D_SURFACE_MAP[surfaceId]?.name ?? this.surfaceMetas.get(surfaceId)?.name ?? null;
  }

  public getAssetMeta(id: string | undefined | null): CustomMapAssetMeta | null {
    if (!id) return null;
    const existing = this.metas.get(id);
    if (existing) return existing;
    const driveItem = DRIVE_3D_MAP[id];
    if (driveItem) {
      return {
        id: driveItem.id,
        name: driveItem.name,
        fileName: baseName(driveItem.entryPath),
        ext: (getExt(driveItem.entryPath) as SupportedModelExt) || 'dae',
        sourceGame: 'letsgo',
        targetHeightMeters: driveItem.targetHeightMeters,
        byteSize: 0,
        textureCount: 0,
        addedAt: '',
        driveArchiveId: driveItem.archiveId,
        driveEntryPath: driveItem.entryPath,
        category: driveItem.category,
        envVerticalShiftMeters: driveItem.envVerticalShiftMeters,
      };
    }
    return null;
  }

  public isArchiveCached(archiveId: string): boolean {
    return this.cachedArchiveIds.has(archiveId) || this.archiveBufferCache.has(archiveId);
  }

  public isItemBusy(itemId: string): boolean {
    if (this.activeDownloads.has(itemId) || this.inflight.has(itemId) || this.surfaceInflight.has(itemId)) {
      return true;
    }
    const item = DRIVE_3D_MAP[itemId];
    if (item) return this.archiveInflight.has(item.archiveId);
    const surf = DRIVE_3D_SURFACE_MAP[itemId];
    if (surf) return this.archiveInflight.has(surf.archiveId);
    return false;
  }

  public isArchiveDownloading(archiveId: string): boolean {
    return this.archiveInflight.has(archiveId);
  }

  public getOverrideMap(): Partial<Record<PropType, string>> {
    return { ...this.propOverrides };
  }

  public getOverrideForPropType(type: PropType): string | null {
    return this.propOverrides[type] ?? null;
  }

  public setOverrideForPropType(type: PropType, assetId: string | null): void {
    if (assetId && (this.metas.has(assetId) || DRIVE_3D_MAP[assetId])) {
      this.propOverrides[type] = assetId;
    } else {
      delete this.propOverrides[type];
    }
    this.saveOverridesToStorage();
    this.notify();
  }

  public getTerrainOverride(type: TerrainType): string | null {
    return this.terrainOverrides[type] ?? null;
  }

  public getWallOverride(type: WallType): string | null {
    return this.wallOverrides[type] ?? null;
  }

  public setTerrainOverride(type: TerrainType, surfaceId: string | null): void {
    if (surfaceId && (DRIVE_3D_SURFACE_MAP[surfaceId] || this.surfaceMetas.has(surfaceId))) {
      this.terrainOverrides[type] = surfaceId;
      void this.ensureSurfaceLoaded(surfaceId);
    } else {
      delete this.terrainOverrides[type];
    }
    this.saveOverridesToStorage();
    this.notify();
  }

  public setWallOverride(type: WallType, surfaceId: string | null): void {
    if (surfaceId && (DRIVE_3D_SURFACE_MAP[surfaceId] || this.surfaceMetas.has(surfaceId))) {
      this.wallOverrides[type] = surfaceId;
      void this.ensureSurfaceLoaded(surfaceId);
    } else {
      delete this.wallOverrides[type];
    }
    this.saveOverridesToStorage();
    this.notify();
  }

  public getSurfaceTexture(surfaceId: string | undefined | null): THREE.Texture | null {
    if (!surfaceId) return null;
    const tex = this.surfaceTextures.get(surfaceId);
    if (tex) return tex;
    if ((DRIVE_3D_SURFACE_MAP[surfaceId] || this.surfaceMetas.has(surfaceId)) && !this.surfaceInflight.has(surfaceId)) {
      void this.ensureSurfaceLoaded(surfaceId);
    }
    return null;
  }

  public getSurfaceImage(surfaceId: string | undefined | null): HTMLImageElement | null {
    if (!surfaceId) return null;
    const img = this.surfaceImages.get(surfaceId);
    if (img && img.complete && img.naturalWidth > 0) return img;
    if ((DRIVE_3D_SURFACE_MAP[surfaceId] || this.surfaceMetas.has(surfaceId)) && !this.surfaceInflight.has(surfaceId)) {
      void this.ensureSurfaceLoaded(surfaceId);
    }
    return null;
  }

  public getSurfaceDataUrl(surfaceId: string | undefined | null): string | null {
    if (!surfaceId) return null;
    return this.surfaceDataUrls.get(surfaceId) ?? null;
  }

  public async ensureSurfaceLoaded(surfaceId: string): Promise<void> {
    if (this.surfaceTextures.has(surfaceId)) return;
    const pending = this.surfaceInflight.get(surfaceId);
    if (pending) return pending;

    const task = (async () => {
      try {
        const driveSurf = DRIVE_3D_SURFACE_MAP[surfaceId];
        if (!driveSurf) return;
        const { files } = await this.ensureDriveArchive(driveSurf.archiveId);
        const targetNorm = normalizePath(driveSurf.texturePath).toLowerCase();
        const targetBase = baseName(targetNorm);
        let matchedBytes: Uint8Array | null = null;
        let matchedPath = '';
        for (const [rawPath, bytes] of Object.entries(files)) {
          const norm = normalizePath(rawPath).toLowerCase();
          if (norm.includes('__macosx')) continue;
          const ext = getExt(norm);
          if (!isTextureExt(ext)) continue;
          if (norm === targetNorm || norm.endsWith('/' + targetNorm)) {
            matchedBytes = bytes;
            matchedPath = norm;
            break;
          }
          if (!matchedBytes && baseName(norm) === targetBase) {
            matchedBytes = bytes;
            matchedPath = norm;
          }
        }
        if (!matchedBytes) {
          throw new Error(`Texture ${driveSurf.texturePath} non trovata nell'archivio.`);
        }
        const mime = guessMime(getExt(matchedPath));
        const dataUrl = uint8ToDataUrl(matchedBytes, mime);
        this.hydrateSurfaceFromDataUrl(surfaceId, dataUrl);
      } finally {
        this.surfaceInflight.delete(surfaceId);
      }
    })();

    this.surfaceInflight.set(surfaceId, task);
    return task;
  }

  public async activateDriveSurface(surfaceId: string): Promise<void> {
    const driveSurf = DRIVE_3D_SURFACE_MAP[surfaceId];
    if (!driveSurf) {
      throw new Error(`Superficie Switch non trovata: ${surfaceId}`);
    }
    this.activeDownloads.add(surfaceId);
    this.notify();
    try {
      await this.ensureSurfaceLoaded(surfaceId);
    } finally {
      this.activeDownloads.delete(surfaceId);
      this.notify();
    }
  }

  public async importSurfaceImage(
    file: File,
    surfaceKind: 'floor' | 'wall', displayName?:string
  ): Promise<CustomSurfaceMeta> {
    const ext = getExt(file.name);
    if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
      throw new Error('Formato immagine non supportato. Usa .png, .jpg o .webp.');
    }
    const buf = new Uint8Array(await file.arrayBuffer());
    const dataUrl = uint8ToDataUrl(buf, guessMime(ext));
    const id = createId('surf');
    const meta: CustomSurfaceMeta = {
      id,
      name: displayName||cleanDisplayName(file.name),
      surfaceKind,
      addedAt: new Date().toISOString(),
    };
    this.surfaceMetas.set(id, meta);
    stageMetadata('surfaces.json',[...readMetadata<StoredCustomSurface>('surfaces.json'),{...meta,dataUrl}]);
    this.hydrateSurfaceFromDataUrl(id, dataUrl);
    this.notify();
    return meta;
  }

  public async deleteCustomSurface(surfaceId: string): Promise<void> {
    this.surfaceMetas.delete(surfaceId);
    this.surfaceDataUrls.delete(surfaceId);
    this.surfaceImages.delete(surfaceId);
    const tex = this.surfaceTextures.get(surfaceId);
    if (tex) {
      tex.dispose();
      this.surfaceTextures.delete(surfaceId);
    }
    (Object.keys(this.terrainOverrides) as TerrainType[]).forEach((tt) => {
      if (this.terrainOverrides[tt] === surfaceId) delete this.terrainOverrides[tt];
    });
    (Object.keys(this.wallOverrides) as Array<string>).forEach((wtKey) => {
      const wt = Number(wtKey) as WallType;
      if (this.wallOverrides[wt] === surfaceId) delete this.wallOverrides[wt];
    });
    this.saveOverridesToStorage();
    stageMetadata('surfaces.json',readMetadata<StoredCustomSurface>('surfaces.json').filter(row=>row.id!==surfaceId));
    this.notify();
  }

  public async setTargetHeight(assetId: string, heightMeters: number): Promise<void> {
    const clamped = Math.max(0.2, Math.min(30, Number(heightMeters.toFixed(2))));
    const meta = this.getAssetMeta(assetId);
    if (!meta) return;
    const nextMeta: CustomMapAssetMeta = { ...meta, targetHeightMeters: clamped };
    this.metas.set(assetId, nextMeta);

    const parsed = this.parsed.get(assetId);
    if (parsed) {
      parsed.meta = nextMeta;
    }

    this.persistModels();
    this.notify();
  }

  public async deleteAsset(assetId: string): Promise<void> {
    this.metas.delete(assetId);
    const entry = this.parsed.get(assetId);
    if (entry) {
      disposeObjectResources(entry.unitScene);
      this.parsed.delete(assetId);
    }
    (Object.keys(this.propOverrides) as PropType[]).forEach((pt) => {
      if (this.propOverrides[pt] === assetId) {
        delete this.propOverrides[pt];
      }
    });
    this.saveOverridesToStorage();
    stageAsset('objects/'+assetId);
    this.persistModels();
    this.notify();
  }

  private async ensureDriveArchive(archiveId: string): Promise<{ buffer: ArrayBuffer; files: Record<string, Uint8Array> }> {
    const cachedFiles = this.archiveCache.get(archiveId);
    const cachedBuf = this.archiveBufferCache.get(archiveId);
    if (cachedFiles && cachedBuf) {
      return { buffer: cachedBuf, files: cachedFiles };
    }

    let pending = this.archiveInflight.get(archiveId);
    if (!pending) {
      const archive = DRIVE_3D_ARCHIVES[archiveId];
      if (!archive) {
        throw new Error(`Archivio Google Drive sconosciuto: ${archiveId}`);
      }
      pending = (async () => {
        const url=assetUrl('archives/'+archiveId+'.zip');
        if(!url)throw new Error('Archivio assente nella libreria privata.');
        const buffer=await (await fetch(url)).arrayBuffer();
        this.cachedArchiveIds.add(archiveId);
        this.archiveBufferCache.set(archiveId, buffer);
        return buffer;
      })().finally(() => {
        this.archiveInflight.delete(archiveId);
        this.notify();
      });

      this.archiveInflight.set(archiveId, pending);
      this.notify();
    }

    const buffer = await pending;
    let files = this.archiveCache.get(archiveId);
    if (!files) {
      files = unzipSync(new Uint8Array(buffer));
      if (this.archiveCache.size >= 2) {
        const oldestKey = this.archiveCache.keys().next().value;
        if (oldestKey) this.archiveCache.delete(oldestKey);
      }
      this.archiveCache.set(archiveId, files);
    }
    return { buffer, files };
  }

  public async activateDriveItem(
    itemId: string,
    options?: {
      targetHeightMeters?: number;
      overridePropType?: PropType;
    }
  ): Promise<CustomMapAssetMeta> {
    const item: Drive3dItem | undefined = DRIVE_3D_MAP[itemId];
    if (!item) {
      throw new Error(`Voce Drive 3D non trovata: ${itemId}`);
    }

    const existingParsed = this.parsed.get(item.id);
    if (existingParsed) {
      if (options?.overridePropType) {
        this.propOverrides[options.overridePropType] = item.id;
        this.saveOverridesToStorage();
        this.notify();
      }
      return existingParsed.meta;
    }

    this.activeDownloads.add(item.id);
    this.notify();
    try {
      const { buffer, files } = await this.ensureDriveArchive(item.archiveId);
      const sourceKey = `${item.archiveId}::${normalizePath(item.entryPath).toLowerCase()}`;

      let rawEntry = this.rawSceneCache.get(sourceKey);
      if (!rawEntry) {
        rawEntry = await this.loadRawExtractedScene(
          files,
          baseName(item.entryPath),
          item.entryPath
        );
        if (item.matchPatterns?.length) {
          if (this.rawSceneCache.size >= 3) {
            const oldestKey = this.rawSceneCache.keys().next().value;
            if (oldestKey) this.rawSceneCache.delete(oldestKey);
          }
          this.rawSceneCache.set(sourceKey, rawEntry);
        }
      }

      let targetObject: THREE.Object3D;
      if (item.matchPatterns && item.matchPatterns.length > 0) {
        const extracted = extractSubObjectFromRaw(
          rawEntry.rawObject,
          item.matchPatterns,
          item.excludePatterns ?? [],
          item.isolateSingleCluster !== false
        );
        if (!extracted) {
          throw new Error(
            `Oggetto «${item.name}» non trovato dentro ${baseName(item.entryPath)}.`
          );
        }
        targetObject = extracted;
      } else {
        targetObject = cloneSkinned(rawEntry.rawObject);
      }

      const normalized = this.normalizeObjectToUnitScene(targetObject);
      const meta: CustomMapAssetMeta = {
        id: item.id,
        name: item.name,
        fileName: baseName(item.entryPath),
        ext: rawEntry.ext,
        sourceGame: 'letsgo',
        targetHeightMeters:
          options?.targetHeightMeters ??
          this.metas.get(item.id)?.targetHeightMeters ??
          item.targetHeightMeters,
        byteSize: buffer.byteLength,
        textureCount: rawEntry.textureCount,
        addedAt: new Date().toISOString(),
        driveArchiveId: item.archiveId,
        driveEntryPath: item.entryPath,
        category: item.category,
        envVerticalShiftMeters: item.envVerticalShiftMeters,
      };

      this.metas.set(item.id, meta);
      this.parsed.set(item.id, {
        meta,
        unitScene: normalized.unitScene,
        aspectXZ: normalized.aspectXZ,
      });



      if (options?.overridePropType) {
        this.propOverrides[options.overridePropType] = item.id;
        this.saveOverridesToStorage();
      }

      this.notify();
      return meta;
    } finally {
      this.activeDownloads.delete(item.id);
      this.notify();
    }
  }

  public async importFile(
    file: File,
    options?: {
      displayName?:string;
      sourceGame?: SwitchSourceGame;
      targetHeightMeters?: number;
      overridePropType?: PropType;
      entryPath?: string;
    }
  ): Promise<CustomMapAssetMeta> {
    const buffer = await file.arrayBuffer();
    const rawExt = getExt(file.name);
    if (rawExt !== 'zip' && !MODEL_PRIORITY.includes(rawExt as SupportedModelExt)) {
      throw new Error('Formato non supportato. Usa .zip (Models Resource), .dae, .fbx, .obj o .glb/.gltf.');
    }

    const id = createId('asset');
    const parsedPreview = await this.parseRawArchiveOrModel(buffer, file.name, options?.entryPath);
    const meta: CustomMapAssetMeta = {
      id,
      name: options?.displayName||cleanDisplayName(parsedPreview.primaryModelPath || file.name),
      fileName: file.name,
      ext: parsedPreview.ext,
      sourceGame: options?.sourceGame ?? 'letsgo',
      targetHeightMeters: options?.targetHeightMeters ?? 2.4,
      byteSize: buffer.byteLength,
      textureCount: parsedPreview.textureCount,
      addedAt: new Date().toISOString(),
    };

    this.metas.set(id, meta);
    this.parsed.set(id, {
      meta,
      unitScene: parsedPreview.unitScene,
      aspectXZ: parsedPreview.aspectXZ,
    });

    stageAsset('objects/'+id,new Uint8Array(buffer));
    this.persistModels();

    if (options?.overridePropType) {
      this.propOverrides[options.overridePropType] = id;
      this.saveOverridesToStorage();
    }

    this.notify();
    return meta;
  }

  public cloneAssetForScene(assetId: string, overrideScaleHeightM?: number): THREE.Group | null {
    const entry = this.parsed.get(assetId);
    if (!entry) {
      if ((this.metas.has(assetId) || DRIVE_3D_MAP[assetId]) && !this.inflight.has(assetId)) {
        void this.ensureParsed(assetId);
      }
      return null;
    }

    const cloned = cloneSkinned(entry.unitScene) as THREE.Group;
    const h = overrideScaleHeightM ?? entry.meta.targetHeightMeters;
    cloned.scale.setScalar(h);
    cloned.traverse((child) => {
      child.userData.isCustomGlbClone = true;
      child.userData.sharedGeometry = true;
    });
    return cloned;
  }

  public async ensureParsed(assetId: string): Promise<ParsedAssetEntry | null> {
    const existing = this.parsed.get(assetId);
    if (existing) return existing;
    const pending = this.inflight.get(assetId);
    if (pending) return pending;

    const task = (async (): Promise<ParsedAssetEntry | null> => {
      try {
        const storedMeta = this.metas.get(assetId);
        const driveItem = DRIVE_3D_MAP[assetId];
        if (storedMeta?.driveArchiveId || driveItem) {
          const idToLoad = driveItem?.id ?? assetId;
          await this.activateDriveItem(idToLoad);
          return this.parsed.get(idToLoad) ?? null;
        }

        const bytes=readAsset('objects/'+assetId);
        const row=storedMeta&&bytes?{...storedMeta,buffer:new Uint8Array(bytes).buffer}:null;
        if (!row || !row.buffer) return null;
        const res = await this.parseRawArchiveOrModel(row.buffer, row.fileName, row.driveEntryPath);
        const meta: CustomMapAssetMeta = {
          id: row.id,
          name: row.name,
          fileName: row.fileName,
          ext: row.ext,
          sourceGame: row.sourceGame,
          targetHeightMeters: row.targetHeightMeters,
          byteSize: row.byteSize,
          textureCount: res.textureCount,
          addedAt: row.addedAt,
        };
        const entry: ParsedAssetEntry = {
          meta,
          unitScene: res.unitScene,
          aspectXZ: res.aspectXZ,
        };
        this.metas.set(assetId, meta);
        this.parsed.set(assetId, entry);
        this.notify();
        return entry;
      } catch {
        return null;
      } finally {
        this.inflight.delete(assetId);
      }
    })();

    this.inflight.set(assetId, task);
    return task;
  }

  private normalizeObjectToUnitScene(rawObject: THREE.Object3D): {
    unitScene: THREE.Group;
    aspectXZ: number;
  } {
    const innerPivot = new THREE.Group();
    innerPivot.add(rawObject);
    innerPivot.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(innerPivot);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const refHeight =
      Number.isFinite(size.y) && size.y > 0.001
        ? size.y
        : Math.max(size.x, size.z, 1);
    const normScale = 1 / refHeight;

    innerPivot.scale.setScalar(normScale);
    innerPivot.position.set(
      -center.x * normScale,
      -box.min.y * normScale,
      -center.z * normScale
    );

    sanitizeSwitchMaterials(innerPivot);

    const unitScene = new THREE.Group();
    unitScene.add(innerPivot);

    const aspectXZ = Math.max(size.x, size.z) * normScale;
    return {
      unitScene,
      aspectXZ: Number.isFinite(aspectXZ) && aspectXZ > 0 ? aspectXZ : 1,
    };
  }

  private async parseRawArchiveOrModel(
    buffer: ArrayBuffer,
    fileName: string,
    preferredEntryPath?: string
  ): Promise<{
    unitScene: THREE.Group;
    aspectXZ: number;
    ext: SupportedModelExt;
    primaryModelPath: string;
    textureCount: number;
  }> {
    const fileExt = getExt(fileName);
    const extractedFiles =
      fileExt === 'zip'
        ? unzipSync(new Uint8Array(buffer))
        : { [fileName]: new Uint8Array(buffer) };
    const raw = await this.loadRawExtractedScene(extractedFiles, fileName, preferredEntryPath);
    const normalized = this.normalizeObjectToUnitScene(raw.rawObject);
    return {
      ...normalized,
      ext: raw.ext,
      primaryModelPath: raw.primaryModelPath,
      textureCount: raw.textureCount,
    };
  }

  private async loadRawExtractedScene(
    extractedFiles: Record<string, Uint8Array>,
    fallbackFileName: string,
    preferredEntryPath?: string
  ): Promise<CachedRawScene> {
    const createdBlobUrls: string[] = [];

    type FileRec = { url: string; bytes: Uint8Array; ext: string; normPath: string; dir: string };
    const fileMap = new Map<string, FileRec>();
    const byBasename = new Map<string, FileRec[]>();
    const byStemNoExt = new Map<string, FileRec[]>();

    const registerEntry = (rawPath: string, bytes: Uint8Array) => {
      const normPath = normalizePath(rawPath);
      if (!normPath || normPath.endsWith('/') || normPath.includes('__MACOSX')) return;
      const ext = getExt(normPath);
      const blob = new Blob([bytes.slice().buffer], { type: guessMime(ext) });
      const url = URL.createObjectURL(blob);
      createdBlobUrls.push(url);
      const dir = dirName(normPath).toLowerCase();
      const rec: FileRec = { url, bytes, ext, normPath, dir };
      fileMap.set(normPath.toLowerCase(), rec);
      const bName = baseName(normPath).toLowerCase();
      const baseList = byBasename.get(bName) ?? [];
      baseList.push(rec);
      byBasename.set(bName, baseList);
      if (isTextureExt(ext)) {
        const stem = stripExt(bName);
        const stemList = byStemNoExt.get(stem) ?? [];
        stemList.push(rec);
        byStemNoExt.set(stem, stemList);
      }
    };

    for (const [path, bytes] of Object.entries(extractedFiles)) {
      registerEntry(path, bytes);
    }

    const modelCandidates: Array<{ normPath: string; ext: SupportedModelExt; bytes: Uint8Array; url: string; dir: string }> = [];
    fileMap.forEach((rec) => {
      if (MODEL_PRIORITY.includes(rec.ext as SupportedModelExt)) {
        modelCandidates.push({
          normPath: rec.normPath,
          ext: rec.ext as SupportedModelExt,
          bytes: rec.bytes,
          url: rec.url,
          dir: rec.dir,
        });
      }
    });

    if (modelCandidates.length === 0) {
      createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
      throw new Error(
        `Nessun file 3D trovato (.dae, .fbx, .obj, .glb, .gltf) dentro ${fallbackFileName}.`
      );
    }

    let primary = modelCandidates[0];
    if (preferredEntryPath) {
      const targetNorm = normalizePath(preferredEntryPath).toLowerCase();
      const exactModel = modelCandidates.find((c) => c.normPath.toLowerCase() === targetNorm);
      if (exactModel) {
        primary = exactModel;
      } else {
        const sufModel = modelCandidates.find(
          (c) =>
            c.normPath.toLowerCase().endsWith('/' + targetNorm) ||
            baseName(c.normPath).toLowerCase() === baseName(targetNorm)
        );
        if (sufModel) primary = sufModel;
      }
    } else {
      modelCandidates.sort((a, b) => {
        const prioA = MODEL_PRIORITY.indexOf(a.ext);
        const prioB = MODEL_PRIORITY.indexOf(b.ext);
        if (prioA !== prioB) return prioA - prioB;
        const penA = /collision|shadow|lod[1-9]|opencollada|multiple uvs/i.test(a.normPath) ? 1 : 0;
        const penB = /collision|shadow|lod[1-9]|opencollada|multiple uvs/i.test(b.normPath) ? 1 : 0;
        if (penA !== penB) return penA - penB;
        return b.bytes.byteLength - a.bytes.byteLength;
      });
      primary = modelCandidates[0];
    }

    let textureCount = 0;
    fileMap.forEach((rec) => {
      if (isTextureExt(rec.ext)) textureCount++;
    });

    const primaryDir = primary.dir;

    const pickBestRec = (list: FileRec[] | undefined): FileRec | null => {
      if (!list || list.length === 0) return null;
      if (list.length === 1) return list[0];
      const sameDir = list.find((r) => r.dir === primaryDir || (primaryDir && r.dir.startsWith(primaryDir + '/')));
      if (sameDir) return sameDir;
      const shared = list.find((r) => r.dir.includes('shared') || r.dir.endsWith('textures'));
      if (shared) return shared;
      return list[0];
    };

    const manager = new THREE.LoadingManager();
    let loadingFinished = false;
    let resolveAllLoads: (() => void) | null = null;
    const allLoadsPromise = new Promise<void>((resolve) => {
      resolveAllLoads = resolve;
    });

    manager.onLoad = () => {
      loadingFinished = true;
      resolveAllLoads?.();
    };

    manager.addHandler(/\.tga$/i, new TGALoader(manager));

    const resolveFromArchive = (rawUrl: string): string => {
      if (!rawUrl) return rawUrl;
      if (rawUrl.startsWith('data:')) return rawUrl;
      if (rawUrl.startsWith('blob:') && createdBlobUrls.includes(rawUrl)) return rawUrl;

      let cleaned = rawUrl;
      cleaned = cleaned.replace(/^blob:https?:\/\/[^/]+\//i, '');
      cleaned = cleaned.replace(/^https?:\/\/[^/]+\//i, '');
      try {
        cleaned = decodeURIComponent(cleaned);
      } catch {
        // Mantiene stringa originale
      }
      cleaned = normalizePath(cleaned.split('?')[0].split('#')[0]);
      cleaned = cleaned.replace(/^[a-zA-Z]:\//, '');
      const lower = cleaned.toLowerCase();

      if (primaryDir) {
        const localExact = fileMap.get(`${primaryDir}/${lower}`);
        if (localExact) return localExact.url;
      }

      const exact = fileMap.get(lower);
      if (exact) return exact.url;

      for (const [k, rec] of fileMap.entries()) {
        if (k.endsWith('/' + lower) || lower.endsWith('/' + k)) {
          if (!primaryDir || rec.dir === primaryDir || rec.dir.startsWith(primaryDir + '/')) {
            return rec.url;
          }
        }
      }

      const bName = baseName(lower);
      const byBase = pickBestRec(byBasename.get(bName));
      if (byBase) return byBase.url;

      const byStem = pickBestRec(byStemNoExt.get(stripExt(bName)));
      if (byStem) return byStem.url;

      if (bName === 'window01_com.png') {
        return assetUrl('models3d/shared/window01_com.png');
      }

      return 'data:,';
    };

    manager.setURLModifier(resolveFromArchive);

    let rawObject: THREE.Object3D;

    try {
      if (primary.ext === 'glb' || primary.ext === 'gltf') {
        const gltfLoader = new GLTFLoader(manager);
        gltfLoader.setDRACOLoader(this.getDraco());
        const gltf = await gltfLoader.loadAsync(primary.url);
        rawObject = gltf.scene;
      } else if (primary.ext === 'dae') {
        const colladaLoader = new ColladaLoader(manager);
        const xmlText = strFromU8(primary.bytes);
        const dae = colladaLoader.parse(xmlText, '');
        if (!dae?.scene) {
          throw new Error('Il file .dae non contiene una scena 3D valida.');
        }
        rawObject = dae.scene;
      } else if (primary.ext === 'fbx') {
        const fbxLoader = new FBXLoader(manager);
        rawObject = fbxLoader.parse(primary.bytes.slice().buffer, '');
      } else {
        const objLoader = new OBJLoader(manager);
        const targetStem = stripExt(baseName(primary.normPath)).toLowerCase();
        let mtlRec: FileRec | undefined;
        fileMap.forEach((rec) => {
          if (rec.ext === 'mtl') {
            if (stripExt(baseName(rec.normPath)).toLowerCase() === targetStem) {
              mtlRec = rec;
            } else if (!mtlRec) {
              mtlRec = rec;
            }
          }
        });
        if (mtlRec) {
          const mtlLoader = new MTLLoader(manager);
          const materials = mtlLoader.parse(strFromU8(mtlRec.bytes), '');
          materials.preload();
          objLoader.setMaterials(materials);
        }
        rawObject = objLoader.parse(strFromU8(primary.bytes));
      }

      if (!loadingFinished) {
        await Promise.race([
          allLoadsPromise,
          new Promise<void>((r) => window.setTimeout(r, 2400)),
        ]);
      }
    } finally {
      window.setTimeout(() => {
        createdBlobUrls.forEach((u) => URL.revokeObjectURL(u));
      }, 3500);
    }

    return {
      rawObject,
      ext: primary.ext,
      primaryModelPath: primary.normPath,
      textureCount,
    };
  }
}

export function resetModels(){customMapAssets=new CustomMapAssetService()}
export let customMapAssets = new CustomMapAssetService();

import {assetUrl} from '../library';
import { BiomeType, cellIndex, inBounds, MapProp, PropType, TerrainType, VttMapDocument, WallType } from './schema';
export interface TileSlice {
  atlas: 'basic' | 'cave' | 'glace' | 'interior' | 'pkcenter' | 'secret';
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  keyWhite?: boolean;
}

class DriveAssetManager {
  private localImages = new Map<string, HTMLImageElement>();
  private remoteImages = new Map<string, HTMLImageElement>();
  private remoteFailed = new Set<string>();
  private cleanCache = new Map<string, HTMLCanvasElement>();
  private listeners = new Set<() => void>();
  private initialized = false;

  public onAssetLoad(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify(): void {
    this.listeners.forEach((cb) => cb());
  }

  public ensureCoreLoaded(): void {
    if (this.initialized || typeof Image === 'undefined') return;
    this.initialized = true;

    const localFiles: Record<string, string> = {
      basic: '/sprites/tilesets/basic.png',
      cave: '/sprites/tilesets/4g_tileset_grotte.png',
      glace: '/sprites/tilesets/4g_tileset_glace.png',
      interior: '/sprites/tilesets/4g_tileset_interieur.png',
      pkcenter: '/sprites/tilesets/pk_center.png',
      secret: '/sprites/tilesets/basessecrtes.png',
      water: '/sprites/autotiles/eauca.png',
      waterfall: '/sprites/autotiles/cascade_pod_by_yourii54.png',
      playerWalk: '/sprites/characters/player_m_walk.png',
      shadow: '/sprites/characters/0_ombre_translucide.png',
      doorSlide: '/sprites/characters/fx_sliding-door-side.png',
      doorElev: '/sprites/characters/door_elevator.png',
      computer: '/sprites/characters/fx_computer-screen.png',
      pokeball: '/sprites/characters/fx-pokeball.png',
      cutTree: '/sprites/characters/fx-cut-tree.png',
      smoke: '/sprites/characters/fx_smoke.png',
      warp: '/sprites/characters/fx_warp-01.png',
      fogBase: '/sprites/fogs/fog_base.png',
      fogUnderwater: '/sprites/fogs/fog_underwater.png',
    };

    for (const [key, src] of Object.entries(localFiles)) {
      const img = new Image();
      img.onload = () => this.notify();
      const url=assetUrl(src.slice(1)); if(!url)continue; img.src=url;
      this.localImages.set(key, img);
    }
  }

  public getLocalImage(key: string): HTMLImageElement | null {
    this.ensureCoreLoaded();
    const img = this.localImages.get(key);
    if (!img || !img.complete || img.naturalWidth === 0) return null;
    return img;
  }

  /**
   * Restituisce l’URL privato temporaneo per le icone 32x32 del Pokédex.
   */
  public getDriveIconUrl(dexId: number): string | null {
    const pad = String(dexId).padStart(3, '0');
    const id = assetUrl('icons/'+pad+'.png');
    if (!id) return null;
    return id;
  }

  /**
   * Risolve la chiave migliore per lo spritesheet overworld 4x4 nella cartella Drive `characters`.
   */
  public resolveOverworldKey(dexId: number, form = 'regular', shiny = false): string | null {
    const pad = String(dexId).padStart(3, '0');
    const candidates: string[] = [];
    const cleanForm = form.toLowerCase();

    if (cleanForm.includes('female') || cleanForm === 'f') {
      if (shiny) candidates.push(`${pad}fs_0`);
      candidates.push(`${pad}f_0`);
    }
    if (cleanForm.includes('alola')) {
      if (shiny) candidates.push(`${pad}as_0`, `${pad}_1s`);
      candidates.push(`${pad}a_0`, `${pad}_1`);
    }
    if (cleanForm.includes('mega')) {
      if (shiny) candidates.push(`${pad}ms_0`, `${pad}_1s`);
      candidates.push(`${pad}m_0`, `${pad}_1`);
    }

    if (shiny) {
      candidates.push(`${pad}s_0`, `${pad}s_1`);
    }
    candidates.push(`${pad}_0`, `z_b${dexId}`);

    for (const k of candidates) {
      if (assetUrl('overworld/'+k+'.png')) return k;
    }
    return null;
  }

  /**
   * Restituisce (o avvia il caricamento di) lo spritesheet 4x4 overworld del Pokémon dal Drive.
   */
  public getPokemonOverworldSheet(
    dexId: number,
    form = 'regular',
    shiny = false
  ): HTMLImageElement | null {
    const key = this.resolveOverworldKey(dexId, form, shiny);
    if (!key) return null;
    const spriteUrl = assetUrl('overworld/'+key+'.png');
    if (!spriteUrl) return null;

    const existing = this.remoteImages.get(key);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    if (this.remoteFailed.has(key)) return null;

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => this.notify();
    img.onerror = () => {
      this.remoteFailed.add(key);
      this.remoteImages.delete(key);
    };
    img.src = spriteUrl;
    this.remoteImages.set(key, img);
    return null;
  }

  /**
   * Estrae e memorizza una porzione del tileset rimuovendo (con flood-fill dai bordi)
   * l'eventuale sfondo bianco opaco #ffffff tipico dei tileset RPG Maker XP.
   */
  public getCleanTileSprite(slice: TileSlice): HTMLCanvasElement | null {
    const img = this.getLocalImage(slice.atlas);
    if (!img) return null;

    const cacheKey = `${slice.atlas}:${slice.sx}:${slice.sy}:${slice.sw}:${slice.sh}:${slice.keyWhite ? 1 : 0}`;
    const cached = this.cleanCache.get(cacheKey);
    if (cached) return cached;

    const c = document.createElement('canvas');
    c.width = slice.sw;
    c.height = slice.sh;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, slice.sx, slice.sy, slice.sw, slice.sh, 0, 0, slice.sw, slice.sh);

    if (slice.keyWhite) {
      try {
        const imgData = ctx.getImageData(0, 0, slice.sw, slice.sh);
        const data = imgData.data;
        const w = slice.sw;
        const h = slice.sh;
        const visited = new Uint8Array(w * h);
        const queue: number[] = [];

        const isNearWhite = (idx: number) => {
          const p = idx * 4;
          return data[p + 3] > 0 && data[p] >= 246 && data[p + 1] >= 246 && data[p + 2] >= 246;
        };

        for (let x = 0; x < w; x++) {
          const top = x;
          const bot = (h - 1) * w + x;
          if (isNearWhite(top)) { visited[top] = 1; queue.push(top); }
          if (isNearWhite(bot)) { visited[bot] = 1; queue.push(bot); }
        }
        for (let y = 0; y < h; y++) {
          const left = y * w;
          const right = y * w + (w - 1);
          if (isNearWhite(left) && !visited[left]) { visited[left] = 1; queue.push(left); }
          if (isNearWhite(right) && !visited[right]) { visited[right] = 1; queue.push(right); }
        }

        let head = 0;
        while (head < queue.length) {
          const cur = queue[head++];
          data[cur * 4 + 3] = 0;
          const cx = cur % w;
          const cy = Math.floor(cur / w);
          const nbrs = [
            cx > 0 ? cur - 1 : -1,
            cx < w - 1 ? cur + 1 : -1,
            cy > 0 ? cur - w : -1,
            cy < h - 1 ? cur + w : -1,
          ];
          for (const n of nbrs) {
            if (n >= 0 && !visited[n] && isNearWhite(n)) {
              visited[n] = 1;
              queue.push(n);
            }
          }
        }
        ctx.putImageData(imgData, 0, 0);
      } catch {
        // Fallback silenzioso se canvas tainted
      }
    }

    this.cleanCache.set(cacheKey, c);
    return c;
  }
}

export function resetSprites(){driveAssets=new DriveAssetManager()}
export let driveAssets = new DriveAssetManager();

function cellHash(x: number, y: number): number {
  return ((x * 73856093) ^ (y * 19349663)) >>> 0;
}

/**
 * Converte la rotazione dell'entità nella riga RPG Maker XP (0=Giù, 1=Sinistra, 2=Destra, 3=Su).
 * Nel nostro schema 2D, angle=0 punta verso +Y (Sud/Giù).
 */
export function rotationToRpgRow(rotationRad: number, isCameraYaw = false): 0 | 1 | 2 | 3 {
  // Per camera spawn yaw: yaw=0 guarda Nord (-Y), quindi invertiamo +PI
  const raw = isCameraYaw ? -rotationRad + Math.PI : rotationRad;
  const norm = ((raw % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  // 0 = Sud (+Y), PI/2 = Est (+X), PI = Nord (-Y), 3PI/2 = Ovest (-X)
  if (norm >= Math.PI * 0.25 && norm < Math.PI * 0.75) return 2; // Right
  if (norm >= Math.PI * 0.75 && norm < Math.PI * 1.25) return 3; // Up
  if (norm >= Math.PI * 1.25 && norm < Math.PI * 1.75) return 1; // Left
  return 0; // Down
}

/**
 * Disegna un frame da uno spritesheet 4x4 (personaggi/Pokémon overworld) con ombra morbida.
 */
export function drawRpgCharacterFrame(
  ctx: CanvasRenderingContext2D,
  sheet: HTMLImageElement,
  dirRow: 0 | 1 | 2 | 3,
  walkFrame: number,
  cx: number,
  cy: number,
  targetSize: number,
  drawShadow = true
): void {
  const fw = sheet.naturalWidth / 4;
  const fh = sheet.naturalHeight / 4;
  if (fw <= 0 || fh <= 0) return;

  if (drawShadow) {
    const shImg = driveAssets.getLocalImage('shadow');
    if (shImg) {
      ctx.drawImage(shImg, cx - targetSize * 0.34, cy + targetSize * 0.1, targetSize * 0.68, targetSize * 0.34);
    }
  }

  const col = ((walkFrame % 4) + 4) % 4;
  const aspect = fw / fh;
  const drawH = targetSize;
  const drawW = drawH * aspect;

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    sheet,
    col * fw,
    dirRow * fh,
    fw,
    fh,
    cx - drawW / 2,
    cy - drawH * 0.7,
    drawW,
    drawH
  );
}

/**
 * Disegna una cella di pavimento usando i tileset ufficiali Drive (con autotile acqua animato).
 */
export function drawDriveTerrainTile(
  ctx: CanvasRenderingContext2D,
  map: VttMapDocument,
  cx: number,
  cy: number,
  px: number,
  py: number,
  cellPx: number,
  animTick: number
): boolean {
  const idx = cellIndex(cx, cy, map.grid.cols);
  const t = map.terrain[idx];
  const h = cellHash(cx, cy);

  if (t === TerrainType.WATER) {
    const waterImg = driveAssets.getLocalImage('water');
    if (!waterImg) return false;
    const frame = animTick % 4;
    // Centro acqua animata dell'autotile eauca.png (4 frame da 96px di larghezza)
    ctx.drawImage(
      waterImg,
      frame * 96 + 32,
      64,
      32,
      32,
      px,
      py,
      cellPx + 0.5,
      cellPx + 0.5
    );
    // Sottile bordo riva lungo le celle non-acqua
    const { cols, rows } = map.grid;
    const isWater = (nx: number, ny: number) =>
      inBounds(nx, ny, map.grid) && map.terrain[ny * cols + nx] === TerrainType.WATER;
    ctx.fillStyle = '#8d6e53';
    const rim = Math.max(2, cellPx * 0.1);
    if (!isWater(cx, cy - 1)) ctx.fillRect(px, py, cellPx + 0.5, rim);
    if (!isWater(cx, cy + 1)) ctx.fillRect(px, py + cellPx - rim, cellPx + 0.5, rim);
    if (!isWater(cx - 1, cy)) ctx.fillRect(px, py, rim, cellPx + 0.5);
    if (!isWater(cx + 1, cy)) ctx.fillRect(px + cellPx - rim, py, rim, cellPx + 0.5);
    return true;
  }

  let slice: TileSlice | null = null;
  switch (t) {
    case TerrainType.GRASS: {
      const col = h % 11 === 0 ? 1 : h % 17 === 0 ? 2 : 0;
      slice = { atlas: 'basic', sx: col * 32, sy: 0, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.MOSS: {
      // Erba alta scura / fitta da foresta
      const grassBase: TileSlice = { atlas: 'basic', sx: 0, sy: 0, sw: 32, sh: 32 };
      const tallTuft: TileSlice = { atlas: 'basic', sx: 0, sy: 32, sw: 32, sh: 32, keyWhite: true };
      const baseSpr = driveAssets.getCleanTileSprite(grassBase);
      const tuftSpr = driveAssets.getCleanTileSprite(tallTuft);
      if (baseSpr && tuftSpr) {
        ctx.drawImage(baseSpr, px, py, cellPx + 0.5, cellPx + 0.5);
        ctx.drawImage(tuftSpr, px, py, cellPx + 0.5, cellPx + 0.5);
        return true;
      }
      slice = { atlas: 'basic', sx: 4 * 32, sy: 0, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.DIRT: {
      const { cols } = map.grid;
      const isDirt = (nx: number, ny: number) =>
        inBounds(nx, ny, map.grid) && map.terrain[ny * cols + nx] === TerrainType.DIRT;
      const L = isDirt(cx - 1, cy);
      const R = isDirt(cx + 1, cy);
      const U = isDirt(cx, cy - 1);
      const D = isDirt(cx, cy + 1);
      const sxCol = !L && R ? 0 : L && !R ? 2 : 1;
      const syRow = !U && D ? 2 : U && !D ? 4 : 3;
      slice = { atlas: 'basic', sx: sxCol * 32, sy: syRow * 32, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.STONE: {
      const { cols } = map.grid;
      const isStone = (nx: number, ny: number) =>
        inBounds(nx, ny, map.grid) && map.terrain[ny * cols + nx] === TerrainType.STONE;
      const L = isStone(cx - 1, cy);
      const R = isStone(cx + 1, cy);
      const U = isStone(cx, cy - 1);
      const D = isStone(cx, cy + 1);
      const sxCol = !L && R ? 0 : L && !R ? 2 : 1;
      const syRow = !U && D ? 5 : U && !D ? 7 : 6;
      slice = { atlas: 'basic', sx: sxCol * 32, sy: syRow * 32, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.CAVE_FLOOR: {
      // Pavimento grotta 4g: pietra calda o ardesia con sassolini
      const variant = h % 12 === 0 ? 4 : 1;
      const row = variant === 4 ? 2 : 2;
      slice = { atlas: 'cave', sx: variant * 32, sy: row * 32, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.ROCK: {
      slice = { atlas: 'cave', sx: 1 * 32, sy: 7 * 32, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.SNOW: {
      slice = { atlas: 'basic', sx: 1 * 32, sy: 96 * 32, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.ICE: {
      slice = { atlas: 'glace', sx: 6 * 32, sy: 6 * 32, sw: 32, sh: 32 };
      break;
    }
    case TerrainType.LAB_FLOOR: {
      // Stanza bianca-crema Pokémon Center/Lab o pavimento scuro stazione
      if (map.biome === BiomeType.STATION) {
        const alt = (cx + cy) % 2 === 0 ? 2 : 3;
        slice = { atlas: 'interior', sx: alt * 32, sy: 33 * 32, sw: 32, sh: 32 };
      } else {
        slice = { atlas: 'interior', sx: 2 * 32, sy: 33 * 32, sw: 32, sh: 32 };
      }
      break;
    }
    case TerrainType.LAB_GRATE: {
      slice = { atlas: 'interior', sx: 6 * 32, sy: 54 * 32, sw: 32, sh: 32 };
      break;
    }
    default:
      return false;
  }

  if (!slice) return false;
  const img = driveAssets.getLocalImage(slice.atlas);
  if (!img) return false;
  ctx.drawImage(img, slice.sx, slice.sy, slice.sw, slice.sh, px, py, cellPx + 0.5, cellPx + 0.5);
  return true;
}

/**
 * Disegna un muro 2D usando i veri tile rocciosi / laboratori Pokémon con faccia frontale verso sud.
 */
export function drawDriveWallTile(
  ctx: CanvasRenderingContext2D,
  map: VttMapDocument,
  cx: number,
  cy: number,
  px: number,
  py: number,
  cellPx: number
): boolean {
  const { cols, rows } = map.grid;
  const wt = map.walls[cy * cols + cx];
  if (wt === WallType.NONE) return false;

  const southOpen = cy < rows - 1 && map.walls[(cy + 1) * cols + cx] === WallType.NONE;
  let slice: TileSlice;

  if (wt === WallType.CAVE_ROCK) {
    slice = southOpen
      ? { atlas: 'cave', sx: 1 * 32, sy: 3 * 32, sw: 32, sh: 32 }
      : { atlas: 'cave', sx: 5 * 32, sy: 17 * 32, sw: 32, sh: 32 };
  } else if (wt === WallType.BULKHEAD) {
    slice = southOpen
      ? { atlas: 'interior', sx: 1 * 32, sy: 6 * 32, sw: 32, sh: 32 }
      : { atlas: 'interior', sx: 1 * 32, sy: 5 * 32, sw: 32, sh: 32 };
  } else if (wt === WallType.REINFORCED) {
    slice = southOpen
      ? { atlas: 'interior', sx: 4 * 32, sy: 65 * 32, sw: 32, sh: 32 }
      : { atlas: 'interior', sx: 4 * 32, sy: 64 * 32, sw: 32, sh: 32 };
  } else {
    // CLIFF
    const nearSnow =
      inBounds(cx, cy + 1, map.grid) && map.terrain[(cy + 1) * cols + cx] === TerrainType.SNOW;
    if (nearSnow) {
      slice = southOpen
        ? { atlas: 'glace', sx: 1 * 32, sy: 16 * 32, sw: 32, sh: 32 }
        : { atlas: 'glace', sx: 4 * 32, sy: 2 * 32, sw: 32, sh: 32 };
    } else {
      slice = southOpen
        ? { atlas: 'basic', sx: 1 * 32, sy: 31 * 32, sw: 32, sh: 32 }
        : { atlas: 'basic', sx: 1 * 32, sy: 30 * 32, sw: 32, sh: 32 };
    }
  }

  const img = driveAssets.getLocalImage(slice.atlas);
  if (!img) return false;
  ctx.drawImage(img, slice.sx, slice.sy, slice.sw, slice.sh, px, py, cellPx + 0.5, cellPx + 0.5);
  return true;
}

/**
 * Disegna i prop 2D usando gli sprite reali dalla cartella Drive (con key-white automatico).
 * Ritorna true se lo sprite Drive è stato disegnato, false per lasciare il fallback vettoriale.
 */
export function drawDriveProp(
  ctx: CanvasRenderingContext2D,
  prop: MapProp,
  px: number,
  py: number,
  cellPx: number,
  animTick: number,
  isSelected: boolean
): boolean {
  const s = prop.scale * cellPx;
  ctx.save();
  ctx.translate(px, py);

  const drawShadowOval = (w: number, h: number, oy = 0.28) => {
    ctx.fillStyle = 'rgba(0,0,0,0.34)';
    ctx.beginPath();
    ctx.ellipse(0, h * oy, w * 0.42, h * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
  };

  const drawSliceCentered = (slice: TileSlice, wMult: number, hMult: number, anchorY = 0.58) => {
    const spr = driveAssets.getCleanTileSprite(slice);
    if (!spr) return false;
    const dw = s * wMult;
    const dh = dw * (slice.sh / slice.sw) * hMult;
    drawShadowOval(dw, dh, 0.22);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(spr, -dw / 2, -dh * anchorY, dw, dh);
    return true;
  };

  let drawn = false;

  switch (prop.type) {
    case PropType.PINE:
      // Albero conifera lussureggiante da basic.png (4..6, r88..91)
      drawn = drawSliceCentered(
        { atlas: 'basic', sx: 128, sy: 88 * 32, sw: 96, sh: 128, keyWhite: true },
        2.15,
        1.0,
        0.65
      );
      break;
    case PropType.OAK:
      // Grande quercia classica Pokémon (3..5, r92..95)
      drawn = drawSliceCentered(
        { atlas: 'basic', sx: 96, sy: 2966, sw: 96, sh: 106, keyWhite: true },
        2.35,
        1.0,
        0.64
      );
      break;
    case PropType.SHRUB:
      drawn = drawSliceCentered(
        { atlas: 'basic', sx: 64, sy: 32, sw: 32, sh: 32, keyWhite: true },
        1.05,
        1.0,
        0.55
      );
      break;
    case PropType.BOULDER:
      drawn = drawSliceCentered(
        { atlas: 'basic', sx: 96, sy: 32, sw: 32, sh: 32, keyWhite: true },
        1.1,
        1.0,
        0.55
      );
      break;
    case PropType.STALAGMITE:
      drawn = drawSliceCentered(
        { atlas: 'cave', sx: 0, sy: 12 * 32, sw: 64, sh: 64, keyWhite: false },
        1.35,
        1.0,
        0.58
      );
      break;
    case PropType.CRYSTAL:
      drawn = drawSliceCentered(
        { atlas: 'glace', sx: 128, sy: 11 * 32, sw: 32, sh: 64, keyWhite: true },
        0.95,
        1.0,
        0.65
      );
      break;
    case PropType.PILLAR:
      drawn = drawSliceCentered(
        { atlas: 'cave', sx: 192, sy: 12 * 32, sw: 64, sh: 64, keyWhite: false },
        1.3,
        1.0,
        0.6
      );
      break;
    case PropType.SIGNPOST:
      drawn = drawSliceCentered(
        { atlas: 'basic', sx: 128, sy: 96, sw: 32, sh: 32, keyWhite: true },
        1.0,
        1.0,
        0.55
      );
      break;
    case PropType.FALLEN_LOG: {
      const cutImg = driveAssets.getLocalImage('cutTree');
      if (cutImg) {
        const fw = cutImg.naturalWidth / 4;
        const fh = cutImg.naturalHeight / 4;
        const dw = s * 1.45;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(cutImg, 0, 0, fw, fh, -dw / 2, -dw * 0.55, dw, dw);
        drawn = true;
      }
      break;
    }
    case PropType.CRATE:
      drawn = drawSliceCentered(
        { atlas: 'interior', sx: 66, sy: 2192, sw: 48, sh: 56, keyWhite: true },
        1.15,
        1.0,
        0.6
      );
      break;
    case PropType.SERVER_RACK:
      // Capsula/cilindro scientifico blu luminoso (-- PLANQUE TEAM --)
      drawn = drawSliceCentered(
        { atlas: 'interior', sx: 192, sy: 1896, sw: 64, sh: 108, keyWhite: true },
        1.35,
        1.0,
        0.68
      );
      break;
    case PropType.LAB_TABLE:
      drawn = drawSliceCentered(
        { atlas: 'interior', sx: 64, sy: 640, sw: 64, sh: 32, keyWhite: true },
        1.75,
        1.0,
        0.52
      );
      break;
    case PropType.CONSOLE: {
      const compImg = driveAssets.getLocalImage('computer');
      if (compImg) {
        const fw = compImg.naturalWidth / 4;
        const fh = compImg.naturalHeight / 4;
        const col = animTick % 4;
        const dw = s * 1.35;
        const dh = dw * (fh / fw);
        drawShadowOval(dw, dh, 0.25);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(compImg, col * fw, fh, fw, fh, -dw / 2, -dh * 0.62, dw, dh);
        drawn = true;
      }
      break;
    }
    case PropType.DOOR_BULKHEAD: {
      const doorImg = driveAssets.getLocalImage('doorSlide');
      if (doorImg) {
        const fw = doorImg.naturalWidth / 4;
        const fh = doorImg.naturalHeight / 4;
        const st = prop.state ?? 'closed';
        const frameCol = st === 'open' ? 3 : 0;
        const frameRow = st === 'open' ? 2 : 0;
        ctx.rotate(-prop.rotation);
        const dw = s * 1.4;
        const dh = dw * (fh / fw);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(doorImg, frameCol * fw, frameRow * fh, fw, fh, -dw / 2, -dh * 0.55, dw, dh);
        drawn = true;
      }
      break;
    }
    case PropType.LANTERN: {
      const pbImg = driveAssets.getLocalImage('pokeball');
      if (pbImg) {
        const fw = pbImg.naturalWidth / 4;
        const fh = pbImg.naturalHeight / 4;
        const dw = s * 1.05;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(pbImg, 0, 0, fw, fh, -dw / 2, -dw * 0.55, dw, dw);
        drawn = true;
      }
      break;
    }
    case PropType.CAMPFIRE: {
      const smokeImg = driveAssets.getLocalImage('smoke');
      if (smokeImg) {
        const fw = smokeImg.naturalWidth / 4;
        const fh = smokeImg.naturalHeight / 4;
        const col = animTick % 4;
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(0, 0, s * 0.16, 0, Math.PI * 2);
        ctx.fill();
        const dw = s * 1.1;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(smokeImg, col * fw, fh * 2, fw, fh, -dw / 2, -dw * 0.85, dw, dw);
        drawn = true;
      }
      break;
    }
    default:
      drawn = false;
  }

  if (drawn && isSelected) {
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
  return drawn;
}

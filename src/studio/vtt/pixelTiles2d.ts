import { TerrainType, WallType } from './schema';

/**
 * Genera sprite 16x16 in stile pixel-art classico GBA per il rendering 2D.
 * Tutti i tile sono disegnati proceduralmente su offscreen canvas senza asset esterni.
 */
export interface PixelTileAtlas {
  terrain: Record<TerrainType, HTMLCanvasElement>;
  walls: Record<Exclude<WallType, typeof WallType.NONE>, HTMLCanvasElement>;
}

function makeTile(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  return { canvas, ctx };
}

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

export function createPixelTileAtlas(): PixelTileAtlas {
  // GRASS — erba verde smeraldo stile percorsi classici GBA
  const grass = makeTile();
  px(grass.ctx, 0, 0, 16, 16, '#70c850');
  px(grass.ctx, 2, 3, 2, 1, '#50a838');
  px(grass.ctx, 3, 2, 1, 2, '#50a838');
  px(grass.ctx, 10, 5, 2, 1, '#88e068');
  px(grass.ctx, 9, 11, 2, 1, '#50a838');
  px(grass.ctx, 10, 10, 1, 2, '#50a838');
  px(grass.ctx, 4, 12, 1, 1, '#88e068');
  px(grass.ctx, 13, 13, 2, 1, '#50a838');
  px(grass.ctx, 6, 6, 1, 1, '#88e068');

  // MOSS — erba alta / sottobosco profondo
  const moss = makeTile();
  px(moss.ctx, 0, 0, 16, 16, '#48a048');
  px(moss.ctx, 1, 2, 3, 2, '#347c38');
  px(moss.ctx, 8, 1, 2, 2, '#60b858');
  px(moss.ctx, 11, 6, 3, 2, '#347c38');
  px(moss.ctx, 3, 9, 3, 2, '#347c38');
  px(moss.ctx, 7, 12, 2, 2, '#60b858');
  px(moss.ctx, 2, 3, 1, 1, '#60b858');
  px(moss.ctx, 12, 13, 2, 1, '#347c38');

  // DIRT — sentiero ocra sabbioso
  const dirt = makeTile();
  px(dirt.ctx, 0, 0, 16, 16, '#e8c878');
  px(dirt.ctx, 2, 2, 2, 1, '#d0a858');
  px(dirt.ctx, 11, 4, 2, 1, '#f4dc98');
  px(dirt.ctx, 6, 7, 2, 2, '#d0a858');
  px(dirt.ctx, 13, 11, 2, 1, '#d0a858');
  px(dirt.ctx, 3, 13, 2, 1, '#f4dc98');
  px(dirt.ctx, 9, 12, 1, 1, '#b88e44');
  px(dirt.ctx, 1, 8, 1, 1, '#f4dc98');

  // WATER — acqua azzurra con riflessi pixelati orizzontali
  const water = makeTile();
  px(water.ctx, 0, 0, 16, 16, '#3898e8');
  px(water.ctx, 1, 3, 5, 1, '#78c8f8');
  px(water.ctx, 2, 4, 3, 1, '#58b0f0');
  px(water.ctx, 9, 7, 5, 1, '#78c8f8');
  px(water.ctx, 10, 8, 3, 1, '#58b0f0');
  px(water.ctx, 3, 12, 4, 1, '#78c8f8');
  px(water.ctx, 12, 2, 2, 1, '#2878c8');
  px(water.ctx, 1, 10, 3, 1, '#2878c8');

  // CAVE_FLOOR — pavimento grotta caldo sienna stile FireRed / Emerald
  const cave = makeTile();
  px(cave.ctx, 0, 0, 16, 16, '#c8a070');
  px(cave.ctx, 0, 0, 16, 1, '#d8b484');
  px(cave.ctx, 3, 3, 3, 2, '#b08458');
  px(cave.ctx, 4, 3, 1, 1, '#d8b484');
  px(cave.ctx, 10, 5, 2, 2, '#b08458');
  px(cave.ctx, 2, 11, 3, 1, '#9c7048');
  px(cave.ctx, 11, 12, 3, 2, '#b08458');
  px(cave.ctx, 7, 8, 2, 1, '#d8b484');
  px(cave.ctx, 13, 2, 1, 1, '#9c7048');

  // STONE — lastre di pietra cittadine classiche
  const stone = makeTile();
  px(stone.ctx, 0, 0, 16, 16, '#b8c2cc');
  px(stone.ctx, 0, 0, 16, 1, '#d8e0e8');
  px(stone.ctx, 0, 0, 1, 16, '#d8e0e8');
  px(stone.ctx, 0, 7, 16, 1, '#7f8b96');
  px(stone.ctx, 7, 0, 1, 8, '#7f8b96');
  px(stone.ctx, 0, 15, 16, 1, '#7f8b96');
  px(stone.ctx, 15, 8, 1, 8, '#7f8b96');
  px(stone.ctx, 3, 3, 2, 1, '#d8e0e8');
  px(stone.ctx, 10, 11, 2, 1, '#a0abb5');

  // LAB_FLOOR — pavimento laboratorio bianco/azzurro pulito
  const lab = makeTile();
  px(lab.ctx, 0, 0, 16, 16, '#e8f1f8');
  px(lab.ctx, 0, 0, 8, 8, '#f4f9fd');
  px(lab.ctx, 8, 8, 8, 8, '#f4f9fd');
  px(lab.ctx, 0, 7, 16, 1, '#b8cde0');
  px(lab.ctx, 7, 0, 1, 16, '#b8cde0');
  px(lab.ctx, 0, 15, 16, 1, '#9db7cf');
  px(lab.ctx, 15, 0, 1, 16, '#9db7cf');

  // LAB_GRATE — griglia metallica azzurro-acciaio
  const grate = makeTile();
  px(grate.ctx, 0, 0, 16, 16, '#7a98b3');
  for (let y = 1; y < 16; y += 4) {
    px(grate.ctx, 0, y, 16, 2, '#5c7892');
    px(grate.ctx, 0, y + 2, 16, 1, '#9eb8cf');
  }
  px(grate.ctx, 7, 0, 2, 16, '#9eb8cf');
  px(grate.ctx, 0, 0, 1, 16, '#486078');
  px(grate.ctx, 15, 0, 1, 16, '#486078');

  // ROCK — roccia montana grigio-azzurra a strati
  const rock = makeTile();
  px(rock.ctx, 0, 0, 16, 16, '#9ca4ae');
  px(rock.ctx, 2, 2, 4, 2, '#b8c0c8');
  px(rock.ctx, 9, 4, 5, 2, '#808892');
  px(rock.ctx, 1, 9, 5, 2, '#808892');
  px(rock.ctx, 8, 11, 4, 2, '#b8c0c8');
  px(rock.ctx, 5, 6, 2, 1, '#68707a');
  px(rock.ctx, 12, 13, 2, 1, '#68707a');

  // SNOW — neve bianca luminosa con ombre azzurrine
  const snow = makeTile();
  px(snow.ctx, 0, 0, 16, 16, '#f4f9ff');
  px(snow.ctx, 2, 4, 3, 1, '#cfe4f7');
  px(snow.ctx, 10, 9, 4, 1, '#cfe4f7');
  px(snow.ctx, 5, 13, 3, 1, '#dcebfa');
  px(snow.ctx, 12, 3, 1, 1, '#ffffff');
  px(snow.ctx, 4, 8, 1, 1, '#ffffff');

  // ICE — ghiaccio ciano brillante con riflesso diagonale
  const ice = makeTile();
  px(ice.ctx, 0, 0, 16, 16, '#80dcf5');
  px(ice.ctx, 2, 2, 3, 1, '#d4f7ff');
  px(ice.ctx, 3, 3, 3, 1, '#d4f7ff');
  px(ice.ctx, 4, 4, 3, 1, '#b0eeff');
  px(ice.ctx, 10, 9, 3, 1, '#d4f7ff');
  px(ice.ctx, 11, 10, 2, 1, '#b0eeff');
  px(ice.ctx, 0, 15, 16, 1, '#58b8dc');
  px(ice.ctx, 15, 0, 1, 16, '#58b8dc');

  // VOID fallback
  const voidTile = makeTile();
  px(voidTile.ctx, 0, 0, 16, 16, '#1a222c');

  // Pareti GBA con bordo superiore arrotondato e parete frontale
  const caveWall = makeTile();
  px(caveWall.ctx, 0, 0, 16, 16, '#7a5436');
  px(caveWall.ctx, 0, 0, 16, 10, '#8f6644');
  px(caveWall.ctx, 1, 1, 14, 7, '#a37852');
  px(caveWall.ctx, 2, 2, 5, 2, '#b88b62');
  px(caveWall.ctx, 9, 4, 4, 2, '#b88b62');
  px(caveWall.ctx, 0, 10, 16, 2, '#5e3e26');
  px(caveWall.ctx, 0, 12, 16, 4, '#4d321d');
  px(caveWall.ctx, 2, 13, 4, 1, '#6e4c30');
  px(caveWall.ctx, 10, 14, 4, 1, '#6e4c30');

  const bulkhead = makeTile();
  px(bulkhead.ctx, 0, 0, 16, 16, '#5278a0');
  px(bulkhead.ctx, 0, 0, 16, 9, '#dce8f4');
  px(bulkhead.ctx, 1, 1, 14, 6, '#eef5fc');
  px(bulkhead.ctx, 3, 2, 4, 3, '#9cd8f8');
  px(bulkhead.ctx, 9, 2, 4, 3, '#9cd8f8');
  px(bulkhead.ctx, 0, 9, 16, 2, '#29b6f6');
  px(bulkhead.ctx, 0, 11, 16, 1, '#fbbf24');
  px(bulkhead.ctx, 0, 12, 16, 4, '#466a90');

  const reinforced = makeTile();
  px(reinforced.ctx, 0, 0, 16, 16, '#3e5874');
  px(reinforced.ctx, 1, 1, 14, 8, '#66829e');
  px(reinforced.ctx, 2, 2, 5, 6, '#7e9ab5');
  px(reinforced.ctx, 9, 2, 5, 6, '#7e9ab5');
  px(reinforced.ctx, 0, 10, 16, 6, '#2f455c');
  px(reinforced.ctx, 2, 12, 12, 2, '#4a6785');

  const cliff = makeTile();
  px(cliff.ctx, 0, 0, 16, 16, '#626b75');
  px(cliff.ctx, 0, 0, 16, 9, '#7d8792');
  px(cliff.ctx, 1, 1, 14, 6, '#949ea8');
  px(cliff.ctx, 2, 2, 4, 2, '#b0b8c0');
  px(cliff.ctx, 9, 3, 5, 2, '#b0b8c0');
  px(cliff.ctx, 0, 9, 16, 2, '#4e5660');
  px(cliff.ctx, 0, 11, 16, 5, '#404852');
  px(cliff.ctx, 3, 12, 3, 2, '#5c6670');
  px(cliff.ctx, 10, 13, 3, 2, '#5c6670');

  return {
    terrain: {
      [TerrainType.VOID]: voidTile.canvas,
      [TerrainType.CAVE_FLOOR]: cave.canvas,
      [TerrainType.STONE]: stone.canvas,
      [TerrainType.LAB_FLOOR]: lab.canvas,
      [TerrainType.LAB_GRATE]: grate.canvas,
      [TerrainType.GRASS]: grass.canvas,
      [TerrainType.MOSS]: moss.canvas,
      [TerrainType.DIRT]: dirt.canvas,
      [TerrainType.ROCK]: rock.canvas,
      [TerrainType.SNOW]: snow.canvas,
      [TerrainType.ICE]: ice.canvas,
      [TerrainType.WATER]: water.canvas,
    },
    walls: {
      [WallType.CAVE_ROCK]: caveWall.canvas,
      [WallType.BULKHEAD]: bulkhead.canvas,
      [WallType.REINFORCED]: reinforced.canvas,
      [WallType.CLIFF]: cliff.canvas,
    },
  };
}

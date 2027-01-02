import * as THREE from 'three';

export interface ProceduralTextureSet {
  toonRamp: THREE.DataTexture;
  rockWallMap: THREE.CanvasTexture;
  rockWallBump: THREE.CanvasTexture;
  bulkheadMap: THREE.CanvasTexture;
  bulkheadBump: THREE.CanvasTexture;
  cliffMap: THREE.CanvasTexture;
  terrainDetailMap: THREE.CanvasTexture;
  terrainBumpMap: THREE.CanvasTexture;
  labFloorMap: THREE.CanvasTexture;
  labGrateMap: THREE.CanvasTexture;
  screenMap: THREE.CanvasTexture;
  ceilingRockMap: THREE.CanvasTexture;
  ceilingLabMap: THREE.CanvasTexture;
  waterNormalLikeMap: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  leafCanopyMap: THREE.CanvasTexture;
  woodCrateMap: THREE.CanvasTexture;
  stoneTrimMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(size = 256): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function pseudoRand(i: number): number {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function configureTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(8, Math.max(1, maxAnisotropy));

  // Rampa cel-shading morbida a 5 toni (stile diorama Nintendo Switch Let's Go / SwSh)
  const rampData = new Uint8Array([
    118, 118, 118, 255,
    158, 158, 158, 255,
    198, 198, 198, 255,
    232, 232, 232, 255,
    255, 255, 255, 255,
  ]);
  const toonRamp = new THREE.DataTexture(rampData, 5, 1, THREE.RGBAFormat);
  toonRamp.minFilter = THREE.NearestFilter;
  toonRamp.magFilter = THREE.NearestFilter;
  toonRamp.generateMipmaps = false;
  toonRamp.needsUpdate = true;

  // 1. Parete caverna stilizzata calda (strati Kanto Rock Tunnel / Let's Go)
  const rockA = makeCanvas(256);
  const rockB = makeCanvas(256);
  const rockGrad = rockA.ctx.createLinearGradient(0, 0, 0, 256);
  rockGrad.addColorStop(0, '#b38b65');
  rockGrad.addColorStop(0.5, '#97714e');
  rockGrad.addColorStop(1, '#755336');
  rockA.ctx.fillStyle = rockGrad;
  rockA.ctx.fillRect(0, 0, 256, 256);
  rockB.ctx.fillStyle = '#808080';
  rockB.ctx.fillRect(0, 0, 256, 256);

  const bands = [
    { y: 0, h: 42, col: '#b89069' },
    { y: 42, h: 52, col: '#9b7350' },
    { y: 94, h: 44, col: '#aa825c' },
    { y: 138, h: 56, col: '#8a6443' },
    { y: 194, h: 62, col: '#795638' },
  ];
  bands.forEach((b) => {
    rockA.ctx.fillStyle = b.col;
    rockA.ctx.fillRect(0, b.y, 256, b.h);
    rockA.ctx.fillStyle = 'rgba(255,244,220,0.24)';
    rockA.ctx.fillRect(0, b.y, 256, 5);
    rockA.ctx.fillStyle = 'rgba(42,24,10,0.24)';
    rockA.ctx.fillRect(0, b.y + b.h - 4, 256, 4);
    rockB.ctx.fillStyle = '#9e9e9e';
    rockB.ctx.fillRect(0, b.y + 3, 256, b.h - 7);
  });
  for (let i = 0; i < 34; i++) {
    const x = pseudoRand(i * 3) * 236;
    const y = pseudoRand(i * 3 + 1) * 236;
    const w = 18 + pseudoRand(i * 3 + 2) * 40;
    const h = 10 + pseudoRand(i * 7) * 18;
    const light = pseudoRand(i * 11) > 0.45;
    rockA.ctx.fillStyle = light ? 'rgba(255,238,210,0.2)' : 'rgba(54,32,16,0.2)';
    rockA.ctx.beginPath();
    rockA.ctx.roundRect(x, y, w, h, 6);
    rockA.ctx.fill();
    rockB.ctx.fillStyle = light ? '#b0b0b0' : '#6a6a6a';
    rockB.ctx.beginPath();
    rockB.ctx.roundRect(x, y, w, h, 6);
    rockB.ctx.fill();
  }

  // 2. Parete stazione scientifica Silph / Pokémon Center Switch (bianco ceramico, fascia ciano + zoccolo)
  const bulkA = makeCanvas(256);
  const bulkB = makeCanvas(256);
  bulkA.ctx.fillStyle = '#eef4fa';
  bulkA.ctx.fillRect(0, 0, 256, 256);
  bulkB.ctx.fillStyle = '#888888';
  bulkB.ctx.fillRect(0, 0, 256, 256);

  bulkA.ctx.fillStyle = '#ffffff';
  bulkA.ctx.beginPath();
  bulkA.ctx.roundRect(12, 16, 108, 128, 12);
  bulkA.ctx.roundRect(136, 16, 108, 128, 12);
  bulkA.ctx.fill();
  bulkA.ctx.fillStyle = '#4e759c';
  bulkA.ctx.fillRect(0, 174, 256, 82);
  bulkA.ctx.fillStyle = '#29b6f6';
  bulkA.ctx.fillRect(0, 152, 256, 16);
  bulkA.ctx.fillStyle = '#fbbf24';
  bulkA.ctx.fillRect(0, 168, 256, 6);

  bulkA.ctx.strokeStyle = '#6f8ca8';
  bulkA.ctx.lineWidth = 4;
  bulkA.ctx.beginPath();
  bulkA.ctx.roundRect(12, 16, 108, 128, 12);
  bulkA.ctx.roundRect(136, 16, 108, 128, 12);
  bulkA.ctx.stroke();

  bulkA.ctx.fillStyle = '#bde6fd';
  bulkA.ctx.beginPath();
  bulkA.ctx.roundRect(28, 36, 76, 46, 8);
  bulkA.ctx.roundRect(152, 36, 76, 46, 8);
  bulkA.ctx.fill();
  bulkA.ctx.fillStyle = 'rgba(255,255,255,0.72)';
  bulkA.ctx.fillRect(36, 42, 26, 9);
  bulkA.ctx.fillRect(160, 42, 26, 9);

  // Viti / giunti pannello in stile Pulito Switch
  bulkA.ctx.fillStyle = '#8aa4be';
  [24, 108, 148, 232].forEach((vx) => {
    bulkA.ctx.beginPath();
    bulkA.ctx.arc(vx, 130, 3.2, 0, Math.PI * 2);
    bulkA.ctx.fill();
  });

  bulkB.ctx.strokeStyle = '#505050';
  bulkB.ctx.lineWidth = 4;
  bulkB.ctx.strokeRect(12, 16, 108, 128);
  bulkB.ctx.strokeRect(136, 16, 108, 128);

  // 3. Parete rocciosa alpina stilizzata (Switch Sword/Shield Crown Tundra / Mt. Moon)
  const cliff = makeCanvas(256);
  cliff.ctx.fillStyle = '#8893a2';
  cliff.ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 44) {
    cliff.ctx.fillStyle = y % 88 === 0 ? '#9aa5b5' : '#7a8594';
    cliff.ctx.fillRect(0, y, 256, 44);
    cliff.ctx.fillStyle = 'rgba(255,255,255,0.24)';
    cliff.ctx.fillRect(0, y, 256, 5);
    cliff.ctx.fillStyle = 'rgba(30,41,59,0.18)';
    cliff.ctx.fillRect(0, y + 40, 256, 4);
  }
  for (let i = 0; i < 42; i++) {
    const x = pseudoRand(i * 5) * 236;
    const y = pseudoRand(i * 5 + 1) * 236;
    const w = 16 + pseudoRand(i * 5 + 2) * 34;
    const h = 12 + pseudoRand(i * 5 + 3) * 18;
    cliff.ctx.fillStyle = pseudoRand(i * 7) > 0.5 ? 'rgba(255,255,255,0.18)' : 'rgba(35,45,60,0.16)';
    cliff.ctx.beginPath();
    cliff.ctx.roundRect(x, y, w, h, 5);
    cliff.ctx.fill();
  }

  // 4. Dettaglio terreno stilizzato Switch (ciuffetti morbidi e grana pittorica neutra moltiplicata ai vertex colors)
  const tDetail = makeCanvas(256);
  const tBump = makeCanvas(256);
  tDetail.ctx.fillStyle = '#fafafa';
  tDetail.ctx.fillRect(0, 0, 256, 256);
  tBump.ctx.fillStyle = '#808080';
  tBump.ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    const x = pseudoRand(i * 4) * 256;
    const y = pseudoRand(i * 4 + 1) * 256;
    const r = 2.5 + pseudoRand(i * 4 + 2) * 7;
    const v = 234 + Math.floor(pseudoRand(i * 4 + 3) * 21);
    tDetail.ctx.fillStyle = `rgb(${v},${v},${v})`;
    tDetail.ctx.beginPath();
    tDetail.ctx.arc(x, y, r, 0, Math.PI * 2);
    tDetail.ctx.fill();

    if (i % 4 === 0) {
      tDetail.ctx.strokeStyle = 'rgba(220,226,232,0.55)';
      tDetail.ctx.lineWidth = 1.6;
      tDetail.ctx.beginPath();
      tDetail.ctx.moveTo(x - 3, y);
      tDetail.ctx.lineTo(x - 1, y - 5);
      tDetail.ctx.moveTo(x + 2, y);
      tDetail.ctx.lineTo(x + 4, y - 4);
      tDetail.ctx.stroke();

      tBump.ctx.fillStyle = '#929292';
      tBump.ctx.beginPath();
      tBump.ctx.arc(x, y, r * 0.7, 0, Math.PI * 2);
      tBump.ctx.fill();
    }
  }

  // 5. Pavimento lab pulito (quadratoni chiari stile Poké Center / Silph Switch)
  const labFloor = makeCanvas(256);
  labFloor.ctx.fillStyle = '#f1f6fb';
  labFloor.ctx.fillRect(0, 0, 256, 256);
  labFloor.ctx.fillStyle = '#e0ebf5';
  labFloor.ctx.fillRect(0, 0, 128, 128);
  labFloor.ctx.fillRect(128, 128, 128, 128);
  labFloor.ctx.strokeStyle = '#b4cade';
  labFloor.ctx.lineWidth = 4;
  labFloor.ctx.strokeRect(2, 2, 124, 124);
  labFloor.ctx.strokeRect(130, 2, 124, 124);
  labFloor.ctx.strokeRect(2, 130, 124, 124);
  labFloor.ctx.strokeRect(130, 130, 124, 124);
  labFloor.ctx.fillStyle = 'rgba(56,189,248,0.16)';
  labFloor.ctx.fillRect(10, 10, 16, 16);
  labFloor.ctx.fillRect(138, 138, 16, 16);

  // 6. Griglia tecnica celeste-acciaio
  const labGrate = makeCanvas(256);
  labGrate.ctx.fillStyle = '#8aa7bf';
  labGrate.ctx.fillRect(0, 0, 256, 256);
  labGrate.ctx.fillStyle = '#6c8ba6';
  for (let y = 0; y < 256; y += 20) {
    labGrate.ctx.fillRect(0, y, 256, 6);
  }
  for (let x = 0; x < 256; x += 32) {
    labGrate.ctx.fillRect(x, 0, 6, 256);
  }

  // 7. Schermo console diagnostico Silph Switch
  const scr = makeCanvas(256);
  scr.ctx.fillStyle = '#0ea5e9';
  scr.ctx.fillRect(0, 0, 256, 256);
  scr.ctx.fillStyle = '#0369a1';
  scr.ctx.fillRect(10, 10, 236, 236);
  scr.ctx.strokeStyle = '#38bdf8';
  scr.ctx.lineWidth = 3;
  scr.ctx.strokeRect(14, 14, 228, 228);
  scr.ctx.strokeStyle = '#e0f2fe';
  scr.ctx.lineWidth = 4;
  scr.ctx.beginPath();
  for (let x = 22; x <= 234; x += 10) {
    const yy = 128 + Math.sin(x * 0.08) * 32;
    if (x === 22) scr.ctx.moveTo(x, yy);
    else scr.ctx.lineTo(x, yy);
  }
  scr.ctx.stroke();
  scr.ctx.fillStyle = '#fde047';
  scr.ctx.beginPath();
  scr.ctx.arc(42, 42, 12, 0, Math.PI * 2);
  scr.ctx.fill();
  scr.ctx.fillStyle = '#34d399';
  scr.ctx.fillRect(68, 34, 110, 14);
  scr.ctx.fillStyle = 'rgba(224,242,254,0.45)';
  scr.ctx.fillRect(28, 188, 72, 12);
  scr.ctx.fillRect(112, 188, 108, 12);

  // 8. Soffitto caverna caldo indigo-brunastro
  const ceilRock = makeCanvas(256);
  ceilRock.ctx.fillStyle = '#4e3f3b';
  ceilRock.ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 64; i++) {
    const x = pseudoRand(i * 6) * 256;
    const y = pseudoRand(i * 6 + 1) * 256;
    const r = 12 + pseudoRand(i * 6 + 2) * 28;
    ceilRock.ctx.fillStyle = pseudoRand(i * 3) > 0.5 ? 'rgba(130,104,90,0.35)' : 'rgba(38,30,36,0.3)';
    ceilRock.ctx.beginPath();
    ceilRock.ctx.arc(x, y, r, 0, Math.PI * 2);
    ceilRock.ctx.fill();
  }

  // 9. Soffitto stazione luminoso bianco-ciano
  const ceilLab = makeCanvas(256);
  ceilLab.ctx.fillStyle = '#d4e2ee';
  ceilLab.ctx.fillRect(0, 0, 256, 256);
  ceilLab.ctx.strokeStyle = '#92b0c9';
  ceilLab.ctx.lineWidth = 6;
  ceilLab.ctx.strokeRect(4, 4, 248, 248);
  ceilLab.ctx.fillStyle = '#f8fcff';
  ceilLab.ctx.beginPath();
  ceilLab.ctx.roundRect(56, 106, 144, 44, 10);
  ceilLab.ctx.fill();

  // 10. Onde acqua stilizzate Switch
  const water = makeCanvas(256);
  water.ctx.fillStyle = '#808080';
  water.ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 96; i++) {
    const x = pseudoRand(i * 8) * 240;
    const y = pseudoRand(i * 8 + 1) * 256;
    const w = 24 + pseudoRand(i * 8 + 2) * 48;
    water.ctx.fillStyle = pseudoRand(i * 3) > 0.5 ? 'rgba(255,255,255,0.32)' : 'rgba(40,40,40,0.18)';
    water.ctx.beginPath();
    water.ctx.roundRect(x, y, w, 6, 3);
    water.ctx.fill();
  }

  // 11. Corteccia albero stilizzata Switch (Let's Go Bosco Smeraldo)
  const barkC = makeCanvas(256);
  barkC.ctx.fillStyle = '#8d5b34';
  barkC.ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 24) {
    barkC.ctx.fillStyle = x % 48 === 0 ? '#794a27' : '#9c683d';
    barkC.ctx.fillRect(x, 0, 14, 256);
  }
  for (let i = 0; i < 36; i++) {
    const x = pseudoRand(i * 9) * 240;
    const y = pseudoRand(i * 9 + 1) * 230;
    const h = 22 + pseudoRand(i * 9 + 2) * 44;
    barkC.ctx.fillStyle = pseudoRand(i * 3) > 0.5 ? 'rgba(255,220,180,0.2)' : 'rgba(45,22,8,0.24)';
    barkC.ctx.beginPath();
    barkC.ctx.roundRect(x, y, 7, h, 3);
    barkC.ctx.fill();
  }

  // 12. Chioma fogliame Switch dipinta a macchie morbide
  const leafC = makeCanvas(256);
  leafC.ctx.fillStyle = '#ffffff';
  leafC.ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 120; i++) {
    const x = pseudoRand(i * 7) * 256;
    const y = pseudoRand(i * 7 + 1) * 256;
    const r = 10 + pseudoRand(i * 7 + 2) * 20;
    const light = pseudoRand(i * 13) > 0.45;
    leafC.ctx.fillStyle = light ? 'rgba(255,255,255,0.45)' : 'rgba(205,225,205,0.5)';
    leafC.ctx.beginPath();
    leafC.ctx.arc(x, y, r, 0, Math.PI * 2);
    leafC.ctx.fill();
  }

  // 13. Assi cassa cargo / cartello Kanto Switch
  const woodC = makeCanvas(256);
  woodC.ctx.fillStyle = '#d48c46';
  woodC.ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 42) {
    woodC.ctx.fillStyle = y % 84 === 0 ? '#cc823b' : '#dc9752';
    woodC.ctx.fillRect(0, y, 256, 40);
    woodC.ctx.fillStyle = '#75441c';
    woodC.ctx.fillRect(0, y + 39, 256, 3);
  }
  woodC.ctx.strokeStyle = '#8b5324';
  woodC.ctx.lineWidth = 8;
  woodC.ctx.strokeRect(4, 4, 248, 248);

  // 14. Modanatura pietra / bordo architettonico Switch
  const stoneTrimC = makeCanvas(256);
  stoneTrimC.ctx.fillStyle = '#d8e2ec';
  stoneTrimC.ctx.fillRect(0, 0, 256, 256);
  stoneTrimC.ctx.fillStyle = '#b4c4d4';
  stoneTrimC.ctx.fillRect(0, 180, 256, 76);
  stoneTrimC.ctx.fillStyle = '#ffffff';
  stoneTrimC.ctx.fillRect(0, 0, 256, 16);

  const rockWallMap = configureTexture(rockA.canvas, THREE.SRGBColorSpace, aniso, 1, 1);
  const rockWallBump = configureTexture(rockB.canvas, THREE.NoColorSpace, aniso, 1, 1);
  const bulkheadMap = configureTexture(bulkA.canvas, THREE.SRGBColorSpace, aniso, 1, 1);
  const bulkheadBump = configureTexture(bulkB.canvas, THREE.NoColorSpace, aniso, 1, 1);
  const cliffMap = configureTexture(cliff.canvas, THREE.SRGBColorSpace, aniso, 1, 1);
  const terrainDetailMap = configureTexture(tDetail.canvas, THREE.SRGBColorSpace, aniso, 12, 10);
  const terrainBumpMap = configureTexture(tBump.canvas, THREE.NoColorSpace, aniso, 12, 10);
  const labFloorMap = configureTexture(labFloor.canvas, THREE.SRGBColorSpace, aniso, 14, 10);
  const labGrateMap = configureTexture(labGrate.canvas, THREE.SRGBColorSpace, aniso, 14, 10);
  const screenMap = configureTexture(scr.canvas, THREE.SRGBColorSpace, aniso, 1, 1);
  const ceilingRockMap = configureTexture(ceilRock.canvas, THREE.SRGBColorSpace, aniso, 10, 8);
  const ceilingLabMap = configureTexture(ceilLab.canvas, THREE.SRGBColorSpace, aniso, 14, 10);
  const waterNormalLikeMap = configureTexture(water.canvas, THREE.NoColorSpace, aniso, 10, 10);
  const barkMap = configureTexture(barkC.canvas, THREE.SRGBColorSpace, aniso, 1, 2);
  const leafCanopyMap = configureTexture(leafC.canvas, THREE.SRGBColorSpace, aniso, 2, 2);
  const woodCrateMap = configureTexture(woodC.canvas, THREE.SRGBColorSpace, aniso, 1, 1);
  const stoneTrimMap = configureTexture(stoneTrimC.canvas, THREE.SRGBColorSpace, aniso, 1, 1);

  const all: THREE.Texture[] = [
    toonRamp,
    rockWallMap,
    rockWallBump,
    bulkheadMap,
    bulkheadBump,
    cliffMap,
    terrainDetailMap,
    terrainBumpMap,
    labFloorMap,
    labGrateMap,
    screenMap,
    ceilingRockMap,
    ceilingLabMap,
    waterNormalLikeMap,
    barkMap,
    leafCanopyMap,
    woodCrateMap,
    stoneTrimMap,
  ];

  return {
    toonRamp,
    rockWallMap,
    rockWallBump,
    bulkheadMap,
    bulkheadBump,
    cliffMap,
    terrainDetailMap,
    terrainBumpMap,
    labFloorMap,
    labGrateMap,
    screenMap,
    ceilingRockMap,
    ceilingLabMap,
    waterNormalLikeMap,
    barkMap,
    leafCanopyMap,
    woodCrateMap,
    stoneTrimMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}

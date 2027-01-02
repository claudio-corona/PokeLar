import * as THREE from 'three';
import { PropType } from './schema';
import { ProceduralTextureSet } from './textures';

/**
 * Libreria di modelli 3D compositi in stile diorama Nintendo Switch (Let's Go / Sword & Shield).
 * Tutti i modelli hanno il pivot ancorato alla base (y = 0) così appoggiano esattamente
 * sulla heightmap del terreno senza mai fluttuare.
 */
export interface PropMaterialLibrary {
  bark: THREE.Material;
  pineLeaf: THREE.Material;
  pineLeafDark: THREE.Material;
  oakLeaf: THREE.Material;
  oakLeafLight: THREE.Material;
  rock: THREE.Material;
  stalagmite: THREE.Material;
  crystal: THREE.Material;
  steel: THREE.Material;
  darkSteel: THREE.Material;
  cyanTrim: THREE.Material;
  amberAccent: THREE.Material;
  pokeballRed: THREE.Material;
  pokeballWhite: THREE.Material;
  crateWood: THREE.Material;
  screen: THREE.Material;
  glassVial: THREE.Material;
  ember: THREE.Material;
  charcoal: THREE.Material;
  lanternGlow: THREE.Material;
  dispose: () => void;
}

export function createPropMaterials(textures: ProceduralTextureSet): PropMaterialLibrary {
  const ramp = textures.toonRamp;
  const bark = new THREE.MeshToonMaterial({
    color: 0xffffff,
    map: textures.barkMap,
    gradientMap: ramp,
  });
  const pineLeaf = new THREE.MeshToonMaterial({
    color: 0x39a952,
    map: textures.leafCanopyMap,
    gradientMap: ramp,
  });
  const pineLeafDark = new THREE.MeshToonMaterial({
    color: 0x267f3d,
    map: textures.leafCanopyMap,
    gradientMap: ramp,
  });
  const oakLeaf = new THREE.MeshToonMaterial({
    color: 0x58ca4c,
    map: textures.leafCanopyMap,
    gradientMap: ramp,
  });
  const oakLeafLight = new THREE.MeshToonMaterial({
    color: 0x7fe05e,
    map: textures.leafCanopyMap,
    gradientMap: ramp,
  });
  const rock = new THREE.MeshToonMaterial({
    color: 0xa2adb9,
    map: textures.cliffMap,
    gradientMap: ramp,
  });
  const stalagmite = new THREE.MeshToonMaterial({
    color: 0xb8906b,
    map: textures.rockWallMap,
    gradientMap: ramp,
  });
  const crystal = new THREE.MeshPhysicalMaterial({
    color: 0x38d4ff,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.78,
    roughness: 0.12,
    metalness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    flatShading: true,
  });
  const steel = new THREE.MeshStandardMaterial({
    color: 0xe6eff7,
    roughness: 0.34,
    metalness: 0.25,
  });
  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x3b5570,
    roughness: 0.42,
    metalness: 0.35,
  });
  const cyanTrim = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0284c7,
    emissiveIntensity: 0.65,
    roughness: 0.22,
    metalness: 0.2,
  });
  const amberAccent = new THREE.MeshStandardMaterial({
    color: 0xffa726,
    emissive: 0xd97706,
    emissiveIntensity: 0.22,
    roughness: 0.32,
    metalness: 0.2,
  });
  const pokeballRed = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.26,
    metalness: 0.08,
  });
  const pokeballWhite = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.28,
    metalness: 0.05,
  });
  const crateWood = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.woodCrateMap,
    roughness: 0.76,
    metalness: 0.04,
  });
  const screen = new THREE.MeshStandardMaterial({
    map: textures.screenMap,
    emissiveMap: textures.screenMap,
    emissive: new THREE.Color(0xffffff),
    emissiveIntensity: 1.0,
    roughness: 0.16,
    metalness: 0.08,
  });
  const glassVial = new THREE.MeshPhysicalMaterial({
    color: 0x67e8f9,
    emissive: 0x22d3ee,
    emissiveIntensity: 0.48,
    roughness: 0.08,
    metalness: 0.02,
    transparent: true,
    opacity: 0.84,
    clearcoat: 1,
  });
  const ember = new THREE.MeshToonMaterial({
    color: 0xff7b29,
    emissive: 0xff621a,
    emissiveIntensity: 1.4,
    gradientMap: ramp,
  });
  const charcoal = new THREE.MeshToonMaterial({ color: 0x4a403a, gradientMap: ramp });
  const lanternGlow = new THREE.MeshStandardMaterial({
    color: 0xfff59d,
    emissive: 0xffca28,
    emissiveIntensity: 1.45,
    roughness: 0.18,
    metalness: 0.05,
  });

  const all: THREE.Material[] = [
    bark,
    pineLeaf,
    pineLeafDark,
    oakLeaf,
    oakLeafLight,
    rock,
    stalagmite,
    crystal,
    steel,
    darkSteel,
    cyanTrim,
    amberAccent,
    pokeballRed,
    pokeballWhite,
    crateWood,
    screen,
    glassVial,
    ember,
    charcoal,
    lanternGlow,
  ];

  return {
    bark,
    pineLeaf,
    pineLeafDark,
    oakLeaf,
    oakLeafLight,
    rock,
    stalagmite,
    crystal,
    steel,
    darkSteel,
    cyanTrim,
    amberAccent,
    pokeballRed,
    pokeballWhite,
    crateWood,
    screen,
    glassVial,
    ember,
    charcoal,
    lanternGlow,
    dispose: () => {
      all.forEach((m) => m.dispose());
    },
  };
}

function setShadow(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

export function buildCompositeProp(
  type: PropType,
  mats: PropMaterialLibrary,
  seedId: string
): THREE.Group {
  const g = new THREE.Group();
  const s = hashSeed(seedId);

  switch (type) {
    case PropType.PINE: {
      // Tronco tornito stile Let's Go + 4 palchi morbidi con ciuffi
      const trunkProfile = [
        new THREE.Vector2(0.36, 0),
        new THREE.Vector2(0.24, 0.35),
        new THREE.Vector2(0.18, 1.4),
        new THREE.Vector2(0.1, 2.8),
      ];
      const trunk = new THREE.Mesh(new THREE.LatheGeometry(trunkProfile, 10), mats.bark);
      g.add(trunk);

      const tiers = [
        { y: 1.5, r: 1.24, h: 1.5, mat: mats.pineLeafDark },
        { y: 2.4, r: 1.0, h: 1.42, mat: mats.pineLeaf },
        { y: 3.25, r: 0.74, h: 1.22, mat: mats.pineLeafDark },
        { y: 4.02, r: 0.45, h: 1.02, mat: mats.pineLeaf },
      ];
      tiers.forEach((t, idx) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(t.r, t.h, 9), t.mat);
        cone.position.y = t.y;
        cone.rotation.y = idx * 0.65 + s * 0.8;
        g.add(cone);
      });
      setShadow(g);
      break;
    }

    case PropType.OAK: {
      // Quercia Kanto stile Let's Go con tronco curvo tornito e chioma a nuvole arrotondate
      const trunkProfile = [
        new THREE.Vector2(0.45, 0),
        new THREE.Vector2(0.3, 0.48),
        new THREE.Vector2(0.22, 1.55),
        new THREE.Vector2(0.18, 2.45),
      ];
      const trunk = new THREE.Mesh(new THREE.LatheGeometry(trunkProfile, 10), mats.bark);
      const branchA = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 1.35, 8), mats.bark);
      branchA.position.set(0.44, 2.15, 0.18);
      branchA.rotation.z = -0.68;
      const branchB = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.13, 1.25, 8), mats.bark);
      branchB.position.set(-0.42, 2.1, -0.22);
      branchB.rotation.z = 0.62;
      g.add(trunk, branchA, branchB);

      const lobes = [
        { x: 0, y: 3.12, z: 0, r: 1.18, mat: mats.oakLeaf },
        { x: 0.84, y: 2.78, z: 0.28, r: 0.84, mat: mats.oakLeafLight },
        { x: -0.8, y: 2.72, z: -0.34, r: 0.8, mat: mats.oakLeaf },
        { x: 0.18, y: 2.74, z: -0.78, r: 0.74, mat: mats.oakLeafLight },
        { x: -0.2, y: 3.65, z: 0.22, r: 0.74, mat: mats.oakLeafLight },
        { x: 0.28, y: 2.9, z: 0.75, r: 0.68, mat: mats.oakLeaf },
      ];
      lobes.forEach((l) => {
        const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(l.r, 1), l.mat);
        mesh.position.set(l.x, l.y, l.z);
        mesh.scale.set(1.04, 0.82, 1.04);
        mesh.rotation.set(s * 1.6, l.x + s, 0);
        g.add(mesh);
      });
      setShadow(g);
      break;
    }

    case PropType.SHRUB: {
      const parts = [
        { x: 0, y: 0.34, z: 0, r: 0.44, mat: mats.oakLeaf },
        { x: 0.3, y: 0.25, z: 0.18, r: 0.31, mat: mats.pineLeafDark },
        { x: -0.28, y: 0.23, z: -0.16, r: 0.29, mat: mats.oakLeafLight },
      ];
      parts.forEach((p) => {
        const m = new THREE.Mesh(new THREE.IcosahedronGeometry(p.r, 1), p.mat);
        m.position.set(p.x, p.y, p.z);
        m.scale.set(1.12, 0.78, 1.02);
        g.add(m);
      });
      setShadow(g);
      break;
    }

    case PropType.FALLEN_LOG: {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 2.25, 10), mats.bark);
      log.rotation.z = Math.PI / 2;
      log.position.y = 0.22;
      const mossCap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), mats.oakLeaf);
      mossCap.position.set(-0.2, 0.42, 0);
      mossCap.scale.set(2.4, 0.38, 1.15);
      const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.54, 7), mats.bark);
      stump.position.set(0.55, 0.46, 0.25);
      stump.rotation.x = 0.75;
      stump.rotation.z = -0.35;
      g.add(log, mossCap, stump);
      setShadow(g);
      break;
    }

    case PropType.BOULDER: {
      const main = new THREE.Mesh(new THREE.IcosahedronGeometry(0.68, 1), mats.rock);
      main.position.y = 0.42;
      main.scale.set(1.18, 0.78, 0.98);
      main.rotation.set(s, s * 3, 0.2);
      const sideA = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), mats.rock);
      sideA.position.set(0.48, 0.24, 0.22);
      sideA.scale.set(1.0, 0.72, 0.9);
      const sideB = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), mats.rock);
      sideB.position.set(-0.42, 0.18, -0.26);
      sideB.scale.set(1.15, 0.65, 0.85);
      g.add(main, sideA, sideB);
      setShadow(g);
      break;
    }

    case PropType.STALAGMITE: {
      const prof = [
        new THREE.Vector2(0.5, 0),
        new THREE.Vector2(0.36, 0.35),
        new THREE.Vector2(0.22, 0.95),
        new THREE.Vector2(0.05, 1.8),
      ];
      const main = new THREE.Mesh(new THREE.LatheGeometry(prof, 8), mats.stalagmite);
      const side = new THREE.Mesh(new THREE.ConeGeometry(0.18, 1.0, 7), mats.stalagmite);
      side.position.set(0.26, 0.48, 0.14);
      side.rotation.z = -0.16;
      const sideB = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.75, 6), mats.stalagmite);
      sideB.position.set(-0.22, 0.36, -0.14);
      sideB.rotation.z = 0.18;
      g.add(main, side, sideB);
      setShadow(g);
      break;
    }

    case PropType.CRYSTAL: {
      const rockBase = new THREE.Mesh(new THREE.IcosahedronGeometry(0.46, 1), mats.rock);
      rockBase.position.y = 0.16;
      rockBase.scale.set(1.22, 0.48, 1.12);
      g.add(rockBase);

      const shards = [
        { x: 0, y: 0.82, z: 0, r: 0.22, h: 1.54, rx: 0.06, rz: -0.05 },
        { x: 0.28, y: 0.56, z: 0.12, r: 0.15, h: 1.08, rx: 0.24, rz: -0.35 },
        { x: -0.25, y: 0.5, z: -0.15, r: 0.14, h: 0.95, rx: -0.26, rz: 0.32 },
        { x: 0.08, y: 0.42, z: -0.28, r: 0.11, h: 0.75, rx: -0.4, rz: -0.12 },
        { x: -0.14, y: 0.38, z: 0.26, r: 0.1, h: 0.68, rx: 0.38, rz: 0.24 },
      ];
      shards.forEach((sh) => {
        const prism = new THREE.Mesh(new THREE.ConeGeometry(sh.r, sh.h, 6), mats.crystal);
        prism.position.set(sh.x, sh.y, sh.z);
        prism.rotation.set(sh.rx, s * 2, sh.rz);
        g.add(prism);
      });
      setShadow(g, true, false);
      break;
    }

    case PropType.PILLAR: {
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.34, 0.98), mats.darkSteel);
      plinth.position.y = 0.17;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 2.75, 12), mats.steel);
      shaft.position.y = 1.68;
      const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.055, 8, 16), mats.cyanTrim);
      ringA.rotation.x = Math.PI / 2;
      ringA.position.y = 1.5;
      const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.045, 8, 16), mats.amberAccent);
      ringB.rotation.x = Math.PI / 2;
      ringB.position.y = 2.65;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.3, 1.02), mats.darkSteel);
      cap.position.y = 3.16;
      g.add(plinth, shaft, ringA, ringB, cap);
      setShadow(g);
      break;
    }

    case PropType.DOOR_BULKHEAD: {
      // Portale Silph / Pokémon Center Switch con telaio arrotondato, LED ciano e oblò luminosi
      const leftJamb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.95, 0.44), mats.darkSteel);
      leftJamb.position.set(-0.98, 1.475, 0);
      const rightJamb = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.95, 0.44), mats.darkSteel);
      rightJamb.position.set(0.98, 1.475, 0);
      const header = new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.54, 0.5), mats.steel);
      header.position.set(0, 2.86, 0);
      const cyanLed = new THREE.Mesh(new THREE.BoxGeometry(2.22, 0.1, 0.54), mats.cyanTrim);
      cyanLed.position.set(0, 2.62, 0);
      const leafL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.48, 0.18), mats.steel);
      leafL.position.set(-0.68, 1.24, 0);
      const leafR = new THREE.Mesh(new THREE.BoxGeometry(0.34, 2.48, 0.18), mats.steel);
      leafR.position.set(0.68, 1.24, 0);
      const glassL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.22), mats.glassVial);
      glassL.position.set(-0.68, 1.55, 0);
      const glassR = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.9, 0.22), mats.glassVial);
      glassR.position.set(0.68, 1.55, 0);
      const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.12, 12), mats.lanternGlow);
      beacon.position.set(0, 3.16, 0);
      g.add(leftJamb, rightJamb, header, cyanLed, leafL, leafR, glassL, glassR, beacon);
      setShadow(g);
      break;
    }

    case PropType.CONSOLE: {
      // Terminale diagnostico Silph Switch con schermo principale, tastiera e luce stato
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.88, 0.74), mats.darkSteel);
      base.position.y = 0.44;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.08, 0.8), mats.cyanTrim);
      trim.position.y = 0.14;
      const desk = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.12, 0.92), mats.steel);
      desk.position.set(0, 0.92, 0.06);
      desk.rotation.x = 0.14;
      const keyboard = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.34), mats.darkSteel);
      keyboard.position.set(-0.1, 0.99, 0.24);
      keyboard.rotation.x = 0.14;
      const pokeballDock = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.08, 12), mats.pokeballRed);
      pokeballDock.position.set(0.52, 0.99, 0.18);
      const monitorBack = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.66, 0.12), mats.darkSteel);
      monitorBack.position.set(0, 1.4, -0.18);
      monitorBack.rotation.x = -0.18;
      const screenPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 0.54), mats.screen);
      screenPanel.position.set(0, 1.4, -0.11);
      screenPanel.rotation.x = -0.18;
      const stand = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.38, 0.18), mats.steel);
      stand.position.set(0, 1.12, -0.2);
      g.add(base, trim, desk, keyboard, pokeballDock, monitorBack, screenPanel, stand);
      setShadow(g);
      break;
    }

    case PropType.LAB_TABLE: {
      const top = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.11, 1.0), mats.steel);
      top.position.y = 0.88;
      const trim = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.05, 1.04), mats.cyanTrim);
      trim.position.y = 0.84;
      const lowerShelf = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.06, 0.8), mats.darkSteel);
      lowerShelf.position.y = 0.28;
      const legGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.86, 8);
      [
        [-0.84, -0.36],
        [0.84, -0.36],
        [-0.84, 0.36],
        [0.84, 0.36],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(legGeo, mats.darkSteel);
        leg.position.set(lx, 0.43, lz);
        g.add(leg);
      });
      // Fiale & capsula Pokéball da ricerca sul tavolo
      const tray = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.06, 0.38), mats.darkSteel);
      tray.position.set(-0.42, 0.96, 0.06);
      const vialA = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.34, 10), mats.glassVial);
      vialA.position.set(-0.55, 1.15, 0.06);
      const vialB = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.46, 10), mats.glassVial);
      vialB.position.set(-0.35, 1.21, 0.06);
      const ballTop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.pokeballRed);
      ballTop.position.set(0.42, 1.04, 0.14);
      const ballBot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mats.pokeballWhite);
      ballBot.position.set(0.42, 1.04, 0.14);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.26), mats.amberAccent);
      lamp.position.set(0.58, 1.05, -0.18);
      g.add(top, trim, lowerShelf, tray, vialA, vialB, ballTop, ballBot, lamp);
      setShadow(g);
      break;
    }

    case PropType.SERVER_RACK: {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 2.28, 0.8), mats.darkSteel);
      body.position.y = 1.14;
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.12, 0.86), mats.steel);
      frame.position.y = 2.3;
      const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.94), mats.screen);
      screenFace.position.set(0, 1.52, 0.41);
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 0.06), mats.steel);
      vent.position.set(0, 0.52, 0.4);
      const stripL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.95, 0.06), mats.cyanTrim);
      stripL.position.set(-0.39, 1.12, 0.4);
      const stripR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.95, 0.06), mats.amberAccent);
      stripR.position.set(0.39, 1.12, 0.4);
      g.add(body, frame, screenFace, vent, stripL, stripR);
      setShadow(g);
      break;
    }

    case PropType.CRATE: {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.78, 0.88), mats.crateWood);
      box.position.y = 0.39;
      const ribTop = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.09, 0.94), mats.darkSteel);
      ribTop.position.y = 0.74;
      const ribBot = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.09, 0.94), mats.darkSteel);
      ribBot.position.y = 0.05;
      const latch = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10), mats.pokeballRed);
      latch.rotation.x = Math.PI / 2;
      latch.position.set(0, 0.48, 0.44);
      g.add(box, ribTop, ribBot, latch);
      setShadow(g);
      break;
    }

    case PropType.LANTERN: {
      // Lampione urbano stile Celadon / Luminopoli Switch
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.18, 10), mats.darkSteel);
      base.position.y = 0.09;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.065, 1.65, 8), mats.darkSteel);
      post.position.y = 0.9;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.055, 0.055), mats.darkSteel);
      arm.position.set(0.18, 1.68, 0);
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.11, 0.34, 8), mats.lanternGlow);
      cage.position.set(0.3, 1.48, 0);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.16, 8), mats.darkSteel);
      cap.position.set(0.3, 1.7, 0);
      g.add(base, post, arm, cage, cap);
      setShadow(g);
      break;
    }

    case PropType.CAMPFIRE: {
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const stone = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), mats.rock);
        stone.position.set(Math.cos(a) * 0.48, 0.1, Math.sin(a) * 0.48);
        stone.scale.set(1.12, 0.72, 0.92);
        g.add(stone);
      }
      const ashBed = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, 0.08, 12), mats.charcoal);
      ashBed.position.y = 0.04;
      const log1 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.78, 8), mats.bark);
      log1.position.y = 0.16;
      log1.rotation.z = 1.2;
      const log2 = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.78, 8), mats.bark);
      log2.position.y = 0.16;
      log2.rotation.x = 1.2;
      log2.rotation.y = 0.8;
      const flameOuter = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.64, 7), mats.ember);
      flameOuter.position.y = 0.39;
      flameOuter.name = 'animated_flame';
      const flameCore = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.4, 7), mats.lanternGlow);
      flameCore.position.y = 0.31;
      flameCore.name = 'animated_flame_core';
      g.add(ashBed, log1, log2, flameOuter, flameCore);
      setShadow(g, false, true);
      break;
    }

    case PropType.SIGNPOST: {
      // Cartello Percorso Kanto stile Let's Go con stemma Pokéball in cima
      const base = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), mats.rock);
      base.position.y = 0.1;
      base.scale.set(1.2, 0.6, 1.2);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.85, 8), mats.bark);
      pole.position.y = 0.92;
      const boardA = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.07), mats.crateWood);
      boardA.position.set(0.18, 1.5, 0.05);
      boardA.rotation.y = 0.18;
      const boardB = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.24, 0.07), mats.crateWood);
      boardB.position.set(-0.18, 1.18, -0.04);
      boardB.rotation.y = -0.45;
      const emblemTop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mats.pokeballRed);
      emblemTop.position.y = 1.9;
      const emblemBot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mats.pokeballWhite);
      emblemBot.position.y = 1.9;
      g.add(base, pole, boardA, boardB, emblemTop, emblemBot);
      setShadow(g);
      break;
    }
  }

  return g;
}

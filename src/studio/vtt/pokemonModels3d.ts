import * as THREE from 'three';
import { HUMAN_PLAYER_HEIGHT_M, PokemonSpecies } from './pokemonData';

/**
 * Genera modelli 3D procedurali cel-shaded per i primi 50 Pokémon,
 * normalizzando il bounding box verticale all'altezza reale in metri
 * rispetto al modello giocatore umano (1.70 m).
 */

function makeToon(colorHex: string, ramp: THREE.DataTexture): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({
    color: new THREE.Color(colorHex),
    gradientMap: ramp,
  });
}

function addEyes(
  parent: THREE.Object3D,
  xOffset: number,
  y: number,
  z: number,
  radius: number,
  eyeColor: string,
  ramp: THREE.DataTexture
): void {
  const whiteMat = new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap: ramp });
  const pupilMat = makeToon(eyeColor, ramp);
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x111827 });

  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(radius, 8, 8), whiteMat);
    eye.position.set(side * xOffset, y, z);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.62, 8, 8), pupilMat);
    pupil.position.set(side * xOffset, y, z + radius * 0.56);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.28, 6, 6), darkMat);
    dot.position.set(side * xOffset, y, z + radius * 0.85);
    const glint = new THREE.Mesh(new THREE.SphereGeometry(radius * 0.2, 6, 6), whiteMat);
    glint.position.set(side * xOffset + radius * 0.24, y + radius * 0.28, z + radius * 0.92);
    parent.add(eye, pupil, dot, glint);
  });
}

function addWings(
  parent: THREE.Object3D,
  span: number,
  height: number,
  y: number,
  z: number,
  outerMat: THREE.Material,
  innerMat: THREE.Material | null,
  style: 'bat' | 'dragon' | 'bird' | 'bug'
): void {
  [-1, 1].forEach((side) => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.25, y, z);

    if (style === 'bug') {
      const top = new THREE.Mesh(new THREE.CylinderGeometry(span * 0.48, span * 0.34, 0.05, 8), outerMat);
      top.rotation.x = Math.PI / 2;
      top.scale.set(1.15, 1, 0.82);
      top.position.set(side * span * 0.45, height * 0.2, 0);
      const low = new THREE.Mesh(new THREE.CylinderGeometry(span * 0.36, span * 0.26, 0.05, 8), innerMat ?? outerMat);
      low.rotation.x = Math.PI / 2;
      low.position.set(side * span * 0.35, -height * 0.22, -0.02);
      wing.add(top, low);
    } else if (style === 'bird') {
      const shape = new THREE.BoxGeometry(span * 0.95, height * 0.22, 0.42);
      const blade = new THREE.Mesh(shape, outerMat);
      blade.position.set(side * span * 0.42, 0.05, 0);
      blade.rotation.z = side * 0.22;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(height * 0.24, span * 0.5, 5), innerMat ?? outerMat);
      tip.rotation.z = -side * Math.PI * 0.46;
      tip.position.set(side * span * 0.9, 0.14, -0.02);
      wing.add(blade, tip);
    } else {
      const shape = new THREE.BoxGeometry(span, height * 0.72, 0.07);
      const web = new THREE.Mesh(shape, innerMat ?? outerMat);
      web.position.set(side * span * 0.48, height * 0.12, -0.05);
      web.rotation.z = side * 0.32;
      web.rotation.y = -side * 0.22;
      const bone = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, span * 1.1, 6), outerMat);
      bone.rotation.z = side * (Math.PI / 2 - 0.32);
      bone.position.set(side * span * 0.48, height * 0.35, -0.02);
      wing.add(web, bone);
    }
    parent.add(wing);
  });
}

function addFlameTail(
  tailTip: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  scale: number,
  ramp: THREE.DataTexture
): void {
  const outer = new THREE.Mesh(
    new THREE.ConeGeometry(0.16 * scale, 0.38 * scale, 6),
    new THREE.MeshToonMaterial({ color: 0xff621a, emissive: 0xff5212, emissiveIntensity: 1.4, gradientMap: ramp })
  );
  outer.position.set(x, y + 0.12 * scale, z);
  const core = new THREE.Mesh(
    new THREE.ConeGeometry(0.09 * scale, 0.24 * scale, 6),
    new THREE.MeshToonMaterial({ color: 0xfff176, emissive: 0xffd54f, emissiveIntensity: 1.6, gradientMap: ramp })
  );
  core.position.set(x, y + 0.08 * scale, z);
  tailTip.add(outer, core);
}

/**
 * Normalizza la scala del modello in modo che il bounding box verticale
 * corrisponda esattamente all'altezza reale in metri e la base tocchi y = 0.
 */
function normalizeToRealHeight(root: THREE.Group, targetHeightMeters: number, liftMeters = 0): void {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const curH = Math.max(0.01, size.y);
  const factor = targetHeightMeters / curH;

  const inner = new THREE.Group();
  while (root.children.length > 0) {
    inner.add(root.children[0]);
  }
  inner.scale.setScalar(factor);
  inner.position.set(-center.x * factor, -box.min.y * factor + liftMeters, -center.z * factor);
  root.add(inner);

  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });
}

export function buildPokemonModel3D(
  species: PokemonSpecies,
  ramp: THREE.DataTexture,
  shiny = false
): THREE.Group {
  const root = new THREE.Group();
  const pCol = shiny && species.shinyPrimary ? species.shinyPrimary : species.primaryColor;
  const aCol = shiny && species.shinyAccent ? species.shinyAccent : species.accentColor;

  const primary = makeToon(pCol, ramp);
  const secondary = makeToon(species.secondaryColor, ramp);
  const accent = makeToon(aCol, ramp);
  const cream = makeToon('#f5ebd1', ramp);
  const dark = makeToon('#2d333b', ramp);

  // Nota: i modelli guardano verso +Z in coordinate locali
  switch (species.archetype) {
    case 'quadruped_bulb': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.56, 12, 10), primary);
      body.scale.set(1.05, 0.78, 1.25);
      body.position.set(0, 0.45, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), primary);
      head.scale.set(1.12, 0.85, 0.95);
      head.position.set(0, 0.56, 0.58);
      root.add(body, head);

      [
        [-0.36, -0.35],
        [0.36, -0.35],
        [-0.38, 0.3],
        [0.38, 0.3],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.42, 8), primary);
        leg.position.set(lx, 0.21, lz);
        root.add(leg);
      });

      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.24, 5), primary);
        ear.position.set(side * 0.28, 0.92, 0.52);
        ear.rotation.z = -side * 0.22;
        root.add(ear);
      });

      // Bulbo / bocciolo / fiore sul dorso
      if (species.flowerBack === 'bulb') {
        const bulb = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.72, 8), secondary);
        bulb.position.set(0, 0.92, -0.1);
        root.add(bulb);
      } else if (species.flowerBack === 'bud') {
        const leaves = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.32, 0.18, 7), accent);
        leaves.position.set(0, 0.84, -0.1);
        const bud = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 8), secondary);
        bud.scale.set(1, 1.25, 1);
        bud.position.set(0, 1.1, -0.1);
        root.add(leaves, bud);
      } else if (species.flowerBack === 'flower') {
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 0.45, 7), makeToon('#8c5e3c', ramp));
        trunk.position.set(0, 0.95, -0.12);
        root.add(trunk);
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const petal = new THREE.Mesh(new THREE.SphereGeometry(0.34, 8, 6), secondary);
          petal.scale.set(1.2, 0.32, 0.82);
          petal.position.set(Math.cos(a) * 0.42, 1.18, -0.12 + Math.sin(a) * 0.42);
          petal.rotation.y = -a;
          root.add(petal);
        }
        const core = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), makeToon('#f5d142', ramp));
        core.position.set(0, 1.26, -0.12);
        root.add(core);
      }
      addEyes(root, 0.22, 0.62, 0.91, 0.095, species.eyeColor, ramp);
      break;
    }

    case 'biped_lizard':
    case 'dragon': {
      const isDragon = species.archetype === 'dragon';
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 10), primary);
      torso.scale.set(0.95, isDragon ? 1.28 : 1.18, 0.9);
      torso.position.set(0, 0.68, 0);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 8), secondary);
      belly.scale.set(0.82, 1.08, 0.52);
      belly.position.set(0, 0.66, 0.24);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), primary);
      head.scale.set(0.95, 0.9, 1.15);
      head.position.set(0, isDragon ? 1.42 : 1.25, 0.14);
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.36), primary);
      snout.position.set(0, isDragon ? 1.36 : 1.19, 0.42);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.15, 7), primary);
      tail.rotation.x = -Math.PI * 0.42;
      tail.position.set(0, 0.44, -0.62);
      root.add(torso, belly, head, snout, tail);

      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.13, 0.46, 8), primary);
        leg.position.set(side * 0.24, 0.23, 0);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.45, 7), primary);
        arm.position.set(side * 0.38, 0.85, 0.16);
        arm.rotation.z = side * 0.55;
        root.add(leg, arm);
      });

      if (species.hornSize) {
        [-1, 1].forEach((side) => {
          const horn = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.32 * species.hornSize!, 6), primary);
          horn.position.set(side * 0.14, isDragon ? 1.72 : 1.54, 0.02);
          horn.rotation.x = -0.35;
          root.add(horn);
        });
      }
      if (species.wings) {
        addWings(root, 1.15, 0.95, 1.05, -0.22, primary, accent, 'dragon');
      }
      if (species.flameTail) {
        addFlameTail(root, 0, 0.58, -1.12, isDragon ? 1.1 : 0.85, ramp);
      }
      addEyes(root, 0.16, isDragon ? 1.48 : 1.31, 0.42, 0.075, species.eyeColor, ramp);
      break;
    }

    case 'turtle': {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10), secondary);
      shell.scale.set(0.96, 1.05, 0.82);
      shell.position.set(0, 0.62, -0.1);
      const frontShell = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), accent);
      frontShell.scale.set(0.85, 0.95, 0.42);
      frontShell.position.set(0, 0.62, 0.24);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 10), primary);
      head.position.set(0, 1.16, 0.14);
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 8), primary);
      tail.scale.set(0.75, 0.95, 1.35);
      tail.position.set(0, 0.34, -0.56);
      root.add(shell, frontShell, head, tail);

      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.38, 8), primary);
        leg.position.set(side * 0.26, 0.19, 0.08);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.42, 8), primary);
        arm.position.set(side * 0.45, 0.72, 0.18);
        arm.rotation.z = side * 0.68;
        root.add(leg, arm);
      });

      if (species.shellCannons) {
        [-1, 1].forEach((side) => {
          const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.65, 8), makeToon('#cbd5e1', ramp));
          cannon.rotation.x = Math.PI * 0.36;
          cannon.position.set(side * 0.32, 1.1, -0.18);
          root.add(cannon);
        });
      }
      addEyes(root, 0.16, 1.2, 0.42, 0.085, species.eyeColor, ramp);
      break;
    }

    case 'mouse_electric':
    case 'pangolin':
    case 'rodent': {
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 10), primary);
      torso.scale.set(0.92, 1.12, 0.88);
      torso.position.set(0, 0.48, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), primary);
      head.position.set(0, 0.96, 0.08);
      root.add(torso, head);

      [-1, 1].forEach((side) => {
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), primary);
        foot.scale.set(0.85, 0.6, 1.3);
        foot.position.set(side * 0.2, 0.1, 0.12);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.32, 6), primary);
        arm.position.set(side * 0.34, 0.6, 0.14);
        arm.rotation.z = side * 0.65;
        root.add(foot, arm);

        if (species.earStyle === 'long') {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.56, 6), primary);
          ear.position.set(side * 0.24, 1.36, 0);
          ear.rotation.z = -side * 0.35;
          const tip = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 6), secondary);
          tip.position.set(side * 0.34, 1.56, 0);
          tip.rotation.z = -side * 0.35;
          root.add(ear, tip);
        } else {
          const ear = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), primary);
          ear.position.set(side * 0.28, 1.24, 0.02);
          root.add(ear);
        }

        if (species.archetype === 'mouse_electric') {
          const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), accent);
          cheek.position.set(side * 0.24, 0.88, 0.27);
          root.add(cheek);
        }
      });

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.55, 0.06), species.archetype === 'mouse_electric' ? primary : secondary);
      tail.position.set(0, 0.62, -0.45);
      tail.rotation.x = -0.5;
      root.add(tail);

      addEyes(root, 0.15, 1.0, 0.34, 0.075, species.eyeColor, ramp);
      break;
    }

    case 'bird': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 10), secondary);
      body.scale.set(0.88, 1.1, 1.05);
      body.position.set(0, 0.56, 0);
      const back = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), primary);
      back.position.set(0, 0.64, -0.14);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), primary);
      head.position.set(0, 1.0, 0.16);
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.28, 5), makeToon('#f5b041', ramp));
      beak.rotation.x = Math.PI / 2;
      beak.position.set(0, 0.96, 0.45);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.08, 0.58), accent);
      tail.position.set(0, 0.48, -0.54);
      tail.rotation.x = -0.25;
      root.add(body, back, head, beak, tail);

      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.34, 6), makeToon('#d99c52', ramp));
        leg.position.set(side * 0.16, 0.17, 0);
        root.add(leg);
      });
      if (species.hornSize) {
        const crest = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42 * species.hornSize, 5), accent);
        crest.position.set(0, 1.28, -0.04);
        crest.rotation.x = -0.65;
        root.add(crest);
      }
      addWings(root, 0.92, 0.5, 0.68, -0.05, primary, secondary, 'bird');
      addEyes(root, 0.14, 1.04, 0.35, 0.065, species.eyeColor, ramp);
      break;
    }

    case 'butterfly':
    case 'bee':
    case 'moth': {
      const torso = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), primary);
      torso.scale.set(0.88, 1.15, 0.85);
      torso.position.set(0, 0.66, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10), species.archetype === 'bee' ? primary : primary);
      head.position.set(0, 1.06, 0.08);
      root.add(torso, head);
      addWings(root, 0.98, 0.9, 0.78, -0.18, secondary, accent, 'bug');
      addEyes(root, 0.13, 1.08, 0.28, 0.09, species.eyeColor, ramp);
      break;
    }

    case 'bat': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), primary);
      body.position.set(0, 0.75, 0);
      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 5), primary);
        ear.position.set(side * 0.22, 1.14, 0);
        ear.rotation.z = -side * 0.24;
        root.add(ear);
      });
      root.add(body);
      addWings(root, 1.15, 0.82, 0.82, -0.1, primary, secondary, 'bat');
      if (species.dexId === 42) {
        const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.22, 0.22), dark);
        mouth.position.set(0, 0.66, 0.24);
        root.add(mouth);
      }
      break;
    }

    case 'caterpillar': {
      for (let i = 0; i < 4; i++) {
        const seg = new THREE.Mesh(new THREE.SphereGeometry(0.22 - i * 0.02, 8, 8), i === 0 ? primary : i % 2 === 0 ? primary : secondary);
        seg.position.set(0, 0.22 + (i === 0 ? 0.12 : 0), 0.34 - i * 0.28);
        root.add(seg);
      }
      addEyes(root, 0.11, 0.38, 0.48, 0.055, species.eyeColor, ramp);
      break;
    }

    case 'cocoon': {
      const pod = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.12, 6), primary);
      pod.position.y = 0.56;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.26, 0.3, 6), secondary);
      base.position.y = 0.15;
      root.add(pod, base);
      addEyes(root, 0.14, 0.58, 0.24, 0.06, species.eyeColor, ramp);
      break;
    }

    case 'serpent': {
      // Serpente arrotolato con collo eretto
      const coil1 = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.18, 8, 16), primary);
      coil1.rotation.x = Math.PI / 2;
      coil1.position.y = 0.18;
      const coil2 = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.15, 8, 14), secondary);
      coil2.rotation.x = Math.PI / 2;
      coil2.position.y = 0.42;
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 1.05, 8), primary);
      neck.position.set(0, 0.92, 0.2);
      neck.rotation.x = 0.15;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), primary);
      head.scale.set(1.0, 0.78, 1.28);
      head.position.set(0, 1.44, 0.35);
      root.add(coil1, coil2, neck, head);
      if (species.hornSize) {
        // Cappuccio Arbok
        const hood = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), primary);
        hood.scale.set(1.05, 1.15, 0.22);
        hood.position.set(0, 1.15, 0.12);
        const mark = new THREE.Mesh(new THREE.CircleGeometry(0.24, 10), accent);
        mark.position.set(0, 1.14, 0.26);
        root.add(hood, mark);
      }
      addEyes(root, 0.13, 1.48, 0.56, 0.06, species.eyeColor, ramp);
      break;
    }

    case 'fox': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 10, 10), primary);
      body.scale.set(0.82, 0.86, 1.32);
      body.position.set(0, 0.46, 0);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 10), primary);
      head.position.set(0, 0.86, 0.42);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.28, 6), primary);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, 0.8, 0.68);
      root.add(body, head, snout);
      [
        [-0.2, -0.3],
        [0.2, -0.3],
        [-0.2, 0.28],
        [0.2, 0.28],
      ].forEach(([lx, lz]) => {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.06, 0.46, 6), primary);
        leg.position.set(lx, 0.23, lz);
        root.add(leg);
      });
      const tailCount = Math.min(7, species.multiTails ?? 1);
      for (let i = 0; i < tailCount; i++) {
        const spread = (i - (tailCount - 1) / 2) * 0.28;
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.78, 6), i % 2 === 0 ? primary : secondary);
        tail.position.set(Math.sin(spread) * 0.35, 0.74, -0.58);
        tail.rotation.x = -0.78;
        tail.rotation.z = -spread;
        root.add(tail);
      }
      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.28, 5), primary);
        ear.position.set(side * 0.18, 1.16, 0.38);
        root.add(ear);
      });
      addEyes(root, 0.14, 0.88, 0.64, 0.06, species.eyeColor, ramp);
      break;
    }

    case 'nido_quad':
    case 'nido_biped': {
      const biped = species.archetype === 'nido_biped';
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.45, 10, 10), primary);
      body.scale.set(biped ? 1.05 : 0.95, biped ? 1.2 : 0.82, biped ? 0.95 : 1.2);
      body.position.set(0, biped ? 0.65 : 0.42, 0);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), secondary);
      belly.scale.set(0.85, 0.95, 0.46);
      belly.position.set(0, biped ? 0.62 : 0.38, biped ? 0.28 : 0.3);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 10, 10), primary);
      head.position.set(0, biped ? 1.26 : 0.56, biped ? 0.12 : 0.48);
      root.add(body, belly, head);
      if (biped) {
        [-1, 1].forEach((side) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.15, 0.46, 8), primary);
          leg.position.set(side * 0.28, 0.23, 0);
          const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.52, 7), primary);
          arm.position.set(side * 0.48, 0.88, 0.12);
          arm.rotation.z = side * 0.55;
          root.add(leg, arm);
        });
      } else {
        [
          [-0.28, -0.32],
          [0.28, -0.32],
          [-0.28, 0.26],
          [0.28, 0.26],
        ].forEach(([lx, lz]) => {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.34, 7), primary);
          leg.position.set(lx, 0.17, lz);
          root.add(leg);
        });
      }
      if (species.hornSize) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.4 * species.hornSize, 6), cream);
        horn.position.set(0, biped ? 1.48 : 0.78, biped ? 0.38 : 0.74);
        horn.rotation.x = 0.75;
        root.add(horn);
      }
      [-1, 1].forEach((side) => {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.42, 6), primary);
        ear.position.set(side * 0.26, biped ? 1.56 : 0.88, biped ? 0.06 : 0.42);
        ear.rotation.z = -side * 0.35;
        root.add(ear);
      });
      addEyes(root, 0.15, biped ? 1.3 : 0.62, biped ? 0.38 : 0.74, 0.075, species.eyeColor, ramp);
      break;
    }

    case 'fairy_round': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 12), primary);
      body.position.set(0, 0.58, 0);
      root.add(body);
      [-1, 1].forEach((side) => {
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), primary);
        foot.scale.set(0.9, 0.6, 1.25);
        foot.position.set(side * 0.24, 0.1, 0.12);
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.14, species.earStyle === 'long' ? 0.62 : 0.34, 6), primary);
        ear.position.set(side * 0.34, species.earStyle === 'long' ? 1.22 : 1.05, 0);
        ear.rotation.z = -side * 0.3;
        root.add(foot, ear);
      });
      if (species.wings) {
        addWings(root, 0.52, 0.44, 0.68, -0.45, secondary, null, 'bug');
      }
      addEyes(root, 0.2, 0.66, 0.46, 0.12, species.eyeColor, ramp);
      break;
    }

    case 'plant_bulb': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), primary);
      body.position.set(0, 0.42, 0);
      root.add(body);
      [-1, 1].forEach((side) => {
        const foot = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), primary);
        foot.position.set(side * 0.18, 0.11, 0.08);
        root.add(foot);
      });
      if (species.flowerBack === 'flower') {
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          const petal = new THREE.Mesh(new THREE.SphereGeometry(0.36, 8, 6), secondary);
          petal.scale.set(1.1, 0.3, 0.85);
          petal.position.set(Math.cos(a) * 0.38, 0.88, Math.sin(a) * 0.38);
          root.add(petal);
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + 0.3;
          const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.52, 5), secondary);
          leaf.position.set(Math.cos(a) * 0.22, 0.92, Math.sin(a) * 0.22);
          leaf.rotation.z = -Math.cos(a) * 0.45;
          leaf.rotation.x = Math.sin(a) * 0.45;
          root.add(leaf);
        }
      }
      addEyes(root, 0.15, 0.48, 0.32, 0.075, species.eyeColor, ramp);
      break;
    }

    case 'crab_mushroom': {
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.36, 10, 8), primary);
      body.scale.set(1.1, 0.72, 1.0);
      body.position.set(0, 0.28, 0);
      root.add(body);
      if (species.flowerBack === 'shroom_big') {
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.58, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.6), secondary);
        cap.position.set(0, 0.46, -0.04);
        root.add(cap);
      } else {
        [-0.18, 0.18].forEach((mx) => {
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), secondary);
          m.position.set(mx, 0.58, 0);
          root.add(m);
        });
      }
      addEyes(root, 0.16, 0.34, 0.32, 0.075, species.eyeColor, ramp);
      break;
    }

    case 'diglett': {
      const mound = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.52, 0.18, 10), secondary);
      mound.position.y = 0.09;
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 0.36, 8, 12), primary);
      body.position.y = 0.38;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), accent);
      nose.scale.set(1.25, 0.8, 0.9);
      nose.position.set(0, 0.42, 0.24);
      root.add(mound, body, nose);
      addEyes(root, 0.1, 0.56, 0.2, 0.05, species.eyeColor, ramp);
      break;
    }
  }

  normalizeToRealHeight(root, species.modelHeightMeters, species.flyingOffsetMeters ?? 0);
  return root;
}

/**
 * Modello di riferimento umano alto esattamente 1.70 m (giocatore medio normale)
 * posizionato sul marker Spawn in vista Orbita 3D per dare subito la scala reale.
 */
export function buildHumanPlayerReference(ramp: THREE.DataTexture): THREE.Group {
  const g = new THREE.Group();
  const skin = makeToon('#f5c9a6', ramp);
  const jacket = makeToon('#e53935', ramp);
  const jeans = makeToon('#2c5282', ramp);
  const white = makeToon('#f8fafc', ramp);
  const hair = makeToon('#2d333b', ramp);
  const pack = makeToon('#d97706', ramp);

  const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.68, 8), jeans);
  legL.position.set(-0.12, 0.34, 0);
  const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.09, 0.68, 8), jeans);
  legR.position.set(0.12, 0.34, 0);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.24), jacket);
  torso.position.set(0, 0.94, 0);
  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.4, 0.18), pack);
  backpack.position.set(0, 0.96, 0.2);
  const armL = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.48, 8), jacket);
  armL.position.set(-0.29, 0.92, 0);
  const armR = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.065, 0.48, 8), jacket);
  armR.position.set(0.29, 0.92, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), skin);
  head.position.set(0, 1.42, 0);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.215, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), jacket);
  cap.position.set(0, 1.45, 0);
  const brim = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.18), white);
  brim.position.set(0, 1.48, -0.2);
  const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), hair);
  hairBack.position.set(0, 1.38, 0.09);

  g.add(legL, legR, torso, backpack, armL, armR, head, cap, brim, hairBack);
  normalizeToRealHeight(g, HUMAN_PLAYER_HEIGHT_M, 0);
  return g;
}

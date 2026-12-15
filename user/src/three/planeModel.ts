import * as THREE from 'three';
import { createAviatorTextures } from './proceduralTextures';

export interface PlaneUpdateParams {
  dt: number;
  time: number;
  thrust: number; // 0..1.5
  rollInput: number; // -1..1
  pitchInput: number; // -1..1
  gearDown: number; // 0..1
  crashed: boolean;
}

export interface PlaneRig {
  root: THREE.Group;
  airframe: THREE.Group;
  nozzleTipWorld: (target: THREE.Vector3) => THREE.Vector3;
  wingtipPortWorld: (target: THREE.Vector3) => THREE.Vector3;
  wingtipStarboardWorld: (target: THREE.Vector3) => THREE.Vector3;
  update: (params: PlaneUpdateParams) => void;
  dispose: () => void;
}

/**
 * High-detail procedural 3D Crimson-Red Radial Aerobatic/Fighter Propeller Aircraft
 * built with jetX-grade lofted cross-sections, cambered airfoil wings, full cockpit,
 * retractable oleo landing gear, and volumetric shader exhaust plume.
 *
 * Coordinate convention:
 *   +X = Forward (nose)
 *   +Y = Up (canopy / dorsal)
 *   +Z = Starboard (right wing)
 */
export function createAviatorPlane(glowTexture: THREE.Texture): PlaneRig {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const tex = track(createAviatorTextures());
  const root = new THREE.Group();
  const airframe = new THREE.Group();
  root.add(airframe);

  // --- PBR Lacquered Crimson Paint & Titanium Materials ---
  const redSkinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.skinMap,
      bumpMap: tex.skinBump,
      bumpScale: 0.018,
      roughnessMap: tex.skinRoughness,
      metalness: 0.36,
      roughness: 0.28,
      clearcoat: 0.92,
      clearcoatRoughness: 0.1,
      envMapIntensity: 1.5,
    })
  );

  const wingMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.wingMap,
      bumpMap: tex.wingBump,
      bumpScale: 0.016,
      roughnessMap: tex.skinRoughness,
      metalness: 0.32,
      roughness: 0.3,
      clearcoat: 0.88,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.45,
    })
  );

  const tailFinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.tailMap,
      bumpMap: tex.tailBump,
      bumpScale: 0.018,
      metalness: 0.32,
      roughness: 0.3,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
    })
  );

  const stabMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: tex.stabMap,
      bumpMap: tex.wingBump,
      bumpScale: 0.015,
      metalness: 0.3,
      roughness: 0.32,
      clearcoat: 0.8,
      clearcoatRoughness: 0.15,
    })
  );

  const darkCrimsonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6b0411,
      metalness: 0.42,
      roughness: 0.34,
    })
  );

  const darkCarbonMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x161922,
      metalness: 0.65,
      roughness: 0.42,
    })
  );

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      metalness: 0.95,
      roughness: 0.14,
      envMapIntensity: 1.9,
    })
  );

  const canopyGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x1a141c,
      emissive: 0x24060d,
      emissiveIntensity: 0.15,
      metalness: 0.65,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.84,
      envMapIntensity: 2.0,
    })
  );

  const visorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      metalness: 0.92,
      roughness: 0.12,
    })
  );

  // --- 1. Sculpted Lofted Fuselage (Radial Cowling -> Cockpit Spine -> Tapered Tail) ---
  const createLoftedFuselageGeometry = (): THREE.BufferGeometry => {
    // [x, halfWidth, topHeight, bellyDepth, spineHeight]
    const stations: Array<[number, number, number, number, number]> = [
      [3.65, 0.36, 0.36, 0.34, 0.0], // Tapered radial cowling nose lip
      [3.42, 0.56, 0.56, 0.50, 0.0], // Forward radial cowling curve
      [2.75, 0.65, 0.62, 0.54, 0.02], // Engine bay / forward cowl
      [1.85, 0.70, 0.64, 0.56, 0.05], // Windshield / firewall
      [0.95, 0.72, 0.62, 0.54, 0.11], // Cockpit cowl
      [0.05, 0.68, 0.56, 0.50, 0.16], // Mid cockpit / wing root
      [-0.95, 0.58, 0.50, 0.44, 0.14], // Turtle-deck transition
      [-1.95, 0.44, 0.42, 0.36, 0.09], // Aft fuselage
      [-3.05, 0.30, 0.31, 0.25, 0.04], // Tail taper
      [-3.88, 0.18, 0.21, 0.16, 0.0], // Empennage root
      [-4.22, 0.05, 0.06, 0.05, 0.0], // Tail nozzle cone tip
    ];

    const radialSegs = 36;
    const rowCount = stations.length;
    const ringVerts = rowCount * (radialSegs + 1);
    const frontCapIdx = ringVerts;
    const rearCapIdx = ringVerts + 1;
    const positions = new Float32Array((ringVerts + 2) * 3);
    const uvs = new Float32Array((ringVerts + 2) * 2);
    const indices: number[] = [];

    for (let i = 0; i < rowCount; i++) {
      const [sx, hw, topH, belD, spineH] = stations[i];
      const u = (3.65 - sx) / 7.87;
      for (let j = 0; j <= radialSegs; j++) {
        const theta = (j / radialSegs) * Math.PI * 2;
        const cosT = Math.cos(theta);
        const sinT = Math.sin(theta);

        const z = Math.sign(sinT) * Math.pow(Math.abs(sinT), 0.92) * hw;
        let y = 0.04;
        if (cosT >= 0) {
          const centerProfile = Math.exp(-Math.pow(Math.abs(sinT) / 0.34, 2));
          y += Math.pow(cosT, 0.85) * (topH + spineH * centerProfile);
        } else {
          y -= Math.pow(Math.abs(cosT), 0.85) * belD;
        }

        const idx = i * (radialSegs + 1) + j;
        positions[idx * 3] = sx;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = j / radialSegs;
      }
    }

    positions[frontCapIdx * 3] = 3.65;
    positions[frontCapIdx * 3 + 1] = 0.04;
    positions[frontCapIdx * 3 + 2] = 0;
    uvs[frontCapIdx * 2] = 0;
    uvs[frontCapIdx * 2 + 1] = 0.5;

    positions[rearCapIdx * 3] = -4.22;
    positions[rearCapIdx * 3 + 1] = 0.04;
    positions[rearCapIdx * 3 + 2] = 0;
    uvs[rearCapIdx * 2] = 1;
    uvs[rearCapIdx * 2 + 1] = 0.5;

    for (let i = 0; i < rowCount - 1; i++) {
      for (let j = 0; j < radialSegs; j++) {
        const a = i * (radialSegs + 1) + j;
        const b = a + 1;
        const c = a + (radialSegs + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const rearOffset = (rowCount - 1) * (radialSegs + 1);
    for (let j = 0; j < radialSegs; j++) {
      indices.push(frontCapIdx, j, j + 1);
      indices.push(rearCapIdx, rearOffset + j + 1, rearOffset + j);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return track(geo);
  };

  airframe.add(new THREE.Mesh(createLoftedFuselageGeometry(), redSkinMat));

  // Chrome Radial Cowling Lip + Recessed Engine Block + 9 Radial Cylinders + Exhaust Stubs
  const cowlLip = new THREE.Mesh(track(new THREE.TorusGeometry(0.47, 0.075, 16, 36)), chromeMat);
  cowlLip.rotation.y = Math.PI / 2;
  cowlLip.position.set(3.56, 0.04, 0);
  airframe.add(cowlLip);

  const engineBacking = new THREE.Mesh(track(new THREE.CircleGeometry(0.40, 24)), darkCarbonMat);
  engineBacking.rotation.y = Math.PI / 2;
  engineBacking.position.set(3.45, 0.04, 0);
  airframe.add(engineBacking);

  const cylGeo = track(new THREE.CylinderGeometry(0.065, 0.065, 0.30, 10));
  for (let i = 0; i < 9; i++) {
    const a = (i * Math.PI * 2) / 9;
    const cyl = new THREE.Mesh(cylGeo, chromeMat);
    cyl.position.set(3.50, 0.04 + Math.sin(a) * 0.22, Math.cos(a) * 0.22);
    cyl.rotation.x = a;
    airframe.add(cyl);
  }

  // Twin side exhaust manifold stacks & sculpted streamlined belly airscoop fairing
  const pipeGeo = track(new THREE.CylinderGeometry(0.04, 0.05, 0.52, 10));
  pipeGeo.rotateZ(Math.PI / 2.3);
  for (const side of [-1, 1] as const) {
    const pipe = new THREE.Mesh(pipeGeo, chromeMat);
    pipe.position.set(2.35, -0.26, side * 0.62);
    airframe.add(pipe);
  }

  const scoopPts: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 0.85),
    new THREE.Vector2(0.16, 0.65),
    new THREE.Vector2(0.18, 0.1),
    new THREE.Vector2(0.13, -0.52),
    new THREE.Vector2(0.001, -0.95),
  ];
  const scoopGeo = track(new THREE.LatheGeometry(scoopPts, 18));
  scoopGeo.rotateZ(-Math.PI / 2);
  scoopGeo.scale(1.0, 0.72, 1.3);
  const bellyScoop = new THREE.Mesh(scoopGeo, darkCrimsonMat);
  bellyScoop.position.set(0.25, -0.52, 0);
  airframe.add(bellyScoop);

  // --- 2. 3-Blade Swept Propeller + Aerodynamic Chrome Spinner + Motion Blur Disc ---
  const propGroup = new THREE.Group();
  propGroup.position.set(3.72, 0.04, 0);
  airframe.add(propGroup);

  const spinnerGeo = track(new THREE.ConeGeometry(0.22, 0.68, 28));
  spinnerGeo.rotateZ(-Math.PI / 2);
  spinnerGeo.translate(0.18, 0, 0);
  propGroup.add(new THREE.Mesh(spinnerGeo, chromeMat));

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, 0.08);
  bladeShape.quadraticCurveTo(0.14, 0.72, 0.08, 1.48);
  bladeShape.quadraticCurveTo(0, 1.56, -0.08, 1.48);
  bladeShape.quadraticCurveTo(-0.12, 0.72, 0, 0.08);
  const bladeGeo = track(
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: 0.032,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
    })
  );
  bladeGeo.rotateY(Math.PI / 2);
  const tipGeo = track(new THREE.BoxGeometry(0.038, 0.12, 0.16));
  const whiteTipMat = track(new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 }));

  for (let i = 0; i < 3; i++) {
    const holder = new THREE.Group();
    holder.rotation.x = (i * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(bladeGeo, darkCarbonMat);
    blade.rotation.y = 0.28;
    const tip = new THREE.Mesh(tipGeo, whiteTipMat);
    tip.position.y = 1.44;
    tip.rotation.y = 0.28;
    holder.add(blade, tip);
    propGroup.add(holder);
  }

  const blurDiscGeo = track(new THREE.CircleGeometry(1.50, 40));
  blurDiscGeo.rotateY(Math.PI / 2);
  const blurDiscMat = track(
    new THREE.MeshBasicMaterial({
      map: tex.propBlurMap,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const blurDisc = new THREE.Mesh(blurDiscGeo, blurDiscMat);
  blurDisc.position.set(0.04, 0, 0);
  propGroup.add(blurDisc);

  // --- 3. Full Cockpit Interior & Sleek Teardrop Smoked Bubble Canopy ---
  const cockpitTub = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 0.22, 0.58)), darkCarbonMat);
  cockpitTub.position.set(0.25, 0.60, 0);
  airframe.add(cockpitTub);

  const seatBack = new THREE.Mesh(track(new THREE.BoxGeometry(0.16, 0.48, 0.30)), darkCarbonMat);
  seatBack.position.set(-0.24, 0.82, 0);
  seatBack.rotation.z = 0.22;
  airframe.add(seatBack);

  const helmet = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 16, 14)), chromeMat);
  helmet.position.set(0.06, 0.94, 0);
  airframe.add(helmet);

  const visor = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.155, 12, 8, 0, Math.PI, 0.3, 1.0)),
    visorMat
  );
  visor.position.set(0.08, 0.94, 0);
  visor.rotation.y = Math.PI * 0.5;
  airframe.add(visor);

  const hudGlass = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.2, 0.18)),
    track(
      new THREE.MeshBasicMaterial({
        color: 0xff3b5c,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      })
    )
  );
  hudGlass.position.set(0.72, 0.88, 0);
  hudGlass.rotation.y = Math.PI * 0.5;
  hudGlass.rotation.x = -0.35;
  airframe.add(hudGlass);

  const canopyProfile: THREE.Vector2[] = [
    new THREE.Vector2(0.001, 1.56),
    new THREE.Vector2(0.22, 1.12),
    new THREE.Vector2(0.42, 0.34),
    new THREE.Vector2(0.44, -0.46),
    new THREE.Vector2(0.26, -1.24),
    new THREE.Vector2(0.001, -1.78),
  ];
  const canopyGeo = track(new THREE.LatheGeometry(canopyProfile, 28));
  canopyGeo.rotateZ(-Math.PI / 2);
  canopyGeo.scale(1.0, 0.74, 0.76);
  const canopy = new THREE.Mesh(canopyGeo, canopyGlassMat);
  canopy.position.set(0.12, 0.74, 0);
  airframe.add(canopy);

  for (const fx of [0.60, 0.16, -0.32]) {
    const arch = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.32, 0.016, 8, 22, Math.PI)),
      darkCarbonMat
    );
    arch.rotation.y = Math.PI / 2;
    arch.position.set(fx, 0.73, 0);
    airframe.add(arch);
  }

  // --- 4. Sculpted Cambered Airfoil Main Wings, Flaps, Ailerons & Nav Strobes ---
  const createAirfoilWingGeometry = (
    rootLeadX: number,
    rootTrailX: number,
    tipLeadX: number,
    tipTrailX: number,
    span: number,
    side: 1 | -1,
    rootThick: number,
    tipThick: number,
    camberAmt = 0.03
  ): THREE.BufferGeometry => {
    const spanSegs = 10;
    const chordSegs = 22;
    const ringVerts = (spanSegs + 1) * (chordSegs + 1);
    const rootCapIdx = ringVerts;
    const tipCapIdx = ringVerts + 1;
    const positions = new Float32Array((ringVerts + 2) * 3);
    const uvs = new Float32Array((ringVerts + 2) * 2);
    const indices: number[] = [];

    for (let i = 0; i <= spanSegs; i++) {
      const s = i / spanSegs;
      const leadX = THREE.MathUtils.lerp(rootLeadX, tipLeadX, s);
      const trailX = THREE.MathUtils.lerp(rootTrailX, tipTrailX, s);
      const chord = leadX - trailX;
      const thick = THREE.MathUtils.lerp(rootThick, tipThick, s);
      const z = side * s * span;

      for (let j = 0; j <= chordSegs; j++) {
        const theta = (j / chordSegs) * Math.PI * 2;
        const t = 0.5 * (1 - Math.cos(theta));
        const x = leadX - t * chord;
        const camber = camberAmt * 4 * t * (1 - t) * (1 - s * 0.4);
        const halfT =
          thick * (0.5 * Math.sin(theta) * (1.28 - 0.86 * t)) +
          Math.sign(Math.sin(theta)) * 0.006;
        const y = camber + halfT;

        const idx = i * (chordSegs + 1) + j;
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;
        uvs[idx * 2] = t;
        uvs[idx * 2 + 1] = s;
      }
    }

    positions[rootCapIdx * 3] = (rootLeadX + rootTrailX) * 0.5;
    positions[rootCapIdx * 3 + 1] = camberAmt * 0.5;
    positions[rootCapIdx * 3 + 2] = 0;
    uvs[rootCapIdx * 2] = 0.5;
    uvs[rootCapIdx * 2 + 1] = 0;

    positions[tipCapIdx * 3] = (tipLeadX + tipTrailX) * 0.5;
    positions[tipCapIdx * 3 + 1] = camberAmt * 0.3;
    positions[tipCapIdx * 3 + 2] = side * span;
    uvs[tipCapIdx * 2] = 0.5;
    uvs[tipCapIdx * 2 + 1] = 1;

    for (let i = 0; i < spanSegs; i++) {
      for (let j = 0; j < chordSegs; j++) {
        const a = i * (chordSegs + 1) + j;
        const b = a + 1;
        const c = a + (chordSegs + 1);
        const d = c + 1;
        if (side === 1) {
          indices.push(a, b, c, b, d, c);
        } else {
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const tipOffset = spanSegs * (chordSegs + 1);
    for (let j = 0; j < chordSegs; j++) {
      if (side === 1) {
        indices.push(rootCapIdx, j + 1, j);
        indices.push(tipCapIdx, tipOffset + j, tipOffset + j + 1);
      } else {
        indices.push(rootCapIdx, j, j + 1);
        indices.push(tipCapIdx, tipOffset + j + 1, tipOffset + j);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return track(geo);
  };

  const ailerons: THREE.Mesh[] = [];
  const wingtipMarkers: THREE.Object3D[] = [];
  const tipLightGeo = track(new THREE.SphereGeometry(0.06, 10, 10));

  for (const side of [-1, 1] as const) {
    const wingAssembly = new THREE.Group();
    wingAssembly.position.set(0, -0.22, side * 0.62);
    // Negative X rotation for starboard (+Z) lifts wingtip (+Y) in authentic upward dihedral
    wingAssembly.rotation.x = -side * 0.065;
    airframe.add(wingAssembly);

    // Low-wing dihedral airfoil
    const wingGeo = createAirfoilWingGeometry(1.45, -1.15, 0.35, -1.22, 4.15, side, 0.28, 0.1, 0.045);
    const wing = new THREE.Mesh(wingGeo, wingMat);
    wingAssembly.add(wing);

    // Trailing inboard flap
    const flapGeo = createAirfoilWingGeometry(-1.14, -1.42, -1.18, -1.42, 1.85, side, 0.075, 0.055, 0.0);
    const flap = new THREE.Mesh(flapGeo, stabMat);
    flap.position.set(0, 0, side * 0.03);
    wingAssembly.add(flap);

    // Articulated outboard aileron
    const aileronGeo = createAirfoilWingGeometry(0.14, -0.18, 0.08, -0.22, 1.9, side, 0.055, 0.036, 0.0);
    const aileron = new THREE.Mesh(aileronGeo, stabMat);
    aileron.position.set(-1.26, 0.01, side * 1.93);
    wingAssembly.add(aileron);
    ailerons.push(aileron);

    const marker = new THREE.Object3D();
    marker.position.set(-0.55, 0.02, side * 4.12);
    wingAssembly.add(marker);
    wingtipMarkers.push(marker);

    // Wingtip Nav Strobe flush on wingtip edge
    const nav = new THREE.Mesh(
      tipLightGeo,
      track(new THREE.MeshBasicMaterial({ color: side === -1 ? 0xff2244 : 0x22ff77 }))
    );
    nav.position.set(-0.18, 0.02, side * 4.14);
    wingAssembly.add(nav);
  }

  // --- 5. Swept Vertical Fin, Dorsal Fillet, Articulated Rudder & Horizontal Tailplanes ---
  const dorsalFilletShape = new THREE.Shape();
  dorsalFilletShape.moveTo(-1.55, 0.36);
  dorsalFilletShape.quadraticCurveTo(-2.35, 0.44, -2.92, 0.94);
  dorsalFilletShape.lineTo(-3.28, 0.22);
  dorsalFilletShape.closePath();
  const dorsalFilletGeo = track(
    new THREE.ExtrudeGeometry(dorsalFilletShape, {
      depth: 0.07,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelThickness: 0.015,
      bevelSize: 0.015,
    })
  );
  dorsalFilletGeo.translate(0, 0, -0.035);
  airframe.add(new THREE.Mesh(dorsalFilletGeo, darkCrimsonMat));

  const elevators: THREE.Mesh[] = [];
  const finGeo = createAirfoilWingGeometry(1.12, -0.62, -0.22, -1.10, 1.78, 1, 0.12, 0.05, 0.0);
  const fin = new THREE.Mesh(finGeo, tailFinMat);
  fin.position.set(-3.24, 0.24, 0);
  fin.rotation.x = -Math.PI / 2;
  airframe.add(fin);

  const rudderGeo = createAirfoilWingGeometry(0.16, -0.22, -0.04, -0.36, 1.52, 1, 0.07, 0.04, 0.0);
  const rudder = new THREE.Mesh(rudderGeo, darkCrimsonMat);
  rudder.position.set(-4.08, 0.32, 0);
  rudder.rotation.x = -Math.PI / 2;
  airframe.add(rudder);

  for (const side of [-1, 1] as const) {
    const hStabGeo = createAirfoilWingGeometry(0.62, -0.45, -0.05, -0.78, 1.68, side, 0.1, 0.045, 0.0);
    const hStab = new THREE.Mesh(hStabGeo, stabMat);
    hStab.position.set(-3.38, 0.12, side * 0.20);
    airframe.add(hStab);
    elevators.push(hStab);
  }

  // Tail Beacon
  const tailBeacon = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.05, 8, 8)),
    track(new THREE.MeshBasicMaterial({ color: 0xff2642 }))
  );
  tailBeacon.position.set(-4.08, 2.00, 0);
  airframe.add(tailBeacon);

  const strobeHaloMat = track(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xff3b5c,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const strobeHalo = new THREE.Sprite(strobeHaloMat);
  strobeHalo.scale.set(1.1, 1.1, 1);
  strobeHalo.position.copy(tailBeacon.position);
  airframe.add(strobeHalo);

  // --- 6. Retractable Landing Gear (Main Wheel Fairings + Tail Wheel) ---
  const gearGroup = new THREE.Group();
  airframe.add(gearGroup);

  const strutGeo = track(new THREE.CylinderGeometry(0.055, 0.045, 0.72, 10));
  const oleoGeo = track(new THREE.CylinderGeometry(0.036, 0.036, 0.36, 10));
  const tireGeo = track(new THREE.CylinderGeometry(0.24, 0.24, 0.14, 18));
  tireGeo.rotateX(Math.PI / 2);
  const rimGeo = track(new THREE.CylinderGeometry(0.12, 0.12, 0.15, 14));
  rimGeo.rotateX(Math.PI / 2);

  const makeGear = (x: number, y: number, z: number, scale = 1) => {
    const leg = new THREE.Group();
    leg.position.set(x, y, z);

    const upper = new THREE.Mesh(strutGeo, darkCrimsonMat);
    upper.position.y = -0.34 * scale;
    upper.scale.setScalar(scale);
    leg.add(upper);

    const oleo = new THREE.Mesh(oleoGeo, chromeMat);
    oleo.position.y = -0.72 * scale;
    oleo.scale.setScalar(scale);
    leg.add(oleo);

    const tire = new THREE.Mesh(tireGeo, darkCarbonMat);
    tire.position.y = -0.88 * scale;
    tire.scale.setScalar(scale);
    leg.add(tire);

    const rim = new THREE.Mesh(rimGeo, chromeMat);
    rim.position.y = -0.88 * scale;
    rim.scale.setScalar(scale);
    leg.add(rim);

    gearGroup.add(leg);
    return leg;
  };

  const noseGear = makeGear(2.1, -0.45, 0, 0.9);
  const leftGear = makeGear(0.25, -0.38, -1.18, 1.0);
  const rightGear = makeGear(0.25, -0.38, 1.18, 1.0);

  // --- 7. Volumetric Crimson-Gold Jet/Boost Exhaust Plume (ShaderMaterial) ---
  const buildPlumeLathe = (length: number, baseRadius: number) => {
    const pts: THREE.Vector2[] = [];
    const steps = 22;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const axial = 1 - t;
      const taper = Math.pow(Math.max(0.001, t), 0.65);
      const r = Math.max(0.008, baseRadius * taper);
      pts.push(new THREE.Vector2(r, -axial * length));
    }
    const geo = new THREE.LatheGeometry(pts, 26);
    geo.rotateZ(-Math.PI / 2);
    return track(geo);
  };

  // Tail Thruster Nozzle Ring & Glowing Core
  const nozzleGeo = track(new THREE.CylinderGeometry(0.18, 0.24, 0.38, 18, 1, true));
  nozzleGeo.rotateZ(Math.PI / 2);
  const tailNozzle = new THREE.Mesh(nozzleGeo, darkCarbonMat);
  tailNozzle.position.set(-4.12, 0.04, 0);
  airframe.add(tailNozzle);

  const nozzleRim = new THREE.Mesh(track(new THREE.TorusGeometry(0.22, 0.03, 10, 22)), chromeMat);
  nozzleRim.rotation.y = Math.PI / 2;
  nozzleRim.position.set(-4.28, 0.04, 0);
  airframe.add(nozzleRim);

  const nozzleCoreMat = track(
    new THREE.MeshBasicMaterial({ color: 0xffd180, transparent: true, opacity: 0.9 })
  );
  const nozzleCore = new THREE.Mesh(track(new THREE.CircleGeometry(0.19, 16)), nozzleCoreMat);
  nozzleCore.rotation.y = -Math.PI / 2;
  nozzleCore.position.set(-4.24, 0.04, 0);
  airframe.add(nozzleCore);

  const plumeGeo = buildPlumeLathe(4.2, 0.32);
  const plumeCoreGeo = buildPlumeLathe(2.7, 0.19);
  const plumeUniforms = { uTime: { value: 0 }, uThrust: { value: 0.5 } };
  const plumeMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: plumeUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uThrust;
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        void main() {
          vUv = uv;
          float axial = 1.0 - uv.y;
          vec3 p = position;
          float wobble = sin(axial * 26.0 - uTime * 64.0 + uv.x * 6.28) * 0.025 * axial;
          p.yz += normal.yz * wobble * (0.4 + uThrust * 0.8);
          vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
          vViewPos = -mvPos.xyz;
          vNormalV = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uThrust;
        varying vec2 vUv;
        varying vec3 vNormalV;
        varying vec3 vViewPos;
        void main() {
          float axial = 1.0 - vUv.y;
          vec3 vDir = normalize(vViewPos);
          float viewEdge = pow(clamp(abs(dot(normalize(vNormalV), vDir)), 0.0, 1.0), 1.15);
          float n1 = sin(axial * 32.0 - uTime * 72.0 + vUv.x * 12.566);
          float n2 = cos(axial * 56.0 - uTime * 108.0 - vUv.x * 18.85) * 0.5;
          float turb = 0.78 + 0.22 * (n1 + n2);
          float headFade = smoothstep(0.0, 0.04, axial);
          float tailFade = smoothstep(0.95, 0.08, axial);
          float shock = pow(max(0.0, sin(axial * 25.0 + sin(uTime * 38.0) * 0.14)), 4.5)
                      * smoothstep(0.02, 0.14, axial) * smoothstep(0.88, 0.12, axial);

          vec3 crimsonTail = vec3(1.0, 0.14, 0.24);
          vec3 goldCore = vec3(1.0, 0.68, 0.2);
          vec3 whiteHot = vec3(1.0, 0.97, 0.88);

          vec3 col = mix(goldCore, crimsonTail, smoothstep(0.08, 0.7, axial));
          col = mix(col, whiteHot, shock * 0.88 + (1.0 - smoothstep(0.0, 0.18, axial)) * 0.65);

          float thrustPow = smoothstep(0.15, 1.0, uThrust);
          float alpha = viewEdge * headFade * tailFade * turb * (0.28 + thrustPow * 0.72);
          if (alpha < 0.004) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
  );

  const exhaustPlume = new THREE.Group();
  exhaustPlume.position.set(-4.26, 0.04, 0);
  exhaustPlume.add(new THREE.Mesh(plumeGeo, plumeMat));
  exhaustPlume.add(new THREE.Mesh(plumeCoreGeo, plumeMat));
  airframe.add(exhaustPlume);

  const nozzleFlareMat = track(
    new THREE.SpriteMaterial({
      map: glowTexture,
      color: 0xffb35c,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const nozzleFlare = new THREE.Sprite(nozzleFlareMat);
  nozzleFlare.scale.set(1.8, 1.8, 1);
  nozzleFlare.position.set(-4.38, 0.04, 0);
  airframe.add(nozzleFlare);

  const exhaustLight = new THREE.PointLight(0xff5a36, 0, 14, 1.8);
  exhaustLight.position.set(-4.7, 0.1, 0);
  airframe.add(exhaustLight);

  const nozzleMarker = new THREE.Object3D();
  nozzleMarker.position.set(-4.20, 0.04, 0);
  airframe.add(nozzleMarker);

  // Real-time aircraft shadows on runway
  airframe.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      const mat = obj.material as THREE.Material;
      if (!mat.transparent) obj.castShadow = true;
    }
  });

  return {
    root,
    airframe,
    nozzleTipWorld: (target) => nozzleMarker.getWorldPosition(target),
    wingtipPortWorld: (target) => wingtipMarkers[0].getWorldPosition(target),
    wingtipStarboardWorld: (target) => wingtipMarkers[1].getWorldPosition(target),
    update: ({ dt, time, thrust, rollInput, pitchInput, gearDown, crashed }) => {
      root.visible = !crashed;
      if (crashed) return;

      propGroup.rotation.x += (12 + thrust * 44) * dt;
      blurDiscMat.opacity = THREE.MathUtils.clamp(0.14 + thrust * 0.42, 0.14, 0.58);

      const targetAileron = THREE.MathUtils.clamp(rollInput * 0.35, -0.4, 0.4);
      ailerons[0].rotation.z = THREE.MathUtils.lerp(ailerons[0].rotation.z, targetAileron, 0.2);
      ailerons[1].rotation.z = THREE.MathUtils.lerp(ailerons[1].rotation.z, -targetAileron, 0.2);

      const targetElevator = THREE.MathUtils.clamp(pitchInput * 0.22, -0.3, 0.3);
      elevators[0].rotation.z = THREE.MathUtils.lerp(elevators[0].rotation.z, targetElevator, 0.18);
      elevators[1].rotation.z = THREE.MathUtils.lerp(elevators[1].rotation.z, targetElevator, 0.18);

      const targetRudder = THREE.MathUtils.clamp(-rollInput * 0.12, -0.15, 0.15);
      rudder.rotation.y = THREE.MathUtils.lerp(rudder.rotation.y, targetRudder, 0.15);

      const retracted = 1 - THREE.MathUtils.clamp(gearDown, 0, 1);
      gearGroup.visible = gearDown > 0.03;
      noseGear.rotation.z = -retracted * 1.45;
      leftGear.rotation.z = retracted * 1.45;
      rightGear.rotation.z = retracted * 1.45;

      const flicker = 0.94 + Math.sin(time * 58) * 0.05 + Math.cos(time * 41) * 0.035;
      const abPower = THREE.MathUtils.smoothstep(thrust, 0.28, 1.25);
      exhaustPlume.visible = abPower > 0.02;
      exhaustPlume.scale.set((0.35 + abPower * 1.3) * flicker, 0.78 + abPower * 0.45, 0.78 + abPower * 0.45);
      plumeUniforms.uTime.value = time;
      plumeUniforms.uThrust.value = thrust;
      nozzleCoreMat.opacity = 0.25 + abPower * 0.75;
      nozzleFlareMat.opacity = abPower * 0.85 * flicker;
      nozzleFlare.scale.setScalar((1.1 + abPower * 1.2) * flicker);
      exhaustLight.intensity = abPower * 1.8 * flicker;

      const strobeCycle = time % 1.2;
      const strobeOn =
        (strobeCycle > 0.0 && strobeCycle < 0.07) || (strobeCycle > 0.15 && strobeCycle < 0.22);
      strobeHaloMat.opacity = strobeOn ? 0.95 : 0.0;
    },
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}

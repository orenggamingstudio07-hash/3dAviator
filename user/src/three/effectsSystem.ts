import * as THREE from 'three';

interface SmokeFireParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  drag: number;
  buoyancy: number;
  life: number;
  maxLife: number;
  startSize: number;
  endSize: number;
  kind: 'fire' | 'smoke' | 'vapor';
}

interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  color: THREE.Color;
}

interface DebrisPiece {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  life: number;
  maxLife: number;
  smokeAcc: number;
}

export interface EffectsSystem {
  spawnExplosion: (pos: THREE.Vector3, forwardSpeed?: number) => void;
  emitExhaust: (pos: THREE.Vector3, speedX: number, multiplier: number) => void;
  pushTrailPoint: (nozzle: THREE.Vector3, portTip: THREE.Vector3, stbdTip: THREE.Vector3) => void;
  clearTrails: () => void;
  resetAll: () => void;
  update: (
    dt: number,
    speedX: number,
    multiplier: number,
    planePos: THREE.Vector3,
    camera?: THREE.Camera,
    planePitch?: number,
    planeYaw?: number,
    isFlying?: boolean
  ) => void;
  dispose: () => void;
}

const MAX_SMOKE_FIRE = 220;
const MAX_SPARKS = 220;
const MAX_DEBRIS = 34;
const TRAIL_SEGMENTS = 96;

export function createEffectsSystem(scene: THREE.Scene): EffectsSystem {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- 1. Pyroclastic Volumetric Fireball & Dark Soot Smoke (Instanced FBM Shader) ---
  const sfPositions = new Float32Array(MAX_SMOKE_FIRE * 3);
  const sfColors = new Float32Array(MAX_SMOKE_FIRE * 3);
  const sfSizes = new Float32Array(MAX_SMOKE_FIRE);
  const sfAlphas = new Float32Array(MAX_SMOKE_FIRE);
  const sfSeeds = new Float32Array(MAX_SMOKE_FIRE);
  const sfHeats = new Float32Array(MAX_SMOKE_FIRE);

  const sfOffsetAttr = new THREE.InstancedBufferAttribute(sfPositions, 3);
  sfOffsetAttr.setUsage(THREE.DynamicDrawUsage);
  const sfColorAttr = new THREE.InstancedBufferAttribute(sfColors, 3);
  sfColorAttr.setUsage(THREE.DynamicDrawUsage);
  const sfSizeAttr = new THREE.InstancedBufferAttribute(sfSizes, 1);
  sfSizeAttr.setUsage(THREE.DynamicDrawUsage);
  const sfAlphaAttr = new THREE.InstancedBufferAttribute(sfAlphas, 1);
  sfAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  const sfHeatAttr = new THREE.InstancedBufferAttribute(sfHeats, 1);
  sfHeatAttr.setUsage(THREE.DynamicDrawUsage);

  const sfGeo = track(new THREE.PlaneGeometry(1, 1));
  sfGeo.setAttribute('aOffset', sfOffsetAttr);
  sfGeo.setAttribute('aColor', sfColorAttr);
  sfGeo.setAttribute('aSize', sfSizeAttr);
  sfGeo.setAttribute('aAlpha', sfAlphaAttr);
  sfGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(sfSeeds, 1));
  sfGeo.setAttribute('aHeat', sfHeatAttr);

  const sfMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      vertexShader: `
        attribute vec3 aOffset;
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        attribute float aSeed;
        attribute float aHeat;
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSeed;
        varying float vHeat;
        varying float vDist;
        void main() {
          vUv = uv;
          vColor = aColor;
          vAlpha = aAlpha;
          vSeed = aSeed;
          vHeat = aHeat;
          if (aAlpha <= 0.004 || aSize <= 0.001) {
            gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
            vDist = 0.0;
            return;
          }
          vec4 mvCenter = viewMatrix * vec4(aOffset, 1.0);
          vDist = -mvCenter.z;
          mvCenter.xy += position.xy * (aSize * 0.78);
          gl_Position = projectionMatrix * mvCenter;
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vColor;
        varying float vAlpha;
        varying float vSeed;
        varying float vHeat;
        varying float vDist;
        void main() {
          if (vAlpha <= 0.004 || vDist <= 0.4) discard;
          vec2 uv = vUv - 0.5;
          float angle = vSeed * 6.2831 + (1.0 - vHeat) * (vSeed - 0.5) * 1.3;
          float ca = cos(angle);
          float sa = sin(angle);
          vec2 ruv = vec2(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);
          float f1 = sin(ruv.x * 8.5 + vSeed * 12.0) * cos(ruv.y * 8.5 - vSeed * 9.0);
          float f2 = sin(ruv.x * 19.0 - ruv.y * 15.0 + vSeed * 21.0) * 0.45;
          float fbm = f1 * 0.65 + f2 * 0.35;
          float d = length(uv) + fbm * 0.095;
          float mask = smoothstep(0.5, 0.14, d);
          float nearFade = smoothstep(1.2, 3.8, vDist);
          float alpha = mask * vAlpha * nearFade;
          if (alpha <= 0.004) discard;
          float shade = smoothstep(0.45, -0.35, uv.y);
          vec3 col = vColor * (0.72 + 0.38 * shade + fbm * 0.12);
          if (vHeat > 0.02) {
            float cell = clamp(vHeat * (1.28 - d * 1.7 + fbm * 0.55), 0.0, 1.0);
            vec3 coreHot = mix(vec3(0.95, 0.16, 0.12), vec3(1.0, 0.68, 0.2), smoothstep(0.15, 0.65, cell));
            coreHot = mix(coreHot, vec3(1.0, 0.97, 0.86), smoothstep(0.65, 0.96, cell));
            col = mix(col, coreHot * 1.35, smoothstep(0.08, 0.58, cell));
          }
          gl_FragColor = vec4(col, alpha);
        }
      `,
    })
  );

  const smokeFirePoints = new THREE.InstancedMesh(sfGeo, sfMat, MAX_SMOKE_FIRE);
  smokeFirePoints.frustumCulled = false;
  smokeFirePoints.renderOrder = 4;
  scene.add(smokeFirePoints);

  const sfPool: SmokeFireParticle[] = Array.from({ length: MAX_SMOKE_FIRE }, (_, idx) => {
    sfSeeds[idx] = Math.random();
    return {
      active: false,
      x: 0,
      y: -999,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      drag: 2.2,
      buoyancy: 2.5,
      life: 0,
      maxLife: 1,
      startSize: 2,
      endSize: 6,
      kind: 'smoke',
    };
  });
  let sfCursor = 0;
  const allocSmokeFire = (): SmokeFireParticle => {
    const p = sfPool[sfCursor];
    sfCursor = (sfCursor + 1) % MAX_SMOKE_FIRE;
    p.active = true;
    p.life = 0;
    return p;
  };

  // --- 2. High-Speed Incandescent Sparks ---
  const sparkGeo = track(new THREE.OctahedronGeometry(0.22, 0));
  const sparkMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkMesh.frustumCulled = false;
  sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(sparkMesh);

  const sparkPool: SparkParticle[] = Array.from({ length: MAX_SPARKS }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    startScale: 1,
    color: new THREE.Color(0xffffff),
  }));
  let sparkCursor = 0;
  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  for (let i = 0; i < MAX_SPARKS; i++) {
    dummy.position.set(0, -999, 0);
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    sparkMesh.setMatrixAt(i, dummy.matrix);
    sparkMesh.setColorAt(i, tmpColor.setHex(0xffffff));
  }
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;

  const allocSpark = (): SparkParticle => {
    const p = sparkPool[sparkCursor];
    sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
    p.active = true;
    p.life = 0;
    return p;
  };

  // --- 3. Tumbling Red/Charred Aircraft Debris ---
  const debrisGeo = track(new THREE.BoxGeometry(0.62, 0.08, 0.4));
  const debrisMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f1122,
      emissive: 0x3b050b,
      emissiveIntensity: 0.7,
      metalness: 0.72,
      roughness: 0.36,
    })
  );
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
  debrisMesh.frustumCulled = false;
  debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(debrisMesh);

  const debrisPool: DebrisPiece[] = Array.from({ length: MAX_DEBRIS }, () => ({
    active: false,
    x: 0,
    y: -999,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    sx: 1,
    sy: 1,
    sz: 1,
    life: 0,
    maxLife: 2,
    smokeAcc: 0,
  }));

  // --- 4. Detonation Flash & Shockwave ---
  const flashSphereMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0.0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          if (d >= 1.0) discard;
          float core = exp(-d * d * 9.5);
          float halo = pow(max(0.0, 1.0 - d), 2.6) * 0.65;
          vec3 col = mix(vec3(1.0, 0.32, 0.14), vec3(1.0, 0.96, 0.88), core);
          float a = (core + halo) * uOpacity;
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, a);
        }
      `,
    })
  );
  const flashSphere = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), flashSphereMat);
  flashSphere.visible = false;
  flashSphere.renderOrder = 6;
  scene.add(flashSphere);

  const shockMat = track(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uOpacity: { value: 0.0 }, uColor: { value: new THREE.Color(0xff5268) } },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          vec2 p = vUv - 0.5;
          float r = length(p) * 2.0;
          float ang = atan(p.y, p.x);
          float ripple = sin(ang * 9.0) * 0.015 + cos(ang * 15.0) * 0.008;
          float ring = exp(-pow((r - (0.82 + ripple)) / 0.085, 2.0));
          float a = ring * uOpacity;
          if (a < 0.004) discard;
          gl_FragColor = vec4(uColor, a);
        }
      `,
    })
  );
  const shockRing = new THREE.Mesh(track(new THREE.PlaneGeometry(1, 1)), shockMat);
  shockRing.visible = false;
  shockRing.renderOrder = 5;
  scene.add(shockRing);

  const flashLight = new THREE.PointLight(0xff3b2f, 0, 120, 1.25);
  scene.add(flashLight);

  let blastTime = -1;
  let secondaryTriggered = false;
  const blastOrigin = new THREE.Vector3();
  let blastForwardVel = 0;

  // --- 5. Glowing 3D Crimson Exhaust Ribbon + Wingtip Vapor Ribbons ---
  const createRibbon = (colorHex: number, additive: boolean) => {
    const positions = new Float32Array(TRAIL_SEGMENTS * 2 * 3);
    const alphas = new Float32Array(TRAIL_SEGMENTS * 2);
    const indices: number[] = [];
    for (let i = 0; i < TRAIL_SEGMENTS - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
    geo.setIndex(indices);

    const mat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {
          uColor: { value: new THREE.Color(colorHex) },
          uOpacity: { value: 0.0 },
        },
        vertexShader: `
          attribute float aAlpha;
          varying float vAlpha;
          void main() { vAlpha = aAlpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying float vAlpha;
          void main() {
            float a = vAlpha * uOpacity;
            if (a <= 0.004) discard;
            gl_FragColor = vec4(uColor * (0.85 + vAlpha * 0.65), a);
          }
        `,
      })
    );

    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);

    return {
      mesh,
      mat,
      positions,
      alphas,
      points: Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3()),
    };
  };

  let trailCount = 0;
  let hasOrigin = false;
  const originPoint = new THREE.Vector3();
  const latestNozzle = new THREE.Vector3();
  const ndcAnchor = new THREE.Vector3();
  const rayDir = new THREE.Vector3();
  const curvePts = Array.from({ length: TRAIL_SEGMENTS }, () => new THREE.Vector3());
  const centerCrimsonTrail = createRibbon(0xff1836, false);
  const portTrail = createRibbon(0xdbeafe, false);
  const stbdTrail = createRibbon(0xdbeafe, false);

  const cWhiteHot = new THREE.Color(0xfff7cc);
  const cFireOrange = new THREE.Color(0xff5e24);
  const cFireRed = new THREE.Color(0xd90a22);
  const cDarkSmoke = new THREE.Color(0x1f242b);
  const cMidSmoke = new THREE.Color(0x3b424c);
  const cVaporMist = new THREE.Color(0xffdfd6);

  const spawnBurst = (center: THREE.Vector3, forwardVel: number, stage: 0 | 1) => {
    const fireCount = stage === 0 ? 46 : 26;
    const smokeCount = stage === 0 ? 44 : 26;

    for (let i = 0; i < fireCount; i++) {
      const p = allocSmokeFire();
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = (stage === 0 ? 5 : 3.5) + Math.random() * 18;
      p.x = center.x + (Math.random() - 0.5) * 2.0;
      p.y = center.y + (Math.random() - 0.5) * 1.5;
      p.z = center.z + (Math.random() - 0.5) * 2.0;
      p.vx = Math.sin(phi) * Math.cos(theta) * speed + forwardVel * 0.45;
      p.vy = Math.cos(phi) * speed * 0.85 + 2.6;
      p.vz = Math.sin(phi) * Math.sin(theta) * speed;
      p.drag = 2.6;
      p.buoyancy = 4.6 + Math.random() * 2.8;
      p.maxLife = 0.95 + Math.random() * 0.8;
      p.startSize = stage === 0 ? 3.2 + Math.random() * 2.2 : 2.3 + Math.random() * 1.5;
      p.endSize = (stage === 0 ? 8.2 : 6.2) + Math.random() * 4.8;
      p.kind = 'fire';
    }

    for (let i = 0; i < smokeCount; i++) {
      const p = allocSmokeFire();
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 5 + Math.random() * 20;
      p.x = center.x + (Math.random() - 0.5) * 2.4;
      p.y = center.y + (Math.random() - 0.5) * 1.7;
      p.z = center.z + (Math.random() - 0.5) * 2.4;
      p.vx = Math.sin(phi) * Math.cos(theta) * speed + forwardVel * 0.4;
      p.vy = Math.cos(phi) * speed * 0.78 + 3.0;
      p.vz = Math.sin(phi) * Math.sin(theta) * speed;
      p.drag = 1.9;
      p.buoyancy = 3.8 + Math.random() * 2.6;
      p.maxLife = 2.0 + Math.random() * 1.3;
      p.startSize = 2.8 + Math.random() * 1.8;
      p.endSize = 10.5 + Math.random() * 6.0;
      p.kind = 'smoke';
    }

    const sparkCount = stage === 0 ? 90 : 40;
    for (let i = 0; i < sparkCount; i++) {
      const sp = allocSpark();
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const speed = 18 + Math.random() * 46;
      sp.x = center.x + (Math.random() - 0.5) * 1.3;
      sp.y = center.y + (Math.random() - 0.5) * 1.3;
      sp.z = center.z + (Math.random() - 0.5) * 1.3;
      sp.vx = Math.sin(phi) * Math.cos(theta) * speed + forwardVel * 0.5;
      sp.vy = Math.cos(phi) * speed + 4.5;
      sp.vz = Math.sin(phi) * Math.sin(theta) * speed;
      sp.maxLife = 0.5 + Math.random() * 0.75;
      sp.startScale = 0.55 + Math.random() * 1.05;
      sp.color.setHex(i % 3 === 0 ? 0xfffbeb : i % 2 === 0 ? 0xff4757 : 0xffa502);
    }
  };

  return {
    spawnExplosion: (pos, forwardSpeed = 24) => {
      blastOrigin.copy(pos);
      blastForwardVel = forwardSpeed;
      blastTime = 0;
      secondaryTriggered = false;

      flashSphere.position.copy(pos);
      flashSphere.scale.setScalar(12);
      flashSphereMat.uniforms.uOpacity.value = 1.0;
      flashSphere.visible = true;

      shockRing.position.copy(pos);
      shockRing.scale.setScalar(4);
      shockMat.uniforms.uOpacity.value = 0.9;
      shockRing.visible = true;

      flashLight.position.copy(pos);
      flashLight.intensity = 48;

      spawnBurst(pos, forwardSpeed, 0);

      for (let i = 0; i < MAX_DEBRIS; i++) {
        const d = debrisPool[i];
        d.active = true;
        d.life = 0;
        d.maxLife = 1.6 + Math.random() * 1.1;
        d.smokeAcc = 0;
        const theta = Math.random() * Math.PI * 2;
        const spread = 8 + Math.random() * 20;
        d.x = pos.x + (Math.random() - 0.5) * 2.2;
        d.y = pos.y + (Math.random() - 0.5) * 1.2;
        d.z = pos.z + (Math.random() - 0.5) * 2.2;
        d.vx = Math.cos(theta) * spread + forwardSpeed * 0.55;
        d.vy = 4 + Math.random() * 16;
        d.vz = Math.sin(theta) * spread;
        d.rx = Math.random() * 6;
        d.ry = Math.random() * 6;
        d.rz = Math.random() * 6;
        d.vrx = (Math.random() - 0.5) * 16;
        d.vry = (Math.random() - 0.5) * 16;
        d.vrz = (Math.random() - 0.5) * 16;
        d.sx = 0.5 + Math.random() * 1.2;
        d.sy = 0.4 + Math.random() * 0.9;
        d.sz = 0.5 + Math.random() * 1.3;
      }
    },

    emitExhaust: (pos, speedX) => {
      if (speedX < 10) return;
      if (Math.random() < 0.65) {
        const sp = allocSpark();
        sp.x = pos.x + (Math.random() - 0.5) * 0.25;
        sp.y = pos.y + (Math.random() - 0.5) * 0.25;
        sp.z = pos.z + (Math.random() - 0.5) * 0.25;
        sp.vx = -speedX * 0.45 - 8 - Math.random() * 12;
        sp.vy = (Math.random() - 0.5) * 2.2;
        sp.vz = (Math.random() - 0.5) * 2.2;
        sp.maxLife = 0.24 + Math.random() * 0.25;
        sp.startScale = 0.25 + Math.random() * 0.35;
        sp.color.setHex(Math.random() > 0.4 ? 0xff4757 : 0xffb142);
      }
    },

    pushTrailPoint: (nozzle, portTip, stbdTip) => {
      if (!hasOrigin) {
        originPoint.copy(nozzle);
        hasOrigin = true;
      }
      latestNozzle.copy(nozzle);
      for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
        portTrail.points[i].copy(portTrail.points[i - 1]);
        stbdTrail.points[i].copy(stbdTrail.points[i - 1]);
      }
      portTrail.points[0].copy(portTip);
      stbdTrail.points[0].copy(stbdTip);
      if (trailCount < TRAIL_SEGMENTS) {
        for (let i = trailCount; i < TRAIL_SEGMENTS; i++) {
          portTrail.points[i].copy(portTip);
          stbdTrail.points[i].copy(stbdTip);
        }
        trailCount++;
      }
    },

    clearTrails: () => {
      trailCount = 0;
      hasOrigin = false;
      originPoint.set(0, 0, 0);
      centerCrimsonTrail.mesh.visible = false;
      portTrail.mesh.visible = false;
      stbdTrail.mesh.visible = false;
    },

    resetAll: () => {
      trailCount = 0;
      hasOrigin = false;
      originPoint.set(0, 0, 0);
      centerCrimsonTrail.mesh.visible = false;
      portTrail.mesh.visible = false;
      stbdTrail.mesh.visible = false;
      blastTime = -1;
      secondaryTriggered = false;
      flashSphere.visible = false;
      shockRing.visible = false;
      flashLight.intensity = 0;

      for (let i = 0; i < MAX_SMOKE_FIRE; i++) {
        sfPool[i].active = false;
        sfAlphas[i] = 0;
        sfSizes[i] = 0;
        sfHeats[i] = 0;
      }
      sfOffsetAttr.needsUpdate = true;
      sfAlphaAttr.needsUpdate = true;
      sfSizeAttr.needsUpdate = true;
      sfHeatAttr.needsUpdate = true;

      for (let i = 0; i < MAX_SPARKS; i++) {
        sparkPool[i].active = false;
        dummy.position.set(0, -999, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, dummy.matrix);
      }
      sparkMesh.instanceMatrix.needsUpdate = true;

      for (let i = 0; i < MAX_DEBRIS; i++) {
        debrisPool[i].active = false;
        dummy.position.set(0, -999, 0);
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        debrisMesh.setMatrixAt(i, dummy.matrix);
      }
      debrisMesh.instanceMatrix.needsUpdate = true;
    },

    update: (dt, speedX, _multiplier, _planePos, camera) => {
      for (let i = 0; i < MAX_SMOKE_FIRE; i++) {
        const p = sfPool[i];
        if (!p.active) {
          sfAlphas[i] = 0;
          sfSizes[i] = 0;
          continue;
        }
        p.life += dt;
        if (p.life >= p.maxLife) {
          p.active = false;
          sfAlphas[i] = 0;
          sfSizes[i] = 0;
          continue;
        }
        const t = p.life / p.maxLife;
        const damp = Math.exp(-p.drag * dt);
        p.vx *= damp;
        p.vy = p.vy * damp + p.buoyancy * dt;
        p.vz *= damp;
        p.x += (p.vx - speedX * 0.35) * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;

        sfPositions[i * 3] = p.x;
        sfPositions[i * 3 + 1] = p.y;
        sfPositions[i * 3 + 2] = p.z;
        sfSizes[i] = THREE.MathUtils.lerp(p.startSize, p.endSize, Math.pow(t, 0.58));

        if (p.kind === 'fire') {
          sfHeats[i] = Math.max(0, 1 - t * 1.4);
          if (t < 0.2) tmpColor.copy(cWhiteHot).lerp(cFireOrange, t / 0.2);
          else if (t < 0.5) tmpColor.copy(cFireOrange).lerp(cFireRed, (t - 0.2) / 0.3);
          else tmpColor.copy(cFireRed).lerp(cDarkSmoke, (t - 0.5) / 0.5);
          sfAlphas[i] = Math.sin(Math.min(1, t * 4.5) * (Math.PI / 2)) * (1 - Math.pow(t, 1.5)) * 0.9;
        } else if (p.kind === 'smoke') {
          sfHeats[i] = Math.max(0, 0.38 - t * 0.85);
          tmpColor.copy(cMidSmoke).lerp(cDarkSmoke, Math.min(1, t * 1.3));
          sfAlphas[i] = Math.sin(Math.min(1, t * 3.8) * (Math.PI / 2)) * (1 - Math.pow(t, 1.4)) * 0.78;
        } else {
          sfHeats[i] = 0;
          tmpColor.copy(cVaporMist);
          sfAlphas[i] = Math.sin(t * Math.PI) * 0.28;
        }
        sfColors[i * 3] = tmpColor.r;
        sfColors[i * 3 + 1] = tmpColor.g;
        sfColors[i * 3 + 2] = tmpColor.b;
      }
      sfOffsetAttr.needsUpdate = true;
      sfSizeAttr.needsUpdate = true;
      sfAlphaAttr.needsUpdate = true;
      sfColorAttr.needsUpdate = true;
      sfHeatAttr.needsUpdate = true;

      // Update sparks
      let sparksDirty = false;
      for (let i = 0; i < MAX_SPARKS; i++) {
        const sp = sparkPool[i];
        if (!sp.active) continue;
        sparksDirty = true;
        sp.life += dt;
        if (sp.life >= sp.maxLife) {
          sp.active = false;
          dummy.position.set(0, -999, 0);
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          sparkMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        sp.vy -= 9.5 * dt;
        sp.x += (sp.vx - speedX * 0.2) * dt;
        sp.y += sp.vy * dt;
        sp.z += sp.vz * dt;
        const t = sp.life / sp.maxLife;
        const s = sp.startScale * (1 - t);
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(s * 2.2, s * 0.55, s * 0.55);
        dummy.updateMatrix();
        sparkMesh.setMatrixAt(i, dummy.matrix);
        sparkMesh.setColorAt(i, sp.color);
      }
      if (sparksDirty) {
        sparkMesh.instanceMatrix.needsUpdate = true;
        if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
      }

      // Update tumbling debris
      let debrisDirty = false;
      for (let i = 0; i < MAX_DEBRIS; i++) {
        const d = debrisPool[i];
        if (!d.active) continue;
        debrisDirty = true;
        d.life += dt;
        if (d.life >= d.maxLife) {
          d.active = false;
          dummy.position.set(0, -999, 0);
          dummy.scale.setScalar(0);
          dummy.updateMatrix();
          debrisMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        d.vy -= 14.5 * dt;
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.z += d.vz * dt;
        d.rx += d.vrx * dt;
        d.ry += d.vry * dt;
        d.rz += d.vrz * dt;
        const fade = Math.max(0, 1 - d.life / d.maxLife);
        dummy.position.set(d.x, d.y, d.z);
        dummy.rotation.set(d.rx, d.ry, d.rz);
        dummy.scale.set(d.sx * fade, d.sy * fade, d.sz * fade);
        dummy.updateMatrix();
        debrisMesh.setMatrixAt(i, dummy.matrix);
      }
      if (debrisDirty) debrisMesh.instanceMatrix.needsUpdate = true;

      // Update detonation flash & shockwave
      if (blastTime >= 0) {
        blastTime += dt;
        if (!secondaryTriggered && blastTime > 0.16) {
          secondaryTriggered = true;
          const p2 = blastOrigin.clone().add(new THREE.Vector3(blastForwardVel * 0.12, 0.8, 0));
          spawnBurst(p2, blastForwardVel * 0.65, 1);
          flashLight.intensity = 32;
        }
        if (camera) {
          flashSphere.quaternion.copy(camera.quaternion);
          shockRing.quaternion.copy(camera.quaternion);
        }
        const fFade = Math.max(0, 1 - blastTime / 0.35);
        flashSphere.visible = fFade > 0.01;
        flashSphere.scale.setScalar(12 + blastTime * 45);
        flashSphereMat.uniforms.uOpacity.value = fFade;
        flashLight.intensity = Math.max(0, flashLight.intensity - dt * 110);

        const sProg = Math.min(1, blastTime / 0.72);
        shockRing.visible = sProg < 1;
        shockRing.scale.setScalar(4 + sProg * 54);
        shockMat.uniforms.uOpacity.value = (1 - sProg) * 0.9;
        if (blastTime > 3.5) blastTime = -1;
      }

      // Update Continuous Curved Red Flight Line (starts from takeoff / off-screen left-bottom and arcs continuously into aircraft tail)
      if (hasOrigin && trailCount >= 1) {
        let offLeftX = latestNozzle.x - 52.0;
        let offBottomY = latestNozzle.y - 18.0;
        if (camera) {
          camera.updateMatrixWorld();
          ndcAnchor.set(-1.18, -0.88, 0.5).unproject(camera);
          rayDir.copy(ndcAnchor).sub(camera.position);
          if (rayDir.z < -1e-4) {
            const tPlane = (latestNozzle.z - camera.position.z) / rayDir.z;
            if (tPlane > 0 && tPlane < 240) {
              offLeftX = camera.position.x + rayDir.x * tPlane;
              offBottomY = camera.position.y + rayDir.y * tPlane;
            }
          }
        }
        const startX = Math.max(originPoint.x, offLeftX);
        const startY = Math.max(originPoint.y, offBottomY);
        const startZ = originPoint.z;

        centerCrimsonTrail.mesh.visible = true;
        centerCrimsonTrail.mat.uniforms.uOpacity.value = 0.98;

        for (let i = 0; i < TRAIL_SEGMENTS; i++) {
          const u = 1 - i / (TRAIL_SEGMENTS - 1); // 1 at plane tail -> 0 at start anchor
          curvePts[i].set(
            THREE.MathUtils.lerp(startX, latestNozzle.x, u),
            startY + (latestNozzle.y - startY) * Math.pow(u, 1.85),
            THREE.MathUtils.lerp(startZ, latestNozzle.z, u)
          );
        }

        for (let i = 0; i < TRAIL_SEGMENTS; i++) {
          const u = 1 - i / (TRAIL_SEGMENTS - 1);
          const p = curvePts[i];
          const prev = curvePts[Math.max(0, i - 1)];
          const next = curvePts[Math.min(TRAIL_SEGMENTS - 1, i + 1)];
          const tx = prev.x - next.x;
          const ty = prev.y - next.y;
          const tLen = Math.hypot(tx, ty);
          const nx = tLen > 1e-4 ? -ty / tLen : 0;
          const ny = tLen > 1e-4 ? tx / tLen : 1;
          const hw = 0.13 + u * 0.08;
          const a = 0.92 + u * 0.08;
          const idx = i * 6;
          centerCrimsonTrail.positions[idx] = p.x + nx * hw;
          centerCrimsonTrail.positions[idx + 1] = p.y + ny * hw;
          centerCrimsonTrail.positions[idx + 2] = p.z;
          centerCrimsonTrail.positions[idx + 3] = p.x - nx * hw;
          centerCrimsonTrail.positions[idx + 4] = p.y - ny * hw;
          centerCrimsonTrail.positions[idx + 5] = p.z;
          centerCrimsonTrail.alphas[i * 2] = a;
          centerCrimsonTrail.alphas[i * 2 + 1] = a;
        }
        (centerCrimsonTrail.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        (centerCrimsonTrail.mesh.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
      }

      // Wingtip vapor trails appear smoothly at speed
      if (trailCount > 2) {
        const speedAlpha = THREE.MathUtils.clamp((speedX - 12) / 55, 0, 1);

        const updateWingRibbon = (
          r: ReturnType<typeof createRibbon>,
          halfWidthBase: number,
          maxAlpha: number
        ) => {
          r.mesh.visible = speedAlpha > 0.02;
          r.mat.uniforms.uOpacity.value = speedAlpha * maxAlpha;
          if (!r.mesh.visible) return;
          for (let i = 0; i < TRAIL_SEGMENTS; i++) {
            const p = r.points[i];
            if (i > 0) p.x -= speedX * dt * 0.55;
            const t = i / (TRAIL_SEGMENTS - 1);
            const hw = halfWidthBase * (1 - t * 0.75);
            const a = (1 - t) * (1 - t);
            const idx = i * 6;
            r.positions[idx] = p.x;
            r.positions[idx + 1] = p.y + hw;
            r.positions[idx + 2] = p.z;
            r.positions[idx + 3] = p.x;
            r.positions[idx + 4] = p.y - hw;
            r.positions[idx + 5] = p.z;
            r.alphas[i * 2] = a;
            r.alphas[i * 2 + 1] = a;
          }
          (r.mesh.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
          (r.mesh.geometry.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
        };

        updateWingRibbon(portTrail, 0.045, 0.24);
        updateWingRibbon(stbdTrail, 0.045, 0.24);
      }
    },

    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}

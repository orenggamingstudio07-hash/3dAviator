import * as THREE from 'three';
import { createAirfieldTextures } from './proceduralTextures';

export function createSoftGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const grad = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.18, 'rgba(255,255,255,0.94)');
  grad.addColorStop(0.38, 'rgba(205,232,255,0.42)');
  grad.addColorStop(0.7, 'rgba(120,180,255,0.10)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface WorldEnvironment {
  update: (params: {
    dt: number;
    time: number;
    planePos: THREE.Vector3;
    speedX: number;
    multiplier: number;
    phase: 'BETTING' | 'FLYING' | 'CRASHED';
    crashFlash: number;
  }) => void;
  resetRunway: () => void;
  getHorizonColor: () => THREE.Color;
  getSpaceBlend: () => number;
  dispose: () => void;
}

export function createWorldEnvironment(
  scene: THREE.Scene,
  glowTexture: THREE.Texture
): WorldEnvironment {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const textures = track(createAirfieldTextures());
  // Positioned cleanly in the top-right sky, clear of the aircraft nose/propeller
  const orbitalSunDir = new THREE.Vector3(0.52, 0.13, -0.844).normalize();

  // --- 1. Authentic Deep Outer Space Astrophotography Nebula Sky Dome ---
  const skyUniforms = {
    uSpaceCore: { value: new THREE.Color(0x010206) },
    uNebulaColor: { value: new THREE.Color(0x164185) },
    uSunDir: { value: orbitalSunDir.clone() },
    uSunColor: { value: new THREE.Color(0xfff8e6) },
    uCrashFlash: { value: 0.0 },
  };

  const skyMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uSpaceCore;
        uniform vec3 uNebulaColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uCrashFlash;
        varying vec3 vWorldDir;

        float hash31(vec3 p) {
          p = fract(p * vec3(443.8975, 397.2973, 491.1871));
          p += dot(p, p.yxz + 19.19);
          return fract((p.x + p.y) * p.z);
        }

        float noise3(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float n000 = hash31(i);
          float n100 = hash31(i + vec3(1.0, 0.0, 0.0));
          float n010 = hash31(i + vec3(0.0, 1.0, 0.0));
          float n110 = hash31(i + vec3(1.0, 1.0, 0.0));
          float n001 = hash31(i + vec3(0.0, 0.0, 1.0));
          float n101 = hash31(i + vec3(1.0, 0.0, 1.0));
          float n011 = hash31(i + vec3(0.0, 1.0, 1.0));
          float n111 = hash31(i + vec3(1.0, 1.0, 1.0));
          float nx00 = mix(n000, n100, f.x);
          float nx10 = mix(n010, n110, f.x);
          float nx01 = mix(n001, n101, f.x);
          float nx11 = mix(n011, n111, f.x);
          return mix(mix(nx00, nx10, f.y), mix(nx01, nx11, f.y), f.z);
        }

        float fbm2(vec3 p) {
          return 0.55 * noise3(p) + 0.30 * noise3(p * 2.07 + vec3(13.1, 7.7, 19.3));
        }

        float fbm3(vec3 p) {
          float v = 0.0;
          float a = 0.54;
          for (int i = 0; i < 3; i++) {
            v += a * noise3(p);
            p = p * 2.07 + vec3(13.1, 7.7, 19.3);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sDir = normalize(uSunDir);

          // --- Sweeping Milky Way Galactic Band & Great Rift Dust Lanes (fast shared noise) ---
          vec3 warp = vec3(
            fbm2(dir * 1.55 + vec3(1.2, 0.4, 2.7)),
            fbm2(dir * 1.55 + vec3(6.8, 3.1, 1.9)),
            fbm2(dir * 1.55 + vec3(2.4, 8.3, 5.1))
          );
          vec3 p = dir * 2.2 + (warp - 0.5) * 0.9;

          vec3 galNormal = normalize(vec3(-0.56, 0.82, 0.06));
          float galDist = dot(dir, galNormal) + (warp.y - 0.5) * 0.13;
          float milkyGlow = exp(-(galDist * galDist) * 18.0);
          float milkyCoreSpine = exp(-(galDist * galDist) * 52.0);

          float nA = fbm3(p * 1.35);
          float nB = fbm3(p * 2.4 + vec3(3.1, 7.4, 1.8));
          float cloudTex = smoothstep(0.24, 0.82, nA);
          float fineCloud = smoothstep(0.28, 0.80, nB);
          // Dark Great Rift silhouette dust channels splitting the Milky Way river
          float greatRift = smoothstep(0.42, 0.70, nB) * milkyCoreSpine;

          vec3 galCoreDir = normalize(vec3(-0.22, -0.10, -0.97));
          float bulge = pow(max(dot(dir, galCoreDir), 0.0), 4.5);
          float tealMask = smoothstep(0.45, 0.75, warp.x);
          float magentaMask = smoothstep(0.46, 0.76, warp.z);

          vec3 col = uSpaceCore;
          // Multi-color Milky Way palette: indigo-violet outer, sapphire-teal clouds, magenta H-alpha pockets
          vec3 armCol = mix(vec3(0.14, 0.07, 0.30), vec3(0.08, 0.22, 0.54), smoothstep(0.24, 0.72, nA));
          armCol = mix(armCol, vec3(0.05, 0.36, 0.44), tealMask * 0.62);
          armCol = mix(armCol, vec3(0.42, 0.10, 0.28), magentaMask * 0.58);
          armCol += vec3(0.10, 0.22, 0.42) * fineCloud * 0.55;

          vec3 coreCol = vec3(0.54, 0.32, 0.14);
          vec3 mwCol = mix(armCol, coreCol, bulge * 0.76);
          mwCol *= (0.45 + 0.68 * cloudTex);
          mwCol *= (1.0 - greatRift * 0.76);
          col += mwCol * milkyGlow * (0.52 + 0.44 * bulge);

          // --- Distant Tilted Spiral Galaxy (upper-left deep cosmos) ---
          vec3 gDir = normalize(vec3(-0.48, 0.30, -0.82));
          float gDot = dot(dir, gDir);
          if (gDot > 0.92) {
            vec3 gRight = normalize(cross(vec3(0.0, 1.0, 0.0), gDir));
            vec3 gUp = cross(gDir, gRight);
            float lx = dot(dir - gDir * gDot, gRight);
            float ly = dot(dir - gDir * gDot, gUp);
            // Tilt & foreshorten into inclined spiral disc
            float rx = lx * 0.88 - ly * 0.47;
            float ry = (lx * 0.47 + ly * 0.88) * 2.45;
            float r = length(vec2(rx, ry));
            float ang = atan(ry, rx);
            float gCore = exp(-r * 88.0);
            float gDisc = exp(-r * 24.0) * (0.68 + 0.32 * sin(ang * 2.0 + r * 95.0));
            col += vec3(0.95, 0.82, 0.62) * gCore * 0.55;
            col += vec3(0.32, 0.56, 0.92) * gDisc * 0.26;
          }

          // --- Multi-Hued Distant Emission Nebulae (Rose/Turquoise & Violet/Gold Pockets) ---
          vec3 knotDir = normalize(vec3(0.18, -0.08, -0.98));
          float knotCore = pow(max(dot(dir, knotDir), 0.0), 75.0) * smoothstep(0.28, 0.82, cloudTex);
          float knotHalo = pow(max(dot(dir, knotDir), 0.0), 28.0) * smoothstep(0.32, 0.85, fineCloud);
          col += vec3(0.55, 0.14, 0.30) * knotCore * 0.52;
          col += vec3(0.06, 0.36, 0.46) * knotHalo * 0.28;

          vec3 violetDir = normalize(vec3(-0.56, -0.20, -0.80));
          float violetKnot = pow(max(dot(dir, violetDir), 0.0), 34.0) * smoothstep(0.25, 0.82, cloudTex);
          col += vec3(0.32, 0.14, 0.50) * violetKnot * 0.42;
          col += vec3(0.48, 0.28, 0.14) * pow(max(dot(dir, violetDir), 0.0), 90.0) * 0.38;

          // Crisp Orbital Sun & White Corona Flare
          float sunDot = max(dot(dir, sDir), 0.0);
          col += uSunColor * pow(sunDot, 68.0) * 0.32;
          col += vec3(1.0, 0.99, 0.95) * pow(sunDot, 380.0) * 1.45;
          col += vec3(1.0, 1.0, 1.0) * smoothstep(0.9990, 0.9997, sunDot) * 2.2;

          col += vec3(0.45, 0.08, 0.06) * uCrashFlash * 0.25;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );

  const skyGroup = new THREE.Group();
  scene.add(skyGroup);

  const skyDome = new THREE.Mesh(track(new THREE.SphereGeometry(1800, 24, 16)), skyMat);
  skyDome.frustumCulled = false;
  skyGroup.add(skyDome);

  // --- 2. Multi-Layer Crisp Astronomical Starfield + Milky Way Star Stream ---
  const galNormal = new THREE.Vector3(-0.56, 0.82, 0.06).normalize();
  const galU = new THREE.Vector3(0, 0, 1).cross(galNormal).normalize();
  const galV = new THREE.Vector3().crossVectors(galNormal, galU).normalize();
  const tmpDir = new THREE.Vector3();

  const createStarLayer = (
    count: number,
    baseSize: number,
    bandBias: number,
    minLum: number,
    maxLum: number,
    heroWarmth = false
  ) => {
    const pos = new Float32Array(count * 3);
    const cols = new Float32Array(count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const useBand = Math.random() < bandBias;
      if (useBand) {
        // Pack concentrated stars along the Milky Way diagonal plane
        const lat = (Math.random() + Math.random() + Math.random() - 1.5) * 0.22;
        tmpDir
          .copy(galU)
          .multiplyScalar(Math.cos(theta))
          .addScaledVector(galV, Math.sin(theta))
          .addScaledVector(galNormal, lat)
          .normalize();
      } else {
        const cosPhi = -1 + Math.random() * 2;
        const phi = Math.acos(cosPhi);
        tmpDir.set(
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta)
        );
      }
      const r = 1180 + Math.random() * 340;
      pos[i * 3] = tmpDir.x * r;
      pos[i * 3 + 1] = tmpDir.y * r;
      pos[i * 3 + 2] = tmpDir.z * r;

      const tint = Math.random();
      if (heroWarmth && tint > 0.72) c.setHex(0xffc98b);
      else if (heroWarmth && tint > 0.56) c.setHex(0xfda4af);
      else if (tint > 0.90) c.setHex(0xd8b4fe);
      else if (tint > 0.80) c.setHex(0xffd9b0);
      else if (tint > 0.72) c.setHex(0x67e8f9);
      else if (tint > 0.48) c.setHex(0x9bd0ff);
      else c.setHex(0xf8fbff);

      const lum = THREE.MathUtils.lerp(minLum, maxLum, Math.pow(Math.random(), 1.4));
      cols[i * 3] = c.r * lum;
      cols[i * 3 + 1] = c.g * lum;
      cols[i * 3 + 2] = c.b * lum;
    }
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mat = track(
      new THREE.PointsMaterial({
        map: glowTexture,
        size: baseSize,
        vertexColors: true,
        transparent: true,
        opacity: 0.98,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    skyGroup.add(pts);
    return pts;
  };

  // Layer A: 4,200 crisp visible pinpoint stars across dark cosmos
  createStarLayer(4200, 9.0, 0.45, 0.52, 0.98);
  // Layer B: 750 bright medium cluster stars (sapphire, ice-white, warm amber)
  createStarLayer(750, 15.5, 0.65, 0.75, 1.0);
  // Layer C: 40 luminous hero stars with clean astronomical halo
  createStarLayer(40, 29.0, 0.75, 0.9, 1.0, true);

  // --- 3. Distant Curved Planet Earth Low on the Orbital Horizon ---
  const EARTH_RADIUS = 500;
  const earthGroup = new THREE.Group();
  earthGroup.position.set(360, -730, -340);
  scene.add(earthGroup);

  const earthSphereMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.earthMap,
      roughness: 0.78,
      metalness: 0.04,
      emissive: 0x04122b,
      emissiveIntensity: 0.18,
      fog: false,
    })
  );
  const earthSphere = new THREE.Mesh(
    track(new THREE.SphereGeometry(EARTH_RADIUS, 48, 36)),
    earthSphereMat
  );
  // Tilt Earth axis so sapphire oceans & continents (equator/mid-latitudes) face camera instead of North Pole ice cap
  earthSphere.rotation.x = Math.PI / 2.2;
  earthSphere.rotation.y = 0.6;
  earthGroup.add(earthSphere);

  const earthCloudMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.earthCloudMap,
      transparent: true,
      opacity: 0.44,
      roughness: 0.92,
      depthWrite: false,
      fog: false,
    })
  );
  const earthCloudSphere = new THREE.Mesh(
    track(new THREE.SphereGeometry(EARTH_RADIUS + 4.5, 40, 30)),
    earthCloudMat
  );
  earthCloudSphere.rotation.x = Math.PI / 2.2;
  earthCloudSphere.rotation.y = 0.6;
  earthGroup.add(earthCloudSphere);

  // Glowing Rayleigh Atmospheric Limb (Real Space Horizon Blue-Cyan)
  const earthAtmoMat = track(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColorInner: { value: new THREE.Color(0x93c5fd) },
        uColorOuter: { value: new THREE.Color(0x0284c7) },
      },
      vertexShader: `
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vNormalW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        varying vec3 vNormalW;
        varying vec3 vWorldPos;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float edge = clamp(-dot(normalize(vNormalW), viewDir), 0.0, 1.0);
          float rim = pow(smoothstep(0.0, 0.2, edge), 2.2);
          vec3 col = mix(uColorOuter, uColorInner, rim);
          gl_FragColor = vec4(col, rim * 0.62);
        }
      `,
    })
  );
  earthGroup.add(
    new THREE.Mesh(track(new THREE.SphereGeometry(EARTH_RADIUS + 26, 48, 36)), earthAtmoMat)
  );

  // --- 5. Engineered International Space Station (ISS) & Orbital Launch Deck ---
  const issGroup = new THREE.Group();
  scene.add(issGroup);

  const trussMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3b4454, roughness: 0.42, metalness: 0.82 })
  );
  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.48, metalness: 0.78 })
  );
  const moduleMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.issModuleMap,
      roughness: 0.38,
      metalness: 0.62,
    })
  );
  const goldFoilMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd4942a, roughness: 0.28, metalness: 0.9 })
  );
  const solarMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.solarMap,
      roughness: 0.2,
      metalness: 0.82,
      side: THREE.DoubleSide,
    })
  );
  const radiatorMat = track(
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.45, metalness: 0.35, side: THREE.DoubleSide })
  );
  const redGlowMat = track(new THREE.MeshBasicMaterial({ color: 0xff2b45 }));
  const cyanGlowMat = track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));

  // 5A. Beveled Orbital Launch Catapult Deck (top surface y = 0.67)
  const launchDeck = new THREE.Mesh(
    track(new THREE.BoxGeometry(155, 0.34, 18)),
    track(
      new THREE.MeshStandardMaterial({
        map: textures.runwayMap,
        bumpMap: textures.runwayBump,
        bumpScale: 0.04,
        roughness: 0.58,
        metalness: 0.42,
      })
    )
  );
  launchDeck.position.set(42, 0.5, 0);
  launchDeck.receiveShadow = true;
  issGroup.add(launchDeck);

  // Under-deck beveled keel truss & side catwalk guard rails
  const keelMesh = new THREE.Mesh(track(new THREE.BoxGeometry(150, 1.4, 10)), darkMetalMat);
  keelMesh.position.set(42, -0.35, 0);
  issGroup.add(keelMesh);

  for (const side of [-1, 1] as const) {
    const rail = new THREE.Mesh(track(new THREE.BoxGeometry(152, 0.22, 0.35)), trussMat);
    rail.position.set(42, 0.78, side * 9.1);
    issGroup.add(rail);
  }

  // Hydraulic Blast Deflector Shield behind launch position
  for (let p = -1; p <= 1; p++) {
    const jbd = new THREE.Mesh(track(new THREE.BoxGeometry(2.8, 0.14, 2.2)), darkMetalMat);
    jbd.position.set(-4.8, 1.05, p * 2.4);
    jbd.rotation.z = -0.38;
    issGroup.add(jbd);
  }

  // Animated Sequential Launch Track Strobes
  const strobeCount = 14;
  const launchStrobes = new THREE.InstancedMesh(
    track(new THREE.SphereGeometry(0.14, 6, 6)),
    track(new THREE.MeshBasicMaterial({ color: 0xffffff })),
    strobeCount
  );
  const dummy = new THREE.Object3D();
  const strobeColor = new THREE.Color();
  for (let i = 0; i < strobeCount; i++) {
    dummy.position.set(-14 + i * 10.5, 0.69, 0);
    dummy.updateMatrix();
    launchStrobes.setMatrixAt(i, dummy.matrix);
    launchStrobes.setColorAt(i, strobeColor.setHex(0x38bdf8));
  }
  launchStrobes.instanceMatrix.needsUpdate = true;
  if (launchStrobes.instanceColor) launchStrobes.instanceColor.needsUpdate = true;
  issGroup.add(launchStrobes);

  const edgeLights = new THREE.InstancedMesh(
    track(new THREE.BoxGeometry(0.28, 0.16, 0.28)),
    cyanGlowMat,
    28
  );
  for (let i = 0; i < 14; i++) {
    const lx = -26 + i * 10.5;
    dummy.position.set(lx, 0.7, -8.8);
    dummy.updateMatrix();
    edgeLights.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.set(lx, 0.7, 8.8);
    dummy.updateMatrix();
    edgeLights.setMatrixAt(i * 2 + 1, dummy.matrix);
  }
  edgeLights.instanceMatrix.needsUpdate = true;
  issGroup.add(edgeLights);

  // 5B. Distant Detailed ISS Orbital Superstructure (strictly behind z <= -32, never crossing launch deck or camera!)
  const stationCore = new THREE.Group();
  stationCore.position.set(16, 7.5, -46);
  issGroup.add(stationCore);

  // Open-Frame 3D Lattice Truss Spine running horizontally along X (x = -46 .. +46)
  const trussLen = 92;
  for (const ty of [-1.0, 1.0]) {
    for (const tz of [-1.0, 1.0]) {
      const girder = new THREE.Mesh(track(new THREE.BoxGeometry(trussLen, 0.26, 0.26)), trussMat);
      girder.position.set(0, ty, tz);
      stationCore.add(girder);
    }
  }
  const strutGeo = track(new THREE.CylinderGeometry(0.1, 0.1, 2.9, 6));
  for (let sx = -42; sx <= 42; sx += 4.5) {
    const s1 = new THREE.Mesh(strutGeo, trussMat);
    s1.position.set(sx, 0, 1.0);
    s1.rotation.z = 0.78;
    const s2 = new THREE.Mesh(strutGeo, trussMat);
    s2.position.set(sx, 0, -1.0);
    s2.rotation.z = -0.78;
    const ring = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 2.1, 2.1)), darkMetalMat);
    ring.position.set(sx, 0, 0);
    stationCore.add(s1, s2, ring);
  }

  // 4 Pairs of Giant Deep-Sapphire & Gold Solar Array Wings extending in Y (z strictly stays near -46!)
  const solarGeo = track(new THREE.BoxGeometry(7.8, 20, 0.12));
  const mastGeo = track(new THREE.CylinderGeometry(0.22, 0.22, 21, 8));
  const solarWings: THREE.Group[] = [];

  for (const xPos of [-34, -18, 18, 34]) {
    const wingPivot = new THREE.Group();
    wingPivot.position.set(xPos, 0, 0);
    wingPivot.rotation.x = 0.42; // Tilted slightly toward orbital sun, safely within z = -37..-55

    const panelTop = new THREE.Mesh(solarGeo, solarMat);
    panelTop.position.set(0, 11.2, 0);
    const panelBot = new THREE.Mesh(solarGeo, solarMat);
    panelBot.position.set(0, -11.2, 0);
    const mast = new THREE.Mesh(mastGeo, trussMat);
    mast.position.set(0, 0, 0);
    wingPivot.add(panelTop, panelBot, mast);

    stationCore.add(wingPivot);
    solarWings.push(wingPivot);
  }

  // White Thermal Radiator Arrays
  const radGeo = track(new THREE.BoxGeometry(8.5, 9.5, 0.08));
  for (const rx of [-7, 7]) {
    const rad = new THREE.Mesh(radGeo, radiatorMat);
    rad.position.set(rx, 5.8, -2.5);
    rad.rotation.x = 0.25;
    stationCore.add(rad);
  }

  // Tapered Pressurized Orbital Modules (LatheGeometry with beveled docking cones)
  const buildStationModule = (len: number, radius: number) => {
    const half = len * 0.5;
    const pts = [
      new THREE.Vector2(0.01, -half - 0.8),
      new THREE.Vector2(radius * 0.62, -half - 0.5),
      new THREE.Vector2(radius, -half),
      new THREE.Vector2(radius, half),
      new THREE.Vector2(radius * 0.62, half + 0.5),
      new THREE.Vector2(0.01, half + 0.8),
    ];
    const geo = new THREE.LatheGeometry(pts, 24);
    geo.rotateZ(-Math.PI / 2);
    return track(geo);
  };

  const mainHab = new THREE.Mesh(buildStationModule(16, 2.0), moduleMat);
  mainHab.position.set(-4, -1.8, 3.2);
  stationCore.add(mainHab);

  const fwdLab = new THREE.Mesh(buildStationModule(12, 1.85), moduleMat);
  fwdLab.position.set(10, -1.8, 3.2);
  stationCore.add(fwdLab);

  for (const cx of [3.5, 16.5]) {
    const collar = new THREE.Mesh(track(new THREE.CylinderGeometry(2.0, 2.0, 1.0, 20)), goldFoilMat);
    collar.rotation.z = Math.PI / 2;
    collar.position.set(cx, -1.8, 3.2);
    stationCore.add(collar);
  }

  const cupola = new THREE.Mesh(
    track(new THREE.SphereGeometry(1.05, 16, 12)),
    track(new THREE.MeshPhysicalMaterial({ color: 0x0c2438, emissive: 0x1d4ed8, emissiveIntensity: 0.4, clearcoat: 1.0 }))
  );
  cupola.position.set(9, 0.1, 3.2);
  stationCore.add(cupola);

  const radarDish = new THREE.Group();
  radarDish.position.set(-4, 2.2, 0);
  radarDish.add(new THREE.Mesh(track(new THREE.BoxGeometry(3.0, 0.4, 0.35)), trussMat));
  stationCore.add(radarDish);

  const mastBeacon = new THREE.Mesh(track(new THREE.SphereGeometry(0.4, 10, 10)), redGlowMat);
  mastBeacon.position.set(-4, 3.4, 0);
  stationCore.add(mastBeacon);

  const horColor = new THREE.Color(0x02040a);

  return {
    update: ({ dt, time, planePos, speedX, phase, crashFlash }) => {
      skyGroup.position.copy(planePos);

      // Distant Earth sits low on the horizon and recedes smoothly as you climb into deep space
      earthGroup.position.set(planePos.x + 360, planePos.y * 0.32 - 730, -340);
      const spin = Math.max(0.002, speedX * 0.25) * dt / EARTH_RADIUS;
      earthSphere.rotation.z += spin;
      earthCloudSphere.rotation.z += spin * 1.18;
      earthCloudSphere.rotation.y += dt * 0.003;

      radarDish.rotation.y = time * 1.5;
      mastBeacon.visible = Math.sin(time * 5.0) > -0.2;
      skyUniforms.uCrashFlash.value = crashFlash;

      for (const w of solarWings) {
        w.rotation.x = 0.42 + Math.sin(time * 0.25) * 0.05;
      }

      for (let i = 0; i < strobeCount; i++) {
        const wave = Math.sin(time * 10.0 - i * 0.85);
        if (phase === 'BETTING' && wave > 0.55) {
          strobeColor.setHex(0xe0f2fe);
        } else {
          strobeColor.setHex(0x0284c7);
        }
        launchStrobes.setColorAt(i, strobeColor);
      }
      if (launchStrobes.instanceColor) launchStrobes.instanceColor.needsUpdate = true;

      if (speedX > 0.01) {
        issGroup.position.x -= speedX * dt;
      }
      issGroup.visible = issGroup.position.x > -760;
    },
    resetRunway: () => {
      issGroup.visible = true;
      issGroup.position.set(0, 0, 0);
    },
    getHorizonColor: () => horColor,
    getSpaceBlend: () => 1.0,
    dispose: () => {
      for (const item of disposables) item.dispose();
    },
  };
}

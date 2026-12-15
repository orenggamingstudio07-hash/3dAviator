import * as THREE from 'three';

export interface AviatorTextures {
  skinMap: THREE.CanvasTexture;
  skinBump: THREE.CanvasTexture;
  skinRoughness: THREE.CanvasTexture;
  tailMap: THREE.CanvasTexture;
  tailBump: THREE.CanvasTexture;
  wingMap: THREE.CanvasTexture;
  wingBump: THREE.CanvasTexture;
  stabMap: THREE.CanvasTexture;
  propBlurMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface AirfieldTextures {
  runwayMap: THREE.CanvasTexture;
  runwayBump: THREE.CanvasTexture;
  solarMap: THREE.CanvasTexture;
  issModuleMap: THREE.CanvasTexture;
  issSignMap: THREE.CanvasTexture;
  earthMap: THREE.CanvasTexture;
  earthCloudMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createAviatorTextures(): AviatorTextures {
  const size = 512;
  const TAU = Math.PI * 2;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  // Fast FBM lacquered metallic crimson-red base patina
  const img = ctx.createImageData(size, size);
  const bImg = bctx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);

  for (let py = 0; py < size; py++) {
    const v = py / size;
    const vT = v * TAU;
    for (let px = 0; px < size; px++) {
      const u = px / size;
      const uT = u * TAU;
      const n1 = Math.sin(uT * 2 + vT) * Math.cos(vT * 2 - uT);
      const n2 = Math.sin(uT * 5 - vT * 4) * 0.5;
      const n3 = Math.cos(uT * 11 + vT * 9) * 0.22;
      const fbmVal = n1 * 0.45 + n2 * 0.35 + n3 * 0.2;

      const idx = (py * size + px) * 4;
      img.data[idx] = Math.max(0, Math.min(255, Math.round(208 + fbmVal * 18)));
      img.data[idx + 1] = Math.max(0, Math.min(255, Math.round(14 + fbmVal * 8)));
      img.data[idx + 2] = Math.max(0, Math.min(255, Math.round(34 + fbmVal * 10)));
      img.data[idx + 3] = 255;

      bImg.data[idx] = 128;
      bImg.data[idx + 1] = 128;
      bImg.data[idx + 2] = 128;
      bImg.data[idx + 3] = 255;

      const rough = Math.max(55, Math.min(145, Math.round(88 - fbmVal * 22)));
      rImg.data[idx] = rough;
      rImg.data[idx + 1] = rough;
      rImg.data[idx + 2] = rough;
      rImg.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  bctx.putImageData(bImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);

  // Dark Obsidian Anti-Glare Forward Nose Cone & Dorsal Racing Stripe
  const noseGrad = ctx.createLinearGradient(0, 0, 88, 0);
  noseGrad.addColorStop(0, '#181a24');
  noseGrad.addColorStop(0.82, '#28131b');
  noseGrad.addColorStop(1, '#7f0616');
  ctx.fillStyle = noseGrad;
  ctx.fillRect(0, 0, 88, size);

  // Polished Silver Nose Collar Ring
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(86, 0, 4, size);

  // Crisp White/Silver Racing Trim Stripes along flanks
  ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
  ctx.fillRect(105, 122, 360, 11);
  ctx.fillRect(105, 379, 360, 11);
  ctx.fillStyle = 'rgba(24, 26, 36, 0.85)';
  ctx.fillRect(105, 133, 360, 3.5);
  ctx.fillRect(105, 375.5, 360, 3.5);

  // Brushed airflow micro-streaks (lightweight batch)
  for (let i = 0; i < 450; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const len = 8 + Math.random() * 20;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(20,0,5,0.06)';
    ctx.fillRect(x, y, len, 1);
  }

  // Aerospace panel seams, hatches & rivets
  ctx.lineWidth = 1;
  bctx.lineWidth = 1.2;
  for (const xSeam of [140, 198, 252, 310, 372, 432, 478]) {
    ctx.strokeStyle = 'rgba(28, 4, 8, 0.36)';
    ctx.beginPath();
    ctx.moveTo(xSeam, 0);
    ctx.lineTo(xSeam, size);
    ctx.stroke();

    bctx.strokeStyle = '#505050';
    bctx.beginPath();
    bctx.moveTo(xSeam, 0);
    bctx.lineTo(xSeam, size);
    bctx.stroke();

    bctx.fillStyle = '#c4c4c4';
    for (let ry = 10; ry < size; ry += 16) {
      bctx.fillRect(xSeam - 3, ry, 1.5, 1.5);
      bctx.fillRect(xSeam + 3, ry, 1.5, 1.5);
    }
  }
  for (const ySeam of [48, 108, 178, 256, 334, 404, 464]) {
    ctx.strokeStyle = 'rgba(28, 4, 8, 0.25)';
    ctx.beginPath();
    ctx.moveTo(88, ySeam);
    ctx.lineTo(size, ySeam);
    ctx.stroke();

    bctx.strokeStyle = '#5c5c5c';
    bctx.beginPath();
    bctx.moveTo(88, ySeam);
    bctx.lineTo(size, ySeam);
    bctx.stroke();
  }

  // --- Tail Fin Texture (Crimson + White Stripes + Winged-A / AV-01 Code) ---
  const tSize = 512;
  const tailCanvas = document.createElement('canvas');
  tailCanvas.width = tSize;
  tailCanvas.height = tSize;
  const tctx = tailCanvas.getContext('2d')!;

  const tbCanvas = document.createElement('canvas');
  tbCanvas.width = tSize;
  tbCanvas.height = tSize;
  const tbctx = tbCanvas.getContext('2d')!;

  const tailGrad = tctx.createLinearGradient(0, 0, tSize, tSize);
  tailGrad.addColorStop(0, '#dc122c');
  tailGrad.addColorStop(1, '#8c0516');
  tctx.fillStyle = tailGrad;
  tctx.fillRect(0, 0, tSize, tSize);

  tbctx.fillStyle = '#808080';
  tbctx.fillRect(0, 0, tSize, tSize);

  // White tip & racing bars on vertical fin
  tctx.fillStyle = '#f8fafc';
  tctx.fillRect(60, 42, 340, 22);
  tctx.fillRect(85, 76, 300, 12);

  // Dark metallic leading-edge erosion strip
  tctx.fillStyle = '#1f232e';
  tctx.fillRect(0, 0, 42, tSize);

  tctx.strokeStyle = 'rgba(30, 4, 8, 0.42)';
  tctx.lineWidth = 1.8;
  tbctx.strokeStyle = '#404040';
  tbctx.lineWidth = 2.2;
  for (const x of [44, 160, 285, 395]) {
    tctx.beginPath();
    tctx.moveTo(x, 0);
    tctx.lineTo(x, tSize);
    tctx.stroke();
    tbctx.beginPath();
    tbctx.moveTo(x, 0);
    tbctx.lineTo(x, tSize);
    tbctx.stroke();
  }
  for (const y of [110, 220, 340, 445]) {
    tctx.beginPath();
    tctx.moveTo(0, y);
    tctx.lineTo(tSize, y);
    tctx.stroke();
    tbctx.beginPath();
    tbctx.moveTo(0, y);
    tbctx.lineTo(tSize, y);
    tbctx.stroke();
  }

  tctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  tctx.font = 'italic bold 52px sans-serif';
  tctx.textAlign = 'center';
  tctx.fillText('A', 245, 260);
  tctx.font = 'bold 20px monospace';
  tctx.fillText('AV-779', 245, 310);

  // --- Main Wing Texture (Crimson Paint + Panel Seams + White Winged-A Insignia) ---
  const wSize = 512;
  const wingCanvas = document.createElement('canvas');
  wingCanvas.width = wSize;
  wingCanvas.height = wSize;
  const wctx = wingCanvas.getContext('2d')!;

  const wbCanvas = document.createElement('canvas');
  wbCanvas.width = wSize;
  wbCanvas.height = wSize;
  const wbctx = wbCanvas.getContext('2d')!;

  const wGrad = wctx.createLinearGradient(0, 0, wSize, 0);
  wGrad.addColorStop(0, '#d81028');
  wGrad.addColorStop(0.6, '#b8081e');
  wGrad.addColorStop(1, '#850413');
  wctx.fillStyle = wGrad;
  wctx.fillRect(0, 0, wSize, wSize);

  wbctx.fillStyle = '#808080';
  wbctx.fillRect(0, 0, wSize, wSize);

  // Metallic leading-edge de-icing boot
  wctx.fillStyle = '#e2e8f0';
  wctx.fillRect(0, 0, 19, wSize);

  // White Winged-A insignia in mid-span
  wctx.save();
  wctx.translate(230, 280);
  wctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  wctx.fillRect(-65, -29, 60, 9);
  wctx.fillRect(-55, -14, 50, 7.5);
  wctx.fillRect(-45, -1, 40, 6.5);
  wctx.font = 'italic 900 68px sans-serif';
  wctx.fillText('A', 3, 18);
  wctx.restore();

  // Wingtip white racing bars
  wctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  wctx.fillRect(70, 442, 310, 11);
  wctx.fillRect(70, 461, 310, 6);

  // Wing panel seams & rivets
  wctx.strokeStyle = 'rgba(24, 2, 6, 0.35)';
  wctx.lineWidth = 1.2;
  wbctx.strokeStyle = '#444444';
  wbctx.lineWidth = 1.4;
  for (let x = 70; x < wSize; x += 75) {
    wctx.beginPath();
    wctx.moveTo(x, 0);
    wctx.lineTo(x, wSize);
    wctx.stroke();
    wbctx.beginPath();
    wbctx.moveTo(x, 0);
    wbctx.lineTo(x, wSize);
    wbctx.stroke();
  }
  for (let y = 64; y < wSize; y += 80) {
    wctx.beginPath();
    wctx.moveTo(0, y);
    wctx.lineTo(wSize, y);
    wctx.stroke();
    wbctx.beginPath();
    wbctx.moveTo(0, y);
    wbctx.lineTo(wSize, y);
    wbctx.stroke();
  }

  // Stabilizer texture
  const stabCanvas = document.createElement('canvas');
  stabCanvas.width = 512;
  stabCanvas.height = 512;
  const sctx = stabCanvas.getContext('2d')!;
  sctx.fillStyle = '#b4081d';
  sctx.fillRect(0, 0, 512, 512);
  sctx.fillStyle = '#f8fafc';
  sctx.fillRect(60, 420, 380, 22);

  // Prop Blur Texture
  const propCanvas = document.createElement('canvas');
  propCanvas.width = 512;
  propCanvas.height = 512;
  const pctx = propCanvas.getContext('2d')!;
  const pcx = 256;
  const pGrad = pctx.createRadialGradient(pcx, pcx, 22, pcx, pcx, 248);
  pGrad.addColorStop(0, 'rgba(255,255,255,0.04)');
  pGrad.addColorStop(0.35, 'rgba(255,235,220,0.22)');
  pGrad.addColorStop(0.85, 'rgba(255,245,240,0.12)');
  pGrad.addColorStop(0.95, 'rgba(255,220,200,0.34)');
  pGrad.addColorStop(1, 'rgba(255,255,255,0)');
  pctx.fillStyle = pGrad;
  pctx.beginPath();
  pctx.arc(pcx, pcx, 248, 0, TAU);
  pctx.fill();

  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3;
    const sweep = pctx.createRadialGradient(pcx, pcx, 28, pcx, pcx, 242);
    sweep.addColorStop(0, 'rgba(255,255,255,0)');
    sweep.addColorStop(0.55, 'rgba(255,255,255,0.28)');
    sweep.addColorStop(1, 'rgba(255,255,255,0.04)');
    pctx.fillStyle = sweep;
    pctx.beginPath();
    pctx.moveTo(pcx, pcx);
    pctx.arc(pcx, pcx, 244, a, a + 0.56);
    pctx.closePath();
    pctx.fill();
  }

  const mkTex = (c: HTMLCanvasElement, srgb: boolean, repeat = false) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) {
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.RepeatWrapping;
    }
    t.anisotropy = 8;
    return t;
  };

  const skinMap = mkTex(colorCanvas, true, true);
  const skinBump = mkTex(bumpCanvas, false, true);
  const skinRoughness = mkTex(roughCanvas, false, true);
  const tailMap = mkTex(tailCanvas, true);
  const tailBump = mkTex(tbCanvas, false);
  const wingMap = mkTex(wingCanvas, true);
  const wingBump = mkTex(wbCanvas, false);
  const stabMap = mkTex(stabCanvas, true);
  const propBlurMap = mkTex(propCanvas, true);

  return {
    skinMap,
    skinBump,
    skinRoughness,
    tailMap,
    tailBump,
    wingMap,
    wingBump,
    stabMap,
    propBlurMap,
    dispose: () => {
      skinMap.dispose();
      skinBump.dispose();
      skinRoughness.dispose();
      tailMap.dispose();
      tailBump.dispose();
      wingMap.dispose();
      wingBump.dispose();
      stabMap.dispose();
      propBlurMap.dispose();
    },
  };
}

export function createAirfieldTextures(): AirfieldTextures {
  // 1. Weathered Asphalt/Steel Runway Texture (direct ImageData grain — fast!)
  const rCanvas = document.createElement('canvas');
  rCanvas.width = 512;
  rCanvas.height = 256;
  const rctx = rCanvas.getContext('2d')!;

  const rbCanvas = document.createElement('canvas');
  rbCanvas.width = 512;
  rbCanvas.height = 256;
  const rbctx = rbCanvas.getContext('2d')!;

  const rImg = rctx.createImageData(512, 256);
  const rbImg = rbctx.createImageData(512, 256);
  for (let i = 0; i < 512 * 256; i++) {
    const idx = i * 4;
    const j = Math.floor(Math.random() * 14);
    rImg.data[idx] = 24 + j;
    rImg.data[idx + 1] = 28 + j;
    rImg.data[idx + 2] = 38 + j;
    rImg.data[idx + 3] = 255;

    const bv = 118 + Math.floor(Math.random() * 24);
    rbImg.data[idx] = bv;
    rbImg.data[idx + 1] = bv;
    rbImg.data[idx + 2] = bv;
    rbImg.data[idx + 3] = 255;
  }
  rctx.putImageData(rImg, 0, 0);
  rbctx.putImageData(rbImg, 0, 0);

  // Runway centerline dashes & edge lines
  rctx.fillStyle = '#e2e8f0';
  for (let x = 20; x < 490; x += 55) {
    rctx.fillRect(x, 124, 31, 8);
  }
  rctx.fillStyle = '#38bdf8';
  rctx.fillRect(0, 13, 512, 5);
  rctx.fillRect(0, 238, 512, 5);

  // 2. High-Detail ISS Photovoltaic Solar Array Texture (Deep Sapphire-Gold Cells + Busbars)
  const solCanvas = document.createElement('canvas');
  solCanvas.width = 512;
  solCanvas.height = 512;
  const solCtx = solCanvas.getContext('2d')!;
  const solGrad = solCtx.createLinearGradient(0, 0, 512, 512);
  solGrad.addColorStop(0, '#10203a');
  solGrad.addColorStop(0.5, '#1e3a5f');
  solGrad.addColorStop(1, '#0c182c');
  solCtx.fillStyle = solGrad;
  solCtx.fillRect(0, 0, 512, 512);

  // Crisp metallic gold/copper solar cell grid + silver busbars
  solCtx.strokeStyle = 'rgba(217, 155, 58, 0.72)';
  solCtx.lineWidth = 2;
  for (let x = 0; x <= 512; x += 32) {
    solCtx.beginPath();
    solCtx.moveTo(x, 0);
    solCtx.lineTo(x, 512);
    solCtx.stroke();
  }
  for (let y = 0; y <= 512; y += 64) {
    solCtx.beginPath();
    solCtx.moveTo(0, y);
    solCtx.lineTo(512, y);
    solCtx.stroke();
  }
  solCtx.strokeStyle = 'rgba(203, 213, 225, 0.32)';
  solCtx.lineWidth = 1;
  for (let x = 16; x < 512; x += 32) {
    solCtx.beginPath();
    solCtx.moveTo(x, 0);
    solCtx.lineTo(x, 512);
    solCtx.stroke();
  }
  // Center structural mast
  solCtx.fillStyle = '#1a202c';
  solCtx.fillRect(246, 0, 20, 512);

  // 3. ISS Brushed Titanium & MLI Thermal Foil Module Texture
  const modCanvas = document.createElement('canvas');
  modCanvas.width = 512;
  modCanvas.height = 512;
  const mctx = modCanvas.getContext('2d')!;
  mctx.fillStyle = '#9aa5b4';
  mctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 600; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 135 + Math.floor(Math.random() * 45);
    mctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.22)`;
    mctx.fillRect(x, y, 10, 1);
  }
  mctx.strokeStyle = 'rgba(20, 26, 36, 0.55)';
  mctx.lineWidth = 1.5;
  for (let y = 0; y < 512; y += 64) {
    mctx.strokeRect(0, y, 512, 64);
  }
  for (let x = 0; x < 512; x += 128) {
    mctx.beginPath();
    mctx.moveTo(x, 0);
    mctx.lineTo(x, 512);
    mctx.stroke();
  }
  // Subtle Kapton gold thermal band & dark docking ring trim
  mctx.fillStyle = '#b47b24';
  mctx.fillRect(0, 220, 512, 22);
  mctx.fillStyle = '#2d3748';
  mctx.fillRect(0, 242, 512, 8);

  // 4. Glowing Red Winged-A Station Emblem
  const sCanvas = document.createElement('canvas');
  sCanvas.width = 512;
  sCanvas.height = 256;
  const sctx = sCanvas.getContext('2d')!;
  sctx.shadowColor = '#ff1a35';
  sctx.shadowBlur = 24;
  sctx.fillStyle = '#ff2942';
  sctx.fillRect(60, 80, 145, 22);
  sctx.fillRect(88, 118, 117, 19);
  sctx.fillRect(116, 152, 89, 16);
  sctx.font = 'italic 900 144px sans-serif';
  sctx.fillText('A', 228, 184);

  // 5. Realistic Space Planet Earth (512x256 Spherical FBM Continents, Turquoise Shelves & Clouds)
  const ew = 512;
  const eh = 256;
  const eCanvas = document.createElement('canvas');
  eCanvas.width = ew;
  eCanvas.height = eh;
  const ectx = eCanvas.getContext('2d')!;
  const eImg = ectx.createImageData(ew, eh);

  const ecCanvas = document.createElement('canvas');
  ecCanvas.width = ew;
  ecCanvas.height = eh;
  const ecctx = ecCanvas.getContext('2d')!;
  const ecImg = ecctx.createImageData(ew, eh);

  const cosLonArr = new Float32Array(ew);
  const sinLonArr = new Float32Array(ew);
  const lonArr = new Float32Array(ew);
  for (let px = 0; px < ew; px++) {
    const lon = (px / ew) * Math.PI * 2;
    lonArr[px] = lon;
    cosLonArr[px] = Math.cos(lon);
    sinLonArr[px] = Math.sin(lon);
  }

  for (let py = 0; py < eh; py++) {
    const lat = (py / eh - 0.5) * Math.PI;
    const cosLat = Math.cos(lat);
    const ny = Math.sin(lat);
    const absLat = Math.abs(ny);

    for (let px = 0; px < ew; px++) {
      const lon = lonArr[px];
      const nx = cosLat * cosLonArr[px];
      const nz = cosLat * sinLonArr[px];

      const n1 = Math.sin(nx * 2.4 + nz * 1.9) * Math.cos(ny * 2.8 - nx * 1.4);
      const n2 = Math.sin(nx * 5.2 - ny * 4.5 + nz * 3.8) * 0.52;
      const n3 = Math.cos(nz * 10.5 + nx * 8.4 - ny * 7.2) * 0.25;
      const n4 = Math.sin(nx * 19.0 + ny * 17.0 + nz * 21.0) * 0.12;
      const elev = n1 + n2 + n3 + n4;

      const idx = (py * ew + px) * 4;
      const absLat = Math.abs(ny);

      let r: number;
      let g: number;
      let b: number;

      if (absLat > 0.87 + elev * 0.06) {
        r = 228;
        g = 238;
        b = 248;
      } else if (elev < 0.08) {
        const shelf = Math.max(0, (elev + 0.45) / 0.53);
        r = Math.round(8 + shelf * 28);
        g = Math.round(36 + shelf * 78);
        b = Math.round(98 + shelf * 88);
      } else {
        const land = Math.min(1, (elev - 0.08) / 0.85);
        const arid =
          Math.max(0, 1 - Math.abs(absLat - 0.34) * 3.5) *
          (0.5 + 0.5 * Math.sin(lon * 3.0 + ny * 4.0));
        r = Math.round(48 + land * 66 + arid * 76);
        g = Math.round(92 + land * 44 + arid * 36);
        b = Math.round(44 + land * 28 + arid * 12);
        if (land > 0.72) {
          const snow = (land - 0.72) / 0.28;
          r = Math.round(r + (228 - r) * snow);
          g = Math.round(g + (234 - g) * snow);
          b = Math.round(b + (242 - b) * snow);
        }
      }

      eImg.data[idx] = r;
      eImg.data[idx + 1] = g;
      eImg.data[idx + 2] = b;
      eImg.data[idx + 3] = 255;

      const swirl = Math.sin(lon * 3.0 + ny * 8.0 + Math.cos(nx * 4.0) * 1.4);
      const c1 = Math.sin(nx * 4.5 + nz * 3.8 + swirl * 0.8);
      const c2 = Math.cos(ny * 9.0 - nx * 7.5 + nz * 6.5) * 0.55;
      const c3 = Math.sin(nx * 16.0 + ny * 14.0 - nz * 15.0) * 0.28;
      const cVal = c1 + c2 + c3;
      const cAlpha = Math.max(0, Math.min(255, Math.round((cVal - 0.34) * 210)));

      ecImg.data[idx] = 248;
      ecImg.data[idx + 1] = 251;
      ecImg.data[idx + 2] = 255;
      ecImg.data[idx + 3] = cAlpha;
    }
  }
  ectx.putImageData(eImg, 0, 0);
  ecctx.putImageData(ecImg, 0, 0);

  const runwayMap = new THREE.CanvasTexture(rCanvas);
  runwayMap.colorSpace = THREE.SRGBColorSpace;
  runwayMap.wrapS = runwayMap.wrapT = THREE.RepeatWrapping;
  runwayMap.repeat.set(6, 1);

  const runwayBump = new THREE.CanvasTexture(rbCanvas);
  runwayBump.wrapS = runwayBump.wrapT = THREE.RepeatWrapping;
  runwayBump.repeat.set(6, 1);

  const solarMap = new THREE.CanvasTexture(solCanvas);
  solarMap.colorSpace = THREE.SRGBColorSpace;
  solarMap.wrapS = solarMap.wrapT = THREE.RepeatWrapping;
  solarMap.repeat.set(2, 4);

  const issModuleMap = new THREE.CanvasTexture(modCanvas);
  issModuleMap.colorSpace = THREE.SRGBColorSpace;

  const issSignMap = new THREE.CanvasTexture(sCanvas);
  issSignMap.colorSpace = THREE.SRGBColorSpace;

  const earthMap = new THREE.CanvasTexture(eCanvas);
  earthMap.colorSpace = THREE.SRGBColorSpace;
  const earthCloudMap = new THREE.CanvasTexture(ecCanvas);
  earthCloudMap.colorSpace = THREE.SRGBColorSpace;

  return {
    runwayMap,
    runwayBump,
    solarMap,
    issModuleMap,
    issSignMap,
    earthMap,
    earthCloudMap,
    dispose: () => {
      runwayMap.dispose();
      runwayBump.dispose();
      solarMap.dispose();
      issModuleMap.dispose();
      issSignMap.dispose();
      earthMap.dispose();
      earthCloudMap.dispose();
    },
  };
}

import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { GamePhase, TailCashoutEvent } from '../types';
import { getMultiplierBadgeClass, maskPlayerName } from '../api';
import { createAviatorPlane } from '../three/planeModel';
import { createSoftGlowTexture, createWorldEnvironment } from '../three/worldEnvironment';
import { createEffectsSystem } from '../three/effectsSystem';

interface Aviator3DCanvasProps {
  phase: GamePhase;
  multiplier: number;
  waitingRemainingMs: number;
  waitingTotalMs: number;
  tailCashouts?: TailCashoutEvent[];
  currencySymbol?: string;
}

type CameraMode = 'auto' | 'chase' | 'cinematic' | 'tail';

export const Aviator3DCanvas: React.FC<Aviator3DCanvasProps> = ({
  phase,
  multiplier,
  waitingRemainingMs,
  waitingTotalMs,
  tailCashouts = [],
  currencySymbol = '₹',
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [contextKey, setContextKey] = useState(0);

  const stateRef = useRef({ phase, multiplier, waitingRemainingMs, waitingTotalMs });
  const cameraModeRef = useRef<CameraMode>('cinematic');

  useEffect(() => {
    stateRef.current = { phase, multiplier, waitingRemainingMs, waitingTotalMs };
  }, [phase, multiplier, waitingRemainingMs, waitingTotalMs]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';

    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const fog = new THREE.FogExp2(0x020309, 0.00008);
    scene.fog = fog;

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.85,
      2900
    );

    // --- Authentic Outer Space & Earthshine Lighting ---
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e3a5f, 0.95);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfff9ed, 3.5);
    sunLight.position.set(56, 36, 48);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(1024, 1024);
    sunLight.shadow.camera.near = 5;
    sunLight.shadow.camera.far = 140;
    sunLight.shadow.camera.left = -16;
    sunLight.shadow.camera.right = 16;
    sunLight.shadow.camera.top = 16;
    sunLight.shadow.camera.bottom = -16;
    sunLight.shadow.bias = -0.0004;
    sunLight.shadow.normalBias = 0.035;
    scene.add(sunLight);
    scene.add(sunLight.target);

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 1.0);
    rimLight.position.set(-42, 30, -45);
    scene.add(rimLight);

    // --- Real Outer Space & Blue Earthshine PMREM Reflections ---
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: `
          varying vec3 vDir;
          void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
        `,
        fragmentShader: `
          varying vec3 vDir;
          void main() {
            float y = vDir.y;
            vec3 space = vec3(0.01, 0.02, 0.05);
            vec3 limb = vec3(0.16, 0.42, 0.78);
            vec3 earth = vec3(0.05, 0.16, 0.36);
            vec3 col = y >= 0.0 ? mix(limb * 0.45, space, smoothstep(0.0, 0.28, y)) : mix(limb * 0.65, earth, smoothstep(0.0, -0.35, y));
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    envScene.add(envDome);
    const envSun = new THREE.Mesh(
      new THREE.SphereGeometry(7, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0xfffbeb })
    );
    envSun.position.set(28, 16, 24);
    envScene.add(envSun);
    const envRT = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRT.texture;
    envSun.geometry.dispose();
    (envSun.material as THREE.Material).dispose();
    envDome.geometry.dispose();
    (envDome.material as THREE.Material).dispose();
    pmrem.dispose();

    // --- World, Crimson Aircraft, Effects ---
    const glowTexture = createSoftGlowTexture();
    const world = createWorldEnvironment(scene, glowTexture);
    const planeRig = createAviatorPlane(glowTexture);
    scene.add(planeRig.root);
    const effects = createEffectsSystem(scene);

    let lastW = 0;
    let lastH = 0;
    let contextLost = false;
    let rafId = 0;

    const handleResize = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w < 2 || h < 2 || (w === lastW && h === lastH)) return;
      lastW = w;
      lastH = h;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    handleResize();
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(host);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
      cancelAnimationFrame(rafId);
    };
    const handleContextRestored = () => setContextKey((k) => k + 1);
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const computeFlightKinematics = (sec: number, mult: number) => {
      const rollDuration = 4.2;
      const rollProgress = THREE.MathUtils.clamp(sec / rollDuration, 0, 1);
      const vrRotate = THREE.MathUtils.smoothstep(sec, 3.2, 4.4);
      const liftoffPhase = THREE.MathUtils.smoothstep(sec, 4.2, 6.8);
      const climbBlend = THREE.MathUtils.smoothstep(sec, 5.0, 8.2);
      const rawClimb = Math.log(Math.max(1, mult)) / Math.log(24);
      const climbProgress = THREE.MathUtils.clamp(rawClimb, 0, 1);
      const extraOrbit = Math.max(0, rawClimb - 1) * 90;
      const accelCurve = 0.18 * rollProgress + 0.82 * rollProgress * rollProgress;
      const targetSpeed =
        sec < rollDuration
          ? THREE.MathUtils.lerp(0, 74, accelCurve)
          : 74 + liftoffPhase * 22 + climbProgress * 68 + Math.max(0, rawClimb - 1) * 28;
      const baseY =
        1.75 +
        vrRotate * 0.1 +
        Math.pow(liftoffPhase, 1.85) * 18.0 +
        climbBlend * (Math.pow(climbProgress, 1.05) * 265.0 + extraOrbit);
      const targetX = 2 + rollProgress * 12 + liftoffPhase * 10 + climbProgress * 18;
      return { rollProgress, vrRotate, liftoffPhase, climbProgress, targetSpeed, baseY, targetX };
    };

    const initState = stateRef.current;
    const initFlying = initState.phase === 'FLYING';
    const initSec = initFlying ? Math.max(0, Math.log(Math.max(1, initState.multiplier)) / 0.045) : 0;
    const initKin = computeFlightKinematics(initSec, initState.multiplier);

    const planePos = new THREE.Vector3(initFlying ? initKin.targetX : 2, initFlying ? initKin.baseY : 1.75, 0);
    const nozzlePos = new THREE.Vector3();
    const portTipPos = new THREE.Vector3();
    const stbdTipPos = new THREE.Vector3();

    const initDesktopLayout = window.innerWidth >= 1024;
    const initPullback = !initDesktopLayout
      ? (camera.aspect < 1.35 ? THREE.MathUtils.clamp(1.35 / Math.max(camera.aspect, 0.72), 1, 1.5) : 1.0)
      : (camera.aspect < 1.45 ? THREE.MathUtils.clamp(1.45 / Math.max(camera.aspect, 0.72), 1, 1.42) : 1.0);

    const smoothTrackPos = planePos.clone();
    const targetCamOffset = new THREE.Vector3();
    const initSideProgress = initFlying ? THREE.MathUtils.smoothstep(initSec, 0, 18) : 0;
    const initClimbCam = initFlying ? THREE.MathUtils.smoothstep(initSec, 3.5, 11.5) : 0;
    const smoothCamOffset = new THREE.Vector3(
      (initDesktopLayout ? THREE.MathUtils.lerp(-3.4, -5.8, initSideProgress) : THREE.MathUtils.lerp(-1.2, -3.2, initSideProgress)) * initPullback,
      initDesktopLayout
        ? THREE.MathUtils.lerp(2.4, 2.1, initSideProgress) * (1 + (initPullback - 1) * 0.25)
        : THREE.MathUtils.lerp(1.5, 1.6, initSideProgress),
      (initDesktopLayout ? 27.5 : 22.5) * initPullback
    );
    const targetLookOffset = new THREE.Vector3();
    const smoothLookOffset = new THREE.Vector3(
      initDesktopLayout ? THREE.MathUtils.lerp(2.6, -4.4, initSideProgress) : THREE.MathUtils.lerp(2.4, -3.2, initSideProgress),
      initDesktopLayout ? THREE.MathUtils.lerp(-2.2, -2.5, initClimbCam) : THREE.MathUtils.lerp(7.2, 0.25, initClimbCam),
      0
    );
    const lookTargetWorld = new THREE.Vector3();
    const spaceFogColor = new THREE.Color(0x020309);

    let lastTime = performance.now();
    let elapsedTotal = 0;
    let prevPhase: GamePhase = initState.phase;
    let gearDown = initFlying && initKin.baseY > 4.6 ? 0 : 1;
    let curRollProgress = initFlying ? initKin.rollProgress : 0;
    let curFlightSec = initFlying ? initSec : 0;
    let speedX = initFlying ? initKin.targetSpeed : 0;
    let pitch = initFlying ? 0.015 + initKin.vrRotate * 0.145 + initKin.liftoffPhase * 0.1 : 0.015;
    let roll = 0;
    let yaw = 0;
    let crashFlash = 0;
    let camShake = 0;
    let blastFovKick = 0;
    let flightStartTime = initFlying ? -initSec : 0;

    const animate = (now: number) => {
      if (contextLost) return;
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;
      elapsedTotal += dt;

      const { phase: curPhase, multiplier: curMult, waitingRemainingMs: curWaitMs } = stateRef.current;

      if (curPhase === 'WAITING' && prevPhase !== 'WAITING') {
        world.resetRunway();
        effects.resetAll();
        planePos.set(2, 1.75, 0);
        gearDown = 1;
        curRollProgress = 0;
        curFlightSec = 0;
        speedX = 0;
        pitch = 0.015;
        roll = 0;
        yaw = 0;
        crashFlash = 0;
        camShake = 0;
        blastFovKick = 0;
      } else if (curPhase === 'FLYING' && prevPhase !== 'FLYING') {
        effects.resetAll();
        flightStartTime = elapsedTotal;
      } else if (curPhase === 'CRASHED' && prevPhase !== 'CRASHED') {
        effects.spawnExplosion(planePos, speedX);
        crashFlash = 1.0;
        camShake = 1.75;
        blastFovKick = 8.5;
      }
      prevPhase = curPhase;

      let thrust = 0.25;
      let rollInput = 0;
      let pitchInput = 0;

      if (curPhase === 'WAITING') {
        const spool = THREE.MathUtils.clamp((1800 - curWaitMs) / 1800, 0, 1);
        thrust = 0.25 + spool * 0.72;
        gearDown = 1;
        speedX = THREE.MathUtils.lerp(speedX, 0, 1 - Math.exp(-dt * 8));
        const idleShake = spool * 0.025;
        planePos.set(2 + spool * 0.14, 1.75 - spool * 0.02 + Math.sin(elapsedTotal * 26) * idleShake, 0);
        pitch = 0.015 - spool * 0.008;
        roll = 0;
        yaw = 0;
      } else if (curPhase === 'FLYING') {
        const flightSec = Math.max(
          Math.log(Math.max(1, curMult)) / 0.045,
          elapsedTotal - flightStartTime
        );
        curFlightSec = flightSec;
        const {
          rollProgress,
          vrRotate,
          liftoffPhase,
          climbProgress,
          targetSpeed,
          baseY,
          targetX: targetPlaneX,
        } = computeFlightKinematics(flightSec, curMult);
        curRollProgress = rollProgress;
        speedX = THREE.MathUtils.lerp(speedX, targetSpeed, 1 - Math.exp(-dt * 4.2));

        const deckRumble = (1 - liftoffPhase) * Math.sin(elapsedTotal * 44) * Math.min(1, speedX / 65) * 0.02;
        const targetY =
          baseY + deckRumble + liftoffPhase * Math.sin(elapsedTotal * 1.35) * (0.3 + climbProgress * 0.85);
        const lateralAllowed = THREE.MathUtils.smoothstep(flightSec, 4.8, 6.6);
        const targetZ =
          lateralAllowed * (Math.sin(elapsedTotal * 0.62) * 5.2 + Math.cos(elapsedTotal * 0.31) * 2.2);

        const prevY = planePos.y;
        const prevZ = planePos.z;
        planePos.x = THREE.MathUtils.lerp(planePos.x, targetPlaneX, 1 - Math.exp(-dt * 2.6));
        planePos.y = THREE.MathUtils.lerp(planePos.y, targetY, 1 - Math.exp(-dt * 3.8));
        planePos.z = THREE.MathUtils.lerp(planePos.z, targetZ, 1 - Math.exp(-dt * 2.6));

        const derivDt = Math.max(dt, 0.008);
        const vy = (planePos.y - prevY) / derivDt;
        const vz = (planePos.z - prevZ) / derivDt;

        if (planePos.y > 4.6) {
          gearDown = Math.max(0, gearDown - dt * 1.15);
        }

        const targetPitch = THREE.MathUtils.clamp(
          0.015 + vrRotate * 0.145 + liftoffPhase * 0.1 + vy * 0.014,
          0.015,
          0.42
        );
        const targetRoll = THREE.MathUtils.clamp(vz * 0.075, -0.52, 0.52);
        const targetYaw = THREE.MathUtils.clamp(-vz * 0.022, -0.18, 0.18);

        pitchInput = (targetPitch - pitch) * 4;
        rollInput = targetRoll;
        pitch = THREE.MathUtils.lerp(pitch, targetPitch, 1 - Math.exp(-dt * 4.0));
        roll = THREE.MathUtils.lerp(roll, targetRoll, 1 - Math.exp(-dt * 4.5));
        yaw = THREE.MathUtils.lerp(yaw, targetYaw, 1 - Math.exp(-dt * 4.5));
        thrust = 0.85 + rollProgress * 0.15 + Math.min(0.5, climbProgress * 0.5);

        if (liftoffPhase < 0.95 && speedX > 10) {
          camShake = Math.max(camShake, (1 - liftoffPhase) * Math.min(1, speedX / 82) * 0.11);
        }
        if (curMult > 3) {
          camShake = Math.max(camShake, Math.min(0.16, (curMult - 3) * 0.014));
        }
      } else {
        speedX = THREE.MathUtils.lerp(speedX, 8, dt * 1.5);
        thrust = 0;
      }

      planeRig.root.position.copy(planePos);
      planeRig.root.rotation.order = 'YXZ';
      planeRig.root.rotation.y = yaw;
      planeRig.root.rotation.z = pitch;
      planeRig.airframe.rotation.x = roll;

      planeRig.update({
        dt,
        time: elapsedTotal,
        thrust,
        rollInput,
        pitchInput,
        gearDown,
        crashed: curPhase === 'CRASHED',
      });

      if (curPhase === 'FLYING') {
        planeRig.root.updateMatrixWorld(true);
        planeRig.nozzleTipWorld(nozzlePos);
        planeRig.wingtipPortWorld(portTipPos);
        planeRig.wingtipStarboardWorld(stbdTipPos);
        effects.pushTrailPoint(nozzlePos, portTipPos, stbdTipPos);
        effects.emitExhaust(nozzlePos, speedX, curMult);
      }

      crashFlash = Math.max(0, crashFlash - dt * 1.6);
      camShake = Math.max(0, camShake - dt * 1.9);
      blastFovKick = Math.max(0, blastFovKick - dt * 11.0);

      sunLight.position.set(planePos.x + 56, planePos.y + 36, planePos.z + 48);
      sunLight.target.position.copy(planePos);

      world.update({
        dt,
        time: elapsedTotal,
        planePos,
        speedX,
        multiplier: curMult,
        phase: curPhase === 'WAITING' ? 'BETTING' : curPhase,
        crashFlash,
      });

      const spaceBlend = world.getSpaceBlend();
      fog.color.copy(world.getHorizonColor()).lerp(spaceFogColor, spaceBlend);
      fog.density = 0.00008;

      effects.update(dt, speedX, curMult, planePos, camera, pitch, yaw, curPhase === 'FLYING');

      // --- Dynamic Video-Game Camera ---
      const isDesktopLayout = window.innerWidth >= 1024;
      const isDesktopWide = camera.aspect >= 1.25;
      const narrowPullback = !isDesktopLayout
        ? (camera.aspect < 1.35 ? THREE.MathUtils.clamp(1.35 / Math.max(camera.aspect, 0.72), 1, 1.5) : 1.0)
        : (camera.aspect < 1.45 ? THREE.MathUtils.clamp(1.45 / Math.max(camera.aspect, 0.72), 1, 1.42) : 1.0);
      const mode = cameraModeRef.current;

      if (mode === 'cinematic') {
        const sideProgress = curPhase === 'WAITING' ? 0 : THREE.MathUtils.smoothstep(curFlightSec, 0, 18);
        const climbCamProgress = curPhase === 'WAITING' ? 0 : THREE.MathUtils.smoothstep(curFlightSec, 3.5, 11.5);
        targetCamOffset.set(
          (isDesktopLayout ? THREE.MathUtils.lerp(-3.4, -5.8, sideProgress) : THREE.MathUtils.lerp(-1.2, -3.2, sideProgress)) * narrowPullback,
          isDesktopLayout
            ? THREE.MathUtils.lerp(2.4, 2.1, sideProgress) * (1 + (narrowPullback - 1) * 0.25)
            : THREE.MathUtils.lerp(1.5, 1.6, sideProgress),
          (isDesktopLayout ? 27.5 : 22.5) * narrowPullback
        );
        targetLookOffset.set(
          isDesktopLayout ? THREE.MathUtils.lerp(2.6, -4.4, sideProgress) : THREE.MathUtils.lerp(2.4, -3.2, sideProgress),
          isDesktopLayout ? THREE.MathUtils.lerp(-2.2, -2.5, climbCamProgress) : THREE.MathUtils.lerp(7.2, 0.25, climbCamProgress),
          0
        );
      } else if (curPhase === 'WAITING') {
        if (isDesktopWide) {
          targetCamOffset.set(-12.2, 3.4, 5.2);
          targetLookOffset.set(8.0, -0.95, -3.0);
        } else {
          targetCamOffset.set(-11.4 * narrowPullback, 3.2 * (1 + (narrowPullback - 1) * 0.3), 3.2);
          targetLookOffset.set(1.5, -0.85, -1.5);
        }
      } else if (mode === 'auto') {
        const flightTime = curFlightSec;
        const deckBlend = THREE.MathUtils.smoothstep(flightTime, 3.4, 4.8);
        const orbitT = Math.max(0, flightTime - 3.4);
        const az = THREE.MathUtils.lerp(Math.sin(flightTime * 0.6) * 0.14, Math.sin(orbitT * 0.42) * 1.05, deckBlend);
        const elev = THREE.MathUtils.lerp(0.2, 0.18 + 0.16 * (0.5 + 0.5 * Math.cos(orbitT * 0.54)), deckBlend);
        const radius =
          THREE.MathUtils.lerp(12.2, 12.6 + 2.0 * Math.abs(Math.sin(orbitT * 0.42)), deckBlend) * narrowPullback;
        const cosE = Math.cos(elev);
        targetCamOffset.set(
          -Math.cos(az) * cosE * radius,
          Math.sin(elev) * radius,
          (isDesktopWide ? -1.2 : 0) + Math.sin(az) * cosE * radius
        );
        targetLookOffset.set(isDesktopWide ? 2.8 * Math.cos(az) - 1.8 * Math.abs(Math.sin(az)) : 1.0, -1.2, 0);
      } else if (mode === 'tail') {
        targetCamOffset.set(-11.8 * narrowPullback, isDesktopWide ? 4.4 : 4.6, isDesktopWide ? -2.2 : 0);
        targetLookOffset.set(isDesktopWide ? 8.5 : 1.0, -1.2, 0);
      } else {
        const climbTilt = THREE.MathUtils.clamp((planePos.y - 1.75) / 160, 0, 1);
        const camY = THREE.MathUtils.lerp(2.8, 3.6, THREE.MathUtils.clamp((planePos.y - 1.75) / 18, 0, 1));
        targetCamOffset.set(
          -(isDesktopWide ? 12.6 : 11.4 * narrowPullback),
          camY * (1 + (narrowPullback - 1) * 0.35),
          isDesktopWide ? 4.2 : 2.6
        );
        targetLookOffset.set(
          isDesktopWide ? 9.0 : 1.0,
          isDesktopWide ? THREE.MathUtils.lerp(-1.45, -1.15, climbTilt) : -1.15,
          isDesktopWide ? -2.8 : 0
        );
      }

      smoothTrackPos.lerp(planePos, 1 - Math.exp(-dt * 20));
      const offsetLerp = 1 - Math.exp(-dt * (mode === 'auto' ? 2.8 : 4.6));
      smoothCamOffset.lerp(targetCamOffset, offsetLerp);
      smoothLookOffset.lerp(targetLookOffset, offsetLerp);

      camera.position.copy(smoothTrackPos).add(smoothCamOffset);
      if (camShake > 0.005) {
        const s = camShake * 0.5;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
        camera.position.z += (Math.random() - 0.5) * s;
      }
      lookTargetWorld.copy(smoothTrackPos).add(smoothLookOffset);
      camera.lookAt(lookTargetWorld);

      const narrowFovBoost =
        camera.aspect < 1.45 ? THREE.MathUtils.clamp((1.45 - camera.aspect) * 16, 0, 10) : 0;
      const targetFov =
        (curPhase === 'FLYING' ? 50 + THREE.MathUtils.clamp((curMult - 1) * 1.3, 0, 16) : 48) +
        narrowFovBoost +
        blastFovKick;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 1 - Math.exp(-dt * 4));
        camera.updateProjectionMatrix();
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      effects.dispose();
      planeRig.dispose();
      world.dispose();
      glowTexture.dispose();
      envRT.dispose();
      renderer.dispose();
    };
  }, [contextKey]);

  const waitProgress =
    waitingTotalMs > 0 ? Math.max(0, Math.min(100, (waitingRemainingMs / waitingTotalMs) * 100)) : 0;

  return (
    <div className="relative h-full w-full select-none bg-[#050711]">
      <div ref={hostRef} className="h-full w-full" />

      {/* Clean Top-Right Corner Live Cashout Ticker */}
      {phase === 'FLYING' && tailCashouts.length > 0 && (
        <div className="pointer-events-none absolute top-12 right-2.5 lg:top-4 lg:right-4 z-30 flex flex-col items-end gap-1.5 max-w-[240px]">
          {tailCashouts
            .slice(-4)
            .reverse()
            .map((evt) => (
              <div
                key={evt.id}
                className={`flex items-center gap-2 px-2.5 py-1 rounded-full backdrop-blur-md border shadow-lg text-[11px] font-semibold animate-fade-in ${
                  evt.isMine
                    ? 'bg-amber-950/80 border-amber-400/60 text-amber-100'
                    : 'bg-[#080c17]/75 border-white/10 text-zinc-200'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    evt.isMine ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                />
                <span className="truncate max-w-[72px] text-white/95">
                  {evt.isMine ? evt.username : maskPlayerName(evt.username)}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-bold tabular-nums ${getMultiplierBadgeClass(
                    evt.multiplier
                  )}`}
                >
                  {Number(evt.multiplier).toFixed(2)}x
                </span>
                <span className="font-bold text-emerald-400 tabular-nums">
                  +{currencySymbol}
                  {Number(evt.winAmount).toFixed(0)}
                </span>
              </div>
            ))}
        </div>
      )}

      {/* Centered Waiting / Orbital Launch Pill in the Open Middle of the 3D Scene */}
      {phase === 'WAITING' && (
        <div className="pointer-events-none absolute inset-x-0 top-[42%] lg:top-[28%] -translate-y-1/2 z-20 flex justify-center px-3 sm:px-4 text-center">
          <div className="flex items-center gap-2 sm:gap-3.5 max-w-[94vw] bg-black/70 backdrop-blur-md px-3.5 sm:px-5 py-2 sm:py-2.5 rounded-full border border-[#ff2640]/60 shadow-[0_0_28px_rgba(229,9,43,0.42)]">
            {/* Spinning 3-blade aircraft propeller / fan */}
            <svg
              viewBox="0 0 40 40"
              className="w-5 h-5 sm:w-7 sm:h-7 shrink-0 text-[#ff2642] drop-shadow-[0_0_10px_rgba(255,38,66,0.75)] animate-spin"
              style={{ animationDuration: '0.65s' }}
              aria-hidden="true"
            >
              <circle cx="20" cy="20" r="17" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="1.5" />
              <path
                d="M20 20 C17 12, 17 4, 20 3 C23 4, 23 12, 20 20 Z"
                fill="currentColor"
              />
              <path
                d="M20 20 C27 22, 34 26, 34.7 28.5 C33 30.8, 26 26.5, 20 20 Z"
                fill="currentColor"
              />
              <path
                d="M20 20 C14 26.5, 7 30.8, 5.3 28.5 C6 26, 13 22, 20 20 Z"
                fill="currentColor"
              />
              <circle cx="20" cy="20" r="3.2" fill="#ffffff" />
            </svg>

            <div className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] sm:tracking-[0.22em] text-zinc-200 font-bold whitespace-nowrap">
              <span className="sm:hidden">Orbital Launch</span>
              <span className="hidden sm:inline">ISS Orbital Launch</span>
            </div>
            <div className="w-20 sm:w-44 h-1.5 sm:h-2 bg-zinc-900 rounded-full overflow-hidden border border-white/10 shrink-0">
              <div
                className="h-full bg-gradient-to-r from-[#E5092B] to-[#ff7b4a] transition-all duration-150"
                style={{ width: `${waitProgress}%` }}
              />
            </div>
            <div className="text-[11px] sm:text-xs text-white font-mono font-bold tabular-nums shrink-0">
              {(waitingRemainingMs / 1000).toFixed(1)}s
            </div>
          </div>
        </div>
      )}

      {/* Upper-Sky Multiplier / Crash HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-12 sm:top-14 lg:top-16 z-20 flex flex-col items-center px-3 sm:px-4 text-center">

        {phase === 'FLYING' && (
          <div className="relative inline-block px-5 select-none">
            <span
              aria-hidden="true"
              className="block text-5xl sm:text-6xl md:text-7xl font-black italic tracking-tight tabular-nums aviator-count-3d-back"
            >
              {multiplier.toFixed(2)}x
            </span>
            <span className="absolute inset-0 px-5 text-5xl sm:text-6xl md:text-7xl font-black italic tracking-tight tabular-nums aviator-count-3d-front">
              {multiplier.toFixed(2)}x
            </span>
          </div>
        )}

        {phase === 'CRASHED' && (
          <div className="flex flex-col items-center bg-black/65 backdrop-blur-md px-7 py-2.5 rounded-2xl border border-[#ff2642]/75 shadow-[0_0_35px_rgba(255,26,53,0.45)]">
            <div className="text-xs sm:text-sm font-black uppercase tracking-[0.28em] text-zinc-200">
              Flew Away!
            </div>
            <div className="relative inline-block px-4 select-none">
              <span
                aria-hidden="true"
                className="block text-4xl sm:text-5xl md:text-6xl font-black italic tracking-tight tabular-nums aviator-count-3d-back"
              >
                {multiplier.toFixed(2)}x
              </span>
              <span className="absolute inset-0 px-4 text-4xl sm:text-5xl md:text-6xl font-black italic tracking-tight tabular-nums aviator-count-3d-front-crash">
                {multiplier.toFixed(2)}x
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

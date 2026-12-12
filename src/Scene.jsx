import { useEffect, useMemo } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { createTerrain, createSky, baseHeight, pickGround, PALETTE, FOG_RANGE, TRAIL } from './terrain.js';
import { createWorm, poseWorm, WORM } from './worm.js';
import { createParticles } from './particles.js';
import * as audio from './audio.js';

const CAM_POS = new THREE.Vector3(0, 8.5, 25);
const CAM_LOOK = new THREE.Vector3(0, 1, -9);
const FOV = 38;

function createThumper() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#4a3f38', roughness: 0.55, metalness: 0.4 });
  const accent = new THREE.MeshStandardMaterial({ color: '#d4622b', roughness: 0.6 });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 2.1, 12), metal);
  post.position.y = 0.75;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.08, 24), metal);
  foot.position.y = 0.0;
  const weight = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 20), metal);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.205, 0.07, 20), accent);
  const hammer = new THREE.Group();
  hammer.add(weight, band);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), accent);
  cap.position.y = 1.82;
  g.add(post, foot, hammer, cap);
  g.scale.setScalar(1.35);
  g.visible = false;
  return { group: g, hammer };
}

function World({ game }) {
  const { camera, size, gl } = useThree();
  const w = useMemo(() => {
    const terrain = createTerrain();
    const sky = createSky();
    const worm = createWorm();
    const thumper = createThumper();
    const particles = createParticles(Math.random);
    return { terrain, sky, worm, thumper, particles };
  }, []);
  const state = useMemo(() => ({
    pointer: new THREE.Vector2(), lookAt: CAM_LOOK.clone(), camPos: CAM_POS.clone(),
    hammerT: 1, plantT: 1, trailFade: 0, wobble: 0, worm: null, dustClock: 0, rng: 0,
  }), []);

  useEffect(() => {
    camera.fov = FOV;
    camera.near = 0.1; camera.far = 1200;
    camera.position.copy(CAM_POS);
    camera.lookAt(CAM_LOOK);
    camera.updateProjectionMatrix();
  }, [camera]);

  useEffect(() => {
    const dpr = gl.getPixelRatio();
    w.particles.setScale((size.height * dpr) / (2 * Math.tan((FOV * Math.PI) / 360)));
  }, [size, gl, w]);

  // picking: click the sand to plant, anything else is a beat
  useEffect(() => {
    const el = gl.domElement;
    const ray = new THREE.Raycaster();
    const onDown = (e) => {
      audio.ensureAudio();
      if (game.phase === 'idle') {
        const r = el.getBoundingClientRect();
        const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        const p = pickGround(ray.ray);
        if (p) game.plant(p.x, p.z);
      } else if (game.phase === 'calling' || game.phase === 'listen') {
        game.tap();
      }
    };
    const onMove = (e) => {
      const r = el.getBoundingClientRect();
      state.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    el.addEventListener('pointerdown', onDown);
    window.addEventListener('pointermove', onMove);
    return () => { el.removeEventListener('pointerdown', onDown); window.removeEventListener('pointermove', onMove); };
  }, [gl, camera, game, state]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    game.update(dt);
    const { terrain, worm, thumper, particles, sky } = w;
    const u = terrain.material.uniforms;
    const T = game.thumper;
    const rand = Math.random;

    // one-shot events
    for (const ev of game.events.splice(0)) {
      if (ev.type === 'plant') {
        state.plantT = 0;
        thumper.group.visible = true;
        for (let i = 0; i < 18; i++) particles.dust(ev.x + (rand() - 0.5), T.y + 0.2, ev.z + (rand() - 0.5), (rand() - 0.5) * 2, 0.6, (rand() - 0.5) * 2, 0.5, 0.25, 1.6);
      } else if (ev.type === 'thump') {
        state.hammerT = 0;
        audio.thump(ev.q);
        particles.burst(T.x, T.y + 0.05, T.z, 0.45, 40, 2.2, 0.8);
        if (ev.q < 0.35) state.wobble = 1;
      } else if (ev.type === 'pulse') {
        // the worm drums the tempo: a deep knock and a puff of sand over it
        audio.drum();
        const hy = baseHeight(ev.x, ev.z);
        particles.burst(ev.x, hy, ev.z, 1.6, 90, 3.5, 1.6);
        state.pulse = 1;
      } else if (ev.type === 'lost') {
        audio.rumble(0.15);
      } else if (ev.type === 'swell') {
        audio.rumble(1.4);
      } else if (ev.type === 'breach') {
        audio.roar();
        audio.rumble(0.2);
        thumper.group.visible = false;
        particles.burst(T.x, T.y, T.z, WORM.R * 1.1, 1400, 16, 5);
        for (let i = 0; i < 40; i++) {
          const a = rand() * Math.PI * 2;
          particles.dust(T.x + Math.cos(a) * 2.5, T.y + rand() * 2, T.z + Math.sin(a) * 2.5, Math.cos(a) * 4, 2 + rand() * 4, Math.sin(a) * 4, 2.6, 0.45, 3.2);
        }
      } else if (ev.type === 'dive') {
        const ex = game.marks.exit;
        particles.burst(ex.x, ex.y, ex.z, WORM.R * 1.2, 1200, 13, 6);
        for (let i = 0; i < 36; i++) {
          const a = rand() * Math.PI * 2;
          particles.dust(ex.x + Math.cos(a) * 2.5, ex.y + rand() * 2, ex.z + Math.sin(a) * 2.5, Math.cos(a) * 5, 1.5 + rand() * 4, Math.sin(a) * 5, 2.6, 0.45, 3.2);
        }
      } else if (ev.type === 'reset') {
        thumper.group.visible = false;
        worm.group.visible = false;
        audio.rumble(0);
      }
    }

    // ---- trail and head mound ----
    const calling = game.isRoaming() || game.phase === 'swell';
    state.trailFade = calling ? Math.min(1, state.trailFade + dt * 2) : Math.max(0, state.trailFade - dt * (game.phase === 'idle' ? 2 : 0.25));
    const e = game.energy;
    for (let i = 0; i < TRAIL; i++) {
      const v = u.uTrail.value[i];
      const p = game.trail[i];
      if (!p) { v.z = 0; continue; }
      const k = i / (TRAIL - 1);
      v.x = p.x; v.y = p.y;
      v.z = state.trailFade * (0.75 * Math.pow(1 - k, 1.2) + 0.1) * (game.phase === 'breach' || game.phase === 'done' ? 0.6 : 1);
      v.w = 1.5 + 0.7 * k;
    }
    state.pulse = Math.max(0, (state.pulse || 0) - dt * 3);
    u.uHead.value.set(game.head.x, game.head.y, game.isRoaming() ? state.trailFade * (0.35 + 0.75 * e) + 0.9 * state.pulse : 0, 2.2 + e * 0.8);
    u.uThumper.value.set(T.x, T.z, game.swell, game.time);
    u.uThumps.value.fromArray(game.thumpAges);
    game.craters.forEach((c, i) => u.uCraters.value[i].set(c.x, c.z, c.r, c.d));

    // sand kicked up over the moving head
    if (game.isRoaming() && e > 0.05) {
      state.dustClock += dt * (4 + 26 * e);
      const hx = game.head.x, hz = game.head.y, hy = baseHeight(hx, hz) + 0.6 + e * 0.5;
      while (state.dustClock > 1) {
        state.dustClock -= 1;
        for (let k = 0; k < 3; k++) particles.grain(hx + (rand() - 0.5) * 2, hy, hz + (rand() - 0.5) * 2, (rand() - 0.5) * 2, 2 + rand() * 3 * e, (rand() - 0.5) * 2, 0.8);
        if (rand() < 0.3) particles.dust(hx, hy - 0.3, hz, (rand() - 0.5), 0.6, (rand() - 0.5), 0.8 + e, 0.22, 2.2);
      }
    }
    const near = game.isRoaming() ? Math.max(0, 1 - game.head.distanceTo(new THREE.Vector2(T.x, T.z)) / 60) : 0;
    if (game.phase === 'calling') audio.rumble((0.1 + near * 0.9) * (0.2 + e));

    // ---- thumper ----
    if (thumper.group.visible) {
      state.plantT = Math.min(1, state.plantT + dt * 2.2);
      state.hammerT = Math.min(1, state.hammerT + dt * 2.2);
      state.wobble = Math.max(0, state.wobble - dt * 1.5);
      const drop = 1 - state.plantT;
      thumper.group.position.set(T.x, T.y - 0.25 + 3.5 * drop * drop * drop, T.z);
      const shake = game.phase === 'swell' ? game.swell : 0;
      thumper.group.rotation.set(
        Math.sin(game.time * 30) * 0.06 * shake + Math.sin(game.time * 14) * 0.12 * state.wobble,
        0,
        Math.cos(game.time * 27) * 0.06 * shake + game.swell * 0.25,
      );
      thumper.group.position.y += game.swell * 1.6;
      // hammer: snaps down on the beat, lifts again slowly
      const h = state.hammerT;
      thumper.hammer.position.y = h < 0.08 ? 1.45 - (h / 0.08) * 1.1 : 0.35 + Math.min(1, (h - 0.08) / 0.6) * 1.1;
    }

    // ---- worm ----
    let ringP = null;
    if (game.phase === 'breach' && game.path) {
      const t = game.phaseTime;
      worm.group.visible = true;
      ringP = poseWorm(worm, game.path, game.breachHead(t), game.mouthOpen(t), Math.sin(t * 0.8) * 0.3);
      const { sUp, sDown } = game.marks;
      const headS = game.breachHead(t);
      // sand pours from the body and sprays where it cuts the surface
      const flow = Math.max(0, 1 - t / 4);
      for (let k = 0; k < Math.round(900 * dt * (0.5 + flow)); k++) {
        const i = Math.floor(rand() * WORM.rings * 0.85);
        const p = ringP[i];
        if (p.y < T.y + 0.5) continue;
        const a = rand() * Math.PI * 2;
        particles.grain(p.x + Math.cos(a) * WORM.R, p.y + Math.sin(a) * WORM.R * 0.5 + WORM.R * 0.5, p.z + Math.sin(a) * WORM.R, (rand() - 0.5) * 1.5, rand() * 1.5, (rand() - 0.5) * 1.5, 0.9);
      }
      if (headS > sUp && headS - WORM.L < sUp) {
        particles.burst(T.x, T.y, T.z, WORM.R * 1.15, Math.round(800 * dt * (0.4 + flow)), 9 * (0.4 + flow), 2.5);
        if (rand() < dt * 10) particles.dust(T.x + (rand() - 0.5) * 5, T.y + 0.5, T.z + (rand() - 0.5) * 5, (rand() - 0.5) * 3, 1.5, (rand() - 0.5) * 3, 1.6, 0.3, 2.8);
      }
      if (headS > sDown && headS - WORM.L < sDown) {
        const ex = game.marks.exit;
        particles.burst(ex.x, ex.y, ex.z, WORM.R * 1.15, Math.round(650 * dt), 8, 2.5);
        if (rand() < dt * 10) particles.dust(ex.x + (rand() - 0.5) * 5, ex.y + 0.5, ex.z + (rand() - 0.5) * 5, (rand() - 0.5) * 3, 1.5, (rand() - 0.5) * 3, 1.6, 0.3, 2.8);
      }
    } else if (game.phase !== 'breach') {
      worm.group.visible = false;
    }

    particles.update(dt, new THREE.Vector2(1.6, 0.4));

    // ---- camera ----
    const baseFov = size.width < size.height ? 54 : FOV;
    let fovTarget = baseFov;
    const lookTarget = CAM_LOOK.clone();
    const posTarget = CAM_POS.clone();
    if (game.phase !== 'idle' && T.y > -50) {
      lookTarget.x += T.x * 0.35;
      lookTarget.z += (T.z - CAM_LOOK.z) * 0.25;
    }
    if (game.phase === 'swell' || game.phase === 'breach' || game.phase === 'done') {
      const d = game.breachDir;
      const k = game.phase === 'swell' ? 0.6 * game.swell : game.phase === 'done' ? Math.max(0, 1 - game.phaseTime / 2.5) : Math.min(1, game.phaseTime / 0.9);
      const kk = k * k * (3 - 2 * k);
      lookTarget.lerp(new THREE.Vector3(T.x + d.x * 5, T.y + 10, T.z + d.y * 5), kk);
      posTarget.lerp(new THREE.Vector3(CAM_POS.x + T.x * 0.2, CAM_POS.y + 1, CAM_POS.z + 8), kk);
      fovTarget = baseFov + 10 * kk;
    }
    posTarget.x += state.pointer.x * 0.9;
    posTarget.y += state.pointer.y * 0.4;
    const damp = 1 - Math.exp(-dt * (game.phase === 'breach' || game.phase === 'swell' ? 3.5 : 2.2));
    state.camPos.lerp(posTarget, damp);
    state.lookAt.lerp(lookTarget, damp);
    camera.position.copy(state.camPos);
    const sh = game.shake * game.shake;
    camera.position.x += (Math.sin(game.time * 41) + Math.sin(game.time * 23)) * 0.09 * sh;
    camera.position.y += (Math.sin(game.time * 37) + Math.cos(game.time * 29)) * 0.09 * sh;
    camera.lookAt(state.lookAt);
    camera.fov += (fovTarget - camera.fov) * damp;
    camera.updateProjectionMatrix();
    particles.setScale((size.height * gl.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    sky.position.copy(camera.position);
  });

  return (
    <>
      <primitive object={w.sky} />
      <primitive object={w.terrain} />
      <primitive object={w.worm.group} />
      <primitive object={w.thumper.group} />
      <primitive object={w.particles.group} />
      <hemisphereLight args={['#f6e2c6', '#a7805c', 1.1]} />
      <directionalLight position={PALETTE.sun.clone().multiplyScalar(100).toArray()} intensity={2.4} color="#fff1dc" />
      <fog attach="fog" args={[PALETTE.fog, ...FOG_RANGE]} />
    </>
  );
}

export default function Scene({ game }) {
  return (
    <Canvas className="scene" dpr={[1, 2]} gl={{ antialias: true }} flat camera={{ fov: FOV, position: CAM_POS.toArray() }}>
      <World game={game} />
    </Canvas>
  );
}

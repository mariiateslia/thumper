// An original desert worm, built in code: a ringed body that follows a 3D path,
// and a head that is a closed nose of five plates which opens into a mouth lined with teeth.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const WORM = { R: 2.15, L: 46, rings: 220, sides: 40, petals: 5 };

const BODY = new THREE.Color('#9b8370');
const GROOVE = new THREE.Color('#5b473b');
const DUST = new THREE.Color('#c9ab88');

// The sculpted head (generated in Magnific from our own concept, cleaned by tools/process.mjs):
// mouth along +Y, back section centred on the origin. In its units the hide sits at radius ~1.38,
// the mouth rim at y ~3.3 and the back end at y ~-0.5.
const HEAD = { radius: 1.38, rim: 3.3, back: -0.5 };
const HEAD_SCALE = (WORM.R * 0.92) / HEAD.radius; // its plates stand proud of the hide, so a touch under the body radius
const HEAD_LEN = (HEAD.rim - HEAD.back) * HEAD_SCALE; // body length it covers, in scene units
const HEAD_RING = Math.round((HEAD_LEN / WORM.L) * (WORM.rings - 1));

function radiusAt(t) {
  // t: 0 at the head, 1 at the tail
  let r = WORM.R;
  // tucked inside the sculpted head
  const tHead = HEAD_RING / (WORM.rings - 1);
  if (t < tHead) r *= 0.7 + 0.3 * Math.min(1, Math.max(0, (t - tHead + 0.03) / 0.03));
  if (t > 0.5) { const k = (t - 0.5) / 0.5; r *= 1 - 0.97 * Math.pow(k, 1.6); }
  return r;
}
function plateAt(t) {
  const f = (t * 34) % 1;
  return Math.min(1, f / 0.1) * Math.min(1, (1 - f) / 0.16); // 0 in a groove, 1 on a plate
}

function bodyGeometry() {
  const { rings, sides, L, R } = WORM;
  const cols = sides + 1; // the last column repeats the first, so the texture has a clean seam
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(rings * cols * 3);
  const nrm = new Float32Array(rings * cols * 3);
  const col = new Float32Array(rings * cols * 3);
  const uv = new Float32Array(rings * cols * 2);
  const c = new THREE.Color();
  const around = 3, tile = (2 * Math.PI * R) / around;
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const p = plateAt(t);
    for (let j = 0; j < cols; j++) {
      const top = 0.5 + 0.5 * Math.cos((j / sides) * Math.PI * 2);
      c.copy(GROOVE).lerp(BODY, 0.25 + 0.75 * p).lerp(DUST, 0.18 * top * p);
      c.toArray(col, (i * cols + j) * 3);
      uv[(i * cols + j) * 2] = (j / sides) * around;
      uv[(i * cols + j) * 2 + 1] = (t * L) / tile;
    }
  }
  const idx = [];
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * cols + j, b = a + 1;
      const c2 = a + cols, d = b + cols;
      idx.push(a, c2, b, b, c2, d);
    }
  }
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/** One mouth plate, in head space (+Y forward), relative to its hinge. inner=true builds the lining. */
function petalGeometry(k, inner) {
  const { R, petals } = WORM;
  const ac = (k / petals) * Math.PI * 2;
  const span = (Math.PI * 2) / petals + 0.14;
  const lift = 1 + 0.014 * k; // neighbours overlap a little at the base without z-fighting
  const len = R * 2.1;
  const U = 10, V = 16;
  const hinge = new THREE.Vector3(Math.cos(ac) * R, 0, Math.sin(ac) * R);
  const pos = [];
  for (let v = 0; v <= V; v++) {
    const tv = v / V;
    for (let u = 0; u <= U; u++) {
      const tu = u / U;
      const a = ac + (tu - 0.5) * span * (1 - 0.35 * tv);
      let rr = (R * (1 - tv) + R * 0.07 * Math.sin(tv * Math.PI)) * lift;
      if (inner) rr -= 0.07;
      pos.push(Math.cos(a) * rr - hinge.x, len * (tv - 0.1 * tv * tv), Math.sin(a) * rr - hinge.z);
    }
  }
  const idx = [];
  for (let v = 0; v < V; v++) {
    for (let u = 0; u < U; u++) {
      const a = v * (U + 1) + u, b = a + 1, c = a + U + 1, d = c + 1;
      if (inner) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, hinge, ac, len, span };
}

export function createWorm() {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
  // stone grain from the head's own texture, used as detail around the plate colours
  const skin = new THREE.TextureLoader().load('worm-skin.jpg');
  skin.colorSpace = THREE.SRGBColorSpace;
  skin.wrapS = skin.wrapT = THREE.MirroredRepeatWrapping;
  skin.anisotropy = 4;
  bodyMat.map = skin;
  bodyMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec3 grain = texture2D(map, vMapUv).rgb / vec3(0.27, 0.205, 0.145);
      diffuseColor.rgb *= mix(vec3(1.0), clamp(grain, 0.0, 2.2), 0.85);
    `);
  };
  const body = new THREE.Mesh(bodyGeometry(), bodyMat);
  body.frustumCulled = false;
  group.add(body);

  const head = new THREE.Group();
  group.add(head);
  const plateMat = new THREE.MeshStandardMaterial({ color: '#a08874', roughness: 0.9 });
  const liningMat = new THREE.MeshStandardMaterial({ color: '#a0705c', roughness: 0.75 });
  const toothMat = new THREE.MeshStandardMaterial({ color: '#eadfca', roughness: 0.35 });
  const throatMat = new THREE.MeshStandardMaterial({ color: '#1e100d', roughness: 1, side: THREE.BackSide });

  const toothGeo = new THREE.ConeGeometry(0.06, 0.42, 6);
  toothGeo.translate(0, 0.25, 0);
  const petals = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let k = 0; k < WORM.petals; k++) {
    const outer = petalGeometry(k, false);
    const inner = petalGeometry(k, true);
    const pivot = new THREE.Group();
    pivot.position.copy(outer.hinge);
    pivot.add(new THREE.Mesh(outer.geo, plateMat));
    pivot.add(new THREE.Mesh(inner.geo, liningMat));
    const axis = new THREE.Vector3(-Math.sin(outer.ac), 0, Math.cos(outer.ac));
    head.add(pivot);
    petals.push({ pivot, axis });
  }

  // a short flared lip where the plates hinge
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(WORM.R * 1.12, WORM.R * 1.0, 0.5, 40, 1, true), new THREE.MeshStandardMaterial({ color: '#8f7663', roughness: 0.9, side: THREE.DoubleSide }));
  lip.position.y = 0.05;
  head.add(lip);
  lip.visible = false;

  // throat: a dark tube with rings of teeth just inside the rim
  const throat = new THREE.Mesh(new THREE.CylinderGeometry(WORM.R * 0.96, WORM.R * 0.55, 9, 40, 1, true), throatMat);
  throat.position.y = -4.4;
  head.add(throat);
  const ringTeeth = new THREE.InstancedMesh(toothGeo, toothMat, 72);
  {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = 0; i < 72; i++) {
      const ring = Math.floor(i / 24);
      const a = ((i % 24) / 24) * Math.PI * 2 + ring * 0.13;
      const rr = WORM.R * (0.93 - ring * 0.08);
      const p = new THREE.Vector3(Math.cos(a) * rr, -0.25 - ring * 0.9, Math.sin(a) * rr);
      const dir = new THREE.Vector3(-Math.cos(a), 0.35 - ring * 0.1, -Math.sin(a)).normalize();
      q.setFromUnitVectors(up, dir);
      const sc = 1.3 - ring * 0.25;
      s.set(sc, sc * 1.3, sc);
      m.compose(p, q, s);
      ringTeeth.setMatrixAt(i, m);
    }
  }
  head.add(ringTeeth);
  group.visible = false;

  const worm = { group, body, head, petals, lip, sculpt: null };
  new GLTFLoader().load('worm-head.glb', (gltf) => {
    const sculpt = new THREE.Group();
    const inner = gltf.scene;
    inner.scale.setScalar(HEAD_SCALE);
    inner.position.y = -HEAD.back * HEAD_SCALE; // back end at the group origin
    inner.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.material.roughness = 0.88; } });
    sculpt.add(inner);
    group.add(sculpt);
    worm.sculpt = sculpt;
    head.visible = false; // the code-built mouth stays as a fallback until the sculpt arrives
  });
  return worm;
}

// ---- posing along a path ----
const _p = new THREE.Vector3(), _t = new THREE.Vector3(), _prevT = new THREE.Vector3();
const _n = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const ringP = [], ringT = [], ringN = [];
for (let i = 0; i < WORM.rings; i++) { ringP.push(new THREE.Vector3()); ringT.push(new THREE.Vector3()); ringN.push(new THREE.Vector3()); }

/** Arc-length samples of a path, so the worm can slide along it cheaply. */
export function samplePath(curve, step = 0.25) {
  const len = curve.getLength();
  const n = Math.ceil(len / step);
  const pts = [], tans = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    pts.push(curve.getPointAt(u));
    tans.push(curve.getTangentAt(u));
  }
  return { len, n, pts, tans };
}
function sampleAt(path, s, outP, outT) {
  const x = Math.min(Math.max(s / path.len, 0), 1) * path.n;
  const i = Math.min(Math.floor(x), path.n - 1), f = x - i;
  outP.copy(path.pts[i]).lerp(path.pts[i + 1], f);
  outT.copy(path.tans[i]).lerp(path.tans[i + 1], f).normalize();
}

/**
 * Pose the worm with its head at arc length `h` along `path`.
 * `open` 0..1 opens the mouth; `twist` rolls the whole body a little.
 * Returns the ring positions (head first) for particles.
 */
export function poseWorm(worm, path, h, open, twist = 0) {
  const { rings, sides, L } = WORM;
  const cols = sides + 1;
  // tail first so the transported frame starts from a stable reference
  for (let i = rings - 1; i >= 0; i--) {
    const t = i / (rings - 1);
    sampleAt(path, h - L * t, ringP[i], ringT[i]);
  }
  const tail = rings - 1;
  _n.set(1, 0, 0);
  if (Math.abs(ringT[tail].dot(_n)) > 0.9) _n.set(0, 0, 1);
  _n.sub(_b.copy(ringT[tail]).multiplyScalar(_n.dot(ringT[tail]))).normalize();
  _n.applyAxisAngle(ringT[tail], twist);
  ringN[tail].copy(_n);
  for (let i = tail - 1; i >= 0; i--) {
    _q.setFromUnitVectors(ringT[i + 1], ringT[i]);
    ringN[i].copy(ringN[i + 1]).applyQuaternion(_q);
    ringN[i].sub(_b.copy(ringT[i]).multiplyScalar(ringN[i].dot(ringT[i]))).normalize();
  }

  const pos = worm.body.geometry.attributes.position.array;
  const nrm = worm.body.geometry.attributes.normal.array;
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const r = radiusAt(t) * (0.95 + 0.05 * plateAt(t)) * (i === 0 ? 1.02 : 1);
    const T = ringT[i], N = ringN[i];
    _b.crossVectors(T, N);
    for (let j = 0; j < cols; j++) {
      const a = (j / sides) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = N.x * ca + _b.x * sa, ny = N.y * ca + _b.y * sa, nz = N.z * ca + _b.z * sa;
      const o = (i * cols + j) * 3;
      pos[o] = ringP[i].x + nx * r; pos[o + 1] = ringP[i].y + ny * r; pos[o + 2] = ringP[i].z + nz * r;
      nrm[o] = nx; nrm[o + 1] = ny; nrm[o + 2] = nz;
    }
  }
  worm.body.geometry.attributes.position.needsUpdate = true;
  worm.body.geometry.attributes.normal.needsUpdate = true;

  // head: local +Y along the path, X along the frame normal
  _b.crossVectors(ringT[0], ringN[0]);
  _m.makeBasis(ringN[0], ringT[0], _b.multiplyScalar(-1));
  worm.head.position.copy(ringP[0]);
  worm.head.quaternion.setFromRotationMatrix(_m);
  const ang = -open * 1.3;
  for (const { pivot, axis } of worm.petals) pivot.quaternion.setFromAxisAngle(axis, ang);
  worm.lip.visible = open > 0.05;
  worm.lip.scale.setScalar(Math.max(0.05, open));

  // the sculpted head is rigid: aim it along the last few metres so the mouth leads,
  // with the body inside it thinned so a bend can't poke through
  if (worm.sculpt) {
    _t.copy(ringP[0]).sub(ringP[Math.round(HEAD_RING * 0.6)]).normalize();
    const back = _p.copy(ringP[0]).addScaledVector(_t, -HEAD_LEN);
    _n.copy(ringN[0]).sub(_b.copy(_t).multiplyScalar(ringN[0].dot(_t))).normalize();
    _b.crossVectors(_t, _n);
    _m.makeBasis(_n, _t, _b.multiplyScalar(-1));
    worm.sculpt.position.copy(back);
    worm.sculpt.quaternion.setFromRotationMatrix(_m);
    const flare = 0.9 + 0.1 * open; // the plates spread a little as it opens
    worm.sculpt.scale.set(flare, 1, flare);
  }
  return ringP;
}

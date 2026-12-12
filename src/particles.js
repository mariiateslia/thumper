// Sand grains (fall with gravity) and dust (drifts, grows, fades). Fixed pools, CPU-updated.
import * as THREE from 'three';
import { baseHeight, PALETTE, FOG_RANGE } from './terrain.js';

const VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying float vAlpha;
varying float vDepth;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vDepth = -mv.z;
  vAlpha = aAlpha;
  gl_PointSize = aSize * uScale / max(vDepth, 0.1);
  gl_Position = projectionMatrix * mv;
}`;
const FRAG = /* glsl */ `
uniform vec3 uColor; uniform vec3 uFog; uniform vec2 uFogRange; uniform float uSoft;
varying float vAlpha;
varying float vDepth;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(1.0 - uSoft, 1.0, d)) * vAlpha;
  if (a < 0.01) discard;
  vec3 col = mix(uColor, uFog, smoothstep(uFogRange.x, uFogRange.y, vDepth));
  gl_FragColor = vec4(col, a);
}`;

function srgb(hex) { return new THREE.Color(hex).convertLinearToSRGB(); }

function pool(count, color, soft) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3).fill(-1000);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(count), 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(count), 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    uniforms: {
      uColor: { value: srgb(color) }, uFog: { value: srgb(PALETTE.fog) },
      uFogRange: { value: new THREE.Vector2(...FOG_RANGE) }, uScale: { value: 300 }, uSoft: { value: soft },
    },
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  const p = { points, count, next: 0, vel: new Float32Array(count * 3), life: new Float32Array(count), max: new Float32Array(count), size0: new Float32Array(count), grow: new Float32Array(count), alpha0: new Float32Array(count) };
  return p;
}

export function createParticles(rand) {
  const grains = pool(9000, '#c29a6e', 0.5);
  const dust = pool(700, '#e8cda6', 1.0);
  dust.points.renderOrder = 2;
  grains.points.renderOrder = 3;

  function spawn(P, x, y, z, vx, vy, vz, life, size, alpha, grow = 0) {
    const i = P.next; P.next = (P.next + 1) % P.count;
    const pos = P.points.geometry.attributes.position.array;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    P.vel[i * 3] = vx; P.vel[i * 3 + 1] = vy; P.vel[i * 3 + 2] = vz;
    P.life[i] = life; P.max[i] = life; P.size0[i] = size; P.grow[i] = grow; P.alpha0[i] = alpha;
  }

  const api = {
    group: new THREE.Group(),
    grain(x, y, z, vx, vy, vz, size = 1) {
      spawn(grains, x, y, z, vx, vy, vz, 2.5 + rand() * 1.5, (0.035 + rand() * 0.045) * size, 1);
    },
    dust(x, y, z, vx, vy, vz, size = 1, alpha = 0.35, life = 2.4) {
      spawn(dust, x, y, z, vx, vy, vz, life * (0.8 + rand() * 0.4), (1.4 + rand() * 1.4) * size, alpha, 1.6 * size);
    },
    /** A ring-shaped spray, e.g. where the worm breaks the surface. */
    burst(x, y, z, radius, n, up, spread) {
      for (let k = 0; k < n; k++) {
        const a = rand() * Math.PI * 2, r = radius * (0.6 + rand() * 0.5);
        const ca = Math.cos(a), sa = Math.sin(a);
        api.grain(x + ca * r, y + rand() * 0.5, z + sa * r, ca * spread * (0.3 + rand()), up * (0.4 + rand() * 0.8), sa * spread * (0.3 + rand()), 1 + rand());
      }
    },
    update(dt, wind) {
      for (const P of [grains, dust]) {
        const isDust = P === dust;
        const pos = P.points.geometry.attributes.position.array;
        const size = P.points.geometry.attributes.aSize.array;
        const alpha = P.points.geometry.attributes.aAlpha.array;
        for (let i = 0; i < P.count; i++) {
          if (P.life[i] <= 0) { alpha[i] = 0; continue; }
          P.life[i] -= dt;
          const o = i * 3;
          if (isDust) {
            P.vel[o] += (wind.x - P.vel[o]) * dt * 0.6;
            P.vel[o + 1] *= 1 - dt * 1.2;
            P.vel[o + 2] += (wind.y - P.vel[o + 2]) * dt * 0.6;
          } else {
            P.vel[o + 1] -= 16 * dt;
            P.vel[o] *= 1 - dt * 0.4; P.vel[o + 2] *= 1 - dt * 0.4;
          }
          pos[o] += P.vel[o] * dt; pos[o + 1] += P.vel[o + 1] * dt; pos[o + 2] += P.vel[o + 2] * dt;
          const age = 1 - P.life[i] / P.max[i];
          if (isDust) {
            size[i] = P.size0[i] + P.grow[i] * age * 3;
            alpha[i] = P.alpha0[i] * Math.min(1, age * 6) * (1 - age) * (1 - age);
          } else {
            if (P.vel[o + 1] < 0 && pos[o + 1] < baseHeight(pos[o], pos[o + 2]) - 0.3) { P.life[i] = 0; alpha[i] = 0; continue; }
            size[i] = P.size0[i];
            alpha[i] = Math.min(1, P.life[i] * 3);
          }
        }
        P.points.geometry.attributes.position.needsUpdate = true;
        P.points.geometry.attributes.aSize.needsUpdate = true;
        P.points.geometry.attributes.aAlpha.needsUpdate = true;
      }
    },
    setScale(s) { grains.points.material.uniforms.uScale.value = s; dust.points.material.uniforms.uScale.value = s; },
    clear() { for (const P of [grains, dust]) P.life.fill(0); },
  };
  api.group.add(dust.points, grains.points);
  return api;
}

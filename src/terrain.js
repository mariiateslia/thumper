// Desert height field. The same function exists twice — GLSL for the terrain mesh and JS for picking,
// placing the thumper and landing particles — and both must stay in step.
import * as THREE from 'three';

export const TRAIL = 48;

const ROT_C = 0.94, ROT_S = 0.34;

function duneProfile(u) {
  const t = u - Math.floor(u);
  if (t < 0.72) { const a = t / 0.72; return a * a * (3 - 2 * a) * 0.6 + a * 0.4; }
  const b = (1 - t) / 0.28;
  return 2 * b * b - b * b * b;
}

/** Wind-shaped dunes: gentle near the camera, tall on the horizon. */
export function baseHeight(x, z) {
  let far = Math.min(Math.max((-4 - z) / 76, 0), 1);
  far = far * far * (3 - 2 * far);
  const qx = ROT_C * x - ROT_S * z, qz = ROT_S * x + ROT_C * z;
  const warp = Math.sin(qx * 0.045 + 1.7) * 7 + Math.sin(qx * 0.11 + qz * 0.035) * 2.4;
  const big = duneProfile((qz + warp) / (13 + (24 - 13) * far));
  const warp2 = Math.sin(qx * 0.08 + 0.5) * 3;
  const mid = duneProfile((qz * 0.8 - qx * 0.45 + warp2) / 7 + 0.3);
  const swell = Math.sin(x * 0.06 + 0.8) * Math.sin(z * 0.05 + 0.3);
  return big * (0.9 + 6.1 * far) + mid * (0.25 + 0.85 * far) + swell * (0.5 + 2 * far) - 0.6;
}

export const HEIGHT_GLSL = /* glsl */ `
float duneProfile(float u){
  float t = u - floor(u);
  if (t < 0.72) { float a = t / 0.72; return a*a*(3.0-2.0*a)*0.6 + a*0.4; }
  float b = (1.0 - t) / 0.28;
  return 2.0*b*b - b*b*b;
}
float baseHeight(vec2 p){
  float far = clamp((-4.0 - p.y) / 76.0, 0.0, 1.0);
  far = far*far*(3.0-2.0*far);
  float qx = ${ROT_C} * p.x - ${ROT_S} * p.y, qz = ${ROT_S} * p.x + ${ROT_C} * p.y;
  float warp = sin(qx*0.045 + 1.7)*7.0 + sin(qx*0.11 + qz*0.035)*2.4;
  float big = duneProfile((qz + warp) / (13.0 + 11.0*far));
  float warp2 = sin(qx*0.08 + 0.5)*3.0;
  float mid = duneProfile((qz*0.8 - qx*0.45 + warp2) / 7.0 + 0.3);
  float swell = sin(p.x*0.06 + 0.8)*sin(p.y*0.05 + 0.3);
  return big*(0.9 + 6.1*far) + mid*(0.25 + 0.85*far) + swell*(0.5 + 2.0*far) - 0.6;
}`;

const TERRAIN_VERT = /* glsl */ `
#define TRAIL ${TRAIL}
uniform vec4 uTrail[TRAIL];   // xz, strength, width
uniform vec4 uHead;           // xz, strength, radius
uniform vec4 uThumper;        // xz, swell, time
uniform vec4 uThumps;         // ages of the last four thumps (s)
uniform vec4 uCraters[2];     // xz, radius, depth
varying vec3 vWorld;
varying vec3 vNormal;
varying float vChurn;
varying float vDepth;
${HEIGHT_GLSL}

float fullHeight(vec2 p, out float churn){
  float h = baseHeight(p);
  churn = 0.0;
  // the buried worm's trail: a raised line of disturbed sand
  float r = 0.0;
  for (int i = 0; i < TRAIL - 1; i++) {
    vec4 a = uTrail[i], b = uTrail[i+1];
    if (a.z < 0.001 && b.z < 0.001) continue;
    vec2 ab = b.xy - a.xy;
    float l2 = max(dot(ab, ab), 1e-4);
    float k = clamp(dot(p - a.xy, ab) / l2, 0.0, 1.0);
    float d = length(p - (a.xy + ab*k));
    float s = mix(a.z, b.z, k), w = mix(a.w, b.w, k);
    r = max(r, s * exp(-d*d/(w*w)));
    churn = max(churn, step(0.001, s) * smoothstep(w*1.7, w*0.3, d));
  }
  h += r;
  // bow wave over the head
  float dh = length(p - uHead.xy);
  h += uHead.z * exp(-dh*dh/(uHead.w*uHead.w)) * (1.0 + 0.08*sin(uThumper.w*23.0 + dh*3.0));
  churn = max(churn, uHead.z > 0.01 ? smoothstep(uHead.w*1.6, 0.0, dh) : 0.0);
  // thumps ripple out across the sand
  float dt = length(p - uThumper.xy);
  for (int i = 0; i < 4; i++) {
    float age = uThumps[i];
    if (age > 3.0) continue;
    float front = dt - 7.5*age;
    h += 0.11 * exp(-age*1.9) * sin(front*2.6) * exp(-front*front/3.0);
  }
  // the ground swells before the breach
  h += uThumper.z * (2.2*exp(-dt*dt/10.0) + 0.12*sin(uThumper.w*31.0 + dt*2.0)*exp(-dt*dt/30.0));
  // craters where it went in and out
  for (int i = 0; i < 2; i++) {
    vec4 c = uCraters[i];
    if (c.w < 0.001) continue;
    float dc = length(p - c.xy) / c.z;
    h += c.w * (-exp(-dc*dc*1.6) + 0.42*exp(-(dc-1.15)*(dc-1.15)/0.12));
    churn = max(churn, c.w * 0.6 * smoothstep(1.6, 0.4, dc));
  }
  return h;
}

void main(){
  vec3 pos = position;
  float churn, c2;
  float h = fullHeight(pos.xz, churn);
  float e = 0.22;
  float hx = fullHeight(pos.xz + vec2(e, 0.0), c2);
  float hz = fullHeight(pos.xz + vec2(0.0, e), c2);
  vNormal = normalize(vec3(h - hx, e, h - hz));
  pos.y = h;
  vChurn = churn;
  vec4 world = modelMatrix * vec4(pos, 1.0);
  vWorld = world.xyz;
  vec4 mv = viewMatrix * world;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const TERRAIN_FRAG = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uLit;
uniform vec3 uShade;
uniform vec3 uFog;
uniform vec2 uFogRange;
varying vec3 vWorld;
varying vec3 vNormal;
varying float vChurn;
varying float vDepth;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main(){
  vec3 N = normalize(vNormal);
  float fogF = smoothstep(uFogRange.x, uFogRange.y, vDepth);
  // wind ripples, only up close
  float near = 1.0 - smoothstep(10.0, 45.0, vDepth);
  float ph = (vWorld.z*0.94 + vWorld.x*0.34)*4.2 + sin(vWorld.x*0.6 + vWorld.z*0.2)*1.8;
  float rip = cos(ph) * (1.0 - vChurn);
  N = normalize(N + vec3(0.34, 0.0, 0.94) * rip * 0.11 * near);

  float l = dot(N, uSun);
  float wrap = clamp((l + 0.35) / 1.35, 0.0, 1.0);
  vec3 col = mix(uShade, uLit, smoothstep(0.05, 0.95, wrap));
  col += vec3(1.0, 0.92, 0.8) * pow(max(l, 0.0), 10.0) * 0.08;
  // churned sand reads darker and coarser
  col *= 1.0 - vChurn * 0.17;
  float g = hash(floor(vWorld.xz * 34.0));
  col *= 0.975 + 0.05 * g * near;
  col = mix(col, uFog, fogF);
  gl_FragColor = vec4(col, 1.0);
}`;

export const PALETTE = {
  lit: '#f2d3a2',
  shade: '#b88b6b',
  fog: '#efd8b6',
  zenith: '#d9ae84',
  sun: new THREE.Vector3(-0.78, 0.42, 0.28).normalize(),
};
export const FOG_RANGE = [38, 150];

export function createTerrain() {
  const geo = new THREE.PlaneGeometry(240, 210, 400, 360);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -72);
  const trail = Array.from({ length: TRAIL }, () => new THREE.Vector4(0, 0, 0, 1.6));
  const mat = new THREE.ShaderMaterial({
    vertexShader: TERRAIN_VERT,
    fragmentShader: TERRAIN_FRAG,
    uniforms: {
      uTrail: { value: trail },
      uHead: { value: new THREE.Vector4(0, 0, 0, 2.4) },
      uThumper: { value: new THREE.Vector4(0, -1000, 0, 0) },
      uThumps: { value: new THREE.Vector4(99, 99, 99, 99) },
      uCraters: { value: [new THREE.Vector4(0, 0, 1, 0), new THREE.Vector4(0, 0, 1, 0)] },
      uSun: { value: PALETTE.sun },
      uLit: { value: new THREE.Color(PALETTE.lit) },
      uShade: { value: new THREE.Color(PALETTE.shade) },
      uFog: { value: new THREE.Color(PALETTE.fog) },
      uFogRange: { value: new THREE.Vector2(...FOG_RANGE) },
    },
  });
  // colours are authored in sRGB and written straight out
  mat.uniforms.uLit.value.convertLinearToSRGB();
  mat.uniforms.uShade.value.convertLinearToSRGB();
  mat.uniforms.uFog.value.convertLinearToSRGB();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return mesh;
}

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vDir = w.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uFog; uniform vec3 uZenith; uniform vec3 uSun;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float e = max(d.y, 0.0);
  vec3 col = mix(uFog, uZenith, smoothstep(0.0, 0.55, e));
  float s = max(dot(d, uSun), 0.0);
  col += vec3(1.0, 0.93, 0.8) * (pow(s, 24.0) * 0.18 + pow(s, 600.0) * 0.5);
  gl_FragColor = vec4(col, 1.0);
}`;

export function createSky() {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uFog: { value: new THREE.Color(PALETTE.fog).convertLinearToSRGB() },
      uZenith: { value: new THREE.Color(PALETTE.zenith).convertLinearToSRGB() },
      uSun: { value: PALETTE.sun },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}

/** Where a screen ray meets the (undisturbed) sand. */
export function pickGround(ray) {
  const p = new THREE.Vector3();
  let t = 0, prev = 0;
  for (let i = 0; i < 600; i++) {
    ray.at(t, p);
    if (p.y < baseHeight(p.x, p.z)) {
      let lo = prev, hi = t;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2;
        ray.at(mid, p);
        if (p.y < baseHeight(p.x, p.z)) hi = mid; else lo = mid;
      }
      return ray.at(hi, p);
    }
    prev = t;
    t += 0.4;
  }
  return null;
}

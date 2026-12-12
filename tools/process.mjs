// Turn the raw Magnific/Tripo head into a small web asset:
// axis along +Y (mouth forward), back section centred on the origin with radius 1,
// fewer triangles, smaller texture. usage: node process.mjs raw.glb ../public/worm-head.glb
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MeshoptSimplifier } from 'meshoptimizer';

const [, , IN, OUT, TRIS = '24000', TEX = '1536'] = process.argv;
const glb = readFileSync(IN);
const jlen = glb.readUInt32LE(12);
const j = JSON.parse(glb.slice(20, 20 + jlen).toString());
const bin = glb.slice(20 + jlen + 8);
const view = (i) => { const bv = j.bufferViews[j.accessors[i].bufferView]; return bin.slice(bv.byteOffset, bv.byteOffset + bv.byteLength); };
const f32 = (b) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const prim = j.meshes[0].primitives[0];
const scale = j.nodes[0].matrix ? j.nodes[0].matrix[0] : 1;
const P = f32(view(prim.attributes.POSITION)).map((v) => v * scale);
const N = f32(view(prim.attributes.NORMAL));
const UV = f32(view(prim.attributes.TEXCOORD_0));
const ib = view(prim.indices);
let I = new Uint32Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + ib.byteLength));
const nv = P.length / 3;

// axis: from the back section to the mouth along the longest extent (x here)
let xmin = Infinity, xmax = -Infinity;
for (let i = 0; i < nv; i++) { xmin = Math.min(xmin, P[i * 3]); xmax = Math.max(xmax, P[i * 3]); }
const mean = (pred) => { const m = [0, 0, 0]; let n = 0; for (let i = 0; i < nv; i++) if (pred(P[i * 3])) { m[0] += P[i * 3]; m[1] += P[i * 3 + 1]; m[2] += P[i * 3 + 2]; n++; } return m.map((v) => v / n); };
const back = mean((x) => x < xmin + 0.06);
const front = mean((x) => x > xmax - 0.3);
let ax = front.map((v, k) => v - back[k]); const al = Math.hypot(...ax); ax = ax.map((v) => v / al);
// rotation taking ax to +Y
const Y = [0, 1, 0];
const c = ax[1], v = [-ax[2], 0, ax[0]]; // ax × Y
const k = 1 / (1 + c);
const R = [
  [v[0] * v[0] * k + c, v[0] * v[1] * k - v[2], v[0] * v[2] * k + v[1]],
  [v[1] * v[0] * k + v[2], v[1] * v[1] * k + c, v[1] * v[2] * k - v[0]],
  [v[2] * v[0] * k - v[1], v[2] * v[1] * k + v[0], v[2] * v[2] * k + c],
];
const rot = (x, y, z) => [R[0][0] * x + R[0][1] * y + R[0][2] * z, R[1][0] * x + R[1][1] * y + R[1][2] * z, R[2][0] * x + R[2][1] * y + R[2][2] * z];
// back radius
let rsum = 0, rn = 0;
for (let i = 0; i < nv; i++) if (P[i * 3] < xmin + 0.06) { const d = rot(P[i * 3] - back[0], P[i * 3 + 1] - back[1], P[i * 3 + 2] - back[2]); rsum += Math.hypot(d[0], d[2]); rn++; }
const rad = rsum / rn;
const outP = new Float32Array(nv * 3), outN = new Float32Array(nv * 3);
let ymax = -Infinity;
for (let i = 0; i < nv; i++) {
  const p = rot(P[i * 3] - back[0], P[i * 3 + 1] - back[1], P[i * 3 + 2] - back[2]).map((q) => q / rad);
  outP.set(p, i * 3); ymax = Math.max(ymax, p[1]);
  outN.set(rot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]), i * 3);
}
console.log({ axis: ax.map((q) => +q.toFixed(3)), radius: +rad.toFixed(3), length: +ymax.toFixed(3) });

await MeshoptSimplifier.ready;
const [simp, err] = MeshoptSimplifier.simplify(I, outP, 3, Math.min(I.length, Number(TRIS) * 3), 0.01, ['LockBorder']);
I = simp;
const [remap, unique] = MeshoptSimplifier.compactMesh(I); // I is remapped in place
console.log({ tris: I.length / 3, verts: unique, error: +err.toFixed(4) });
const cP = new Float32Array(unique * 3), cN = new Float32Array(unique * 3), cUV = new Float32Array(unique * 2);
for (let i = 0; i < nv; i++) {
  const r = remap[i]; if (r === 0xffffffff) continue;
  cP.set(outP.subarray(i * 3, i * 3 + 3), r * 3); cN.set(outN.subarray(i * 3, i * 3 + 3), r * 3); cUV.set(UV.subarray(i * 2, i * 2 + 2), r * 2);
}

// texture: re-encode smaller
const tmp = mkdtempSync(join(tmpdir(), 'wormtex-'));
const ibv = j.bufferViews[j.images[0].bufferView];
writeFileSync(join(tmp, 'in.jpg'), bin.slice(ibv.byteOffset, ibv.byteOffset + ibv.byteLength));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(tmp, 'in.jpg'), '-vf', `scale=${TEX}:${TEX}:flags=lanczos`, '-q:v', '4', join(tmp, 'out.jpg')]);
const tex = readFileSync(join(tmp, 'out.jpg'));

// write a fresh GLB
const pad4 = (b) => { const p = (4 - (b.length % 4)) % 4; return p ? Buffer.concat([b, Buffer.alloc(p)]) : b; };
const parts = [Buffer.from(I.buffer, I.byteOffset, I.byteLength), Buffer.from(cP.buffer), Buffer.from(cN.buffer), Buffer.from(cUV.buffer), tex].map(pad4);
let off = 0; const bvs = parts.map((p) => { const bv = { buffer: 0, byteOffset: off, byteLength: p.length }; off += p.length; return bv; });
bvs[4].byteLength = tex.length;
const mn = [0, 1, 2].map((a) => Math.min(...Array.from({ length: unique }, (_, i) => cP[i * 3 + a])));
const mx = [0, 1, 2].map((a) => Math.max(...Array.from({ length: unique }, (_, i) => cP[i * 3 + a])));
const out = {
  asset: { version: '2.0', generator: 'thumper/tools/process.mjs' },
  scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: 'worm-head', mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 1, NORMAL: 2, TEXCOORD_0: 3 }, indices: 0, material: 0 }] }],
  materials: [{ name: 'hide', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.9 } }],
  textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9729, minFilter: 9987 }],
  images: [{ bufferView: 4, mimeType: 'image/jpeg' }],
  accessors: [
    { bufferView: 0, componentType: 5125, count: I.length, type: 'SCALAR' },
    { bufferView: 1, componentType: 5126, count: unique, type: 'VEC3', min: mn, max: mx },
    { bufferView: 2, componentType: 5126, count: unique, type: 'VEC3' },
    { bufferView: 3, componentType: 5126, count: unique, type: 'VEC2' },
  ],
  bufferViews: bvs, buffers: [{ byteLength: off }],
};
const json = pad4(Buffer.from(JSON.stringify(out)));
for (let i = 0; i < json.length; i++) if (json[i] === 0) json[i] = 0x20;
const binChunk = Buffer.concat(parts);
const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + binChunk.length, 8);
const ch = (len, type) => { const b = Buffer.alloc(8); b.writeUInt32LE(len, 0); b.writeUInt32LE(type, 4); return b; };
writeFileSync(OUT, Buffer.concat([header, ch(json.length, 0x4e4f534a), json, ch(binChunk.length, 0x004e4942), binChunk]));
console.log('wrote', OUT, (12 + 16 + json.length + binChunk.length) / 1024 | 0, 'KB');

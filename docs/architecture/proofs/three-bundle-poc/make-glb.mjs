// Writes a minimal valid GLB (one triangle, 36-byte BIN chunk) to public/triangle.glb.
import { writeFileSync, mkdirSync } from 'node:fs';

const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
const bin = Buffer.from(positions.buffer);
const json = {
  asset: { version: '2.0' },
  scene: 0,
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
  buffers: [{ byteLength: bin.length }],
};
let jsonBuf = Buffer.from(JSON.stringify(json));
const pad4 = (b, fill) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, fill)]);
jsonBuf = pad4(jsonBuf, 0x20);
const jsonChunk = Buffer.alloc(8);
jsonChunk.writeUInt32LE(jsonBuf.length, 0);
jsonChunk.writeUInt32LE(0x4e4f534a, 4);
const binChunk = Buffer.alloc(8);
binChunk.writeUInt32LE(bin.length, 0);
binChunk.writeUInt32LE(0x004e4942, 4);
const body = Buffer.concat([jsonChunk, jsonBuf, binChunk, bin]);
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(12 + body.length, 8);
mkdirSync('public', { recursive: true });
writeFileSync('public/triangle.glb', Buffer.concat([header, body]));
console.log('wrote public/triangle.glb', 12 + body.length, 'bytes');

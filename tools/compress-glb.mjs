// Shrink GLBs exported from Blender for the web: weld, dedup, resize textures
// to WebP, quantize and meshopt-compress in place (the game's GLTFLoader has
// the meshopt decoder). Skinned meshes and animations are kept intact.
//   node tools/compress-glb.mjs [--size 256] [--normal-size 256] <file.glb>...
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, quantize, resample, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import sharp from 'sharp';

const args = process.argv.slice(2);
const option = (flag, fallback) => {
  const i = args.indexOf(flag);
  if (i < 0) return fallback;
  const value = Number(args[i + 1]);
  args.splice(i, 2);
  return value;
};
const size = option('--size', 256);
const normalSize = option('--normal-size', size);
if (args.length === 0) {
  console.error('Usage: node tools/compress-glb.mjs [--size 256] [--normal-size 256] <file.glb>...');
  process.exit(1);
}

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
for (const file of args) {
  const before = statSync(file).size;
  const doc = await io.read(file);
  await doc.transform(
    weld(),
    dedup(),
    resample(),
    prune({ keepLeaves: true }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /normal/i, resize: [normalSize, normalSize], quality: 85 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(?!normal).*/i, resize: [size, size], quality: 82 }),
    quantize(),
    meshopt({ encoder: MeshoptEncoder })
  );
  await io.write(file, doc);
  console.log(`${file}: ${(before / 1024).toFixed(0)} KB -> ${(statSync(file).size / 1024).toFixed(0)} KB`);
}

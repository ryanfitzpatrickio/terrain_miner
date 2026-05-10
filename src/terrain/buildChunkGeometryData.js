import { WORLD } from './WorldConfig.js';
import { chunkOrigin } from './worldMath.js';
import { densityWithEditsAt } from './Density.js';
import { buildMarchingCubesGeometry } from './marching/buildMarchingCubesGeometry.js';

export function buildChunkGeometryData({ cx, cy, cz, edits }) {
  const origin = chunkOrigin(cx, cy, cz);
  const cells = WORLD.chunkCells;
  const samplesPerAxis = cells + 1;
  const totalSamples = samplesPerAxis * samplesPerAxis * samplesPerAxis;
  const field = new Float32Array(totalSamples);
  let i = 0;

  for (let z = 0; z < samplesPerAxis; z++) {
    for (let y = 0; y < samplesPerAxis; y++) {
      for (let x = 0; x < samplesPerAxis; x++) {
        const wx = origin.x + x * WORLD.voxelSize;
        const wy = origin.y + y * WORLD.voxelSize;
        const wz = origin.z + z * WORLD.voxelSize;
        field[i++] = densityWithEditsAt(wx, wy, wz, edits);
      }
    }
  }

  const geometry = buildMarchingCubesGeometry({
    field,
    cells,
    voxelSize: WORLD.voxelSize,
  });

  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const position = geometry.getAttribute('position')?.array ?? new Float32Array();
  const normal = geometry.getAttribute('normal')?.array ?? new Float32Array(position.length);
  const sphere = geometry.boundingSphere;

  return {
    position,
    normal,
    boundingSphere: sphere
      ? {
          x: sphere.center.x,
          y: sphere.center.y,
          z: sphere.center.z,
          radius: sphere.radius,
        }
      : null,
  };
}

import { CHUNK_WORLD_SIZE } from './WorldConfig.js';

export function worldToChunkCoord(value) {
  return Math.floor(value / CHUNK_WORLD_SIZE);
}

export function chunkKey(cx, cy, cz) {
  return `${cx},${cy},${cz}`;
}

export function parseChunkKey(key) {
  return key.split(',').map(Number);
}

export function chunkOrigin(cx, cy, cz) {
  return {
    x: cx * CHUNK_WORLD_SIZE,
    y: cy * CHUNK_WORLD_SIZE,
    z: cz * CHUNK_WORLD_SIZE,
  };
}

export function worldToChunkKey(pos) {
  return chunkKey(
    worldToChunkCoord(pos.x),
    worldToChunkCoord(pos.y),
    worldToChunkCoord(pos.z)
  );
}

export function chunkRangeForSphere(center, radius) {
  const minCx = worldToChunkCoord(center.x - radius);
  const maxCx = worldToChunkCoord(center.x + radius);
  const minCy = worldToChunkCoord(center.y - radius);
  const maxCy = worldToChunkCoord(center.y + radius);
  const minCz = worldToChunkCoord(center.z - radius);
  const maxCz = worldToChunkCoord(center.z + radius);
  const result = [];

  for (let cz = minCz; cz <= maxCz; cz++) {
    for (let cy = minCy; cy <= maxCy; cy++) {
      for (let cx = minCx; cx <= maxCx; cx++) {
        result.push({ cx, cy, cz });
      }
    }
  }

  return result;
}

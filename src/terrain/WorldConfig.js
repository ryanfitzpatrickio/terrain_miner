export const WORLD = {
  seed: 1337,
  voxelSize: 1,
  chunkCells: 32,
  loadRadiusXZ: 4,
  maxDigDepthBelowSurface: 80,
  surfaceHeadroom: 24,
  digRadius: 4,
  digStrength: 7.5,
  digRange: 120,
  chunkWorkerCount: 4,
  syncRemeshesPerFrame: 1,
};

export const CHUNK_WORLD_SIZE = WORLD.chunkCells * WORLD.voxelSize;
export const ISO_LEVEL = 0;

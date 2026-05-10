import { SimplexNoise } from 'three/addons/math/SimplexNoise.js';
import { WORLD } from './WorldConfig.js';
import { mulberry32 } from './seededRandom.js';

const noise = new SimplexNoise({
  random: mulberry32(WORLD.seed),
});

function fbm2(x, z, octaves = 5) {
  let value = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    value += noise.noise3d(x * freq, 0, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }

  return value / norm;
}

function fbm3(x, y, z, octaves = 4) {
  let value = 0;
  let amp = 1;
  let freq = 1;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    value += noise.noise3d(x * freq, y * freq, z * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }

  return value / norm;
}

export function surfaceHeightAt(wx, wz) {
  const large = fbm2(wx * 0.004, wz * 0.004, 5) * 45;
  const medium = fbm2(wx * 0.018 + 50, wz * 0.018 - 20, 4) * 12;
  const detail = fbm2(wx * 0.07 - 9, wz * 0.07 + 14, 3) * 2.5;
  return large + medium + detail;
}

export function bedrockHeightAt(wx, wz) {
  return surfaceHeightAt(wx, wz) - WORLD.maxDigDepthBelowSurface;
}

export function baseDensityAt(wx, wy, wz) {
  const surface = surfaceHeightAt(wx, wz);
  const bedrock = surface - WORLD.maxDigDepthBelowSurface;

  if (wy > surface + WORLD.surfaceHeadroom) {
    return -20;
  }

  if (wy < bedrock) {
    return 20;
  }

  let density = surface - wy;
  const cave = fbm3(wx * 0.035 + 7, wy * 0.035 - 13, wz * 0.035 + 21, 4);

  if (wy < surface - 8 && wy > bedrock + 6 && cave > 0.34) {
    density -= (cave - 0.34) * 26;
  }

  return density;
}

export function densityWithEditsAt(wx, wy, wz, edits) {
  let density = baseDensityAt(wx, wy, wz);
  const bedrock = bedrockHeightAt(wx, wz);

  if (wy < bedrock) {
    return density;
  }

  for (const edit of edits) {
    const dx = wx - edit.x;
    const dy = wy - edit.y;
    const dz = wz - edit.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const radiusSq = edit.radius * edit.radius;

    if (distSq > radiusSq) continue;

    const dist = Math.sqrt(distSq);
    const falloff = 1 - dist / edit.radius;
    density -= edit.strength * falloff;
  }

  return density;
}

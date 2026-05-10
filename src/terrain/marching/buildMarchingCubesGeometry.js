import * as THREE from 'three';
import { ISO_LEVEL } from '../WorldConfig.js';

const cornerOffsets = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];

const tetrahedra = [
  [0, 5, 1, 6],
  [0, 1, 2, 6],
  [0, 2, 3, 6],
  [0, 3, 7, 6],
  [0, 7, 4, 6],
  [0, 4, 5, 6],
];

function sampleIndex(x, y, z, samplesPerAxis) {
  return z * samplesPerAxis * samplesPerAxis + y * samplesPerAxis + x;
}

function interpolate(p1, p2, v1, v2) {
  const denom = v2 - v1;

  if (Math.abs(denom) < 0.000001) {
    return p1.clone();
  }

  const t = (ISO_LEVEL - v1) / denom;
  return new THREE.Vector3(
    p1.x + (p2.x - p1.x) * t,
    p1.y + (p2.y - p1.y) * t,
    p1.z + (p2.z - p1.z) * t
  );
}

function average(points, indexes) {
  const result = new THREE.Vector3();

  for (const index of indexes) {
    result.add(points[index]);
  }

  return result.multiplyScalar(1 / indexes.length);
}

function pushOrientedTriangle(positions, a, b, c, solidCenter, airCenter) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ac = new THREE.Vector3().subVectors(c, a);
  const normal = new THREE.Vector3().crossVectors(ab, ac);
  const outward = new THREE.Vector3().subVectors(airCenter, solidCenter);

  if (normal.dot(outward) < 0) {
    positions.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z);
    return;
  }

  positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
}

function polygoniseTetra(positions, tetraPoints, tetraValues) {
  const inside = [];
  const outside = [];

  for (let i = 0; i < 4; i++) {
    if (tetraValues[i] > ISO_LEVEL) {
      inside.push(i);
    } else {
      outside.push(i);
    }
  }

  if (inside.length === 0 || inside.length === 4) {
    return;
  }

  const solidCenter = average(tetraPoints, inside);
  const airCenter = average(tetraPoints, outside);

  if (inside.length === 1 || inside.length === 3) {
    const singleSide = inside.length === 1 ? inside : outside;
    const tripleSide = inside.length === 1 ? outside : inside;
    const single = singleSide[0];
    const a = interpolate(tetraPoints[single], tetraPoints[tripleSide[0]], tetraValues[single], tetraValues[tripleSide[0]]);
    const b = interpolate(tetraPoints[single], tetraPoints[tripleSide[1]], tetraValues[single], tetraValues[tripleSide[1]]);
    const c = interpolate(tetraPoints[single], tetraPoints[tripleSide[2]], tetraValues[single], tetraValues[tripleSide[2]]);

    pushOrientedTriangle(positions, a, b, c, solidCenter, airCenter);
    return;
  }

  const i0 = inside[0];
  const i1 = inside[1];
  const o0 = outside[0];
  const o1 = outside[1];
  const a = interpolate(tetraPoints[i0], tetraPoints[o0], tetraValues[i0], tetraValues[o0]);
  const b = interpolate(tetraPoints[i1], tetraPoints[o0], tetraValues[i1], tetraValues[o0]);
  const c = interpolate(tetraPoints[i1], tetraPoints[o1], tetraValues[i1], tetraValues[o1]);
  const d = interpolate(tetraPoints[i0], tetraPoints[o1], tetraValues[i0], tetraValues[o1]);

  pushOrientedTriangle(positions, a, b, c, solidCenter, airCenter);
  pushOrientedTriangle(positions, a, c, d, solidCenter, airCenter);
}

export function buildMarchingCubesGeometry({ field, cells, voxelSize }) {
  const samplesPerAxis = cells + 1;
  const positions = [];

  for (let z = 0; z < cells; z++) {
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const values = new Array(8);
        const points = new Array(8);

        for (let c = 0; c < 8; c++) {
          const [ox, oy, oz] = cornerOffsets[c];
          const sx = x + ox;
          const sy = y + oy;
          const sz = z + oz;

          values[c] = field[sampleIndex(sx, sy, sz, samplesPerAxis)];
          points[c] = new THREE.Vector3(
            sx * voxelSize,
            sy * voxelSize,
            sz * voxelSize
          );
        }

        for (const tetra of tetrahedra) {
          polygoniseTetra(
            positions,
            tetra.map((index) => points[index]),
            tetra.map((index) => values[index])
          );
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geometry;
}

import * as THREE from 'three';
import { densityWithEditsAt } from './Density.js';

const SCRATCH = {
  px: new THREE.Vector3(),
  nx: new THREE.Vector3(),
  py: new THREE.Vector3(),
  ny: new THREE.Vector3(),
  pz: new THREE.Vector3(),
  nz: new THREE.Vector3(),
};

export class TerrainCollision {
  constructor(editStore) {
    this.editStore = editStore;
  }

  getEditsForSphere(center, radius) {
    return this.editStore.getEditsNearSphere(center, radius);
  }

  densityAt(point, edits) {
    return densityWithEditsAt(point.x, point.y, point.z, edits);
  }

  surfaceInfoAt(point, edits, epsilon = 0.45) {
    SCRATCH.px.set(point.x + epsilon, point.y, point.z);
    SCRATCH.nx.set(point.x - epsilon, point.y, point.z);
    SCRATCH.py.set(point.x, point.y + epsilon, point.z);
    SCRATCH.ny.set(point.x, point.y - epsilon, point.z);
    SCRATCH.pz.set(point.x, point.y, point.z + epsilon);
    SCRATCH.nz.set(point.x, point.y, point.z - epsilon);

    const dx = this.densityAt(SCRATCH.px, edits) - this.densityAt(SCRATCH.nx, edits);
    const dy = this.densityAt(SCRATCH.py, edits) - this.densityAt(SCRATCH.ny, edits);
    const dz = this.densityAt(SCRATCH.pz, edits) - this.densityAt(SCRATCH.nz, edits);
    const normal = new THREE.Vector3(-dx, -dy, -dz);
    const gradientLength = normal.length() / (epsilon * 2);

    if (normal.lengthSq() < 0.000001) {
      normal.set(0, 1, 0);
    } else {
      normal.normalize();
    }

    return {
      normal,
      gradientLength: Math.max(gradientLength, 0.35),
    };
  }

  normalAt(point, edits, epsilon = 0.45) {
    return this.surfaceInfoAt(point, edits, epsilon).normal;
  }

  resolveCapsule(position, velocity, config) {
    const radius = config.radius;
    const height = Math.max(config.height, radius * 2);
    const snapDistance = config.groundSnapDistance ?? 0.22;
    const iterations = config.iterations ?? 5;
    const bottomOffset = radius;
    const topOffset = height - radius;
    const midOffset = height * 0.5;
    const editRadius = height + radius + snapDistance + 2;
    const edits = this.getEditsForSphere(position, editRadius);
    const centers = [
      new THREE.Vector3(),
      new THREE.Vector3(),
      new THREE.Vector3(),
    ];
    const result = {
      grounded: false,
      hitCeiling: false,
      normal: new THREE.Vector3(0, 1, 0),
    };

    for (let iteration = 0; iteration < iterations; iteration++) {
      let moved = false;
      centers[0].set(position.x, position.y + bottomOffset, position.z);
      centers[1].set(position.x, position.y + midOffset, position.z);
      centers[2].set(position.x, position.y + topOffset, position.z);

      for (const center of centers) {
        const density = this.densityAt(center, edits);
        const surface = this.surfaceInfoAt(center, edits);
        const penetration = density / surface.gradientLength + radius;

        if (penetration <= 0) continue;

        const normal = surface.normal;
        const correction = Math.min(penetration, radius * 0.85);
        position.addScaledVector(normal, correction + 0.002);

        const velocityIntoSurface = velocity.dot(normal);
        if (velocityIntoSurface < 0) {
          velocity.addScaledVector(normal, -velocityIntoSurface);
        }

        if (normal.y > 0.45) {
          result.grounded = true;
          result.normal.copy(normal);
        } else if (normal.y < -0.45) {
          result.hitCeiling = true;
        }

        moved = true;
      }

      if (!moved) break;
    }

    const bottomCenter = centers[0].set(position.x, position.y + bottomOffset, position.z);
    const bottomDensity = this.densityAt(bottomCenter, edits);
    const bottomSurface = this.surfaceInfoAt(bottomCenter, edits);
    const clearance = -radius - bottomDensity / bottomSurface.gradientLength;

    if (!result.grounded && velocity.y <= 0 && clearance > 0 && clearance <= snapDistance) {
      const normal = bottomSurface.normal;

      if (normal.y > 0.45) {
        position.addScaledVector(normal, -clearance);
        velocity.y = Math.max(velocity.y, 0);
        result.grounded = true;
        result.normal.copy(normal);
      }
    }

    if (result.grounded && velocity.y < 0) {
      velocity.y = 0;
    }

    return result;
  }
}

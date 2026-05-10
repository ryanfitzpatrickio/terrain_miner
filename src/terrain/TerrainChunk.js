import * as THREE from 'three';
import { buildChunkGeometryData } from './buildChunkGeometryData.js';
import { chunkOrigin } from './worldMath.js';

export class TerrainChunk {
  constructor(cx, cy, cz, material, editStore) {
    this.cx = cx;
    this.cy = cy;
    this.cz = cz;
    this.material = material;
    this.editStore = editStore;
    this.origin = chunkOrigin(cx, cy, cz);
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.position.set(this.origin.x, this.origin.y, this.origin.z);
    this.mesh.userData.chunk = this;
    this.dirty = true;
    this.inFlight = false;
    this.version = 0;
  }

  markDirty() {
    this.dirty = true;
    this.version++;
  }

  createBuildRequest(requestId) {
    this.inFlight = true;

    return {
      requestId,
      cx: this.cx,
      cy: this.cy,
      cz: this.cz,
      version: this.version,
      edits: this.editStore.getEditsForChunk(this.cx, this.cy, this.cz).map((edit) => ({ ...edit })),
    };
  }

  rebuildSync() {
    const version = this.version;
    const geometryData = buildChunkGeometryData({
      cx: this.cx,
      cy: this.cy,
      cz: this.cz,
      edits: this.editStore.getEditsForChunk(this.cx, this.cy, this.cz),
    });

    this.applyGeometryData(version, geometryData);
  }

  applyGeometryData(version, geometryData) {
    this.inFlight = false;

    if (version !== this.version) {
      return false;
    }

    const newGeometry = new THREE.BufferGeometry();
    newGeometry.setAttribute('position', new THREE.BufferAttribute(geometryData.position, 3));
    newGeometry.setAttribute('normal', new THREE.BufferAttribute(geometryData.normal, 3));

    if (geometryData.boundingSphere) {
      newGeometry.boundingSphere = new THREE.Sphere(
        new THREE.Vector3(
          geometryData.boundingSphere.x,
          geometryData.boundingSphere.y,
          geometryData.boundingSphere.z
        ),
        geometryData.boundingSphere.radius
      );
    } else {
      newGeometry.computeBoundingSphere();
    }

    this.mesh.geometry.dispose();
    this.mesh.geometry = newGeometry;
    this.dirty = false;
    return true;
  }

  failBuild(version) {
    this.inFlight = false;

    if (version === this.version) {
      this.dirty = true;
    }
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}

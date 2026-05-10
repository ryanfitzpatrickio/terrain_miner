import { WORLD, CHUNK_WORLD_SIZE } from './WorldConfig.js';
import { chunkKey, worldToChunkCoord } from './worldMath.js';
import { surfaceHeightAt } from './Density.js';
import { TerrainChunk } from './TerrainChunk.js';

export class ChunkManager {
  constructor(scene, material, editStore) {
    this.scene = scene;
    this.material = material;
    this.editStore = editStore;
    this.chunks = new Map();
    this.dirtyQueue = [];
    this.queuedDirty = new Set();
    this.lastLoadCenter = '';
    this.workers = [];
    this.idleWorkers = [];
    this.activeJobs = new Map();
    this.nextRequestId = 1;
    this.disposed = false;
    this.poolEnabled = new URLSearchParams(globalThis.location?.search ?? '').get('pool') !== 'false';

    if (this.poolEnabled) {
      this.createWorkers();
    }
  }

  update(playerPosition) {
    this.updateLoadedChunks(playerPosition);
    this.scheduleDirtyJobs();
  }

  createWorkers() {
    const workerCount = Math.max(
      1,
      Math.min(WORLD.chunkWorkerCount, Math.max(1, (navigator.hardwareConcurrency ?? 4) - 1))
    );

    for (let i = 0; i < workerCount; i++) {
      this.addWorker();
    }
  }

  addWorker() {
    const worker = new Worker(new URL('./ChunkMesher.worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (event) => this.handleWorkerMessage(worker, event.data);
    worker.onerror = (event) => this.handleWorkerError(worker, event);
    this.workers.push(worker);
    this.idleWorkers.push(worker);
  }

  enqueueDirtyKey(key) {
    if (this.queuedDirty.has(key)) return;

    this.queuedDirty.add(key);
    this.dirtyQueue.push(key);
  }

  updateLoadedChunks(playerPosition) {
    const pcx = worldToChunkCoord(playerPosition.x);
    const pcz = worldToChunkCoord(playerPosition.z);
    const loadCenter = `${pcx},${pcz}`;

    if (loadCenter === this.lastLoadCenter) {
      return;
    }

    this.lastLoadCenter = loadCenter;
    const wanted = new Set();
    const missingChunks = [];

    for (let dz = -WORLD.loadRadiusXZ; dz <= WORLD.loadRadiusXZ; dz++) {
      for (let dx = -WORLD.loadRadiusXZ; dx <= WORLD.loadRadiusXZ; dx++) {
        const cx = pcx + dx;
        const cz = pcz + dz;
        const [minCy, maxCy] = this.verticalRangeForColumn(cx, cz);

        for (let cy = minCy; cy <= maxCy; cy++) {
          const key = chunkKey(cx, cy, cz);
          wanted.add(key);

          if (!this.chunks.has(key)) {
            const centerX = (cx + 0.5) * CHUNK_WORLD_SIZE;
            const centerY = (cy + 0.5) * CHUNK_WORLD_SIZE;
            const centerZ = (cz + 0.5) * CHUNK_WORLD_SIZE;
            const distanceSq =
              (centerX - playerPosition.x) ** 2 +
              (centerY - playerPosition.y) ** 2 +
              (centerZ - playerPosition.z) ** 2;

            missingChunks.push({ cx, cy, cz, distanceSq });
          }
        }
      }
    }

    missingChunks
      .sort((a, b) => a.distanceSq - b.distanceSq)
      .forEach(({ cx, cy, cz }) => this.createChunk(cx, cy, cz));

    for (const [key, chunk] of this.chunks) {
      if (!wanted.has(key)) {
        this.scene.remove(chunk.mesh);
        chunk.dispose();
        this.chunks.delete(key);
        this.queuedDirty.delete(key);
      }
    }

    this.dirtyQueue = this.dirtyQueue.filter((key) => this.chunks.has(key));
  }

  verticalRangeForColumn(cx, cz) {
    const x0 = cx * CHUNK_WORLD_SIZE;
    const z0 = cz * CHUNK_WORLD_SIZE;
    const x1 = x0 + CHUNK_WORLD_SIZE;
    const z1 = z0 + CHUNK_WORLD_SIZE;
    const h0 = surfaceHeightAt(x0, z0);
    const h1 = surfaceHeightAt(x1, z0);
    const h2 = surfaceHeightAt(x0, z1);
    const h3 = surfaceHeightAt(x1, z1);
    const h4 = surfaceHeightAt((x0 + x1) * 0.5, (z0 + z1) * 0.5);
    const maxSurface = Math.max(h0, h1, h2, h3, h4);
    const minSurface = Math.min(h0, h1, h2, h3, h4);
    const topY = maxSurface + WORLD.surfaceHeadroom;
    const bottomY = minSurface - WORLD.maxDigDepthBelowSurface - 8;

    return [
      Math.floor(bottomY / CHUNK_WORLD_SIZE),
      Math.floor(topY / CHUNK_WORLD_SIZE),
    ];
  }

  createChunk(cx, cy, cz) {
    const key = chunkKey(cx, cy, cz);
    const chunk = new TerrainChunk(cx, cy, cz, this.material, this.editStore);
    this.chunks.set(key, chunk);
    this.scene.add(chunk.mesh);
    this.markChunkDirty(cx, cy, cz);
  }

  markChunkDirty(cx, cy, cz) {
    const key = chunkKey(cx, cy, cz);
    const chunk = this.chunks.get(key);

    if (!chunk) return;

    chunk.markDirty();
    this.enqueueDirtyKey(key);
  }

  scheduleDirtyJobs() {
    if (!this.poolEnabled) {
      this.processSyncDirtyJobs();
      return;
    }

    const scannedCount = this.dirtyQueue.length;
    let scanned = 0;

    while (this.idleWorkers.length > 0 && scanned < scannedCount && this.dirtyQueue.length > 0) {
      scanned++;
      const key = this.dirtyQueue.shift();
      this.queuedDirty.delete(key);
      const chunk = this.chunks.get(key);

      if (!chunk || !chunk.dirty) continue;
      if (chunk.inFlight) {
        this.enqueueDirtyKey(key);
        continue;
      }

      const worker = this.idleWorkers.pop();
      const request = chunk.createBuildRequest(this.nextRequestId++);
      request.key = key;
      this.activeJobs.set(worker, request);
      worker.postMessage(request);
    }
  }

  processSyncDirtyJobs() {
    let rebuilt = 0;

    while (rebuilt < WORLD.syncRemeshesPerFrame && this.dirtyQueue.length > 0) {
      const key = this.dirtyQueue.shift();
      this.queuedDirty.delete(key);
      const chunk = this.chunks.get(key);

      if (!chunk || !chunk.dirty) continue;

      chunk.rebuildSync();
      rebuilt++;
    }
  }

  handleWorkerMessage(worker, data) {
    const job = this.activeJobs.get(worker);
    this.activeJobs.delete(worker);

    if (!this.disposed) {
      this.idleWorkers.push(worker);
    }

    if (!job || job.requestId !== data.requestId) {
      this.scheduleDirtyJobs();
      return;
    }

    const chunk = this.chunks.get(job.key);

    if (chunk) {
      if (data.error) {
        console.error(`Failed to mesh chunk ${job.key}: ${data.error}`);
        chunk.failBuild(job.version);
      } else {
        chunk.applyGeometryData(job.version, data.geometry);
      }

      if (chunk.dirty) {
        this.enqueueDirtyKey(job.key);
      }
    }

    this.scheduleDirtyJobs();
  }

  handleWorkerError(worker, event) {
    const job = this.activeJobs.get(worker);
    this.activeJobs.delete(worker);
    this.workers = this.workers.filter((candidate) => candidate !== worker);
    this.idleWorkers = this.idleWorkers.filter((candidate) => candidate !== worker);
    worker.terminate();

    if (job) {
      const chunk = this.chunks.get(job.key);
      chunk?.failBuild(job.version);

      if (chunk?.dirty) {
        this.enqueueDirtyKey(job.key);
      }
    }

    console.error('Chunk worker failed', event.message);

    if (!this.disposed) {
      this.addWorker();
      this.scheduleDirtyJobs();
    }
  }

  dig(center, radius = WORLD.digRadius, strength = WORLD.digStrength) {
    const touchedChunks = this.editStore.addDig(center, radius, strength);

    touchedChunks.sort((a, b) => {
      const ax = (a.cx + 0.5) * CHUNK_WORLD_SIZE - center.x;
      const ay = (a.cy + 0.5) * CHUNK_WORLD_SIZE - center.y;
      const az = (a.cz + 0.5) * CHUNK_WORLD_SIZE - center.z;
      const bx = (b.cx + 0.5) * CHUNK_WORLD_SIZE - center.x;
      const by = (b.cy + 0.5) * CHUNK_WORLD_SIZE - center.y;
      const bz = (b.cz + 0.5) * CHUNK_WORLD_SIZE - center.z;
      return ax * ax + ay * ay + az * az - (bx * bx + by * by + bz * bz);
    });

    for (const { cx, cy, cz } of touchedChunks) {
      this.markChunkDirty(cx, cy, cz);
    }
  }

  getActiveMeshes() {
    return [...this.chunks.values()].map((chunk) => chunk.mesh);
  }

  getStats() {
    return {
      chunks: this.chunks.size,
      queued: this.dirtyQueue.length + this.activeJobs.size,
    };
  }

  dispose() {
    this.disposed = true;

    for (const worker of this.workers) {
      worker.terminate();
    }

    this.workers.length = 0;
    this.idleWorkers.length = 0;
    this.activeJobs.clear();

    for (const chunk of this.chunks.values()) {
      this.scene.remove(chunk.mesh);
      chunk.dispose();
    }

    this.chunks.clear();
    this.dirtyQueue.length = 0;
    this.queuedDirty.clear();
  }
}

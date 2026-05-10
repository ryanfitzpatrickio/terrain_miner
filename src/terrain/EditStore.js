import { chunkKey, chunkRangeForSphere } from './worldMath.js';

let nextEditId = 1;

export class EditStore {
  constructor() {
    this.editsByChunkKey = new Map();
    this.allEdits = new Map();
  }

  addDig(center, radius, strength) {
    const edit = {
      id: nextEditId++,
      x: center.x,
      y: center.y,
      z: center.z,
      radius,
      strength,
    };

    this.indexEdit(edit);
    return chunkRangeForSphere(edit, edit.radius);
  }

  indexEdit(edit) {
    this.allEdits.set(edit.id, edit);
    nextEditId = Math.max(nextEditId, edit.id + 1);

    const touchedChunks = chunkRangeForSphere(edit, edit.radius);

    for (const { cx, cy, cz } of touchedChunks) {
      const key = chunkKey(cx, cy, cz);
      let list = this.editsByChunkKey.get(key);

      if (!list) {
        list = [];
        this.editsByChunkKey.set(key, list);
      }

      list.push(edit);
    }
  }

  getEditsForChunk(cx, cy, cz) {
    return this.editsByChunkKey.get(chunkKey(cx, cy, cz)) ?? [];
  }

  getEditsNearSphere(center, radius) {
    const edits = new Map();
    const touchedChunks = chunkRangeForSphere(center, radius);

    for (const { cx, cy, cz } of touchedChunks) {
      const list = this.getEditsForChunk(cx, cy, cz);

      for (const edit of list) {
        edits.set(edit.id, edit);
      }
    }

    return [...edits.values()];
  }

  serialize() {
    return JSON.stringify([...this.allEdits.values()]);
  }

  load(serialized) {
    let edits = [];

    try {
      edits = JSON.parse(serialized);
    } catch {
      return;
    }

    this.editsByChunkKey.clear();
    this.allEdits.clear();
    nextEditId = 1;

    for (const edit of edits) {
      this.indexEdit(edit);
    }
  }
}

import { buildChunkGeometryData } from './buildChunkGeometryData.js';

self.onmessage = (event) => {
  const { requestId, key, version, cx, cy, cz, edits } = event.data;

  try {
    const geometry = buildChunkGeometryData({ cx, cy, cz, edits });
    self.postMessage(
      {
        requestId,
        key,
        version,
        geometry,
      },
      [geometry.position.buffer, geometry.normal.buffer]
    );
  } catch (error) {
    self.postMessage({
      requestId,
      key,
      version,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

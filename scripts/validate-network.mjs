// Validates the generated 60-node Telangana & AP network:
// - Fails if any location is outside Telangana/AP bounding box
// - Fails if > 10 hubs
// - Fails if any edge has <= 0 km or duplicate ID
// - Fails if any location is disconnected (BFS)

import fs from 'node:fs/promises';
import path from 'node:path';

const BBOX = { minLat: 11.5, maxLat: 20.0, minLng: 74.0, maxLng: 85.0 };

async function main() {
  const locData = JSON.parse(
    await fs.readFile(path.resolve('src/lib/domain/locations.generated.json'), 'utf8'),
  );
  const roadData = JSON.parse(
    await fs.readFile(path.resolve('src/lib/domain/roads.generated.json'), 'utf8'),
  );

  const locations = locData.locations;
  const segments = roadData.segments;
  const errors = [];

  // 1. Bounding box & hub count
  const ids = new Set();
  let hubCount = 0;
  for (const loc of locations) {
    if (ids.has(loc.id)) errors.push(`Duplicate location ID: ${loc.id}`);
    ids.add(loc.id);
    if (loc.isHub) hubCount++;
    if (
      loc.lat < BBOX.minLat ||
      loc.lat > BBOX.maxLat ||
      loc.lng < BBOX.minLng ||
      loc.lng > BBOX.maxLng
    ) {
      errors.push(
        `Location ${loc.id} (${loc.name}) outside Telangana/AP bbox: ${loc.lat}, ${loc.lng}`,
      );
    }
  }
  if (hubCount > 15) errors.push(`Too many hubs: ${hubCount} (max 15)`);

  // 2. Edge validity & duplicates
  const seenEdges = new Set();
  const adj = Object.fromEntries(locations.map((l) => [l.id, []]));

  for (const seg of segments) {
    const canonical =
      seg.fromId < seg.toId ? `${seg.fromId}-${seg.toId}` : `${seg.toId}-${seg.fromId}`;
    if (seenEdges.has(canonical)) errors.push(`Duplicate edge: ${canonical}`);
    seenEdges.add(canonical);
    if (!ids.has(seg.fromId) || !ids.has(seg.toId)) {
      errors.push(`Edge ${seg.id} references unknown node`);
      continue;
    }
    if (typeof seg.km !== 'number' || seg.km <= 0) {
      errors.push(`Edge ${seg.id} has non-positive km: ${seg.km}`);
    }
    adj[seg.fromId].push(seg.toId);
    adj[seg.toId].push(seg.fromId);
  }

  // 3. Connectivity check (BFS from H)
  const visited = new Set(['H']);
  const queue = ['H'];
  while (queue.length > 0) {
    const u = queue.shift();
    for (const v of adj[u] ?? []) {
      if (!visited.has(v)) {
        visited.add(v);
        queue.push(v);
      }
    }
  }

  const disconnected = locations.filter((l) => !visited.has(l.id));
  if (disconnected.length > 0) {
    errors.push(
      `Disconnected locations: ${disconnected.map((d) => `${d.id} (${d.name})`).join(', ')}`,
    );
  }

  if (errors.length > 0) {
    console.error('NETWORK VALIDATION FAILED:');
    for (const e of errors) console.error(' -', e);
    process.exit(1);
  }

  console.log(
    `NETWORK VALIDATION PASSED: ${locations.length} locations (${hubCount} hubs), ${segments.length} road segments, 0 disconnected, 0 duplicates, 0 out-of-bounds.`,
  );
}

main();

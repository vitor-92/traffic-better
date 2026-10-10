import type { RoadNetwork } from '@tb/core';
import { storage } from '@tb/db';

export const networkKey = (hash: string) => `networks/${hash}.json.gz`;

// Cache pequeno em memoria: a rede so muda com novo hash (reimport gera nova regiao).
const cache = new Map<string, RoadNetwork>();
const MAX = 3;

export function loadNetwork(hash: string): RoadNetwork {
  const hit = cache.get(hash);
  if (hit) {
    cache.delete(hash);
    cache.set(hash, hit);
    return hit;
  }
  const net = storage.getJson<RoadNetwork>(networkKey(hash));
  cache.set(hash, net);
  while (cache.size > MAX) cache.delete(cache.keys().next().value!);
  return net;
}

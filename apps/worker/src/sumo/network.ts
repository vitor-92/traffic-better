import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { effectiveEdges, ENGINE_VERSION, makeLocalProjection, roadRank, type Edge, type EdgeOverrides, type RoadNetwork } from '@tb/core';
import { dataDir, sha256 } from '@tb/db';
import { run } from './exec';
import { sumo } from './paths';

export type SumoNet = {
  dir: string;
  netFile: string;
  edges: Edge[];
  toSumo: Map<string, string>; // edgeId -> id SUMO
  fromSumo: Map<string, string>;
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const f2 = (n: number) => n.toFixed(2);

/**
 * Gera a rede SUMO a partir do grafo efetivo (plain XML + netconvert), nao do OSM bruto:
 * mapa e simulacao usam exatamente as mesmas regras de sentido. Cache por (rede, overrides).
 */
export async function buildSumoNet(net: RoadNetwork, networkHash: string, overrides: EdgeOverrides): Promise<SumoNet> {
  const key = sha256(`${ENGINE_VERSION}|${networkHash}|${JSON.stringify(Object.entries(overrides).sort())}`).slice(0, 24);
  const dir = join(dataDir, 'work', 'nets', key);
  const netFile = join(dir, 'net.net.xml');

  // ids SUMO nao podem ter ':' (reservado para arestas internas): mapeia para e0, e1, ...
  const edges = effectiveEdges(net, overrides).sort((a, b) => (a.id < b.id ? -1 : 1));
  const toSumo = new Map(edges.map((e, i) => [e.id, `e${i}`]));
  const fromSumo = new Map([...toSumo].map(([a, b]) => [b, a]));
  if (existsSync(netFile)) return { dir, netFile, edges, toSumo, fromSumo };

  mkdirSync(dir, { recursive: true });
  const proj = makeLocalProjection(net.center);
  const used = new Set(edges.flatMap((e) => [e.from, e.to]));

  const nodes = net.vertices
    .filter((v) => used.has(v.id))
    .map((v) => {
      const [x, y] = proj.toXY([v.lon, v.lat]);
      const type = v.control === 'traffic_signals' ? 'traffic_light' : v.control === 'stop' ? 'priority_stop' : 'priority';
      return `  <node id="${v.id}" x="${f2(x)}" y="${f2(y)}" type="${type}"/>`;
    });

  const edgeXml = edges.map((e) => {
    const shape = e.geometry.map((c) => proj.toXY(c).map(f2).join(',')).join(' ');
    const name = e.name ? ` name="${esc(e.name)}"` : '';
    return `  <edge id="${toSumo.get(e.id)}" from="${e.from}" to="${e.to}" numLanes="${Math.max(1, e.lanes)}" speed="${f2(e.speedKmh / 3.6)}" priority="${roadRank(e.highway)}" type="${e.highway}" shape="${shape}"${name}/>`;
  });

  // restricoes de conversao: no_* apaga a conexao; only_* apaga todas as outras saidas
  const byFromVia = (seg: string, via: string) => edges.find((e) => e.segmentId === seg && e.to === via);
  const byToVia = (seg: string, via: string) => edges.find((e) => e.segmentId === seg && e.from === via);
  const deletes: string[] = [];
  for (const r of net.restrictions) {
    const a = byFromVia(r.fromSegment, r.via);
    const b = byToVia(r.toSegment, r.via);
    if (!a || !b) continue;
    if (r.kind.startsWith('no_')) deletes.push(`  <delete from="${toSumo.get(a.id)}" to="${toSumo.get(b.id)}"/>`);
    else
      for (const o of edges.filter((e) => e.from === r.via && e.id !== b.id))
        deletes.push(`  <delete from="${toSumo.get(a.id)}" to="${toSumo.get(o.id)}"/>`);
  }

  writeFileSync(join(dir, 'net.nod.xml'), `<nodes>\n${nodes.join('\n')}\n</nodes>\n`);
  writeFileSync(join(dir, 'net.edg.xml'), `<edges>\n${edgeXml.join('\n')}\n</edges>\n`);
  writeFileSync(join(dir, 'net.con.xml'), `<connections>\n${deletes.join('\n')}\n</connections>\n`);

  await run(
    sumo().netconvert,
    [
      '--node-files', 'net.nod.xml',
      '--edge-files', 'net.edg.xml',
      '--connection-files', 'net.con.xml',
      '--output-file', 'net.net.xml.tmp',
      // retornos permitidos (regra geral no Brasil, salvo sinalizacao): mantem o SUMO igual ao nosso grafo,
      // que permite voltar pela via de mao dupla. Sem isso, trechos viram becos so no SUMO ("No route").
      '--junctions.join', 'false',
      '--tls.default-type', 'static',
      '--offset.disable-normalization', 'true',
      '--ignore-errors.connections', 'true',
      '--no-warnings', 'true',
    ],
    dir,
    10 * 60_000,
  );
  // rename atomico: so marca a rede como pronta quando o netconvert terminou
  renameSync(join(dir, 'net.net.xml.tmp'), netFile);
  return { dir, netFile, edges, toSumo, fromSumo };
}

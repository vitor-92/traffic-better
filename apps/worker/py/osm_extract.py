"""
Extrai as vias de carro de uma area a partir de um extrato .osm.pbf (Geofabrik) e grava JSON
no MESMO formato da resposta da Overpass (`out body geom`), para o resto do pipeline nao mudar.

Uso: python osm_extract.py <pbf> <saida.json> <s> <w> <n> <e> <fs> <fw> <fn> <fe> <full> <major>
  s/w/n/e     bbox da area inteira (vias principais)
  fs/fw/fn/fe bbox do miolo com detalhe completo (inclui ruas residenciais)
  full/major  listas de valores de highway separados por virgula

Fonte unica das listas: packages/core/src/osm/tags.ts (CAR_HIGHWAYS_FULL / CAR_HIGHWAYS_MAJOR).
"""
import json
import sys
import time

import osmium

CONTROL = {"traffic_signals", "stop", "give_way"}
# way com a primeira E a ultima ponta a mais de ~10 km da area nao pode toca-la (ways do OSM sao curtas)
MARGIN_DEG = 0.1


def main():
    pbf, out = sys.argv[1], sys.argv[2]
    s, w, n, e, fs, fw, fn, fe = map(float, sys.argv[3:11])
    full = set(sys.argv[11].split(","))
    major = set(sys.argv[12].split(","))
    t0 = time.time()

    def inside(lon, lat, b):
        return b[0] <= lat <= b[2] and b[1] <= lon <= b[3]

    all_b = (s, w, n, e)
    full_b = (fs, fw, fn, fe)
    near_b = (s - MARGIN_DEG, w - MARGIN_DEG, n + MARGIN_DEG, e + MARGIN_DEG)

    ways = []
    controls = []
    kept_ways = set()

    # Passo 1: nos e ways com chave highway. O indice de coordenadas (with_locations) roda em C++
    # sobre todos os nos antes do filtro, entao so objetos com highway chegam ao Python.
    fp = (
        osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.WAY)
        .with_locations("flex_mem")
        .with_filter(osmium.filter.KeyFilter("highway"))
    )
    for o in fp:
        h = o.tags.get("highway")
        if o.is_node():
            if h in CONTROL and o.location.valid() and inside(o.location.lon, o.location.lat, all_b):
                controls.append({"type": "node", "id": o.id, "lat": o.location.lat, "lon": o.location.lon, "tags": {"highway": h}})
            continue
        if h not in full and h not in major:
            continue
        if o.tags.get("area") == "yes":
            continue
        nodes = o.nodes
        if len(nodes) < 2:
            continue
        try:
            a, z = nodes[0].location, nodes[len(nodes) - 1].location
            if not (inside(a.lon, a.lat, near_b) or inside(z.lon, z.lat, near_b)):
                continue
            geom = [(nd.ref, nd.location.lon, nd.location.lat) for nd in nodes]
        except osmium.InvalidLocationError:
            continue  # way cortada na borda do extrato
        box = full_b if h not in major else all_b
        if not any(inside(lon, lat, box) for _, lon, lat in geom):
            continue
        kept_ways.add(o.id)
        ways.append({
            "type": "way",
            "id": o.id,
            "nodes": [ref for ref, _, _ in geom],
            "geometry": [{"lat": round(lat, 7), "lon": round(lon, 7)} for _, lon, lat in geom],
            "tags": {t.k: t.v for t in o.tags},
        })
    t1 = time.time()

    # Passo 2: restricoes de conversao que tocam as ways mantidas (le so relations, rapido)
    rels = []
    fp = osmium.FileProcessor(pbf, osmium.osm.RELATION).with_filter(osmium.filter.TagFilter(("type", "restriction")))
    for r in fp:
        members = [{"type": {"n": "node", "w": "way", "r": "relation"}[m.type], "ref": m.ref, "role": m.role} for m in r.members]
        if any(m["type"] == "way" and m["ref"] in kept_ways for m in members):
            rels.append({"type": "relation", "id": r.id, "members": members, "tags": {t.k: t.v for t in r.tags}})

    reader = osmium.io.Reader(pbf, osmium.osm.NOTHING)
    ts = reader.header().get("osmosis_replication_timestamp", "") or "pbf"
    reader.close()

    with open(out, "w", encoding="utf-8") as f:
        json.dump({"osm3s": {"timestamp_osm_base": ts}, "elements": ways + controls + rels}, f)
    print(json.dumps({"ways": len(ways), "controls": len(controls), "relations": len(rels), "pass1_s": round(t1 - t0, 1), "total_s": round(time.time() - t0, 1)}))


if __name__ == "__main__":
    main()

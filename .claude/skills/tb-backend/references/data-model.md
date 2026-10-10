# Modelo de dados

Campos minimos. Tipos de banco dependem de D1.

| Entidade | Campos |
|----------|--------|
| `User` | id, name, email, image, role (`user` / `moderator` / `admin`), createdAt, deletedAt |
| `Region` | id, name, city, state, country, polygon (geometria), center, radiusM, createdById, createdAt |
| `RoadNetwork` | id, regionId, areaHash, osmSnapshot, filterVersion, formatVersion, graphUrl, networkHash, stats (vertices, segments, km), flagsSummary, createdAt |
| `MapProposal` | id, regionId, baseNetworkHash, createdById, name, description, overrides (segmentId -> estado), overridesHash, parentProposalId, version, validation (erros/avisos), createdAt, updatedAt |
| `DemandScenario` | id, regionId, baseNetworkHash, version, name, zones, flows, source (`user` / `preset` / `generated` / `official`), createdById, createdAt |
| `DriverProfile` | id (slug), name, markdownPath, parameters, contentHash, enabled |
| `ScenarioSet` | id, regionId, name, demandScenarios [{ id, version }], profileDistribution, durationMinutes, warmupMinutes, seeds, active |
| `Simulation` | id, mapProposalId (null = original), demandScenarioId, demandVersion, profileDistribution, durationMinutes, warmupMinutes, seeds, mode, engineVersion, scenarioSetId (se oficial), jobId, status, createdById, createdAt, finishedAt |
| `SimulationResult` | id, simulationId, perSeed [metricas resumidas + resultHash], edgeMetricsUrl, durationMs, createdAt |
| `ScoreEntry` | id, simulationId, baselineSimulationId, scoreVersion, score, ciLow, ciHigh, breakdown, createdAt |
| `RankingEntry` | id, regionId, scenarioSetId, scoreVersion, engineVersion, mapProposalId, overridesHash, score, ciLow, ciHigh, status (`pending_review` / `public` / `hidden`), createdAt |
| `Job` | ver jobs.md |
| `OsmTileCache` | key (`osm:z/x/y:filterVersion`), payloadUrl ou payload, fetchedAt, expiresAt |

## Indices

- `RoadNetwork (areaHash, osmSnapshot, filterVersion)` unico.
- `MapProposal (regionId, createdById)`, `(overridesHash)`.
- `RankingEntry (regionId, scenarioSetId, scoreVersion, engineVersion, score desc)`.
- `Job (status, kind, createdAt)`, `(inputHash)`.
- `Region.polygon` espacial (GiST no PostGIS, `2dsphere` no Mongo).

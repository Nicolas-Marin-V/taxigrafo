/**
 * Pure weighted graph engine implementing seeded PRNG, Dijkstra (c1),
 * Yen's K-shortest simple paths (c2), and procedural traffic placement.
 */

/**
 * Deterministic Mulberry32 PRNG for reproducible procedural runs.
 */
export function createSeededRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getEdgeWeight(edge, trafficDelays = {}, ignoreTraffic = false) {
  if (ignoreTraffic) return edge.weight;
  const extra = trafficDelays[edge.id]?.delayMinutes ?? 0;
  return edge.weight + extra;
}

export function buildAdjacency(graph, options = {}) {
  const {
    trafficDelays = {},
    ignoreTraffic = false,
    blockedNodes = new Set(),
    blockedEdgeIds = new Set()
  } = options;

  const adj = new Map();
  for (const node of graph.nodes) {
    if (!blockedNodes.has(node.id)) {
      adj.set(node.id, []);
    }
  }

  for (const edge of graph.edges) {
    if (blockedEdgeIds.has(edge.id)) continue;
    if (blockedNodes.has(edge.from) || blockedNodes.has(edge.to)) continue;

    const cost = getEdgeWeight(edge, trafficDelays, ignoreTraffic);
    adj.get(edge.from)?.push({ to: edge.to, edge, cost });
    if (!edge.directed) {
      adj.get(edge.to)?.push({ to: edge.from, edge, cost });
    }
  }

  return adj;
}

export function dijkstra(graph, startId, endId, options = {}) {
  const adj = buildAdjacency(graph, options);
  if (!adj.has(startId) || !adj.has(endId)) return null;

  const dist = new Map();
  const prev = new Map();
  const visited = new Set();

  for (const nodeId of adj.keys()) {
    dist.set(nodeId, Infinity);
  }
  dist.set(startId, 0);

  const queue = [{ id: startId, cost: 0 }];

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const { id: u, cost: d } = queue.shift();
    if (visited.has(u)) continue;
    visited.add(u);

    if (u === endId) break;
    if (d > dist.get(u)) continue;

    for (const neighbor of adj.get(u) || []) {
      if (visited.has(neighbor.to)) continue;
      const alt = d + neighbor.cost;
      if (alt < dist.get(neighbor.to)) {
        dist.set(neighbor.to, alt);
        prev.set(neighbor.to, { node: u, edgeId: neighbor.edge.id });
        queue.push({ id: neighbor.to, cost: alt });
      }
    }
  }

  const totalCost = dist.get(endId);
  if (totalCost === undefined || totalCost === Infinity) return null;

  const path = [];
  const edgeIds = [];
  let cursor = endId;
  while (cursor !== undefined) {
    path.unshift(cursor);
    const step = prev.get(cursor);
    if (!step) break;
    edgeIds.unshift(step.edgeId);
    cursor = step.node;
  }

  return { cost: totalCost, path, edgeIds };
}

export function yenKShortestPaths(graph, startId, endId, k = 2, options = {}) {
  const first = dijkstra(graph, startId, endId, options);
  if (!first) return [];

  const shortestPaths = [first];
  const candidates = [];
  const seenKeys = new Set([first.path.join('>')]);

  for (let idx = 1; idx < k; idx++) {
    const prevPath = shortestPaths[idx - 1];

    for (let spurIdx = 0; spurIdx < prevPath.path.length - 1; spurIdx++) {
      const spurNode = prevPath.path[spurIdx];
      const rootPath = prevPath.path.slice(0, spurIdx + 1);
      const rootEdges = prevPath.edgeIds.slice(0, spurIdx);

      const blockedEdgeIds = new Set(options.blockedEdgeIds || []);
      for (const p of shortestPaths) {
        if (
          p.path.length > spurIdx &&
          arraysEqual(p.path.slice(0, spurIdx + 1), rootPath)
        ) {
          blockedEdgeIds.add(p.edgeIds[spurIdx]);
        }
      }

      const blockedNodes = new Set(options.blockedNodes || []);
      for (let r = 0; r < rootPath.length - 1; r++) {
        blockedNodes.add(rootPath[r]);
      }

      const spurResult = dijkstra(graph, spurNode, endId, {
        ...options,
        blockedNodes,
        blockedEdgeIds
      });

      if (!spurResult) continue;

      const fullPath = rootPath.slice(0, -1).concat(spurResult.path);
      const fullEdges = rootEdges.concat(spurResult.edgeIds);
      const key = fullPath.join('>');
      if (seenKeys.has(key)) continue;

      const rootCost = computeEdgeListCost(graph, rootEdges, options);
      candidates.push({
        cost: rootCost + spurResult.cost,
        path: fullPath,
        edgeIds: fullEdges
      });
      seenKeys.add(key);
    }

    if (candidates.length === 0) break;
    candidates.sort((a, b) => a.cost - b.cost);
    shortestPaths.push(candidates.shift());
  }

  return shortestPaths;
}

/**
 * Computes c1 (optimal), c2 (second-best simple path), and optimal path P*
 * on the graph INCLUDING active traffic weights.
 */
export function analyzeLevelGraph(graph, options = {}) {
  const paths = yenKShortestPaths(graph, graph.startNode, graph.endNode, 2, options);
  const optimal = paths[0] ?? { cost: 0, path: [], edgeIds: [] };
  const secondBest = paths[1] ?? optimal;

  return {
    c1: optimal.cost,
    c2: secondBest.cost,
    optimalPath: optimal.path,
    optimalEdgeIds: new Set(optimal.edgeIds)
  };
}

/**
 * Procedurally spawns traffic jams BEFORE running final Dijkstra, weighted by
 * `zoneDensity` while ensuring a clean traffic-free path from start to end always remains.
 */
export function generateProceduralTraffic(graph, zoneDensity, maxJams, forcedCount, rng) {
  const trafficMap = {};
  const candidates = graph.edges.filter((e) => e.trafficCandidate !== false);
  const shuffled = [...candidates].sort(() => rng() - 0.5);

  let targetCount = 0;
  if (forcedCount !== undefined) {
    targetCount = forcedCount;
  } else {
    for (let i = 0; i < maxJams; i++) {
      if (rng() < zoneDensity) targetCount += 1;
    }
  }

  for (const edge of shuffled) {
    if (Object.keys(trafficMap).length >= targetCount) break;

    const testBlocked = new Set(Object.keys(trafficMap));
    testBlocked.add(edge.id);

    // Guarantee at least one clear route without any traffic still reaches endNode
    const clearCheck = dijkstra(graph, graph.startNode, graph.endNode, {
      blockedEdgeIds: testBlocked,
      ignoreTraffic: true
    });
    if (!clearCheck) continue;

    trafficMap[edge.id] = {
      delayMinutes: edge.defaultTrafficDelay ?? 5,
      reason: edge.defaultTrafficReason ?? 'Congestión vehicular (+5 min)',
      streetName: edge.streetName
    };
  }

  return trafficMap;
}

export function getAdjacentStreets(graph, nodeId, trafficDelays = {}) {
  const adj = buildAdjacency(graph, { trafficDelays });
  return adj.get(nodeId) || [];
}

export function findEdgeBetween(graph, fromId, toId) {
  return (
    graph.edges.find(
      (e) =>
        (e.from === fromId && e.to === toId) ||
        (!e.directed && e.from === toId && e.to === fromId)
    ) || null
  );
}

function computeEdgeListCost(graph, edgeIds, options = {}) {
  const edgeMap = new Map(graph.edges.map((e) => [e.id, e]));
  return edgeIds.reduce((sum, id) => {
    const edge = edgeMap.get(id);
    if (!edge) return sum;
    return sum + getEdgeWeight(edge, options.trafficDelays, options.ignoreTraffic);
  }, 0);
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}


//En el Tutorial (Nivel 0):
//delta = Math.floor(this.rng() * 2) → suma 0 o +1 minuto.
//En los Niveles 1 a 4:
//delta = Math.floor(this.rng() * 4) - 1 → suma -1, 0, +1 o +2 minutos.
//Límite de seguridad:
//El peso final se acota con Math.max(2, Math.min(11, e.weight + delta)) para que ninguna calle baje de 2 min ni pase de 11 min.

/**
 * Builds and renders a single-zone tactical route-tracing SVG map (`800x400`)
 * with tutorial Dijkstra path highlights and traffic overlays.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

export function buildMapViewModel({
  stageGraph,
  zoneInfo,
  tailNodeId,
  plannedNodes = [],
  plannedEdges = [],
  knownTraffic = {},
  adjacentNodeIds = [],
  showTutorialHints = false,
  optimalEdgeIds = new Set()
}) {
  if (!stageGraph) return { zoneName: '', edges: [], nodes: [] };

  const nodeMap = new Map(stageGraph.nodes.map((n) => [n.id, n]));
  const plannedEdgeSet = new Set(plannedEdges);
  const plannedNodeSet = new Set(plannedNodes);
  const adjacentSet = new Set(adjacentNodeIds);

  const degreeMap = new Map();
  for (const edge of stageGraph.edges) {
    degreeMap.set(edge.from, (degreeMap.get(edge.from) || 0) + 1);
    degreeMap.set(edge.to, (degreeMap.get(edge.to) || 0) + 1);
  }

  const edges = stageGraph.edges.map((edge) => {
    const from = nodeMap.get(edge.from);
    const to = nodeMap.get(edge.to);
    const traffic = knownTraffic[edge.id] || null;
    const effectiveCost = edge.weight + (traffic?.delayMinutes ?? 0);
    const midX = Math.round((from.x + to.x) / 2);
    const midY = Math.round((from.y + to.y) / 2);

    let targetFromTail = null;
    if (edge.from === tailNodeId && adjacentSet.has(edge.to)) {
      targetFromTail = edge.to;
    } else if (!edge.directed && edge.to === tailNodeId && adjacentSet.has(edge.from)) {
      targetFromTail = edge.from;
    }

    return {
      id: edge.id,
      streetName: edge.streetName,
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      midX,
      midY,
      effectiveCost,
      hasTraffic: Boolean(traffic),
      isPlanned: plannedEdgeSet.has(edge.id),
      isTutorialGuide: showTutorialHints && optimalEdgeIds.has(edge.id),
      targetFromTail
    };
  });

  const nodes = stageGraph.nodes.map((node) => {
    const isStart = node.id === stageGraph.startNode;
    const isEnd = node.id === stageGraph.endNode;
    const isDeadEnd = !isStart && !isEnd && (degreeMap.get(node.id) || 0) <= 1;

    return {
      ...node,
      isTail: node.id === tailNodeId,
      isInPlan: plannedNodeSet.has(node.id),
      isStart,
      isEnd,
      isDeadEnd,
      isAdjacent: adjacentSet.has(node.id)
    };
  });

  return {
    zoneId: zoneInfo?.id || '',
    zoneName: zoneInfo?.name || '',
    edges,
    nodes
  };
}

export function renderMapSvg(svgEl, viewModel, onSelectNode) {
  if (!svgEl) return;
  svgEl.replaceChildren();

  svgEl.appendChild(
    createSvg('rect', {
      x: 0,
      y: 0,
      width: 800,
      height: 400,
      fill: viewModel.zoneId ? `var(--zone-${viewModel.zoneId})` : 'var(--bg-stage)'
    })
  );

  for (let x = 80; x < 800; x += 80) {
    svgEl.appendChild(
      createSvg('line', {
        x1: x,
        y1: 0,
        x2: x,
        y2: 400,
        stroke: 'var(--border-subtle)',
        'stroke-width': 0.5,
        opacity: 0.25
      })
    );
  }
  for (let y = 80; y < 400; y += 80) {
    svgEl.appendChild(
      createSvg('line', {
        x1: 0,
        y1: y,
        x2: 800,
        y2: y,
        stroke: 'var(--border-subtle)',
        'stroke-width': 0.5,
        opacity: 0.25
      })
    );
  }

  for (const edge of viewModel.edges) {
    const g = createSvg('g', {
      style: edge.targetFromTail ? 'cursor: pointer' : ''
    });

    if (edge.targetFromTail && onSelectNode) {
      g.addEventListener('click', () => onSelectNode(edge.targetFromTail));
    }

    const stroke = edge.isPlanned
      ? 'var(--accent-emerald)'
      : edge.hasTraffic
      ? 'var(--accent-crimson)'
      : edge.isTutorialGuide
      ? '#ffd875'
      : edge.targetFromTail
      ? 'var(--accent-amber)'
      : 'var(--text-secondary)';

    const lineAttrs = {
      x1: edge.x1,
      y1: edge.y1,
      x2: edge.x2,
      y2: edge.y2,
      stroke,
      'stroke-width': edge.isPlanned || edge.isTutorialGuide || edge.targetFromTail ? 5.5 : 3.5,
      'stroke-linecap': 'round',
      opacity:
        edge.isPlanned || edge.isTutorialGuide || edge.targetFromTail || edge.hasTraffic
          ? 1
          : 0.52
    };
    if (edge.hasTraffic && !edge.isPlanned) {
      lineAttrs['stroke-dasharray'] = '9 5';
    } else if (edge.isTutorialGuide && !edge.isPlanned) {
      lineAttrs['stroke-dasharray'] = '6 4';
    }
    g.appendChild(createSvg('line', lineAttrs));

    if (edge.targetFromTail) {
      g.appendChild(
        createSvg('line', {
          x1: edge.x1,
          y1: edge.y1,
          x2: edge.x2,
          y2: edge.y2,
          stroke: 'transparent',
          'stroke-width': 24
        })
      );
    }

    const pillW = edge.hasTraffic ? 58 : 44;
    g.appendChild(
      createSvg('rect', {
        x: edge.midX - pillW / 2,
        y: edge.midY - 12,
        width: pillW,
        height: 24,
        rx: 8,
        fill: edge.hasTraffic ? 'var(--accent-crimson)' : 'var(--bg-elevated)',
        stroke: edge.hasTraffic
          ? 'var(--text-primary)'
          : edge.isPlanned
          ? 'var(--accent-emerald)'
          : edge.isTutorialGuide
          ? '#ffd875'
          : 'var(--border-subtle)',
        'stroke-width': edge.isTutorialGuide ? 2 : 1.5
      })
    );

    const pillText = createSvg('text', {
      x: edge.midX,
      y: edge.midY + 4,
      'text-anchor': 'middle',
      fill: edge.hasTraffic ? '#000000' : 'var(--text-primary)',
      'font-size': 12,
      'font-weight': 800
    });
    pillText.textContent = edge.hasTraffic
      ? `! ${edge.effectiveCost}m`
      : `${edge.effectiveCost}m`;
    g.appendChild(pillText);

    svgEl.appendChild(g);
  }

  for (const node of viewModel.nodes) {
    const g = createSvg('g', {
      style: node.isAdjacent ? 'cursor: pointer' : ''
    });

    if (node.isAdjacent && onSelectNode) {
      g.addEventListener('click', () => onSelectNode(node.id));
    }

    if (node.isTail || node.isAdjacent) {
      g.appendChild(
        createSvg('circle', {
          cx: node.x,
          cy: node.y,
          r: node.isTail ? 24 : 21,
          fill: 'none',
          stroke: 'var(--accent-amber)',
          'stroke-width': 2,
          'stroke-dasharray': node.isAdjacent ? '4 3' : 'none',
          opacity: 0.9
        })
      );
    }

    const fill = node.isTail
      ? 'var(--accent-amber)'
      : node.isEnd
      ? 'var(--accent-emerald)'
      : node.isInPlan
      ? 'var(--accent-emerald)'
      : node.isDeadEnd
      ? 'var(--bg-app)'
      : node.isAdjacent
      ? 'var(--bg-elevated)'
      : 'var(--bg-surface)';

    const stroke = node.isAdjacent
      ? 'var(--accent-amber)'
      : node.isDeadEnd
      ? 'var(--accent-crimson)'
      : node.isInPlan
      ? 'var(--accent-emerald)'
      : 'var(--text-primary)';

    g.appendChild(
      createSvg('circle', {
        cx: node.x,
        cy: node.y,
        r: node.isTail ? 17 : node.isAdjacent ? 16 : 13,
        fill,
        stroke,
        'stroke-width': node.isTail || node.isAdjacent ? 3 : 2
      })
    );

    const badge = createSvg('text', {
      x: node.x,
      y: node.y + 4,
      'text-anchor': 'middle',
      fill:
        node.isTail || node.isEnd || node.isInPlan
          ? '#000000'
          : node.isDeadEnd
          ? 'var(--accent-crimson)'
          : 'var(--text-primary)',
      'font-size': 10.5,
      'font-weight': 900
    });
    badge.textContent = node.isTail
      ? 'AQUÍ'
      : node.isEnd
      ? 'FIN'
      : node.isDeadEnd
      ? 'X'
      : node.id.toUpperCase();
    g.appendChild(badge);

    const nameText = createSvg('text', {
      x: node.x,
      y: node.y + 32,
      'text-anchor': 'middle',
      fill: node.isDeadEnd ? 'var(--text-secondary)' : 'var(--text-primary)',
      'font-size': 11.5,
      'font-weight': 700
    });
    nameText.textContent = node.label;
    g.appendChild(nameText);

    svgEl.appendChild(g);
  }
}

function createSvg(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

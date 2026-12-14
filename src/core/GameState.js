/**
 * Full-campaign orchestrator for TaxiGrafo: Nochebuena:
 * - Procedural weights -> procedural zone-density traffic -> Dijkstra (c1) & Yen (c2)
 * - Dynamic Radio broadcast dialogue revealing active hidden traffic
 * - 20-second map planning timeout handling & debug helpers
 * - Cross-level dialogue flags, Flat Tire event, and 3 Endings
 */

import {
  analyzeLevelGraph,
  createSeededRng,
  dijkstra,
  findEdgeBetween,
  generateProceduralTraffic,
  getAdjacentStreets,
  getEdgeWeight
} from './GraphEngine.js';
import { MeterEngine } from './MeterEngine.js';
import { DialogueEngine } from './DialogueEngine.js';

export class GameState {
  constructor(
    { config, zones, radio, levels, events },
    soundFX = null,
    seed = Date.now()
  ) {
    this.config = config;
    this.zones = zones;
    this.radio = radio;
    this.levels = levels.levels;
    this.events = events;
    this.soundFX = soundFX;

    this.seed = seed;
    this.rng = createSeededRng(seed);

    this.meter = new MeterEngine(config.game);
    this.dialogue = new DialogueEngine();

    // title | vn_stage_intro | map_planning | vn_stage_after | trip_summary | tire_event | ending
    this.phase = 'title';
    this.currentLevelIndex = 0;
    this.currentLevel = null;
    this.stageIndex = 0;
    this.currentStage = null;
    this.stageGraph = null;
    this.stageAnalysis = null;

    this.totalLevelC1 = 0;
    this.totalLevelC2 = 0;

    this.plannedNodes = [];
    this.plannedEdges = [];

    this.knownTraffic = {};
    this.hiddenTraffic = {};
    this.radioModal = null;
    this.lastMapAlert = null;
    this.tripSummary = null;

    this.tireRepaired = true;
    this.tireEventStep = 0;
    this.activeEnding = null;
  }

  startNewGame(customSeed = Date.now()) {
    this.seed = customSeed;
    this.rng = createSeededRng(customSeed);
    this.meter = new MeterEngine(this.config.game);
    this.dialogue.resetFlags();
    this.currentLevelIndex = 0;
    this.tireRepaired = true;
    this.tireEventStep = 0;
    this.activeEnding = null;
    this.loadLevel(0);
  }

  loadLevel(index) {
    const level = this.levels[index];
    if (!level) {
      this.resolveFinalEnding();
      return;
    }

    this.currentLevelIndex = index;
    this.currentLevel = level;
    this.totalLevelC1 = 0;
    this.totalLevelC2 = 0;
    this.tripSummary = null;

    this.meter.resetTrip(level.passenger);

    if (level.id === 'level_3_enfadada') {
      if (this.dialogue.hasFlag('rodrigo_a_tiempo')) {
        this.meter.adjustPatience(10);
      } else if (this.dialogue.hasFlag('rodrigo_tarde')) {
        this.meter.adjustPatience(-15);
      }
    }

    this.loadStage(0);
  }

  /**
   * Procedural pipeline order:
   * 1) Build map with randomized edge weights
   * 2) Spawn traffic according to zone trafficDensity
   * 3) Run Dijkstra & Yen on the live graph to compute c1, c2, and P*
   */
  loadStage(stageIdx) {
    const stage = this.currentLevel?.stages?.[stageIdx];
    if (!stage) return;

    this.stageIndex = stageIdx;
    this.currentStage = stage;
    this.knownTraffic = {};
    this.radioModal = null;
    this.lastMapAlert = null;

    // 1) Randomize map edge weights procedurally (keep Level 0 weights mild)
    this.stageGraph = this.buildProceduralStageGraph(stage, Boolean(this.currentLevel.isTutorial));

    // 2) Spawn traffic jams by zone population density
    const zoneDef = this.zones[stage.zoneId];
    this.hiddenTraffic = generateProceduralTraffic(
      this.stageGraph,
      zoneDef.trafficDensity ?? 0.4,
      zoneDef.maxTrafficJams ?? 1,
      stage.forceTrafficCount,
      this.rng
    );

    // 3) Run Dijkstra & Yen AFTER traffic is placed
    this.stageAnalysis = analyzeLevelGraph(this.stageGraph, {
      trafficDelays: this.hiddenTraffic
    });

    this.totalLevelC1 += this.stageAnalysis.c1;
    this.totalLevelC2 += this.stageAnalysis.c2;

    this.plannedNodes = [stage.startNode];
    this.plannedEdges = [];

    this.dialogue.startLevelIntro({
      intro: stage.intro || [],
      attitudes: stage.attitudes || []
    });
    this.phase = 'vn_stage_intro';
  }

  buildProceduralStageGraph(stage, isTutorial) {
    const zoneDef = this.zones[stage.zoneId];
    const baseGraph = zoneDef.graph;

    return {
      startNode: stage.startNode,
      endNode: stage.endNode,
      nodes: baseGraph.nodes.map((n) => ({ ...n })),
      edges: baseGraph.edges.map((e) => {
        const delta = isTutorial
          ? Math.floor(this.rng() * 2) // 0 or +1 for gentle tutorial variation
          : Math.floor(this.rng() * 4) - 1; // -1..+2 procedural variation per run
        return {
          ...e,
          weight: Math.max(2, Math.min(11, e.weight + delta))
        };
      })
    };
  }

  advanceDialogue() {
    if (this.phase === 'vn_stage_intro') {
      this.soundFX?.playDialogueBlip();
      const step = this.dialogue.advance();
      if (step === 'done') {
        this.phase = 'map_planning';
      }
      return;
    }

    if (this.phase === 'vn_stage_after') {
      this.soundFX?.playDialogueBlip();
      if (this.stageIndex + 1 < this.currentLevel.stages.length) {
        this.loadStage(this.stageIndex + 1);
      } else {
        this.completeTrip();
      }
      return;
    }

    if (this.phase === 'tire_event') {
      this.soundFX?.playDialogueBlip();
      const lines = this.events.tireEvent.lines;
      if (this.tireEventStep + 1 < lines.length) {
        this.tireEventStep += 1;
        this.dialogue.pushImmediateLine(lines[this.tireEventStep]);
      }
    }
  }

  selectAttitude(attitudeId) {
    if (this.phase !== 'vn_stage_intro') return;
    const selected = this.dialogue.chooseAttitude(attitudeId);
    if (!selected) return;

    this.soundFX?.playDialogueBlip(540);
    if (selected.patienceDelta) {
      this.meter.adjustPatience(selected.patienceDelta);
    }
    if (selected.unlocksCycles) {
      this.meter.setAbuseActive(true);
    }
    if (selected.tipBonusIfOptimal) {
      this.meter.addDialogueTipBonus(selected.tipBonusIfOptimal);
    }
  }

  isLoopModeActive() {
    return Boolean(this.meter.abuseActive);
  }

  isClockLimitReached() {
    const est = this.getPlannedEstimatedMinutes();
    return this.meter.clockMinutes + est >= this.meter.shiftEndMinutes - 2;
  }

  addNodeToPlan(targetNodeId) {
    if (this.phase !== 'map_planning' || !this.stageGraph) return false;
    if (this.isPlanComplete()) return false;

    const maxEdges = this.config.game.maxLoopEdgesPerStage ?? 7;
    if (this.plannedEdges.length >= maxEdges && targetNodeId !== this.currentStage.endNode) {
      return false;
    }

    const tailNode = this.getPlanTailNodeId();
    const edge = findEdgeBetween(this.stageGraph, tailNode, targetNodeId);
    if (!edge) return false;

    const allowCycles = this.isLoopModeActive();
    if (!allowCycles && this.plannedNodes.includes(targetNodeId)) {
      return false;
    }

    this.plannedNodes.push(targetNodeId);
    this.plannedEdges.push(edge.id);
    this.soundFX?.playMeterClick();
    return true;
  }

  undoLastPlannedStep() {
    if (this.phase !== 'map_planning' || this.plannedNodes.length <= 1) return false;
    this.plannedNodes.pop();
    this.plannedEdges.pop();
    this.soundFX?.playDialogueBlip(360);
    return true;
  }

  clearPlan() {
    if (this.phase !== 'map_planning' || !this.currentStage) return;
    this.plannedNodes = [this.currentStage.startNode];
    this.plannedEdges = [];
  }

  /**
   * Debug helper: fills the route with the exact Dijkstra optimal path P*.
   */
  fillOptimalPlan() {
    if (this.phase !== 'map_planning' || !this.stageAnalysis) return false;
    const path = this.stageAnalysis.optimalPath;
    if (!path || path.length < 2) return false;

    this.plannedNodes = [...path];
    this.plannedEdges = [];
    for (let i = 0; i < path.length - 1; i++) {
      const edge = findEdgeBetween(this.stageGraph, path[i], path[i + 1]);
      if (edge) this.plannedEdges.push(edge.id);
    }
    this.soundFX?.playMeterClick();
    return true;
  }

  getPlanTailNodeId() {
    return this.plannedNodes[this.plannedNodes.length - 1];
  }

  isPlanComplete() {
    if (!this.currentStage) return false;
    return this.getPlanTailNodeId() === this.currentStage.endNode;
  }

  getPlannedEstimatedMinutes() {
    if (!this.stageGraph) return 0;
    const edgeMap = new Map(this.stageGraph.edges.map((e) => [e.id, e]));
    return this.plannedEdges.reduce((sum, id) => {
      const edge = edgeMap.get(id);
      if (!edge) return sum;
      return sum + getEdgeWeight(edge, this.knownTraffic);
    }, 0);
  }

  /**
   * Tunes the taxi radio: consumes clock minutes and opens a Radio Host
   * dialogue modal revealing active hidden traffic jams on the current map.
   */
  tuneRadio() {
    if (this.phase !== 'map_planning' || !this.currentLevel || !this.currentStage) return null;

    this.soundFX?.playRadioStatic();
    this.meter.spendClockMinutes(this.config.game.radioTimeCostMin ?? 3);

    const hiddenKeys = Object.keys(this.hiddenTraffic);
    const zoneName = this.getCurrentZone().name;
    const hostAsset = this.config.placeholders.radioHostAsset;

    if (hiddenKeys.length > 0) {
      // Reveal up to 2 traffic jams in the current zone so Radio feels genuinely impactful
      const toReveal = hiddenKeys.slice(0, 2);
      const primary = this.hiddenTraffic[toReveal[0]];

      for (const edgeId of toReveal) {
        const jam = this.hiddenTraffic[edgeId];
        this.knownTraffic[edgeId] = {
          delayMinutes: jam.delayMinutes,
          reason: jam.reason,
          source: 'radio'
        };
        delete this.hiddenTraffic[edgeId];
      }

      const tplPool = this.radio.trafficTemplates;
      const tpl = tplPool[Math.floor(this.rng() * tplPool.length)];
      const extraText =
        toReveal.length > 1
          ? ` También reportan demoras en ${this.knownTraffic[toReveal[1]] ? this.findStreetName(toReveal[1]) : ''}.`
          : '';

      const text =
        tpl
          .replace('{zone}', zoneName)
          .replace('{street}', primary.streetName)
          .replace('{reason}', primary.reason) + extraText;

      this.lastMapAlert = `${this.config.ui.map.radioAlertPrefix} ${primary.streetName} — ${primary.reason}`;
      this.soundFX?.playAlert();

      this.radioModal = {
        stationName: this.radio.stationName,
        hostName: this.radio.hostName,
        avatarPath: hostAsset.path,
        recommendedSize: hostAsset.recommendedSize,
        text
      };
      return this.radioModal;
    }

    // No hidden traffic left in this zone -> show clear line or funny ad
    const useClear = this.rng() < 0.5;
    const filler =
      this.radio.fillerBulletins[
        Math.floor(this.rng() * this.radio.fillerBulletins.length)
      ];

    this.radioModal = {
      stationName: this.radio.stationName,
      hostName: this.radio.hostName,
      avatarPath: hostAsset.path,
      recommendedSize: hostAsset.recommendedSize,
      text: useClear ? this.radio.clearZoneLine : filler.text
    };
    return this.radioModal;
  }

  closeRadioModal() {
    this.radioModal = null;
  }

  findStreetName(edgeId) {
    return this.stageGraph?.edges.find((e) => e.id === edgeId)?.streetName || edgeId;
  }

  /**
   * Called when the 20-second planning timer expires before player launches.
   * Auto-finishes the route with a rush penalty and moves to vn_stage_after.
   */
  forceTimeoutCompletion() {
    if (this.phase !== 'map_planning' || !this.stageGraph) return false;
    this.radioModal = null;

    if (!this.isPlanComplete()) {
      const tail = this.getPlanTailNodeId();
      const rest = dijkstra(this.stageGraph, tail, this.currentStage.endNode, {
        trafficDelays: { ...this.hiddenTraffic, ...this.knownTraffic }
      });
      if (rest && rest.path.length > 1) {
        for (let i = 1; i < rest.path.length; i++) {
          this.plannedNodes.push(rest.path[i]);
          this.plannedEdges.push(rest.edgeIds[i - 1]);
        }
      }
    }

    const penalty = this.config.game.timeoutPenaltyMinutes ?? 5;
    return this.confirmPlanAndDrive(penalty, true);
  }

  confirmPlanAndDrive(extraPenaltyMinutes = 0, wasTimeout = false) {
    if (this.phase !== 'map_planning' || !this.isPlanComplete()) return false;

    const activeTraffic = { ...this.hiddenTraffic, ...this.knownTraffic };
    const edgeMap = new Map(this.stageGraph.edges.map((e) => [e.id, e]));

    let stageMinutes = extraPenaltyMinutes;
    let hitTrafficReason = null;

    for (const edgeId of this.plannedEdges) {
      const edge = edgeMap.get(edgeId);
      if (!edge) continue;
      stageMinutes += getEdgeWeight(edge, activeTraffic);
      if (this.hiddenTraffic[edgeId]) {
        hitTrafficReason = `${edge.streetName}: ${this.hiddenTraffic[edgeId].reason}`;
      }
    }

    this.meter.recordTravel(stageMinutes, this.stageAnalysis.c1);

    const isOptimalStage = stageMinutes <= this.stageAnalysis.c1;
    if (wasTimeout) {
      this.soundFX?.playAlert();
      this.dialogue.pushImmediateLine({
        speaker: 'passenger',
        mood: 'grumpy',
        text: this.config.ui.map.timeoutAlert
      });
    } else if (hitTrafficReason) {
      this.soundFX?.playAlert();
      this.dialogue.pushImmediateLine({
        speaker: 'passenger',
        mood: 'worried',
        text: `${this.config.ui.map.trafficNewAlert} (${hitTrafficReason})`
      });
    } else {
      this.soundFX?.playMeterClick();
      const reaction = isOptimalStage
        ? this.currentStage.afterDialogue?.optimal
        : this.currentStage.afterDialogue?.suboptimal;
      if (reaction) {
        this.dialogue.pushImmediateLine(reaction);
      }
    }

    this.phase = 'vn_stage_after';
    return true;
  }

  completeTrip() {
    const summary = this.meter.settleTrip(this.totalLevelC1, this.totalLevelC2);
    this.tripSummary = summary;

    if (this.currentLevel.id === 'level_2_prisa') {
      if (summary.rating === 'optimal') {
        this.dialogue.setFlag('rodrigo_a_tiempo', 'Rodrigo llegó a tiempo.');
      } else {
        this.dialogue.setFlag('rodrigo_tarde', 'Rodrigo llegó tarde.');
      }
    }

    this.soundFX?.playArrival();
    this.phase = 'trip_summary';
  }

  proceedAfterSummary() {
    if (this.phase !== 'trip_summary') return;

    if (this.currentLevel?.id === this.events.tireEvent.afterLevelId) {
      this.startTireEvent();
      return;
    }

    if (this.meter.isOutOfTime() || this.currentLevelIndex + 1 >= this.levels.length) {
      this.resolveFinalEnding();
      return;
    }

    this.loadLevel(this.currentLevelIndex + 1);
  }

  startTireEvent() {
    this.soundFX?.playTirePop();
    this.tireEventStep = 0;
    this.dialogue.pushImmediateLine(this.events.tireEvent.lines[0]);
    this.phase = 'tire_event';
  }

  isTireEventAwaitingChoice() {
    return (
      this.phase === 'tire_event' &&
      this.tireEventStep >= this.events.tireEvent.lines.length - 1
    );
  }

  resolveTireChoice(action) {
    if (this.phase !== 'tire_event') return;

    if (action === 'repair') {
      const cost = this.config.game.tireRepairCost ?? 26;
      const mins = this.config.game.tireRepairTimeMin ?? 26;
      this.meter.spendMoney(cost);
      this.meter.spendClockMinutes(mins);
      this.tireRepaired = true;
      this.soundFX?.playMeterClick();
      this.loadLevel(this.currentLevelIndex + 1);
      return;
    }

    this.tireRepaired = false;
    this.soundFX?.playAlert();
    this.resolveFinalEnding();
  }

  resolveFinalEnding() {
    if (!this.tireRepaired) {
      this.activeEnding = this.events.endings.bad;
    } else if (this.meter.wallet >= this.config.game.targetMoney) {
      this.activeEnding = this.events.endings.happy;
    } else {
      this.activeEnding = this.events.endings.neutral;
    }
    this.phase = 'ending';
  }

  getCurrentZone() {
    if (this.phase === 'tire_event') {
      return this.zones[this.events.tireEvent.zoneId] || this.zones.suburbs;
    }
    const zoneId = this.currentStage?.zoneId || 'industrial';
    return this.zones[zoneId] || this.zones.industrial;
  }

  getAvailableStreets() {
    if (!this.stageGraph || this.phase !== 'map_planning' || this.isPlanComplete()) {
      return [];
    }

    const tailId = this.getPlanTailNodeId();
    const allowCycles = this.isLoopModeActive();
    const maxEdges = this.config.game.maxLoopEdgesPerStage ?? 7;
    const neighbors = getAdjacentStreets(this.stageGraph, tailId, this.knownTraffic);
    const nodeLabels = new Map(this.stageGraph.nodes.map((n) => [n.id, n]));

    return neighbors
      .filter((n) => {
        if (!allowCycles && this.plannedNodes.includes(n.to)) return false;
        if (this.plannedEdges.length >= maxEdges && n.to !== this.currentStage.endNode) return false;
        return true;
      })
      .map((n) => {
        const targetNode = nodeLabels.get(n.to);
        const traffic = this.knownTraffic[n.edge.id] || null;
        return {
          edgeId: n.edge.id,
          streetName: n.edge.streetName,
          toNodeId: n.to,
          toLabel: targetNode?.label ?? n.to,
          travelMinutes: n.cost,
          baseMinutes: n.edge.weight,
          traffic
        };
      });
  }
}

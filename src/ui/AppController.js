/**
 * Alpine.js UI controller bridging decoupled JSON data, GameState,
 * Web Audio SoundFX, black-fade screen transitions, 20-second map timer,
 * Radio host dialogue modal, and toggleable Debug helpers.
 */

import Alpine from 'https://cdn.jsdelivr.net/npm/alpinejs@3.14.8/dist/module.esm.js';
import { loadGameData } from '../services/dataLoader.js';
import { SoundFX } from '../services/soundFX.js';
import { GameState } from '../core/GameState.js';
import { buildMapViewModel, renderMapSvg } from './MapRenderer.js';

/**
 * Debug controls switch: set `visible: false` (or disable individual flags)
 * to hide all debug buttons before publishing.
 */
export const DEBUG_TOOLS = {
  visible: true,
  autoOptimal: true,
  freezeTimer: true,
  toggleMinutesCounter: true
};

export async function initApp() {
  const rootEl = document.getElementById('app-root');

  let data;
  try {
    data = await loadGameData();
  } catch (err) {
    if (rootEl) {
      rootEl.innerHTML = `<div class="p-6 max-w-xl mx-auto text-center text-red-300">
        <p class="font-bold text-lg mb-2">Error cargando datos JSON</p>
        <p class="text-sm opacity-90">${err.message}. Si abriste el archivo con file://, usa un servidor local estático (ej. python -m http.server o Live Server).</p>
      </div>`;
    }
    return;
  }

  const soundFX = new SoundFX();
  const game = new GameState(data, soundFX);

  Alpine.data('taxiGrafoApp', () => ({
    ui: data.config.ui,
    gameCfg: data.config.game,
    placeholders: data.config.placeholders,
    a11yCfg: data.config.accessibility,
    tireEventCfg: data.events.tireEvent,
    debugTools: DEBUG_TOOLS,

    fontScaleRem: data.config.accessibility.defaultRem,
    highContrast: false,
    soundEnabled: true,
    isFading: false,
    versionTick: 0,

    // 20-second map planning timer & debug toggles
    planningSecondsLeft: data.config.game.planningSecondsLimit ?? 20,
    planningIntervalId: null,
    debugTimerFrozen: false,
    debugShowMinutesCounter: false,

    init() {
      this.applyAccessibility();
      window.addEventListener('keydown', (e) => this.handleKeydown(e));
    },

    get phase() {
      void this.versionTick;
      return game.phase;
    },
    get isVnScreen() {
      void this.versionTick;
      return (
        game.phase === 'vn_stage_intro' ||
        game.phase === 'vn_stage_after' ||
        game.phase === 'trip_summary' ||
        game.phase === 'tire_event'
      );
    },
    get currentLevel() {
      void this.versionTick;
      return game.currentLevel;
    },
    get isTutorialLevel() {
      void this.versionTick;
      return Boolean(game.currentLevel?.isTutorial);
    },
    get currentStage() {
      void this.versionTick;
      return game.currentStage;
    },
    get stageProgressLabel() {
      void this.versionTick;
      if (game.phase === 'tire_event') return this.tireEventCfg.title;
      if (!game.currentLevel) return '';
      return `${uiStagePrefix(this.ui)} ${game.stageIndex + 1} / ${game.currentLevel.stages.length}`;
    },
    get currentZone() {
      void this.versionTick;
      return game.getCurrentZone();
    },
    get bgPlaceholderPath() {
      void this.versionTick;
      if (game.phase === 'tire_event') return this.tireEventCfg.bgPlaceholder;
      return game.getCurrentZone().bgPlaceholder;
    },
    get wallet() {
      void this.versionTick;
      return game.meter.wallet;
    },
    get targetMoney() {
      return this.gameCfg.targetMoney;
    },
    get clockFormatted() {
      void this.versionTick;
      return game.meter.formatClock();
    },
    get tripFare() {
      void this.versionTick;
      return game.meter.tripFare.toFixed(2);
    },
    get patience() {
      void this.versionTick;
      return game.meter.patience;
    },
    get currentLine() {
      void this.versionTick;
      return game.dialogue.currentLine;
    },
    get awaitingAttitude() {
      void this.versionTick;
      return game.dialogue.awaitingAttitude;
    },
    get isTireAwaitingChoice() {
      void this.versionTick;
      return game.isTireEventAwaitingChoice();
    },
    get isReadyToOpenMap() {
      void this.versionTick;
      return (
        game.phase === 'vn_stage_intro' &&
        !game.dialogue.awaitingAttitude &&
        game.dialogue.queue.length === 0 &&
        game.dialogue.attitudes.length === 0
      );
    },
    get shouldHighlightRadio() {
      void this.versionTick;
      return (
        game.phase === 'map_planning' &&
        Boolean(game.currentStage?.allowRadioTutorialHighlight) &&
        !game.lastMapAlert
      );
    },
    get isAbuseAllowed() {
      void this.versionTick;
      return game.isLoopModeActive();
    },
    get isNearClockLimit() {
      void this.versionTick;
      return game.isClockLimitReached();
    },
    get attitudes() {
      void this.versionTick;
      return game.dialogue.attitudes;
    },
    get availableStreets() {
      void this.versionTick;
      return game.getAvailableStreets();
    },
    get plannedBreadcrumb() {
      void this.versionTick;
      if (!game.stageGraph) return '';
      const names = new Map(game.stageGraph.nodes.map((n) => [n.id, n.label]));
      return game.plannedNodes.map((id) => names.get(id) || id).join(' → ');
    },
    get canUndoPlan() {
      void this.versionTick;
      return game.plannedNodes.length > 1;
    },
    get isPlanComplete() {
      void this.versionTick;
      return game.isPlanComplete();
    },
    get plannedEstimatedMinutes() {
      void this.versionTick;
      return game.getPlannedEstimatedMinutes();
    },
    get radioModal() {
      void this.versionTick;
      return game.radioModal;
    },
    get lastMapAlert() {
      void this.versionTick;
      return game.lastMapAlert;
    },
    get tripSummary() {
      void this.versionTick;
      return game.tripSummary;
    },
    get activeEnding() {
      void this.versionTick;
      return game.activeEnding;
    },
    get tireRepaired() {
      void this.versionTick;
      return game.tireRepaired;
    },
    get driverPlaceholderPath() {
      void this.versionTick;
      const mood =
        game.dialogue.currentLine?.speaker === 'driver'
          ? game.dialogue.currentLine.mood || 'neutral'
          : 'neutral';
      return this.placeholders.driverAsset.path.replace('{mood}', mood);
    },
    get passengerPlaceholderPath() {
      void this.versionTick;
      const p = game.currentLevel?.passenger;
      if (!p) return '';
      const mood =
        game.dialogue.currentLine?.speaker === 'passenger'
          ? game.dialogue.currentLine.mood || 'neutral'
          : 'neutral';
      return p.avatarPlaceholder.replace('{mood}', mood);
    },
    get speakerName() {
      void this.versionTick;
      const line = game.dialogue.currentLine;
      if (!line) return '';
      return line.speaker === 'driver'
        ? this.ui.dialogue.driverName
        : game.currentLevel?.passenger?.name?.toUpperCase() || '';
    },
    get speakerRole() {
      void this.versionTick;
      const line = game.dialogue.currentLine;
      if (!line) return '';
      return line.speaker === 'driver'
        ? this.placeholders.driverAsset.roleLabel
        : game.currentLevel?.passenger?.role || '';
    },
    get summaryRatingLabel() {
      void this.versionTick;
      const rating = game.tripSummary?.rating;
      if (rating === 'optimal') return this.ui.summary.routeRatingOptimal;
      if (rating === 'good') return this.ui.summary.routeRatingGood;
      return this.ui.summary.routeRatingDetour;
    },

    runWithFade(callback) {
      if (this.isFading) return;
      this.stopPlanningTimer();
      this.isFading = true;
      setTimeout(() => {
        callback();
        this.versionTick++;
        this.$nextTick(() => {
          this.refreshMapSvg();
          if (game.phase === 'map_planning') {
            this.startPlanningTimer();
          }
          setTimeout(() => {
            this.isFading = false;
          }, 40);
        });
      }, 240);
    },

    startPlanningTimer() {
      this.stopPlanningTimer();
      this.planningSecondsLeft = this.gameCfg.planningSecondsLimit ?? 20;
      this.planningIntervalId = setInterval(() => {
        if (
          game.phase !== 'map_planning' ||
          this.isFading ||
          this.debugTimerFrozen ||
          game.radioModal
        ) {
          return;
        }
        this.planningSecondsLeft = Math.max(0, this.planningSecondsLeft - 1);
        if (this.planningSecondsLeft === 0) {
          this.stopPlanningTimer();
          this.runWithFade(() => {
            game.forceTimeoutCompletion();
          });
        }
      }, 1000);
    },

    stopPlanningTimer() {
      if (this.planningIntervalId) {
        clearInterval(this.planningIntervalId);
        this.planningIntervalId = null;
      }
    },

    refreshMapSvg() {
      const svgEl = this.$refs.routeMapSvg;
      if (!svgEl || game.phase !== 'map_planning') return;

      const streets = game.getAvailableStreets();
      const vm = buildMapViewModel({
        stageGraph: game.stageGraph,
        zoneInfo: game.getCurrentZone(),
        tailNodeId: game.getPlanTailNodeId(),
        plannedNodes: game.plannedNodes,
        plannedEdges: game.plannedEdges,
        knownTraffic: game.knownTraffic,
        adjacentNodeIds: streets.map((s) => s.toNodeId),
        showTutorialHints: Boolean(game.currentLevel?.isTutorial),
        optimalEdgeIds: game.stageAnalysis?.optimalEdgeIds ?? new Set()
      });

      renderMapSvg(svgEl, vm, (nodeId) => this.addPlanNode(nodeId));
    },

    startShift() {
      this.runWithFade(() => {
        game.startNewGame();
        soundFX.playMeterClick();
      });
    },
    advanceDialogue() {
      if (this.isReadyToOpenMap) {
        this.runWithFade(() => {
          game.advanceDialogue();
        });
        return;
      }
      if (game.phase === 'vn_stage_after') {
        const hasNextStage = game.stageIndex + 1 < game.currentLevel.stages.length;
        if (hasNextStage) {
          this.runWithFade(() => {
            game.advanceDialogue();
          });
          return;
        }
      }
      game.advanceDialogue();
      this.versionTick++;
    },
    chooseAttitude(attitudeId) {
      game.selectAttitude(attitudeId);
      this.versionTick++;
    },
    chooseTireAction(action) {
      this.runWithFade(() => {
        game.resolveTireChoice(action);
      });
    },
    addPlanNode(nodeId) {
      if (game.addNodeToPlan(nodeId)) {
        this.versionTick++;
        this.$nextTick(() => this.refreshMapSvg());
      }
    },
    undoPlanStep() {
      if (game.undoLastPlannedStep()) {
        this.versionTick++;
        this.$nextTick(() => this.refreshMapSvg());
      }
    },
    clearPlan() {
      game.clearPlan();
      this.versionTick++;
      this.$nextTick(() => this.refreshMapSvg());
    },
    tuneRadio() {
      game.tuneRadio();
      this.versionTick++;
      this.$nextTick(() => this.refreshMapSvg());
    },
    closeRadioModal() {
      game.closeRadioModal();
      this.versionTick++;
    },
    confirmAndDrive() {
      if (!game.isPlanComplete()) return;
      this.runWithFade(() => {
        game.confirmPlanAndDrive();
      });
    },
    proceedSummary() {
      this.runWithFade(() => {
        game.proceedAfterSummary();
      });
    },
    restartShift() {
      this.runWithFade(() => {
        game.startNewGame();
      });
    },

    // Debug Actions (controlled by DEBUG_TOOLS)
    debugFillOptimal() {
      if (!this.debugTools.visible || !this.debugTools.autoOptimal) return;
      if (game.fillOptimalPlan()) {
        this.versionTick++;
        this.$nextTick(() => this.refreshMapSvg());
      }
    },
    debugToggleFreezeTimer() {
      if (!this.debugTools.visible || !this.debugTools.freezeTimer) return;
      this.debugTimerFrozen = !this.debugTimerFrozen;
    },
    debugToggleMinutesCounter() {
      if (!this.debugTools.visible || !this.debugTools.toggleMinutesCounter) return;
      this.debugShowMinutesCounter = !this.debugShowMinutesCounter;
    },

    increaseFont() {
      this.fontScaleRem = Math.min(
        this.a11yCfg.maxRem,
        Number((this.fontScaleRem + this.a11yCfg.stepRem).toFixed(3))
      );
      this.applyAccessibility();
    },
    decreaseFont() {
      this.fontScaleRem = Math.max(
        this.a11yCfg.minRem,
        Number((this.fontScaleRem - this.a11yCfg.stepRem).toFixed(3))
      );
      this.applyAccessibility();
    },
    toggleContrast() {
      this.highContrast = !this.highContrast;
      this.applyAccessibility();
      this.$nextTick(() => this.refreshMapSvg());
    },
    toggleSound() {
      this.soundEnabled = !this.soundEnabled;
      soundFX.setEnabled(this.soundEnabled);
    },
    applyAccessibility() {
      document.documentElement.style.fontSize = `${this.fontScaleRem * 16}px`;
      document.documentElement.dataset.contrast = this.highContrast ? 'high' : 'normal';
    },

    handleKeydown(event) {
      if (this.isFading) return;
      const tag = event.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (this.phase === 'map_planning' && this.radioModal) {
        if (event.key === ' ' || event.key === 'Enter' || event.key === 'Escape') {
          event.preventDefault();
          this.closeRadioModal();
        }
        return;
      }

      if (
        this.phase === 'vn_stage_intro' ||
        this.phase === 'vn_stage_after' ||
        this.phase === 'tire_event'
      ) {
        if (this.phase === 'vn_stage_intro' && this.awaitingAttitude) {
          const idx = Number(event.key) - 1;
          if (idx >= 0 && idx < this.attitudes.length) {
            event.preventDefault();
            this.chooseAttitude(this.attitudes[idx].id);
          }
        } else if (this.phase === 'tire_event' && this.isTireAwaitingChoice) {
          const idx = Number(event.key) - 1;
          const choices = this.tireEventCfg.choices;
          if (idx >= 0 && idx < choices.length) {
            event.preventDefault();
            this.chooseTireAction(choices[idx].action);
          }
        } else if (event.key === ' ' || event.key === 'Enter') {
          if (tag !== 'BUTTON') {
            event.preventDefault();
            this.advanceDialogue();
          }
        }
      } else if (this.phase === 'map_planning') {
        if (event.key.toLowerCase() === 'r') {
          event.preventDefault();
          this.tuneRadio();
        } else if (event.key === 'Backspace') {
          event.preventDefault();
          this.undoPlanStep();
        }
      }
    }
  }));

  Alpine.start();
}

function uiStagePrefix(ui) {
  return ui?.hud?.stageLabel || 'Zona';
}

initApp();

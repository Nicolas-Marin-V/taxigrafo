/**
 * Pure narrative state machine for visual-novel lines, attitude choices,
 * mid-route reactions, and persistent cross-level memory flags.
 */

export class DialogueEngine {
  constructor() {
    this.flags = new Map();
    this.queue = [];
    this.currentLine = null;
    this.attitudes = [];
    this.awaitingAttitude = false;
  }

  /**
   * Initializes intro dialogue and available attitude options for a level.
   */
  startLevelIntro(dialogueConfig) {
    this.queue = [...(dialogueConfig.intro || [])];
    this.attitudes = dialogueConfig.attitudes || [];
    this.awaitingAttitude = false;
    this.currentLine = this.queue.shift() || null;
  }

  /**
   * Advances to the next queued dialogue line.
   * Returns `'continue'`, `'choose_attitude'`, or `'done'`.
   */
  advance() {
    if (this.queue.length > 0) {
      this.currentLine = this.queue.shift();
      return 'continue';
    }

    if (this.attitudes.length > 0 && !this.awaitingAttitude) {
      this.awaitingAttitude = true;
      return 'choose_attitude';
    }

    return 'done';
  }

  /**
   * Resolves the player's chosen attitude, queuing its follow-up lines
   * and recording any persistent narrative flag.
   */
  chooseAttitude(attitudeId) {
    const selected = this.attitudes.find((a) => a.id === attitudeId);
    if (!selected) return null;

    this.awaitingAttitude = false;
    this.attitudes = [];

    if (selected.setsFlag) {
      this.setFlag(selected.setsFlag, selected.flagDescription || selected.shortLabel);
    }

    this.queue = [...(selected.lines || [])];
    this.currentLine = this.queue.shift() || null;
    return selected;
  }

  /**
   * Shows an immediate single-line reaction during driving or trip outro.
   */
  pushImmediateLine(line) {
    if (!line) return;
    this.queue = [];
    this.awaitingAttitude = false;
    this.currentLine = line;
  }

  setFlag(flagId, description) {
    if (!flagId) return;
    this.flags.set(flagId, description);
  }

  hasFlag(flagId) {
    return this.flags.has(flagId);
  }

  getFlagsList() {
    return Array.from(this.flags.entries()).map(([id, description]) => ({
      id,
      description
    }));
  }

  resetFlags() {
    this.flags.clear();
  }
}

/**
 * Pure economic, taximeter, passenger patience, and night-shift clock engine.
 */

export class MeterEngine {
  constructor(gameConfig) {
    this.config = gameConfig;
    this.wallet = gameConfig.startingMoney ?? 0;
    this.clockMinutes = gameConfig.shiftStartMinutes ?? 1140;
    this.shiftEndMinutes = gameConfig.shiftEndMinutes ?? 1440;
    this.resetTrip(null);
  }

  resetTrip(passenger) {
    this.passenger = passenger;
    this.tripMinutes = 0;
    this.tripFare = passenger ? this.config.baseFare : 0;
    this.patience = passenger ? passenger.initialPatience : 100;
    this.bonusTipModifier = 0;
    this.abuseActive = Boolean(passenger?.alwaysAllowCycles);
  }

  setAbuseActive(value) {
    this.abuseActive = Boolean(value);
  }

  recordTravel(minutes, optimalC1) {
    this.tripMinutes += minutes;
    this.tripFare = roundMoney(
      this.config.baseFare + this.tripMinutes * this.config.ratePerMinute
    );
    this.clockMinutes += minutes;

    if (this.passenger && !this.abuseActive && optimalC1 > 0) {
      const extraMinutes = Math.max(0, minutes - optimalC1);
      if (extraMinutes > 0) {
        const drop = Math.min(
          25,
          Math.ceil(extraMinutes * (this.passenger.patienceDropPerExtraMin ?? 6) * 0.6)
        );
        this.adjustPatience(-drop);
      }
    }
  }

  spendClockMinutes(minutes) {
    this.clockMinutes += minutes;
  }

  spendMoney(amount) {
    this.wallet = roundMoney(Math.max(0, this.wallet - amount));
  }

  adjustPatience(delta) {
    this.patience = Math.max(0, Math.min(100, this.patience + delta));
  }

  addDialogueTipBonus(amount) {
    this.bonusTipModifier += amount;
  }

  /**
   * Evaluates trip outcome against cumulative Dijkstra c1 and Yen c2.
   * Strict passengers dispute and discount wild detours (c(P) > c2);
   * distracted/ebriated passengers with abuseActive pay the full inflated meter.
   */
  settleTrip(c1, c2) {
    if (!this.passenger) {
      return {
        rating: 'good',
        fare: 0,
        tip: 0,
        total: 0,
        tripMinutes: 0,
        c1,
        c2
      };
    }

    let rating = 'detour';
    let baseTip = this.passenger.detourTip ?? 0;

    if (this.tripMinutes <= c1) {
      rating = 'optimal';
      baseTip = this.passenger.maxOptimalTip + this.bonusTipModifier;
    } else if (this.tripMinutes <= c2) {
      rating = 'good';
      baseTip = this.passenger.secondBestTip + Math.floor(this.bonusTipModifier / 2);
    } else if (this.abuseActive) {
      baseTip = (this.passenger.detourTip ?? 0) + this.bonusTipModifier;
    }

    let fare = roundMoney(this.tripFare);

    if (!this.abuseActive) {
      if (rating === 'detour') {
        const mult = this.config.detourDisputeMultiplier ?? 0.75;
        fare = roundMoney(fare * mult);
        baseTip = 0;
      } else if (this.patience < 40) {
        baseTip = Math.max(0, Math.floor(baseTip * 0.4));
      }
    }

    const tip = roundMoney(baseTip);
    const total = roundMoney(fare + tip);
    this.wallet = roundMoney(this.wallet + total);

    return {
      rating,
      fare,
      tip,
      total,
      tripMinutes: this.tripMinutes,
      c1,
      c2
    };
  }

  isOutOfTime() {
    return this.clockMinutes >= this.shiftEndMinutes;
  }

  getRemainingMinutes() {
    return Math.max(0, this.shiftEndMinutes - this.clockMinutes);
  }

  formatClock() {
    const wrapped = this.clockMinutes % 1440;
    const hours = String(Math.floor(wrapped / 60)).padStart(2, '0');
    const mins = String(wrapped % 60).padStart(2, '0');
    return `${hours}:${mins}`;
  }
}

function roundMoney(value) {
  return Math.round(value * 100) / 100;
}


//Si tripMinutes <= c1 (Óptima): maxOptimalTip + bonusTipModifier
//Si c1 < tripMinutes <= c2 (Buena): secondBestTip + Math.floor(bonusTipModifier / 2)
//Si tripMinutes > c2 (Desvío):
//Con abuseActive === true : detourTip + bonusTipModifier
//Con abuseActive === false : $0 (y la tarifa se multiplica por 0.65).
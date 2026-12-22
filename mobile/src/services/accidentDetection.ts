import type { DeviceMotionMeasurement } from 'expo-sensors';

const GRAVITY_MPS2 = 9.80665;
const IMPACT_THRESHOLD_MPS2 = 3.5 * GRAVITY_MPS2;
const IMPACT_WITH_GRAVITY_THRESHOLD_MPS2 = 4.5 * GRAVITY_MPS2;
const ROTATION_THRESHOLD_DEG_S = 200;
const MIN_DRIVING_SPEED_KMH = 25;
const MAX_MOTION_SIGNAL_GAP_MS = 1500;
const SPEED_BASELINE_WINDOW_MS = 10_000;
const SPEED_DROP_WINDOW_MS = 6000;

type TimedSpeed = { timestamp: number; speedKmh: number };

function magnitude(vector: { x: number; y: number; z: number } | null) {
  if (!vector) return 0;
  return Math.sqrt(vector.x ** 2 + vector.y ** 2 + vector.z ** 2);
}

export class AccidentSignalDetector {
  private speeds: TimedSpeed[] = [];
  private impactAt: number | null = null;
  private rotationAt: number | null = null;
  private candidate: { impactAt: number; baselineSpeedKmh: number } | null = null;
  private detected = false;

  addMotionSample(sample: DeviceMotionMeasurement, timestamp = Date.now()) {
    if (this.detected) return false;
    this.prune(timestamp);

    const acceleration = sample.acceleration;
    const impactMagnitude = acceleration
      ? magnitude(acceleration)
      : magnitude(sample.accelerationIncludingGravity);
    const impactThreshold = acceleration
      ? IMPACT_THRESHOLD_MPS2
      : IMPACT_WITH_GRAVITY_THRESHOLD_MPS2;
    if (impactMagnitude >= impactThreshold) this.impactAt = timestamp;

    const rotationRate = sample.rotationRate;
    const rotationMagnitude = rotationRate
      ? Math.sqrt(rotationRate.alpha ** 2 + rotationRate.beta ** 2 + rotationRate.gamma ** 2)
      : 0;
    if (rotationMagnitude >= ROTATION_THRESHOLD_DEG_S) {
      this.rotationAt = timestamp;
    }

    return this.evaluate(timestamp);
  }

  addGpsSpeedKmh(speedKmh: number, timestamp = Date.now()) {
    if (this.detected || !Number.isFinite(speedKmh) || speedKmh < 0) return false;
    this.speeds.push({ timestamp, speedKmh });
    this.prune(timestamp);
    return this.evaluate(timestamp);
  }

  private evaluate(timestamp: number) {
    if (this.detected) return false;

    if (this.candidate && timestamp > this.candidate.impactAt + SPEED_DROP_WINDOW_MS) {
      this.candidate = null;
    }

    const impactAt = this.impactAt;
    const rotationAt = this.rotationAt;
    if (!this.candidate && impactAt !== null && rotationAt !== null
      && Math.abs(impactAt - rotationAt) <= MAX_MOTION_SIGNAL_GAP_MS) {
      const baselineSpeedKmh = Math.max(
        0,
        ...this.speeds
          .filter((sample) => sample.timestamp <= impactAt
            && sample.timestamp >= impactAt - SPEED_BASELINE_WINDOW_MS)
          .map((sample) => sample.speedKmh),
      );
      if (baselineSpeedKmh >= MIN_DRIVING_SPEED_KMH) {
        this.candidate = { impactAt, baselineSpeedKmh };
      }
    }

    const candidate = this.candidate;
    if (!candidate) return false;

    const speedDropThreshold = Math.min(20, candidate.baselineSpeedKmh * 0.5);
    const confirmedByGpsSpeed = this.speeds.some((sample) => (
      sample.timestamp >= candidate.impactAt
      && sample.timestamp <= candidate.impactAt + SPEED_DROP_WINDOW_MS
      && sample.speedKmh <= speedDropThreshold
    ));
    if (!confirmedByGpsSpeed) return false;

    this.detected = true;
    return true;
  }

  private prune(timestamp: number) {
    this.speeds = this.speeds.filter((sample) => timestamp - sample.timestamp <= 20_000);
    if (this.impactAt !== null && timestamp - this.impactAt > MAX_MOTION_SIGNAL_GAP_MS) {
      this.impactAt = null;
    }
    if (this.rotationAt !== null && timestamp - this.rotationAt > MAX_MOTION_SIGNAL_GAP_MS) {
      this.rotationAt = null;
    }
  }
}

import type { Observation } from '../storage/schema';

const TOLERANCE = 90_000;

export class Clock {
  private previous?: { wall: number; mono: number; effective: number; warning?: string };

  sample(wall: number, mono: number, stored?: Observation): Observation {
    const previous = this.previous ?? stored;
    let warning = previous?.warning;
    let effective = wall;
    if (previous) {
      const wallDelta = wall - previous.wall;
      const monoDelta = this.previous ? Math.max(0, mono - this.previous.mono) : undefined;
      let elapsed = Math.max(0, wallDelta);
      if (monoDelta !== undefined && Math.abs(wallDelta - monoDelta) > TOLERANCE) {
        elapsed = monoDelta;
        warning = 'A clock or sleep discontinuity was detected. Strict timers are using conservative elapsed time.';
      } else if (wallDelta < -TOLERANCE) {
        warning = 'The system clock moved backward. Strict timers will resume from their last recorded time.';
      } else if (monoDelta !== undefined) {
        elapsed = monoDelta;
      }
      effective = previous.effective + Math.floor(elapsed);
    }
    this.previous = { wall, mono, effective, warning };
    return warning ? { wall, effective, warning } : { wall, effective };
  }
}

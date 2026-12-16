/**
 * Watches the frame time and gives up detail, one step at a time, until a slow
 * device keeps up. It never steps back up: a site that keeps changing its own
 * sharpness is worse than one that stays a little soft.
 */
const WINDOW_SECONDS = 2;
/** Slower than about 38 frames a second is visible as stutter. */
const SLOW_FRAME = 1 / 38;

export function createGovernor(steps) {
  let time = 0;
  let frames = 0;
  let level = 0;

  /** @param {number} delta seconds since the previous frame */
  return function sample(delta) {
    // A long gap is a hidden tab or a shader compiling, not a slow device.
    if (level >= steps.length || delta > 0.25) return level;
    time += delta;
    frames += 1;
    if (time < WINDOW_SECONDS) return level;
    if (time / frames > SLOW_FRAME) steps[level++]();
    time = 0;
    frames = 0;
    return level;
  };
}

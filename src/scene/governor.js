/**
 * Watches the frame time and gives up detail, one step at a time, until a slow
 * device keeps up. Recovery needs sustained headroom so a single
 * quick frame does not cause a large, distracting change.
 */
const WINDOW_SECONDS = 2;
/** Slower than about 38 frames a second is visible as stutter. */
const SLOW_FRAME = 1 / 38;
/** Textures decode and shaders compile first; that says nothing of the device. */
const WARMUP_SECONDS = 3;

export function createGovernor(steps, recover = null) {
  let stable = 0;
  let time = 0;
  let frames = 0;
  let level = 0;
  let warmup = WARMUP_SECONDS;

  /** @param {number} delta seconds since the previous frame */
  return function sample(delta) {
    // More than a second is a hidden tab coming back, not a slow device.
    if (delta > 1 || delta <= 0) return level;
    if (warmup > 0) {
      warmup -= delta;
      return level;
    }
    time += delta;
    frames += 1;
    if (time < WINDOW_SECONDS) return level;
    const average = time / frames;
    if (average > SLOW_FRAME && level < steps.length) steps[level++]();
    stable = average < 1 / 55 && level > 0 ? stable + time : 0;
    if (stable >= 12 && recover) {
      recover(--level);
      stable = 0;
      warmup = 2;
    }
    time = 0;
    frames = 0;
    return level;
  };
}

export interface RngState {
  readonly state: number;
}

export interface DiceRollResult {
  readonly rolls: readonly number[];
  readonly total: number;
  readonly next: RngState;
}

export function createRng(seed: number): RngState {
  return { state: seed >>> 0 };
}

/**
 * Pure Mulberry32 step. Returns an unsigned 32-bit integer and the next RngState.
 */
export function nextUint32(rng: RngState): { readonly value: number; readonly next: RngState } {
  const nextState = (rng.state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(nextState ^ (nextState >>> 15), 1 | nextState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const value = (t ^ (t >>> 14)) >>> 0;
  return { value, next: { state: nextState } };
}

/**
 * Unbiased integer in [minInclusive, maxInclusive] using rejection sampling.
 */
export function nextInt(
  rng: RngState,
  minInclusive: number,
  maxInclusive: number,
): { readonly value: number; readonly next: RngState } {
  if (!Number.isInteger(minInclusive) || !Number.isInteger(maxInclusive)) {
    throw new RangeError('Bounds must be integers');
  }
  if (maxInclusive < minInclusive) {
    throw new RangeError('maxInclusive must be >= minInclusive');
  }
  const span = maxInclusive - minInclusive + 1;
  if (span === 1) {
    return { value: minInclusive, next: rng };
  }
  const limit = Math.floor(0x1_0000_0000 / span) * span;
  let current = rng;
  for (;;) {
    const step = nextUint32(current);
    current = step.next;
    if (step.value < limit) {
      return { value: minInclusive + (step.value % span), next: current };
    }
  }
}

export function rollDice(rng: RngState, count: number, sides: number): DiceRollResult {
  if (!Number.isInteger(count) || count < 0) {
    throw new RangeError('Dice count must be a non-negative integer');
  }
  if (!Number.isInteger(sides) || sides < 1) {
    throw new RangeError('Dice sides must be an integer >= 1');
  }
  const rolls: number[] = [];
  let total = 0;
  let current = rng;
  for (let i = 0; i < count; i += 1) {
    const step = nextInt(current, 1, sides);
    rolls.push(step.value);
    total += step.value;
    current = step.next;
  }
  return { rolls, total, next: current };
}

export function rollD20(rng: RngState): { readonly value: number; readonly next: RngState } {
  return nextInt(rng, 1, 20);
}

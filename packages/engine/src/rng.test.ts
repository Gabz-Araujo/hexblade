import { describe, expect, it } from 'vitest';
import { createRng, nextInt, nextUint32, rollD20, rollDice } from './rng.js';

describe('seeded PRNG', () => {
  it('produces identical sequences for the same seed', () => {
    let a = createRng(1337);
    let b = createRng(1337);
    const seqA: number[] = [];
    const seqB: number[] = [];

    for (let i = 0; i < 50; i += 1) {
      const sa = nextUint32(a);
      const sb = nextUint32(b);
      seqA.push(sa.value);
      seqB.push(sb.value);
      a = sa.next;
      b = sb.next;
    }

    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = nextUint32(createRng(1)).value;
    const b = nextUint32(createRng(2)).value;
    expect(a).not.toBe(b);
  });

  it('keeps nextInt and rollDice strictly within bounds', () => {
    let rng = createRng(42);
    for (let i = 0; i < 200; i += 1) {
      const step = nextInt(rng, -3, 7);
      expect(step.value).toBeGreaterThanOrEqual(-3);
      expect(step.value).toBeLessThanOrEqual(7);
      rng = step.next;
    }

    const rolled = rollDice(rng, 4, 6);
    expect(rolled.rolls).toHaveLength(4);
    expect(rolled.total).toBe(rolled.rolls.reduce((sum, n) => sum + n, 0));
    for (const r of rolled.rolls) {
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(6);
    }

    const d20 = rollD20(rolled.next);
    expect(d20.value).toBeGreaterThanOrEqual(1);
    expect(d20.value).toBeLessThanOrEqual(20);
  });
});

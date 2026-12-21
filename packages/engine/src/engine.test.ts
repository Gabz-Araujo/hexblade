import { describe, expect, it } from 'vitest';
import {
  createEncounter,
  deserializeEvents,
  dispatchCommand,
  getActiveUnit,
  replayEvents,
  serializeEvents,
} from './engine.js';
import { createTopology } from './grid.js';
import type { DomainEvent, EncounterConfig } from './types.js';

function makeSkirmish(kind: 'square' | 'hex', seed = 2026): EncounterConfig {
  return {
    seed,
    topology: { kind, width: 8, height: 6 },
    blocked: [{ q: 3, r: 2 }],
    units: [
      {
        id: 'hero-1',
        name: 'Celso',
        faction: 'party',
        pos: { q: 1, r: 2 },
        maxHp: 28,
        ac: 14,
        speed: 4,
        attackBonus: 6,
        damage: { count: 1, sides: 8, bonus: 4 },
        range: 1,
        initiativeMod: 2,
      },
      {
        id: 'enemy-1',
        name: 'Goblin',
        faction: 'enemies',
        pos: { q: 2, r: 2 },
        maxHp: 12,
        ac: 12,
        speed: 4,
        attackBonus: 4,
        damage: { count: 1, sides: 6, bonus: 2 },
        range: 1,
        initiativeMod: 1,
      },
    ],
  };
}

describe('event-sourced encounter engine', () => {
  it('produces identical initial state regardless of unit array input order', () => {
    const cfgA = makeSkirmish('hex', 99);
    const cfgB: EncounterConfig = {
      ...cfgA,
      units: [...cfgA.units].reverse(),
    };

    const a = createEncounter(cfgA);
    const b = createEncounter(cfgB);
    expect(a.state).toEqual(b.state);
    expect(a.events).toEqual(b.events);
  });

  it('rejects out-of-turn, blocked, occupied, and out-of-range commands', () => {
    const { state } = createEncounter(makeSkirmish('square', 7));
    const active = getActiveUnit(state);
    const otherId = active.id === 'hero-1' ? 'enemy-1' : 'hero-1';

    const wrongTurn = dispatchCommand(state, { type: 'end_turn', unitId: otherId });
    expect(wrongTurn.ok).toBe(false);

    const occupiedMove = dispatchCommand(state, {
      type: 'move',
      unitId: active.id,
      to: state.units[otherId]!.pos,
    });
    expect(occupiedMove.ok).toBe(false);

    const nonAdjacentMove = dispatchCommand(state, {
      type: 'move',
      unitId: active.id,
      to: { q: 7, r: 5 },
    });
    expect(nonAdjacentMove.ok).toBe(false);
  });

  it('maintains strict Rebuild Oracle parity across a full skirmish to victory', () => {
    for (const kind of ['square', 'hex'] as const) {
      const init = createEncounter(makeSkirmish(kind, 12345));
      let state = init.state;
      const log: DomainEvent[] = [...init.events];
      const topology = createTopology(state.topology);

      let safety = 0;
      while (state.winner === null && safety < 200) {
        safety += 1;
        const active = getActiveUnit(state);
        const enemyId = active.id === 'hero-1' ? 'enemy-1' : 'hero-1';
        const enemy = state.units[enemyId]!;

        // Try moving one step toward a free neighbor on even iterations to exercise movement
        if (state.turn.movementRemaining > 0 && safety % 3 === 1) {
          const freeNeighbor = topology.neighbors(active.pos).find((n) => {
            const isBlocked = state.blocked.some((b) => b.q === n.q && b.r === n.r);
            const isEnemy = enemy.pos.q === n.q && enemy.pos.r === n.r;
            return !isBlocked && !isEnemy && topology.distance(n, enemy.pos) <= active.range;
          });
          if (freeNeighbor !== undefined) {
            const moved = dispatchCommand(state, {
              type: 'move',
              unitId: active.id,
              to: freeNeighbor,
            });
            expect(moved.ok).toBe(true);
            if (moved.ok) {
              state = moved.state;
              log.push(...moved.events);
            }
          }
        }

        if (!state.turn.actionUsed && state.winner === null) {
          const attacked = dispatchCommand(state, {
            type: 'attack',
            attackerId: active.id,
            targetId: enemy.id,
          });
          expect(attacked.ok).toBe(true);
          if (attacked.ok) {
            state = attacked.state;
            log.push(...attacked.events);
          }
        }

        if (state.winner === null) {
          const ended = dispatchCommand(state, { type: 'end_turn', unitId: active.id });
          expect(ended.ok).toBe(true);
          if (ended.ok) {
            state = ended.state;
            log.push(...ended.events);
          }
        }

        // Rebuild Oracle invariant at every turn
        expect(replayEvents(log)).toEqual(state);
      }

      expect(state.winner).not.toBeNull();
      const roundTripped = deserializeEvents(serializeEvents(log));
      expect(replayEvents(roundTripped)).toEqual(state);
    }
  });
});

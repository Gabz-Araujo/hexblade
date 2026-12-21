import { compareCoords, coordKey, createTopology, makeCoord } from './grid.js';
import { createRng, rollD20, rollDice } from './rng.js';
import type {
  Command,
  DispatchResult,
  DomainEvent,
  EncounterConfig,
  EncounterState,
  FactionId,
  InitiativeRoll,
  UnitId,
  UnitSpec,
  UnitState,
} from './types.js';

function compareLex(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function getActiveUnitId(state: EncounterState): UnitId {
  const id = state.turn.order[state.turn.activeIndex];
  if (id === undefined) {
    throw new Error(`Invalid activeIndex ${state.turn.activeIndex}`);
  }
  return id;
}

export function getActiveUnit(state: EncounterState): UnitState {
  const id = getActiveUnitId(state);
  const unit = state.units[id];
  if (unit === undefined) {
    throw new Error(`Active unit ${id} missing from state`);
  }
  return unit;
}

export function findLivingUnitAt(state: EncounterState, q: number, r: number): UnitState | null {
  for (const id of state.turn.order) {
    const unit = state.units[id];
    if (unit !== undefined && unit.alive && unit.pos.q === q && unit.pos.r === r) {
      return unit;
    }
  }
  return null;
}

export function isCellBlocked(state: EncounterState, q: number, r: number): boolean {
  for (const b of state.blocked) {
    if (b.q === q && b.r === r) {
      return true;
    }
  }
  return false;
}

export function createEncounter(config: EncounterConfig): {
  readonly state: EncounterState;
  readonly events: readonly DomainEvent[];
} {
  const topology = createTopology(config.topology);

  if (config.units.length === 0) {
    throw new Error('Encounter requires at least one unit');
  }

  const blockedSet = new Set<string>();
  const normalizedBlocked = [];
  for (const raw of config.blocked ?? []) {
    const c = makeCoord(raw.q, raw.r);
    if (!topology.inBounds(c)) {
      throw new Error(`Blocked coord (${c.q}, ${c.r}) is out of bounds`);
    }
    const key = coordKey(c);
    if (!blockedSet.has(key)) {
      blockedSet.add(key);
      normalizedBlocked.push(c);
    }
  }
  normalizedBlocked.sort(compareCoords);

  const canonicalUnits: UnitSpec[] = [...config.units]
    .map((u) => ({
      ...u,
      pos: makeCoord(u.pos.q, u.pos.r),
    }))
    .sort((a, b) => compareLex(a.id, b.id));

  const seenIds = new Set<UnitId>();
  const occupied = new Set<string>();
  for (const u of canonicalUnits) {
    if (seenIds.has(u.id)) {
      throw new Error(`Duplicate unit id: ${u.id}`);
    }
    seenIds.add(u.id);
    if (!topology.inBounds(u.pos)) {
      throw new Error(`Unit ${u.id} at (${u.pos.q}, ${u.pos.r}) is out of bounds`);
    }
    const posKey = coordKey(u.pos);
    if (blockedSet.has(posKey)) {
      throw new Error(`Unit ${u.id} cannot start on blocked cell (${u.pos.q}, ${u.pos.r})`);
    }
    if (occupied.has(posKey)) {
      throw new Error(`Multiple units occupy (${u.pos.q}, ${u.pos.r})`);
    }
    occupied.add(posKey);
    if (u.maxHp < 1) {
      throw new Error(`Unit ${u.id} must have maxHp >= 1`);
    }
    if (u.speed < 0 || u.range < 1) {
      throw new Error(`Unit ${u.id} has invalid speed or range`);
    }
  }

  let rng = createRng(config.seed);
  const initiatives: InitiativeRoll[] = [];
  for (const u of canonicalUnits) {
    const step = rollD20(rng);
    rng = step.next;
    initiatives.push({
      unitId: u.id,
      roll: step.value,
      mod: u.initiativeMod,
      total: step.value + u.initiativeMod,
    });
  }

  const order = [...initiatives]
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.mod !== a.mod) return b.mod - a.mod;
      return compareLex(a.unitId, b.unitId);
    })
    .map((entry) => entry.unitId);

  const initEvent: DomainEvent = {
    seq: 1,
    type: 'encounter_initialized',
    seed: config.seed >>> 0,
    topology: { ...config.topology },
    blocked: normalizedBlocked,
    units: canonicalUnits,
    initiatives,
    order,
    rngAfter: rng,
  };

  const state = applyEvent(null, initEvent);
  return { state, events: [initEvent] };
}

export function applyEvent(state: EncounterState | null, event: DomainEvent): EncounterState {
  if (event.type === 'encounter_initialized') {
    if (state !== null) {
      throw new Error('encounter_initialized must be the first event');
    }
    const units: Record<UnitId, UnitState> = {};
    for (const spec of event.units) {
      units[spec.id] = {
        ...spec,
        hp: spec.maxHp,
        alive: true,
      };
    }
    const firstId = event.order[0];
    if (firstId === undefined) {
      throw new Error('Initiative order cannot be empty');
    }
    const firstUnit = units[firstId];
    if (firstUnit === undefined) {
      throw new Error(`First unit ${firstId} not found`);
    }
    return {
      seed: event.seed,
      rngState: event.rngAfter,
      topology: event.topology,
      blocked: event.blocked,
      units,
      turn: {
        round: 1,
        order: event.order,
        activeIndex: 0,
        movementRemaining: firstUnit.speed,
        actionUsed: false,
      },
      eventSeq: event.seq,
      winner: null,
    };
  }

  if (state === null) {
    throw new Error(`Cannot apply ${event.type} before encounter_initialized`);
  }
  if (event.seq !== state.eventSeq + 1) {
    throw new Error(`Event sequence mismatch: expected ${state.eventSeq + 1}, got ${event.seq}`);
  }

  switch (event.type) {
    case 'unit_moved': {
      const unit = state.units[event.unitId];
      if (unit === undefined) {
        throw new Error(`Unknown unit ${event.unitId}`);
      }
      return {
        ...state,
        units: {
          ...state.units,
          [event.unitId]: {
            ...unit,
            pos: event.to,
          },
        },
        turn: {
          ...state.turn,
          movementRemaining: state.turn.movementRemaining - event.cost,
        },
        eventSeq: event.seq,
      };
    }

    case 'attack_resolved': {
      const target = state.units[event.targetId];
      if (target === undefined) {
        throw new Error(`Unknown target ${event.targetId}`);
      }
      return {
        ...state,
        rngState: event.rngAfter,
        units: {
          ...state.units,
          [event.targetId]: {
            ...target,
            hp: event.targetHpAfter,
          },
        },
        turn: {
          ...state.turn,
          actionUsed: true,
        },
        eventSeq: event.seq,
      };
    }

    case 'unit_defeated': {
      const unit = state.units[event.unitId];
      if (unit === undefined) {
        throw new Error(`Unknown unit ${event.unitId}`);
      }
      return {
        ...state,
        units: {
          ...state.units,
          [event.unitId]: {
            ...unit,
            hp: 0,
            alive: false,
          },
        },
        eventSeq: event.seq,
      };
    }

    case 'turn_advanced': {
      return {
        ...state,
        turn: {
          ...state.turn,
          round: event.round,
          activeIndex: event.nextActiveIndex,
          movementRemaining: event.movementReset,
          actionUsed: false,
        },
        eventSeq: event.seq,
      };
    }

    case 'encounter_ended': {
      return {
        ...state,
        winner: event.winner,
        eventSeq: event.seq,
      };
    }
  }
}

export function replayEvents(events: readonly DomainEvent[]): EncounterState {
  if (events.length === 0) {
    throw new Error('Cannot replay an empty event log');
  }
  let state: EncounterState | null = null;
  for (const event of events) {
    state = applyEvent(state, event);
  }
  if (state === null) {
    throw new Error('Replay failed to produce state');
  }
  return state;
}

function detectWinner(state: EncounterState): FactionId | null {
  const livingFactions = new Set<FactionId>();
  for (const id of state.turn.order) {
    const unit = state.units[id];
    if (unit !== undefined && unit.alive) {
      livingFactions.add(unit.faction);
    }
  }
  if (livingFactions.size === 1) {
    return [...livingFactions][0] ?? null;
  }
  return null;
}

export function dispatchCommand(state: EncounterState, command: Command): DispatchResult {
  if (state.winner !== null) {
    return { ok: false, error: `Encounter already ended (winner: ${state.winner})` };
  }

  const activeId = getActiveUnitId(state);
  const topology = createTopology(state.topology);

  switch (command.type) {
    case 'move': {
      if (command.unitId !== activeId) {
        return { ok: false, error: `It is ${activeId}'s turn, not ${command.unitId}'s` };
      }
      const unit = state.units[command.unitId];
      if (unit === undefined || !unit.alive) {
        return { ok: false, error: `Unit ${command.unitId} is not alive` };
      }
      const to = makeCoord(command.to.q, command.to.r);
      if (!topology.inBounds(to)) {
        return { ok: false, error: `Destination (${to.q}, ${to.r}) is out of bounds` };
      }
      if (isCellBlocked(state, to.q, to.r)) {
        return { ok: false, error: `Destination (${to.q}, ${to.r}) is blocked` };
      }
      if (findLivingUnitAt(state, to.q, to.r) !== null) {
        return { ok: false, error: `Destination (${to.q}, ${to.r}) is occupied` };
      }
      const stepCost = topology.distance(unit.pos, to);
      if (stepCost !== 1) {
        return { ok: false, error: `Move must be to an adjacent cell (distance was ${stepCost})` };
      }
      if (state.turn.movementRemaining < stepCost) {
        return { ok: false, error: `Not enough movement remaining (${state.turn.movementRemaining})` };
      }

      const event: DomainEvent = {
        seq: state.eventSeq + 1,
        type: 'unit_moved',
        unitId: unit.id,
        from: unit.pos,
        to,
        cost: stepCost,
      };
      return { ok: true, state: applyEvent(state, event), events: [event] };
    }

    case 'attack': {
      if (command.attackerId !== activeId) {
        return { ok: false, error: `It is ${activeId}'s turn, not ${command.attackerId}'s` };
      }
      if (state.turn.actionUsed) {
        return { ok: false, error: `Unit ${command.attackerId} has already used its action this turn` };
      }
      const attacker = state.units[command.attackerId];
      const target = state.units[command.targetId];
      if (attacker === undefined || !attacker.alive) {
        return { ok: false, error: `Attacker ${command.attackerId} is not alive` };
      }
      if (target === undefined || !target.alive) {
        return { ok: false, error: `Target ${command.targetId} is not alive` };
      }
      if (attacker.faction === target.faction) {
        return { ok: false, error: 'Cannot attack an ally' };
      }
      const dist = topology.distance(attacker.pos, target.pos);
      if (dist > attacker.range) {
        return {
          ok: false,
          error: `Target ${target.id} is out of range (distance ${dist} > range ${attacker.range})`,
        };
      }

      const d20Step = rollD20(state.rngState);
      let rng = d20Step.next;
      const d20 = d20Step.value;
      const totalAttack = d20 + attacker.attackBonus;
      const critical = d20 === 20;
      const hit = d20 !== 1 && (critical || totalAttack >= target.ac);

      let damageRolls: readonly number[] = [];
      let damage = 0;
      if (hit) {
        const diceCount = critical ? attacker.damage.count * 2 : attacker.damage.count;
        const dmgStep = rollDice(rng, diceCount, attacker.damage.sides);
        rng = dmgStep.next;
        damageRolls = dmgStep.rolls;
        damage = Math.max(1, dmgStep.total + attacker.damage.bonus);
      }

      const targetHpAfter = Math.max(0, target.hp - damage);
      const emitted: DomainEvent[] = [];
      let nextState = state;

      const attackEvent: DomainEvent = {
        seq: nextState.eventSeq + 1,
        type: 'attack_resolved',
        attackerId: attacker.id,
        targetId: target.id,
        d20,
        attackBonus: attacker.attackBonus,
        totalAttack,
        targetAc: target.ac,
        hit,
        critical,
        damageRolls,
        damage,
        targetHpAfter,
        rngAfter: rng,
      };
      nextState = applyEvent(nextState, attackEvent);
      emitted.push(attackEvent);

      if (targetHpAfter === 0) {
        const defeatedEvent: DomainEvent = {
          seq: nextState.eventSeq + 1,
          type: 'unit_defeated',
          unitId: target.id,
          defeatedBy: attacker.id,
        };
        nextState = applyEvent(nextState, defeatedEvent);
        emitted.push(defeatedEvent);

        const winner = detectWinner(nextState);
        if (winner !== null) {
          const endEvent: DomainEvent = {
            seq: nextState.eventSeq + 1,
            type: 'encounter_ended',
            winner,
            round: nextState.turn.round,
          };
          nextState = applyEvent(nextState, endEvent);
          emitted.push(endEvent);
        }
      }

      return { ok: true, state: nextState, events: emitted };
    }

    case 'end_turn': {
      if (command.unitId !== activeId) {
        return { ok: false, error: `It is ${activeId}'s turn, not ${command.unitId}'s` };
      }

      const orderLen = state.turn.order.length;
      let nextIdx = state.turn.activeIndex;
      let nextRound = state.turn.round;
      let nextUnit: UnitState | undefined;

      for (let offset = 1; offset <= orderLen; offset += 1) {
        const candidateIdx = (state.turn.activeIndex + offset) % orderLen;
        if (candidateIdx <= state.turn.activeIndex && offset > 0) {
          if (state.turn.activeIndex + offset >= orderLen) {
            nextRound = state.turn.round + 1;
          }
        }
        const candidateId = state.turn.order[candidateIdx];
        const candidate = candidateId !== undefined ? state.units[candidateId] : undefined;
        if (candidate !== undefined && candidate.alive) {
          nextIdx = candidateIdx;
          nextUnit = candidate;
          break;
        }
      }

      if (nextUnit === undefined) {
        return { ok: false, error: 'No living units remain to take a turn' };
      }

      const event: DomainEvent = {
        seq: state.eventSeq + 1,
        type: 'turn_advanced',
        fromUnitId: activeId,
        toUnitId: nextUnit.id,
        nextActiveIndex: nextIdx,
        round: nextRound,
        movementReset: nextUnit.speed,
      };
      return { ok: true, state: applyEvent(state, event), events: [event] };
    }
  }
}

export function serializeEvents(events: readonly DomainEvent[]): string {
  return JSON.stringify(events);
}

export function deserializeEvents(json: string): readonly DomainEvent[] {
  const parsed: unknown = JSON.parse(json);
  if (!Array.isArray(parsed)) {
    throw new Error('Serialized event log must be a JSON array');
  }
  return parsed as readonly DomainEvent[];
}

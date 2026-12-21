import type { Coord, TopologyConfig } from './grid.js';
import type { RngState } from './rng.js';

export type UnitId = string;
export type FactionId = string;

export interface DiceSpec {
  readonly count: number;
  readonly sides: number;
  readonly bonus: number;
}

export interface UnitSpec {
  readonly id: UnitId;
  readonly name: string;
  readonly faction: FactionId;
  readonly pos: Coord;
  readonly maxHp: number;
  readonly ac: number;
  readonly speed: number;
  readonly attackBonus: number;
  readonly damage: DiceSpec;
  readonly range: number;
  readonly initiativeMod: number;
}

export interface UnitState extends UnitSpec {
  readonly hp: number;
  readonly alive: boolean;
}

export interface InitiativeRoll {
  readonly unitId: UnitId;
  readonly roll: number;
  readonly mod: number;
  readonly total: number;
}

export interface TurnState {
  readonly round: number;
  readonly order: readonly UnitId[];
  readonly activeIndex: number;
  readonly movementRemaining: number;
  readonly actionUsed: boolean;
}

export interface EncounterConfig {
  readonly seed: number;
  readonly topology: TopologyConfig;
  readonly blocked?: readonly Coord[];
  readonly units: readonly UnitSpec[];
}

export interface EncounterState {
  readonly seed: number;
  readonly rngState: RngState;
  readonly topology: TopologyConfig;
  readonly blocked: readonly Coord[];
  readonly units: Readonly<Record<UnitId, UnitState>>;
  readonly turn: TurnState;
  readonly eventSeq: number;
  readonly winner: FactionId | null;
}

export type Command =
  | {
      readonly type: 'move';
      readonly unitId: UnitId;
      readonly to: Coord;
    }
  | {
      readonly type: 'attack';
      readonly attackerId: UnitId;
      readonly targetId: UnitId;
    }
  | {
      readonly type: 'end_turn';
      readonly unitId: UnitId;
    };

export type DomainEvent =
  | {
      readonly seq: number;
      readonly type: 'encounter_initialized';
      readonly seed: number;
      readonly topology: TopologyConfig;
      readonly blocked: readonly Coord[];
      readonly units: readonly UnitSpec[];
      readonly initiatives: readonly InitiativeRoll[];
      readonly order: readonly UnitId[];
      readonly rngAfter: RngState;
    }
  | {
      readonly seq: number;
      readonly type: 'unit_moved';
      readonly unitId: UnitId;
      readonly from: Coord;
      readonly to: Coord;
      readonly cost: number;
    }
  | {
      readonly seq: number;
      readonly type: 'attack_resolved';
      readonly attackerId: UnitId;
      readonly targetId: UnitId;
      readonly d20: number;
      readonly attackBonus: number;
      readonly totalAttack: number;
      readonly targetAc: number;
      readonly hit: boolean;
      readonly critical: boolean;
      readonly damageRolls: readonly number[];
      readonly damage: number;
      readonly targetHpAfter: number;
      readonly rngAfter: RngState;
    }
  | {
      readonly seq: number;
      readonly type: 'unit_defeated';
      readonly unitId: UnitId;
      readonly defeatedBy: UnitId;
    }
  | {
      readonly seq: number;
      readonly type: 'turn_advanced';
      readonly fromUnitId: UnitId;
      readonly toUnitId: UnitId;
      readonly nextActiveIndex: number;
      readonly round: number;
      readonly movementReset: number;
    }
  | {
      readonly seq: number;
      readonly type: 'encounter_ended';
      readonly winner: FactionId;
      readonly round: number;
    };

export type DispatchResult =
  | {
      readonly ok: true;
      readonly state: EncounterState;
      readonly events: readonly DomainEvent[];
    }
  | {
      readonly ok: false;
      readonly error: string;
    };

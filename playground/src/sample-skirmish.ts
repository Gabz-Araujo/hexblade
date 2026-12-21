import type { Coord, EncounterConfig, TopologyKind } from '@hexblade/engine';

function offsetToCoord(col: number, row: number, kind: TopologyKind): Coord {
  if (kind === 'hex') {
    return { q: col - Math.floor(row / 2), r: row };
  }
  return { q: col, r: row };
}

export function createSampleSkirmish(kind: TopologyKind, seed: number): EncounterConfig {
  const pos = (col: number, row: number): Coord => offsetToCoord(col, row, kind);

  return {
    seed,
    topology: { kind, width: 10, height: 7 },
    blocked: [pos(4, 1), pos(4, 2), pos(5, 4), pos(5, 5), pos(2, 4), pos(7, 2)],
    units: [
      {
        id: 'thalion',
        name: 'Thalion',
        faction: 'party',
        pos: pos(1, 2),
        maxHp: 32,
        ac: 15,
        speed: 5,
        attackBonus: 6,
        damage: { count: 1, sides: 8, bonus: 4 },
        range: 1,
        initiativeMod: 3,
      },
      {
        id: 'celso',
        name: 'Celso',
        faction: 'party',
        pos: pos(1, 4),
        maxHp: 26,
        ac: 14,
        speed: 4,
        attackBonus: 6,
        damage: { count: 1, sides: 8, bonus: 3 },
        range: 4,
        initiativeMod: 2,
      },
      {
        id: 'orc-brute',
        name: 'Orc Brute',
        faction: 'enemies',
        pos: pos(7, 3),
        maxHp: 30,
        ac: 13,
        speed: 4,
        attackBonus: 5,
        damage: { count: 1, sides: 10, bonus: 3 },
        range: 1,
        initiativeMod: 1,
      },
      {
        id: 'goblin-scout',
        name: 'Goblin Scout',
        faction: 'enemies',
        pos: pos(8, 1),
        maxHp: 16,
        ac: 13,
        speed: 5,
        attackBonus: 5,
        damage: { count: 1, sides: 6, bonus: 2 },
        range: 3,
        initiativeMod: 3,
      },
      {
        id: 'goblin-raider',
        name: 'Goblin Raider',
        faction: 'enemies',
        pos: pos(8, 5),
        maxHp: 18,
        ac: 12,
        speed: 4,
        attackBonus: 4,
        damage: { count: 1, sides: 6, bonus: 2 },
        range: 1,
        initiativeMod: 2,
      },
    ],
  };
}

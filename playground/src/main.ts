import { TacticalViewport, type TacticalHighlights } from '@hexblade/canvas';
import {
  createEncounter,
  createTopology,
  dispatchCommand,
  findLivingUnitAt,
  getActiveUnit,
  isCellBlocked,
  replayEvents,
  type Coord,
  type DomainEvent,
  type EncounterState,
  type TopologyKind,
} from '@hexblade/engine';
import { createSampleSkirmish } from './sample-skirmish.js';

const canvas = document.getElementById('arena') as HTMLCanvasElement;
const topologySelect = document.getElementById('topology-select') as HTMLSelectElement;
const seedInput = document.getElementById('seed-input') as HTMLInputElement;
const resetBtn = document.getElementById('reset-btn') as HTMLButtonElement;
const fitBtn = document.getElementById('fit-btn') as HTMLButtonElement;
const coordsToggle = document.getElementById('coords-toggle') as HTMLInputElement;
const endTurnBtn = document.getElementById('end-turn-btn') as HTMLButtonElement;
const oracleBadge = document.getElementById('oracle-badge') as HTMLSpanElement;
const roundHeading = document.getElementById('round-heading') as HTMLHeadingElement;
const turnList = document.getElementById('turn-list') as HTMLUListElement;
const statusMsg = document.getElementById('status-msg') as HTMLDivElement;
const eventLogEl = document.getElementById('event-log') as HTMLDivElement;

let state: EncounterState;
let eventLog: DomainEvent[] = [];

function computeHighlights(current: EncounterState): TacticalHighlights {
  if (current.winner !== null) return {};
  const topology = createTopology(current.topology);
  const active = getActiveUnit(current);

  const reachable: Coord[] = [];
  if (current.turn.movementRemaining > 0) {
    for (const n of topology.neighbors(active.pos)) {
      if (!isCellBlocked(current, n.q, n.r) && findLivingUnitAt(current, n.q, n.r) === null) {
        reachable.push(n);
      }
    }
  }

  const attackable: Coord[] = [];
  if (!current.turn.actionUsed) {
    for (const id of current.turn.order) {
      const target = current.units[id];
      if (
        target !== undefined &&
        target.alive &&
        target.faction !== active.faction &&
        topology.distance(active.pos, target.pos) <= active.range
      ) {
        attackable.push(target.pos);
      }
    }
  }

  return { reachable, attackable };
}

function formatEvent(e: DomainEvent): string {
  switch (e.type) {
    case 'encounter_initialized':
      return `#${e.seq} INIT (${e.topology.kind} ${e.topology.width}x${e.topology.height}, seed=${e.seed})`;
    case 'unit_moved':
      return `#${e.seq} MOVE ${e.unitId} -> (${e.to.q},${e.to.r})`;
    case 'attack_resolved': {
      const tag = e.critical ? 'CRIT' : e.hit ? 'HIT' : 'MISS';
      return `#${e.seq} ATK ${e.attackerId} -> ${e.targetId} [d20=${e.d20}+${e.attackBonus}=${e.totalAttack} vs AC ${e.targetAc}] ${tag}${e.hit ? ` -${e.damage} HP` : ''}`;
    }
    case 'unit_defeated':
      return `#${e.seq} DEFEATED ${e.unitId} (by ${e.defeatedBy})`;
    case 'turn_advanced':
      return `#${e.seq} TURN -> ${e.toUnitId} (Round ${e.round})`;
    case 'encounter_ended':
      return `#${e.seq} WINNER: ${e.winner} (Round ${e.round})`;
  }
}

function syncUI(refit = false): void {
  viewport.setState(state, computeHighlights(state), refit);

  // Verify Rebuild Oracle invariant live
  const rebuilt = replayEvents(eventLog);
  const parityOk = JSON.stringify(rebuilt) === JSON.stringify(state);
  oracleBadge.textContent = parityOk
    ? `ORACLE OK (${eventLog.length} events)`
    : 'ORACLE MISMATCH';
  oracleBadge.classList.toggle('error', !parityOk);

  roundHeading.textContent =
    state.winner !== null
      ? `Victory: ${state.winner.toUpperCase()} (Round ${state.turn.round})`
      : `Round ${state.turn.round} · Move: ${state.turn.movementRemaining} · Action: ${state.turn.actionUsed ? 'Used' : 'Ready'}`;

  const activeId = state.winner === null ? getActiveUnit(state).id : null;
  turnList.innerHTML = '';
  for (const id of state.turn.order) {
    const unit = state.units[id];
    if (unit === undefined) continue;
    const li = document.createElement('li');
    li.className = 'unit-row';
    if (unit.id === activeId) li.classList.add('active');
    if (!unit.alive) li.classList.add('dead');

    const left = document.createElement('span');
    const dot = document.createElement('span');
    dot.className = 'faction-dot';
    dot.style.background = unit.faction === 'party' ? '#0ea5e9' : '#ef4444';
    left.appendChild(dot);
    left.appendChild(document.createTextNode(`${unit.name} (AC ${unit.ac})`));

    const right = document.createElement('span');
    right.textContent = `${unit.hp}/${unit.maxHp} HP`;

    li.appendChild(left);
    li.appendChild(right);
    turnList.appendChild(li);
  }

  eventLogEl.innerHTML = '';
  for (let i = eventLog.length - 1; i >= 0; i -= 1) {
    const item = eventLog[i];
    if (item === undefined) continue;
    const div = document.createElement('div');
    div.className = 'log-entry';
    div.textContent = formatEvent(item);
    eventLogEl.appendChild(div);
  }
}

function startEncounter(): void {
  const kind = topologySelect.value as TopologyKind;
  const seed = Number.parseInt(seedInput.value, 10) || 2026;
  const created = createEncounter(createSampleSkirmish(kind, seed));
  state = created.state;
  eventLog = [...created.events];
  statusMsg.textContent = '';
  syncUI(true);
}

function handleCellClick(coord: Coord): void {
  if (state.winner !== null) return;
  const active = getActiveUnit(state);
  const occupant = findLivingUnitAt(state, coord.q, coord.r);

  if (occupant !== null && occupant.faction !== active.faction) {
    const res = dispatchCommand(state, {
      type: 'attack',
      attackerId: active.id,
      targetId: occupant.id,
    });
    if (res.ok) {
      state = res.state;
      eventLog.push(...res.events);
      statusMsg.textContent = '';
      syncUI();
    } else {
      statusMsg.textContent = res.error;
    }
    return;
  }

  const res = dispatchCommand(state, {
    type: 'move',
    unitId: active.id,
    to: coord,
  });
  if (res.ok) {
    state = res.state;
    eventLog.push(...res.events);
    statusMsg.textContent = '';
    syncUI();
  } else {
    statusMsg.textContent = res.error;
  }
}

function handleEndTurn(): void {
  if (state.winner !== null) return;
  const active = getActiveUnit(state);
  const res = dispatchCommand(state, { type: 'end_turn', unitId: active.id });
  if (res.ok) {
    state = res.state;
    eventLog.push(...res.events);
    statusMsg.textContent = '';
    syncUI();
  } else {
    statusMsg.textContent = res.error;
  }
}

const viewport = new TacticalViewport(canvas, {
  cellSize: 70,
  onCellClick: handleCellClick,
});

topologySelect.addEventListener('change', startEncounter);
resetBtn.addEventListener('click', startEncounter);
fitBtn.addEventListener('click', () => {
  viewport.fitToViewport();
  viewport.render();
});
coordsToggle.addEventListener('change', () => {
  viewport.setShowCoords(coordsToggle.checked);
});
endTurnBtn.addEventListener('click', handleEndTurn);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
  if (e.key === 'e' || e.key === 'E' || e.code === 'Space') {
    e.preventDefault();
    handleEndTurn();
  }
});

startEncounter();
